import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { UserAccountEntity, AccountType } from '../entities/user-account.entity';
import {
  FundFlowEntity,
  FundFlowType,
  FundFlowDirection,
} from '../entities/fund-flow.entity';
import {
  BonusFlowRecordEntity,
  BonusEntryType,
  BonusSource,
} from '../entities/bonus-flow-record.entity';
import { FundSource } from '../entities/trade-order.entity';
import { generateUniqueBusinessNo } from '../../common/order-no.util';

/** 赠金上限倍数：赠金上限 = 可用余额 × 4（1 USD 可用余额最多抵押解锁 4 USD 赠金，真实资金占比 ≥ 20%） */
const BONUS_CAP_MULTIPLIER = 4;

/** 注册模拟赠金：注册成功默认到账 50,000 USD（仅限模拟账户，赠金字段保持 0） */
const DEMO_INITIAL_BALANCE = 50000;

/** 订单出资拆分结果 */
export interface OrderFundSplit {
  fundSource: FundSource;
  realCashPortion: number;
  bonusPortion: number;
}

/**
 * 账户余额管理服务
 */
@Injectable()
export class AccountService {
  constructor(
    @InjectRepository(UserAccountEntity)
    private accountRepository: Repository<UserAccountEntity>,
    private dataSource: DataSource,
  ) {}

  /**
   * 获取用户所有账户列表
   */
  async getUserAccounts(userId: number): Promise<UserAccountEntity[]> {
    // 确保用户至少有 demo 和 real 两个账户
    await this.getOrCreateAccount(userId, AccountType.DEMO);
    await this.getOrCreateAccount(userId, AccountType.REAL);

    // 返回用户的所有账户
    return await this.accountRepository.find({
      where: { userId },
      order: { accountType: 'ASC' }, // demo 在前，real 在后
    });
  }

  /**
   * 获取用户账户信息
   * 如果不存在则自动创建
   */
  async getOrCreateAccount(userId: number, accountType: AccountType = AccountType.DEMO): Promise<UserAccountEntity> {
    let account = await this.accountRepository.findOne({
      where: { userId, accountType },
    });

    if (!account) {
      // 自动创建账户（懒建兜底，与注册赠金 seedDemoAccount 同口径）
      // 模拟账户初始余额 50,000 USD（注册模拟赠金，仅限模拟交易）
      // 真实账户初始余额为 0
      const initialBalance = accountType === AccountType.DEMO ? DEMO_INITIAL_BALANCE : 0;

      account = this.accountRepository.create({
        userId,
        accountType,
        balance: initialBalance,
        frozenBalance: 0,
        totalDeposit: initialBalance, // 记录为初始充值（仅模拟账户）
        totalWithdrawal: 0,
        totalProfit: 0,
        totalLoss: 0,
        currency: 'USD',
      });
      await this.accountRepository.save(account);
    }

    return account;
  }

  /**
   * 注册模拟赠金：为新用户种子模拟账户（demo 初始 50,000 USD，赠金字段保持 0）
   * 幂等：已有 demo 账户直接返回（存量/重复调用不覆盖余额）；
   * 建户与「模拟资金到账」流水同一事务落库。
   * 流水口径：fund_flows 已承载 demo 结算流水（trade_win/trade_loss），
   * 到账同表补一条 type=deposit 入账流水，relatedNo 沿用业务单号新规则（DP+yyyymmdd+8 位随机）
   */
  async seedDemoAccount(userId: number): Promise<void> {
    const exists = await this.accountRepository.findOne({
      where: { userId, accountType: AccountType.DEMO },
    });
    if (exists) {
      return;
    }

    await this.dataSource.transaction(async (manager) => {
      // 事务内复查并加行锁，防并发重复建户（user_id+account_type 唯一索引兜底）
      const account = await manager.findOne(UserAccountEntity, {
        where: { userId, accountType: AccountType.DEMO },
        lock: { mode: 'pessimistic_write' },
      });
      if (account) {
        return;
      }

      await manager.save(
        manager.create(UserAccountEntity, {
          userId,
          accountType: AccountType.DEMO,
          balance: DEMO_INITIAL_BALANCE,
          frozenBalance: 0,
          totalDeposit: DEMO_INITIAL_BALANCE, // 与既有 demo 建户口径一致：初始资金记为初始充值（仅模拟账户）
          totalWithdrawal: 0,
          totalProfit: 0,
          totalLoss: 0,
          currency: 'USD',
        }),
      );

      const relatedNo = await generateUniqueBusinessNo('DP', async (no) => {
        const dup = await manager.findOne(FundFlowEntity, { where: { relatedNo: no } });
        return Boolean(dup);
      });
      const flowNo = `FF${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
      await manager.save(
        manager.create(FundFlowEntity, {
          flowNo,
          userId,
          accountType: AccountType.DEMO,
          flowType: FundFlowType.DEPOSIT,
          direction: FundFlowDirection.IN,
          amount: DEMO_INITIAL_BALANCE,
          currency: 'USD',
          balanceAfter: DEMO_INITIAL_BALANCE,
          relatedNo,
          status: 'success',
          remark: '注册模拟资金到账',
        }),
      );
    });
  }

  /**
   * 模拟资金重置：持仓页模拟资产卡「重置」入口（demo 可用余额 < 500 USD 时展示）
   * 将 demo 可用余额补充至 50,000 USD；冻结余额保持不变（在途订单正常结算），
   * 即 balance = 50,000 + frozenBalance。可用余额已 ≥ 50,000 时幂等空操作。
   * 变动与「模拟资金重置到账」流水同一事务落库（admin 资金明细可查）
   */
  async resetDemoAccount(userId: number): Promise<{
    balance: number;
    frozenBalance: number;
    availableBalance: number;
  }> {
    await this.dataSource.transaction(async (manager) => {
      // 事务内加行锁，防并发重复补充
      const account = await manager.findOne(UserAccountEntity, {
        where: { userId, accountType: AccountType.DEMO },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) {
        throw new BadRequestException('模拟账户不存在');
      }
      const frozen = Number(account.frozenBalance) || 0;
      const available = Number(account.balance) - frozen;
      // 可用余额已达标：幂等返回，不重复发放
      if (available >= DEMO_INITIAL_BALANCE) {
        return;
      }
      const newBalance = DEMO_INITIAL_BALANCE + frozen;
      const credited = newBalance - Number(account.balance);
      account.balance = newBalance;
      await manager.save(account);

      const relatedNo = await generateUniqueBusinessNo('DP', async (no) => {
        const dup = await manager.findOne(FundFlowEntity, { where: { relatedNo: no } });
        return Boolean(dup);
      });
      const flowNo = `FF${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
      await manager.save(
        manager.create(FundFlowEntity, {
          flowNo,
          userId,
          accountType: AccountType.DEMO,
          flowType: FundFlowType.DEPOSIT,
          direction: FundFlowDirection.IN,
          amount: credited,
          currency: 'USD',
          balanceAfter: newBalance,
          relatedNo,
          status: 'success',
          remark: '模拟资金重置到账',
        }),
      );
    });
    return this.getBalance(userId, AccountType.DEMO);
  }

  /**
   * 获取账户余额
   */
  async getBalance(userId: number, accountType: AccountType = AccountType.DEMO): Promise<{
    balance: number;
    frozenBalance: number;
    availableBalance: number;
    totalProfit: number;
    totalLoss: number;
    netProfit: number;
  }> {
    const account = await this.getOrCreateAccount(userId, accountType);

    return {
      balance: Number(account.balance),
      frozenBalance: Number(account.frozenBalance),
      availableBalance: account.getAvailableBalance(),
      totalProfit: Number(account.totalProfit),
      totalLoss: Number(account.totalLoss),
      netProfit: account.getNetProfit(),
    };
  }

  /**
   * 用户侧资产详情（GET /account/asset-detail 契约）
   * 账户为 USD 单币种：金额均为 USD 基准原值，其他币种仅由客户端按汇率换算展示
   */
  async getAssetDetail(
    userId: number,
    accountType: AccountType = AccountType.REAL,
  ): Promise<{
    accountType: string;
    currency: string;
    balance: number;
    frozenBalance: number;
    availableBalance: number;
    totalProfitLoss: number;
    unlockedBonus: number;
    frozenBonus: number;
    deductedBonus: number;
    pendingBonus: number;
    bonusLimit: number;
    totalDeposit: number;
    totalWithdrawal: number;
    totalProfit: number;
    totalLoss: number;
  }> {
    const account = await this.getOrCreateAccount(userId, accountType);
    const availableBalance = account.getAvailableBalance();
    const totalDeposit = Number(account.totalDeposit);
    return {
      accountType: account.accountType === AccountType.REAL ? 'real' : 'demo',
      currency: account.currency,
      balance: Number(account.balance),
      frozenBalance: Number(account.frozenBalance),
      availableBalance,
      totalProfitLoss: account.getNetProfit(),
      unlockedBonus: Number(account.bonusUnlocked),
      frozenBonus: Number(account.bonusFrozen),
      deductedBonus: Number(account.bonusDeducted),
      pendingBonus: Number(account.bonusPending),
      // 赠金上限抵押口径为可取金额（真实资金，不含赠金），避免"赠金解锁赠金"复利
      bonusLimit: Math.max(0, account.getWithdrawableBalance()) * BONUS_CAP_MULTIPLIER,
      totalDeposit,
      totalWithdrawal: Number(account.totalWithdrawal),
      totalProfit: Number(account.totalProfit),
      totalLoss: Number(account.totalLoss),
    };
  }

  /**
   * 记录资金流水（fund_flows）
   * 在资产变动完成后调用，记录变动金额与变动后余额；传入 manager 时与业务同事务
   */
  async recordFlow(params: {
    userId: number;
    accountType: AccountType;
    flowType: FundFlowType;
    direction: FundFlowDirection;
    amount: number;
    relatedNo?: string | null;
    status?: string;
    remark?: string | null;
    /** 操作原因标识（人工调账/入金补录）：APP 按语言翻译展示 */
    reasonKey?: string | null;
    manager?: EntityManager;
  }): Promise<void> {
    const em = params.manager ?? this.dataSource.manager;
    const repo = em.getRepository(FundFlowEntity);

    const account = await em.findOne(
      UserAccountEntity,
      { where: { userId: params.userId, accountType: params.accountType } },
    );

    const flowNo = `FF${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
    await repo.save(
      repo.create({
        flowNo,
        userId: params.userId,
        accountType: params.accountType,
        flowType: params.flowType,
        direction: params.direction,
        amount: Number(params.amount) || 0,
        currency: account?.currency || 'USD',
        balanceAfter: account ? Number(account.balance) : 0,
        relatedNo: params.relatedNo || null,
        status: params.status || 'success',
        remark: params.remark || null,
        reasonKey: params.reasonKey || null,
      }),
    );
  }

  /**
   * 用户侧资金流水查询：按流水类型过滤（资金记录页展示人工调账/入金补录等后台操作产生的流水）
   */
  async listFlowsByTypes(
    userId: number,
    accountType: AccountType,
    types: FundFlowType[],
    limit = 50,
  ): Promise<FundFlowEntity[]> {
    return this.dataSource
      .getRepository(FundFlowEntity)
      .createQueryBuilder('flow')
      .where('flow.user_id = :userId', { userId })
      .andWhere('flow.account_type = :accountType', { accountType })
      .andWhere('flow.flow_type IN (:...types)', { types })
      .orderBy('flow.createdAt', 'DESC')
      .take(Math.min(Math.max(limit, 1), 200))
      .getMany();
  }

  /**
   * 按关联单号更新流水状态（如出金申请冻结 → 打款成功/驳回退回，避免重复记流水）
   */
  async updateFlowStatus(relatedNo: string, status: string, remark?: string, amount?: number): Promise<void> {
    const repo = this.dataSource.getRepository(FundFlowEntity);
    const update: any = { status };
    if (remark !== undefined) update.remark = remark;
    if (amount !== undefined) update.amount = amount;
    await repo.update({ relatedNo }, update);
  }

  /**
   * 冻结资金（开仓时）
   */
  async freezeBalance(userId: number, amount: number, accountType: AccountType = AccountType.DEMO): Promise<void> {
    const account = await this.getOrCreateAccount(userId, accountType);

    // 冻结的是真实资金（frozen_balance），校验按可取金额口径（不含赠金）
    if (account.getWithdrawableBalance() < amount) {
      throw new BadRequestException('账户余额不足');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.increment(
        UserAccountEntity,
        { userId, accountType },
        'frozenBalance',
        amount,
      );
    });
  }

  /**
   * 下单冻结（固定比例拆分出资）
   * 拆分规则（依据：赠金上限 = 可取金额 × 4，故真实可取金额占比 ≥ 20%）：
   * - 赠金出资 ≤ 本金的 80%，真实出资 ≥ 本金的 20%：bonusPortion = min(本金 × 80%, 赠金可用)
   * - 赠金可用不足时，缺口由真实资金补足：realPortion = 本金 - bonusPortion
   * - realPortion > 真实可用 → 抛「账户余额不足」（赠金不足已由 min 自动落到真实侧）
   * - 赠金可用 ≤ 0 → 全真实（real_cash）；真实出资为 0 → 全赠金（bonus）；两者都有 → mixed
   * - allowBonus=false（品种 extra_config.allowBonus=false 禁止赠金出资）→ 全真实出资，
   *   真实可用不足时直接抛「账户余额不足」，绝不占用赠金
   * - 金额统一按「分」整数运算，模拟账户赠金恒 0，行为与旧 freezeBalance 一致（全真实口径）
   */
  async freezeForOrder(
    userId: number,
    amount: number,
    accountType: AccountType = AccountType.DEMO,
    allowBonus: boolean = true,
  ): Promise<OrderFundSplit> {
    const investment = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(investment) || investment <= 0) {
      throw new BadRequestException('冻结金额必须大于0');
    }

    // 确保账户存在（模拟账户按注册赠金口径初始化 50000）
    await this.getOrCreateAccount(userId, accountType);

    return await this.dataSource.transaction(async (manager) => {
      // 事务内重读账户并加行锁，确保按最新可用余额拆分出资
      const account = await manager.findOne(UserAccountEntity, {
        where: { userId, accountType },
        lock: { mode: 'pessimistic_write' },
      });

      if (!account) {
        throw new NotFoundException('账户不存在');
      }

      // 以「分」为单位的整数运算，避免浮点精度漂移
      const realAvailCents = Math.round(
        (Number(account.balance) - Number(account.frozenBalance)) * 100,
      );
      const bonusAvailCents = Math.round(
        (Number(account.bonusUnlocked) - Number(account.bonusFrozen)) * 100,
      );
      const investCents = Math.round(investment * 100);

      // 固定比例：赠金最多出本金 80%，赠金可用不足时缺口由真实资金补足；
      // allowBonus=false 时该品种禁止赠金出资（全真实）
      const bonusPortionCents =
        allowBonus && accountType === AccountType.REAL
          ? Math.max(0, Math.min(Math.round(investCents * 0.8), bonusAvailCents))
          : 0;
      const realPortionCents = investCents - bonusPortionCents;

      if (realPortionCents > realAvailCents) {
        throw new BadRequestException('账户余额不足');
      }

      const realCashPortion = realPortionCents / 100;
      const bonusPortion = bonusPortionCents / 100;

      let fundSource: FundSource;
      if (bonusPortionCents <= 0) {
        fundSource = FundSource.REAL_CASH;
      } else if (realPortionCents <= 0) {
        fundSource = FundSource.BONUS;
      } else {
        fundSource = FundSource.MIXED;
      }

      account.frozenBalance = Number(account.frozenBalance) + realCashPortion;
      account.bonusFrozen = Number(account.bonusFrozen) + bonusPortion;
      await manager.save(account);

      return { fundSource, realCashPortion, bonusPortion };
    });
  }

  /**
   * 解冻资金（取消订单时）
   */
  async unfreezeBalance(userId: number, amount: number, accountType: AccountType = AccountType.DEMO): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.decrement(
        UserAccountEntity,
        { userId, accountType },
        'frozenBalance',
        amount,
      );
    });
  }

  /**
   * 按订单出资拆分解冻（条件单撤单/过期/触发失败）：
   * 真实出资部分退回 frozenBalance、赠金出资部分退回 bonusFrozen（不动余额与 bonusUnlocked），
   * 下限保护避免并发重复解冻把账面扣成负数。
   */
  async unfreezeForOrder(
    userId: number,
    realPortion: number,
    bonusPortion: number,
    accountType: AccountType = AccountType.DEMO,
  ): Promise<void> {
    const real = Math.max(0, Number(realPortion) || 0);
    const bonus = Math.max(0, Number(bonusPortion) || 0);
    if (real <= 0 && bonus <= 0) return;

    await this.dataSource.transaction(async (manager) => {
      const account = await manager.findOne(UserAccountEntity, {
        where: { userId, accountType },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) {
        throw new NotFoundException('账户不存在');
      }
      account.frozenBalance = Math.max(0, Number(account.frozenBalance) - real);
      account.bonusFrozen = Math.max(0, Number(account.bonusFrozen) - bonus);
      await manager.save(account);
    });
  }

  /**
   * 结算盈利（平仓盈利时）
   * @param userId 用户ID
   * @param realPortion 真实余额出资本金（解冻）
   * @param profit 盈利金额
   * @param accountType 账户类型
   * @param bonusPortion 赠金出资本金（解冻赠金；盈利时赠金不解冻扣减，bonusUnlocked 不变）
   */
  async settleProfitOrder(
    userId: number,
    realPortion: number,
    profit: number,
    accountType: AccountType = AccountType.DEMO,
    bonusPortion: number = 0,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const account = await manager.findOne(UserAccountEntity, {
        where: { userId, accountType },
      });

      if (!account) {
        throw new NotFoundException('账户不存在');
      }

      // 解冻真实本金
      account.frozenBalance = Number(account.frozenBalance) - realPortion;
      // 解冻赠金本金（不影响 bonusUnlocked；下限保护不扣成负数）
      account.bonusFrozen = Number(account.bonusFrozen) - Math.min(bonusPortion, Math.max(0, Number(account.bonusFrozen)));
      // 增加余额（本金已在账户中，只需加上利润）
      account.balance = Number(account.balance) + profit;
      // 累计盈利
      account.totalProfit = Number(account.totalProfit) + profit;

      await manager.save(account);
    });
  }

  /**
   * 结算亏损（平仓亏损时）
   * @param userId 用户ID
   * @param realPortion 真实余额出资本金（解冻并扣减余额）
   * @param accountType 账户类型
   * @param bonusPortion 赠金出资本金（解冻并从 bonusUnlocked 扣减，累计 bonusDeducted，写赠金台账）
   * @param orderId 订单ID（赠金台账关联留痕）
   */
  async settleLossOrder(
    userId: number,
    realPortion: number,
    accountType: AccountType = AccountType.DEMO,
    bonusPortion: number = 0,
    orderId: number = 0,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const account = await manager.findOne(UserAccountEntity, {
        where: { userId, accountType },
      });

      if (!account) {
        throw new NotFoundException('账户不存在');
      }

      // 解冻本金
      account.frozenBalance = Number(account.frozenBalance) - realPortion;
      // 扣除余额（真实亏损部分）
      account.balance = Number(account.balance) - realPortion;
      // 累计亏损（仅真实出资部分）
      account.totalLoss = Number(account.totalLoss) + realPortion;

      // 赠金出资部分：解冻赠金并按比例扣减（bonusUnlocked 扣减、bonusDeducted 累计）
      if (bonusPortion > 0) {
        // 下限保护：解冻与扣减均不得把账面扣成负数，按实际可操作额度执行（并发重复结算时多出的部分自动落空）
        const frozenRelease = Math.min(bonusPortion, Math.max(0, Number(account.bonusFrozen)));
        const unlockedDeduct = Math.min(bonusPortion, Math.max(0, Number(account.bonusUnlocked)));
        account.bonusFrozen = Number(account.bonusFrozen) - frozenRelease;
        account.bonusUnlocked = Number(account.bonusUnlocked) - unlockedDeduct;
        account.bonusDeducted = Number(account.bonusDeducted) + unlockedDeduct;

        // 赠金台账留痕：APP 赠金明细从 bonus flow 读取，扣减必须写这里（不写 fund_flows）
        if (unlockedDeduct > 0) {
          await manager.save(
            manager.create(BonusFlowRecordEntity, {
              userId,
              accountType,
              entryType: BonusEntryType.DEDUCT,
              source: BonusSource.TRADE_DEDUCT,
              amount: unlockedDeduct,
              balanceAfter: Number(account.bonusUnlocked),
              claimState: null,
              claimDeadline: null,
              refType: 'order',
              refId: orderId,
              operatorId: null,
              remark: '订单亏损按比例扣减赠金',
            }),
          );
        }
      }

      await manager.save(account);
    });
  }

  /**
   * 结算持平（平仓持平时）
   * @param userId 用户ID
   * @param realPortion 真实余额出资本金（解冻返还）
   * @param accountType 账户类型
   * @param bonusPortion 赠金出资本金（解冻；余额与 bonusUnlocked 均不变）
   */
  async settleDrawOrder(
    userId: number,
    realPortion: number,
    accountType: AccountType = AccountType.DEMO,
    bonusPortion: number = 0,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const account = await manager.findOne(UserAccountEntity, {
        where: { userId, accountType },
      });

      if (!account) {
        throw new NotFoundException('账户不存在');
      }

      // 解冻真实本金（余额不变，只是解冻）
      account.frozenBalance = Number(account.frozenBalance) - realPortion;
      // 解冻赠金本金（余额与 bonusUnlocked 均不变；下限保护不扣成负数）
      account.bonusFrozen = Number(account.bonusFrozen) - Math.min(bonusPortion, Math.max(0, Number(account.bonusFrozen)));

      await manager.save(account);
    });
  }

  /**
   * 充值
   */
  async deposit(userId: number, amount: number, accountType: AccountType = AccountType.DEMO): Promise<void> {
    if (amount <= 0) {
      throw new BadRequestException('充值金额必须大于0');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.increment(UserAccountEntity, { userId, accountType }, 'balance', amount);
      await manager.increment(
        UserAccountEntity,
        { userId, accountType },
        'totalDeposit',
        amount,
      );
    });
  }

  /**
   * 提现
   */
  async withdraw(userId: number, amount: number, accountType: AccountType = AccountType.DEMO): Promise<void> {
    if (amount <= 0) {
      throw new BadRequestException('提现金额必须大于0');
    }

    const account = await this.getOrCreateAccount(userId, accountType);

    // 提现扣减的是真实余额，校验按可取金额口径（赠金不可提现）
    if (account.getWithdrawableBalance() < amount) {
      throw new BadRequestException('可用余额不足');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.decrement(UserAccountEntity, { userId, accountType }, 'balance', amount);
      await manager.increment(
        UserAccountEntity,
        { userId, accountType },
        'totalWithdrawal',
        amount,
      );
    });
  }
}
