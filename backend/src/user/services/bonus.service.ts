import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import {
  UserAccountEntity,
  AccountType,
} from '../entities/user-account.entity';
import {
  BonusFlowRecordEntity,
  BonusEntryType,
  BonusSource,
  BonusClaimState,
} from '../entities/bonus-flow-record.entity';
import { AccountService } from './account.service';
import {
  FundFlowType,
  FundFlowDirection,
} from '../entities/fund-flow.entity';

/**
 * 赠金解锁规则（20% 真实可取金额占比）：
 * 赠金上限 = 可取金额（balance − frozen_balance）× 4：1 USD 可取金额最多抵押解锁 4 USD 赠金（真实可取金额占比 ≥ 20%）。
 * 超出上限的赠金停留在「待解锁」（bonus_pending），可取金额增加后自动解锁。
 *
 * 可解锁增量 = min(bonus_pending, max(0, 可取金额 × 4 − (bonus_unlocked + bonus_frozen)))
 *
 * 并发安全：所有资金/赠金字段变更统一走事务 + 账户行 pessimistic_write 行锁（与 freezeForOrder 同一口径），
 * 台账与余额同事务写入，杜绝并发 last-write-wins 丢更新。
 */
const BONUS_CAP_MULTIPLIER = 4;

export interface GrantBonusParams {
  userId: number;
  amount: number;
  /** 赠金来源 */
  source?: BonusSource;
  /** 入账方式：direct=直接入账（bonus_unlocked），pending=进入待解锁（直接入账待解锁，无需领取，达标自动解锁） */
  entryMode?: 'direct' | 'pending';
  operatorId?: number | null;
  remark?: string;
  /** 操作原因标识（人工发放/扣减），APP 按语言翻译展示；活动/系统发放可不传 */
  reasonKey?: string;
  refType?: string;
  refId?: number;
  /**
   * 绕过 20% 上限校验（仅活动发放使用）：新手启航/打卡挑战/交易进阶挑战等活动奖励属营销预算
   * （单用户 500 USD 上限），不受「可取金额 × 4」上限校验，新用户无入金也可领取；
   * 但发放统一进「待解锁」（bonus_pending），可取金额达标后自动解锁，不直接占用已解锁额度。
   * 注：邀请奖励已改为现金直发（creditRealBalance），不再走本赠金通道。
   */
  bypassCap?: boolean;
}

export interface DeductBonusParams {
  userId: number;
  amount: number;
  source?: BonusSource;
  operatorId?: number | null;
  remark?: string;
  /** 操作原因标识（人工扣减），APP 按语言翻译展示 */
  reasonKey?: string;
  refType?: string;
  refId?: number;
}

/** 台账契约：decimal 字段（amount/balanceAfter）统一转为数值返回 */
function toContractRecord(record: BonusFlowRecordEntity) {
  return {
    id: record.id,
    userId: record.userId,
    accountType: record.accountType,
    entryType: record.entryType,
    source: record.source,
    amount: Number(record.amount),
    balanceAfter: Number(record.balanceAfter),
    claimState: record.claimState,
    claimDeadline: record.claimDeadline,
    refType: record.refType,
    refId: record.refId,
    operatorId: record.operatorId,
    remark: record.remark,
    reasonKey: record.reasonKey,
    createTime: record.createTime,
  };
}

@Injectable()
export class BonusService {
  /** 进程内按 userId 串行化资金变更：同一用户的多账户事务互斥，杜绝并发事务间锁升级死锁 */
  private readonly userMutexes = new Map<number, Promise<void>>();

  constructor(
    @InjectRepository(UserAccountEntity)
    private readonly accountRepository: Repository<UserAccountEntity>,
    @InjectRepository(BonusFlowRecordEntity)
    private readonly flowRepository: Repository<BonusFlowRecordEntity>,
    private readonly accountService: AccountService,
    private readonly dataSource: DataSource,
  ) {}

  /** 用户级互斥执行（非重入：内部叠加逻辑请直接调用 *InTx 辅助方法） */
  private async runExclusive<T>(userId: number, fn: () => Promise<T>): Promise<T> {
    const prev = this.userMutexes.get(userId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const chained = prev.then(() => gate);
    this.userMutexes.set(userId, chained);
    await prev.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
      void chained.then(() => {
        if (this.userMutexes.get(userId) === chained) {
          this.userMutexes.delete(userId);
        }
      });
    }
  }

  /** 事务外幂等预建真实账户（INSERT IGNORE 撞唯一索引静默跳过，autocommit 下不会跨语句持锁） */
  private async precreateRealAccount(userId: number): Promise<void> {
    await this.accountRepository.query(
      `INSERT IGNORE INTO user_accounts (user_id, account_type, balance, frozen_balance, currency) VALUES (?, 'real', 0, 0, 'USD')`,
      [userId],
    );
  }

  /** 计算赠金上限：可取金额（balance − frozenBalance）× 4（1 USD 可取金额最多抵押解锁 4 USD 赠金） */
  calcBonusLimit(availableBalance: number): number {
    return Math.max(0, Number(availableBalance)) * BONUS_CAP_MULTIPLIER;
  }

  /**
   * 事务内获取（或创建）真实账户并加 pessimistic_write 行锁。
   * 并发首次创建撞 (userId, accountType) 唯一索引时重读持锁（MySQL 行级冲突不中止事务）。
   */
  private async ensureRealAccountInTx(
    manager: EntityManager,
    userId: number,
  ): Promise<UserAccountEntity> {
    // 前置 precreateRealAccount 已保证存在；此处仅加行锁读取
    const account = await manager.findOne(UserAccountEntity, {
      where: { userId, accountType: AccountType.REAL },
      lock: { mode: 'pessimistic_write' },
    });
    if (!account) {
      throw new NotFoundException('账户不存在');
    }
    return account;
  }

  /**
   * 统一资金变更入口：独立事务内锁定真实账户行后执行 mutate（台账经同一 manager 写入，保证原子性）。
   * createIfMissing=false 时账户不存在返回 null（如 tryUnlockBonus 的幂等语义）。
   */
  private async withRealAccountLock<T>(
    userId: number,
    mutate: (account: UserAccountEntity, manager: EntityManager) => Promise<T>,
    options?: { createIfMissing?: boolean },
  ): Promise<T | null> {
    return await this.dataSource.transaction(async (manager) => {
      if (options?.createIfMissing === false) {
        const account = await manager.findOne(UserAccountEntity, {
          where: { userId, accountType: AccountType.REAL },
          lock: { mode: 'pessimistic_write' },
        });
        if (!account) {
          return null;
        }
        return await mutate(account, manager);
      }
      const account = await this.ensureRealAccountInTx(manager, userId);
      return await mutate(account, manager);
    });
  }

  /**
   * 赠金抵押状态双向同步（必须在持有账户行锁的事务内调用，可逆）：
   * 上限 = 可取金额（balance − frozenBalance）× 4，已解锁 + 冻结赠金占用抵押额度。
   * 降级：可取金额下降（出金打款/交易亏损/开仓冻结/负数调账）导致超出上限时，
   *       超额部分从已解锁赠金退回待解锁（bonus_unlocked → bonus_pending），可取金额回升后自动补升
   * 升级：可解锁增量 = min(bonus_pending, max(0, 上限 − (bonus_unlocked + bonus_frozen)))
   *
   * 触发时机（可取金额或赠金状态变化处）：
   * 1. 入金审核通过/入金到账后（可取金额增加 → 升级）
   * 2. 出金打款/驳回、开仓冻结、交易结算、管理后台人工调账/赠金发放/扣减后（双向）
   * 3. 「进入待解锁」的赠金在用户领取入账后（升级）
   */
  private async syncBonusCapInTx(
    account: UserAccountEntity,
    manager: EntityManager,
    options?: { source?: BonusSource; remark?: string; demoteRemark?: string },
  ): Promise<number> {
    const userId = account.userId;
    let pending = Number(account.bonusPending);
    let unlocked = Number(account.bonusUnlocked);
    const frozen = Number(account.bonusFrozen);
    // 抵押口径：赠金需可取金额按 1:4 抵押，冻结中的赠金同样占用抵押额度
    const available = Number(account.balance) - Number(account.frozenBalance);
    const cap = this.calcBonusLimit(available);

    // 降级（可逆）：已解锁 + 冻结赠金超出上限的部分退回待解锁（仅降已解锁部分，冻结中的赠金等订单结算后再处理）
    const excess = unlocked + frozen - cap;
    if (excess > 0 && unlocked > 0) {
      const demoted = Math.min(unlocked, excess);
      account.bonusUnlocked = unlocked - demoted;
      account.bonusPending = pending + demoted;
      pending += demoted;
      unlocked -= demoted;
      await manager.save(account);
      // 台账留痕：降级不改变「已入账」求和口径（claimState 为 NULL），仅作为审计记录
      await manager.save(
        BonusFlowRecordEntity,
        manager.create(BonusFlowRecordEntity, {
          userId,
          accountType: AccountType.REAL,
          entryType: BonusEntryType.GRANT,
          source: options?.source || BonusSource.MANUAL,
          amount: -demoted,
          balanceAfter: Number(account.bonusUnlocked),
          claimState: null,
          claimDeadline: null,
          refType: 'admin',
          refId: 0,
          operatorId: null,
          remark: options?.demoteRemark || '可取金额下降，赠金退回待解锁（可取金额回升后自动解锁）',
        }),
      );
    }

    // 升级（原有解锁逻辑）
    const headroom = Math.max(0, cap - unlocked - frozen);
    const increment = Math.min(pending, headroom);
    if (increment <= 0) {
      return 0;
    }

    account.bonusPending = pending - increment;
    account.bonusUnlocked = unlocked + increment;
    await manager.save(account);

    // 台账留痕：解锁不改变「已入账」求和口径（claimState 为 NULL），仅作为审计记录
    await manager.save(
      BonusFlowRecordEntity,
      manager.create(BonusFlowRecordEntity, {
        userId,
        accountType: AccountType.REAL,
        entryType: BonusEntryType.GRANT,
        source: options?.source || BonusSource.MANUAL,
        amount: increment,
        balanceAfter: Number(account.bonusUnlocked),
        claimState: null,
        claimDeadline: null,
        refType: 'admin',
        refId: 0,
        operatorId: null,
        remark: options?.remark || '可取金额达标自动解锁',
      }),
    );

    return increment;
  }

  /**
   * 赠金发放
   * - 直接入账：进入 bonus_unlocked，写已入账台账
   * - 进入待解锁：创建待领取台账，用户领取后进入 bonus_pending，再按解锁规则自动解锁
   */
  async grantBonus(params: GrantBonusParams): Promise<BonusFlowRecordEntity> {
    const amount = Number(params.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('赠金金额必须大于 0');
    }

    const entryMode = params.entryMode || 'direct';
    const record = await this.runExclusive(params.userId, async () => {
      await this.precreateRealAccount(params.userId);
      return await this.withRealAccountLock(
        params.userId,
        async (account, manager): Promise<BonusFlowRecordEntity> => {
        if (entryMode === 'direct') {
          if (params.bypassCap) {
            // 活动类直发（新手任务/打卡挑战等）：属营销预算，不受「可取金额 × 4」上限校验，
            // 但统一先进「待解锁」（bonus_pending），可取金额达标后由解锁逻辑自动补升，
            // 保证任何时刻 已解锁+冻结赠金 ≤ 可取金额 × 4 的抵押不变式
            account.bonusPending = Number(account.bonusPending) + amount;
            await manager.save(account);
            const rec = await manager.save(
              BonusFlowRecordEntity,
              manager.create(BonusFlowRecordEntity, {
                userId: params.userId,
                accountType: AccountType.REAL,
                entryType: BonusEntryType.GRANT,
                source: params.source || BonusSource.MANUAL,
                amount,
                balanceAfter: Number(account.bonusPending),
                claimState: null,
                claimDeadline: null,
                refType: params.refType || 'admin',
                refId: params.refId ?? 0,
                operatorId: params.operatorId ?? null,
                remark: `${params.remark || '活动奖励'}（进入待解锁，可取金额达标后自动解锁）`,
              }),
            );
            // 可取金额已达标时立即补升（同事务原子完成）
            await this.syncBonusCapInTx(account, manager, {
              source: params.source,
              remark: '可取金额达标自动解锁',
            });
            return rec;
          }

          // 上限校验：已解锁赠金（含冻结占用）不得超过 可取金额 × 4（1:4 抵押，真实可取金额占比 ≥ 20%），
          // 超出部分应选择「进入待解锁」，可取金额达标后自动解锁。
          const headroom =
            this.calcBonusLimit(Number(account.balance) - Number(account.frozenBalance)) -
            Number(account.bonusUnlocked) -
            Number(account.bonusFrozen);
          if (amount > headroom) {
            throw new BadRequestException(
              `超出可直发赠金额度 ${Math.max(0, headroom)}（上限=当前可取金额×4），请改选「进入待解锁」或先补充可取金额`,
            );
          }

          account.bonusUnlocked = Number(account.bonusUnlocked) + amount;
          await manager.save(account);
          return await manager.save(
            BonusFlowRecordEntity,
            manager.create(BonusFlowRecordEntity, {
              userId: params.userId,
              accountType: AccountType.REAL,
              entryType: BonusEntryType.GRANT,
              source: params.source || BonusSource.MANUAL,
              amount,
              balanceAfter: Number(account.bonusUnlocked),
              claimState: BonusClaimState.CREDITED,
              claimDeadline: null,
              refType: params.refType || 'admin',
              refId: params.refId ?? 0,
              operatorId: params.operatorId ?? null,
              remark: params.remark || null,
            }),
          );
        }

        // 进入待解锁（人工发放统一口径）：赠金直接进入 bonus_pending（待解锁），
        // 无需用户领取（APP 无人工发放领取入口），可取金额达标后由解锁逻辑自动解锁。
        // 台账记为已入账（CREDITED）口径入 bonus_pending，用户端/后台赠金明细均可见
        account.bonusPending = Number(account.bonusPending) + amount;
        await manager.save(account);
        const rec = await manager.save(
          BonusFlowRecordEntity,
          manager.create(BonusFlowRecordEntity, {
            userId: params.userId,
            accountType: AccountType.REAL,
            entryType: BonusEntryType.GRANT,
            source: params.source || BonusSource.MANUAL,
            amount,
            balanceAfter: Number(account.bonusPending),
            claimState: BonusClaimState.CREDITED,
            claimDeadline: null,
            refType: params.refType || 'admin',
            refId: params.refId ?? 0,
            operatorId: params.operatorId ?? null,
            reasonKey: params.reasonKey ?? null,
            remark: `${params.remark || '人工发放'}（进入待解锁，可取金额达标后自动解锁）`,
          }),
        );
        // 可取金额已达标时立即补升（同事务原子完成）
        await this.syncBonusCapInTx(account, manager, {
          source: params.source,
          remark: '可取金额达标自动解锁',
        });
        return rec;
          },
        );
      });
    return record as BonusFlowRecordEntity;
  }

  /**
   * 赠金扣减：只从 bonus_unlocked 扣，不足则顺延扣 bonus_frozen 对应部分
   */
  async deductBonus(params: DeductBonusParams): Promise<BonusFlowRecordEntity> {
    const amount = Number(params.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('扣减金额必须大于 0');
    }

    const record = await this.runExclusive(params.userId, async () => {
      await this.precreateRealAccount(params.userId);
      return await this.withRealAccountLock(
        params.userId,
        async (account, manager): Promise<BonusFlowRecordEntity> => {
        const fromUnlocked = Math.min(Number(account.bonusUnlocked), amount);
        const fromFrozen = amount - fromUnlocked;
        if (fromFrozen > Number(account.bonusFrozen)) {
          throw new BadRequestException('可扣赠金不足（已解锁+冻结赠金小于扣减金额）');
        }

        account.bonusUnlocked = Number(account.bonusUnlocked) - fromUnlocked;
        account.bonusFrozen = Number(account.bonusFrozen) - fromFrozen;
        account.bonusDeducted = Number(account.bonusDeducted) + amount;
        await manager.save(account);

        return await manager.save(
          BonusFlowRecordEntity,
          manager.create(BonusFlowRecordEntity, {
            userId: params.userId,
            accountType: AccountType.REAL,
            entryType: BonusEntryType.DEDUCT,
            source: params.source || BonusSource.MANUAL_DEDUCT,
            amount,
            balanceAfter: Number(account.bonusUnlocked),
            claimState: null,
            claimDeadline: null,
            refType: params.refType || 'admin',
            refId: params.refId ?? 0,
            operatorId: params.operatorId ?? null,
            reasonKey: params.reasonKey ?? null,
            remark: params.remark || null,
          }),
        );
          },
        );
      });
    return record as BonusFlowRecordEntity;
  }

  /**
   * 现金类奖励直发真实余额（邀请奖励口径）：
   * 金额直接计入真实账户 balance（现金，可交易可出金），不入赠金台账（bonus_*）；
   * 可取金额增加后同事务触发「可取金额 × 4」待解锁赠金补升。
   * 与人工调账同口径：不计入累计入金 totalDeposit。
   */
  async creditRealBalance(
    userId: number,
    amount: number,
    options?: { remark?: string },
  ): Promise<{ balance: number; unlockedIncrement: number }> {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new BadRequestException('入账金额必须大于 0');
    }
    const result = await this.runExclusive(userId, async () => {
      await this.precreateRealAccount(userId);
      return await this.withRealAccountLock(
        userId,
        async (account, manager): Promise<{ balance: number; unlockedIncrement: number }> => {
          account.balance = Number(account.balance) + amt;
          await manager.save(account);
          // 可取金额增加，同事务原子补升待解锁赠金
          const unlockedIncrement = await this.syncBonusCapInTx(account, manager, {
            remark: '现金入账触发解锁',
          });
          return { balance: Number(account.balance), unlockedIncrement };
        },
      );
    });
    return result as { balance: number; unlockedIncrement: number };
  }

  /**
   * 赠金抵押状态同步（对外的幂等入口）：独立事务 + 行锁执行双向同步，返回本次解锁增量。
   * 账户不存在时幂等返回 0（不创建空账户）。
   */
  async tryUnlockBonus(
    userId: number,
    options?: { source?: BonusSource; remark?: string; demoteRemark?: string },
  ): Promise<number> {
    const exists = await this.accountRepository.findOne({
      where: { userId, accountType: AccountType.REAL },
      select: ['id'],
    });
    if (!exists) {
      return 0;
    }
    return await this.runExclusive(userId, async () => {
      const result = await this.withRealAccountLock(
        userId,
        (account, manager) => this.syncBonusCapInTx(account, manager, options),
        { createIfMissing: false },
      );
      return result ?? 0;
    });
  }

  /**
   * 用户领取「待领取」赠金：入账进入 bonus_pending，并立即尝试解锁。
   * 台账行与账户行同事务分别加锁（同事务先锁台账再锁账户，顺序固定无死锁），防止并发重复领取。
   */
  async claimRecord(userId: number, recordId: number): Promise<BonusFlowRecordEntity> {
    return await this.runExclusive(userId, async () => {
      await this.precreateRealAccount(userId);
      return await this.dataSource.transaction(async (manager) => {
      const record = await manager.findOne(BonusFlowRecordEntity, {
        where: {
          id: recordId,
          userId,
          entryType: BonusEntryType.GRANT,
          claimState: BonusClaimState.CLAIMABLE,
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (!record) {
        throw new NotFoundException('赠金记录不存在或不可领取');
      }

      // 超期未领取自动失效
      if (record.claimDeadline && record.claimDeadline.getTime() < Date.now()) {
        record.claimState = BonusClaimState.EXPIRED;
        await manager.save(record);
        throw new BadRequestException('该赠金已超过领取期限，自动失效');
      }

      record.claimState = BonusClaimState.CREDITED;
      await manager.save(record);

      const account = await this.ensureRealAccountInTx(manager, userId);
      account.bonusPending = Number(account.bonusPending) + Number(record.amount);
      await manager.save(account);

      await this.syncBonusCapInTx(account, manager, { source: record.source });
        return record;
      });
    });
  }

  /**
   * 赠金台账查询
   * @param creditedOnly true=仅已入账与扣除（用户侧口径）；false=全部状态（管理后台）
   */
  async listRecords(
    userId: number,
    options?: { creditedOnly?: boolean; accountType?: AccountType },
  ): Promise<BonusFlowRecordEntity[]> {
    const accountType = options?.accountType || AccountType.REAL;
    if (options?.creditedOnly) {
      // 用户侧明细：只展示已入账（credited）与扣除（deduct）记录。
      // 活动类直发（新手/挑战/打卡 refType=activity）claimState 为 NULL
      // 但资金已进入待解锁口径，属已入账赠金，需一并展示；
      // refType=invite 为历史邀请奖励赠金（现已改为现金直发，不再产生新记录），保留展示；
      // 解锁/降级留痕（refType=admin，claimState=NULL）不改变已入账求和，仍排除避免重复展示。
      const [credited, directActivity, deducts] = await Promise.all([
        this.flowRepository.find({
          where: {
            userId,
            accountType,
            claimState: BonusClaimState.CREDITED,
            entryType: BonusEntryType.GRANT,
          },
          order: { createTime: 'DESC', id: 'DESC' },
        }),
        this.flowRepository.find({
          where: {
            userId,
            accountType,
            claimState: IsNull(),
            entryType: BonusEntryType.GRANT,
            refType: In(['activity', 'invite']),
          },
          order: { createTime: 'DESC', id: 'DESC' },
        }),
        this.flowRepository.find({
          where: { userId, accountType, entryType: BonusEntryType.DEDUCT },
          order: { createTime: 'DESC', id: 'DESC' },
        }),
      ]);
      return [...credited, ...directActivity, ...deducts].sort((a, b) =>
        a.createTime.getTime() === b.createTime.getTime()
          ? b.id - a.id
          : b.createTime.getTime() - a.createTime.getTime(),
      ).map(toContractRecord);
    }
    return await this.flowRepository.find({
      where: { userId, accountType },
      order: { createTime: 'DESC', id: 'DESC' },
    }).then((records) => records.map(toContractRecord));
  }

  /**
   * 管理后台人工调账（真实余额）：金额正数增加、负数扣减，调账后尝试解锁赠金
   */
  async adjustRealBalance(
    userId: number,
    amount: number,
    operatorId?: number | null,
    remark?: string,
    reasonKey?: string | null,
  ): Promise<UserAccountEntity> {
    if (!Number.isFinite(amount) || amount === 0) {
      throw new BadRequestException('调账金额不能为 0');
    }
    const account = await this.runExclusive(userId, async () => {
      await this.precreateRealAccount(userId);
      return await this.withRealAccountLock(
        userId,
        async (locked, manager): Promise<UserAccountEntity> => {
          if (amount < 0 && Number(locked.balance) + Number(locked.frozenBalance) + amount < 0) {
            throw new BadRequestException('调账后余额不能为负');
          }
          locked.balance = Number(locked.balance) + amount;
          // 正数调账直接增加可取金额，按「可取金额 × 4」抬高赠金上限（无需计入累计入金）
          await manager.save(locked);
          // 人工调账改变可取金额，触发赠金抵押状态双向同步（正数可补升、负数触发降级，同事务原子完成）
          await this.syncBonusCapInTx(locked, manager, { remark: '人工调账触发解锁' });
          return locked;
        },
      );
    });
    // 记录人工调账资金流水（正数补录入金、负数扣减；流水失败不影响调账结果）
    try {
      await this.accountService.recordFlow({
        userId,
        accountType: AccountType.REAL,
        flowType: FundFlowType.ADJUST,
        direction: amount > 0 ? FundFlowDirection.IN : FundFlowDirection.OUT,
        amount: Math.abs(amount),
        relatedNo: null,
        remark: remark || (amount > 0 ? '人工调账补录' : '人工调账扣减'),
        reasonKey: reasonKey || null,
      });
    } catch (flowError) {
      // 流水失败不影响调账结果
    }
    return account as UserAccountEntity;
  }

  /**
   * 入金补录（管理后台）：补录真实入金，同时增加余额与累计入金（totalDeposit），
   * 写入金流水留痕，并按「可取金额 × 4」规则触发待解锁赠金自动解锁
   */
  async backfillDeposit(
    userId: number,
    amount: number,
    operatorId?: number | null,
    remark?: string,
    reasonKey?: string | null,
  ): Promise<UserAccountEntity> {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('补录金额必须大于 0');
    }
    const account = await this.runExclusive(userId, async () => {
      await this.precreateRealAccount(userId);
      return await this.withRealAccountLock(
        userId,
        async (locked, manager): Promise<UserAccountEntity> => {
          locked.balance = Number(locked.balance) + amount;
          locked.totalDeposit = Number(locked.totalDeposit) + amount;
          await manager.save(locked);
          // 可取金额增加触发待解锁赠金补升（同事务原子完成）
          await this.syncBonusCapInTx(locked, manager, { remark: '入金补录触发解锁' });
          return locked;
        },
      );
    });
    // 记录入金补录资金流水（deposit_makeup：人工补账，与用户自主入金 deposit 区分，APP 资金记录页按语言翻译展示）
    try {
      await this.accountService.recordFlow({
        userId,
        accountType: AccountType.REAL,
        flowType: FundFlowType.DEPOSIT_MAKEUP,
        direction: FundFlowDirection.IN,
        amount,
        relatedNo: null,
        remark: remark || '人工补录真实入金',
        reasonKey: reasonKey || null,
      });
    } catch (flowError) {
      // 流水失败不影响补录结果
    }
    return account as UserAccountEntity;
  }
}
