import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, MoreThanOrEqual } from 'typeorm';
import { assertReviewerId } from '../../common/reviewer-id';
import { AdminListQuery, buildAdminListWhere } from '../../common/admin-list-query';
import { RejectReasonService, reasonI18nToVars } from '../../common/reject-reason.service';
import { DepositRecordEntity } from '../entities/deposit-record.entity';
import { UserAccountEntity, AccountType } from '../../user/entities/user-account.entity';
import { UserAccountOpenEntity } from '../../user/entities/user-account-open.entity';
import { UserEntity } from '../../user/entities/user.entity';
import { CountryConfigEntity } from '../../country-config/entities/country-config.entity';
import { BonusService } from '../../user/services/bonus.service';
import { AccountService } from '../../user/services/account.service';
import {
  FundFlowType,
  FundFlowDirection,
} from '../../user/entities/fund-flow.entity';
import { BankCardService } from '../../bank-card/services/bank-card.service';
import { PaymentChannelService } from '../../payment-channel/payment-channel.service';
import { NotificationService } from '../../notification/notification.service';
import { TrackService } from '../../track/track.service';
import { generateUniqueBusinessNo } from '../../common/order-no.util';

@Injectable()
export class DepositService {
  constructor(
    @InjectRepository(DepositRecordEntity)
    private readonly depositRepository: Repository<DepositRecordEntity>,
    @InjectRepository(UserAccountEntity)
    private readonly userAccountRepository: Repository<UserAccountEntity>,
    private readonly dataSource: DataSource,
    private readonly bonusService: BonusService,
    private readonly accountService: AccountService,
    private readonly bankCardService: BankCardService,
    private readonly paymentChannelService: PaymentChannelService,
    private readonly notificationService: NotificationService,
    private readonly trackService: TrackService,
    private readonly rejectReasonService: RejectReasonService,
  ) {}

  /**
   * 创建入金记录
   * 付款卡信息：传 bankCardId 时服务端按 id+登录用户解析本人正常状态卡片（不信任前端回传卡号）；
   * 未传 bankCardId 时才使用请求体中的付款人信息（兼容旧客户端）
   */
  async create(data: {
    userId: number;
    amount: number;
    bankCardId?: number;
    userBankName?: string;
    userAccountName?: string;
    userAccountNumber?: string;
    systemBankName: string;
    systemAccountName: string;
    systemAccountNumber: string;
    receiptImages?: string[];
  }): Promise<DepositRecordEntity> {
    // 服务端金额校验：此前仅前端校验最低入金额度，直接调接口可绕过（连金额>0都不校验）
    if (!(Number(data.amount) > 0)) {
      throw new BadRequestException({ code: 'DEPOSIT_AMOUNT_INVALID', message: '入金金额必须大于0' });
    }
    // 幂等防重（DEP-008）：GET_LOCK 用户级串行锁保证「防重检查 → 建单」原子化，
    // 并发双击只有一个请求完成建单，另一个请求进入后命中防重检查被拒；
    // 30 秒窗口内拦「同用户同金额待审单」，不影响用户合法提交多笔不同金额的入金申请
    const dupLockKey = `deposit_dup_${data.userId}`;
    const [lockRes] = await this.dataSource.query('SELECT GET_LOCK(?, 5) AS l', [dupLockKey]);
    if (Number(lockRes?.l) !== 1) {
      throw new BadRequestException({
        code: 'DEPOSIT_DUPLICATE',
        message: '提交过于频繁，请稍后再试，请勿重复提交',
      });
    }
    try {
      const dup = await this.depositRepository.findOne({
        where: {
          userId: data.userId,
          amount: data.amount,
          status: 0,
          createTime: MoreThanOrEqual(new Date(Date.now() - 30_000)),
        },
      });
      if (dup) {
        throw new BadRequestException({
          code: 'DEPOSIT_DUPLICATE',
          message: '您已提交过相同的入金申请，请等待审核完成，请勿重复提交',
        });
      }
      return await this.createDepositRecord(data);
    } finally {
      await this.dataSource.query('SELECT RELEASE_LOCK(?)', [dupLockKey]);
    }
  }

  /** 入金单实际创建（dup 检查与用户级锁在 create 内完成，此处只负责建单） */
  private async createDepositRecord(data: {
    userId: number;
    amount: number;
    systemBankName?: string;
    systemAccountName?: string;
    systemAccountNumber?: string;
    bankCardId?: number;
    userBankName?: string;
    userAccountName?: string;
    userAccountNumber?: string;
    receiptImages?: string[];
  }): Promise<DepositRecordEntity> {
    // 开户国家解析（供渠道地区匹配与最低入金额度校验共用）：配置表匹配不到时用原值大写兜底
    const open = await this.dataSource.getRepository(UserAccountOpenEntity).findOne({ where: { userId: data.userId } });
    const country = (open?.country || '').trim();
    let countryCode = '';
    let countryConfig: CountryConfigEntity | null = null;
    if (country) {
      const repo = this.dataSource.getRepository(CountryConfigEntity);
      const upper = country.toUpperCase();
      countryConfig =
        (await repo.findOne({ where: { countryCode: upper } })
          ?? await repo.findOne({ where: { countryNameZh: country } })
          ?? await repo.findOne({ where: { countryNameEn: country } })) ?? null;
      countryCode = countryConfig?.countryCode || upper;
    }
    // 渠道 fail-closed 校验（与出金口径一致）：无启用入金渠道时禁止提交，避免渠道停用后仍可建单造成审核积压；
    // 并按开户国家匹配渠道地区（region）——国家已知但无覆盖该国的启用渠道时同样拒绝（fail-closed），
    // 国家未知（未开户/历史数据）保持原口径，不误伤老用户
    let depositChannels: Record<string, any>[] = [];
    try {
      depositChannels = await this.paymentChannelService.findEnabledByTypeForCountry('deposit', countryCode);
    } catch (channelError) {
      depositChannels = [];
    }
    if (depositChannels.length === 0) {
      throw new BadRequestException({
        code: 'DEPOSIT_CHANNEL_UNAVAILABLE',
        message: countryCode
          ? '您所在国家/地区暂未开通入金渠道，如有疑问请联系在线客服。'
          : '当前暂无可用入金渠道，请稍后再试',
      });
    }
    // 服务端渠道单笔限额校验（DEP-005）：此前仅前端拦截，直接调接口可绕过
    // （与出金 WITHDRAW_PER_TX_LIMIT 口径一致，per_tx_limit=0 视为不限）
    const perTxLimit = Number(depositChannels[0]?.perTxLimit ?? 0);
    if (perTxLimit > 0 && Number(data.amount) > perTxLimit) {
      throw new BadRequestException({
        code: 'DEPOSIT_PER_TX_LIMIT',
        message: `超出入金渠道单笔限额（${perTxLimit} USD），请调整金额后重新提交。`,
        params: { limit: perTxLimit },
      });
    }
    // 账户限制拦截：后台「禁止出入金」生效时拒绝创建入金单（reasonKey 供 APP 按用户语言翻译报错）
    const banUser = await this.dataSource
      .getRepository(UserEntity)
      .findOne({ where: { id: data.userId } });
    if (banUser && Number(banUser.depositBanStatus) === 1) {
      throw new BadRequestException({
        code: 'DEPOSIT_BANNED',
        message: '您的账户已被限制出入金，暂时无法完成支付，如有疑问请联系在线客服。',
        reasonKey: banUser.depositBanReasonKey ?? undefined,
        reason: banUser.depositBanReason ?? undefined,
      });
    }
    if (country) {
      const minDepositUsd = Number(countryConfig?.minDepositUsd ?? 0);
      if (minDepositUsd > 0 && Number(data.amount) < minDepositUsd) {
        throw new BadRequestException(
          `根据监管合规要求，单笔最低入金金额为${minDepositUsd} USD，请调整金额后重新提交。`,
        );
      }
    }

    let userBankName = data.userBankName;
    let userAccountName = data.userAccountName;
    let userAccountNumber = data.userAccountNumber;
    if (data.bankCardId) {
      const card = await this.bankCardService.findActiveByUserAndId(data.bankCardId, data.userId);
      if (!card) {
        throw new BadRequestException({ code: 'DEPOSIT_CARD_NOT_FOUND', message: '银行卡不存在或已停用，请重新选择' });
      }
      userBankName = card.bankName;
      userAccountName = card.accountName;
      userAccountNumber = card.accountNumber;
    }
    if (!userBankName || !userAccountName || !userAccountNumber) {
      throw new BadRequestException({ code: 'DEPOSIT_CARD_REQUIRED', message: '请选择入金银行卡' });
    }
    // 入金单号：DP+yyyymmdd+8位随机，查库重试确保唯一
    const orderNo = await generateUniqueBusinessNo('DP', async (no) => {
      const exists = await this.depositRepository.findOne({ where: { orderNo: no } });
      return Boolean(exists);
    });

    const deposit = this.depositRepository.create({
      orderNo,
      userId: data.userId,
      amount: data.amount,
      userBankName,
      userAccountName,
      userAccountNumber,
      systemBankName: data.systemBankName,
      systemAccountName: data.systemAccountName,
      systemAccountNumber: data.systemAccountNumber,
      receiptImages: data.receiptImages ? JSON.stringify(data.receiptImages) : null,
      status: 0, // 待审核
    });
    return await this.depositRepository.save(deposit);
  }

  /**
   * 获取所有入金记录（后台管理）
   */
  async findAll(
    status?: number,
    page: number = 1,
    limit: number = 50,
    query?: AdminListQuery,
  ): Promise<{
    records: DepositRecordEntity[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const safePage = Math.max(Number(page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const base: any = {};
    if (status !== undefined) {
      base.status = Number(status);
    }

    // 时间范围 + 国籍筛选（AUD-017 口径）：国籍无匹配用户直接空集
    const where = await buildAdminListWhere(this.dataSource, query, base);
    if (where === null) {
      return { records: [], total: 0, page: safePage, limit: safeLimit, totalPages: 0 };
    }

    const [records, total] = await this.depositRepository.findAndCount({
      where,
      relations: ['user'],
      order: { createTime: 'DESC' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    });

    return {
      records,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    };
  }

  /**
   * 获取用户的入金记录
   */
  async findByUserId(userId: number): Promise<DepositRecordEntity[]> {
    return await this.depositRepository.find({
      where: { userId },
      order: { createTime: 'DESC' },
    });
  }

  /**
   * 根据ID获取入金记录
   */
  async findById(id: number): Promise<DepositRecordEntity | null> {
    return await this.depositRepository.findOne({
      where: { id },
      relations: ['user'],
    });
  }

  /**
   * 审核入金记录
   */
  async review(id: number, data: {
    status: number;
    remark?: string;
    reviewerId: number;
  }): Promise<DepositRecordEntity | null> {
    // 运行时兜底：审核人必须为有效数字 ID（员工 JWT 的 'staff:x' 字符串id 严禁直写 int 列）
    const reviewerId = assertReviewerId(data.reviewerId, '入金审核');
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 获取入金记录
      const deposit = await queryRunner.manager.findOne(DepositRecordEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!deposit) {
        throw new NotFoundException('入金记录不存在');
      }

      if (![1, 2].includes(data.status)) {
        throw new BadRequestException('审核状态不正确');
      }

      if (deposit.status !== 0) {
        throw new BadRequestException('该入金记录已审核，不能重复处理');
      }

      // 更新入金记录状态
      await queryRunner.manager.update(DepositRecordEntity, id, {
        status: data.status,
        remark: data.remark || null,
        reviewerId,
        reviewTime: new Date(),
      });

      // 如果审核通过（status = 1），更新用户真实账户余额
      if (data.status === 1) {
        const realAccount = await queryRunner.manager.findOne(UserAccountEntity, {
          where: {
            userId: deposit.userId,
            accountType: AccountType.REAL,
          },
        });

        if (realAccount) {
          await queryRunner.manager.update(
            UserAccountEntity,
            { id: realAccount.id },
            {
              balance: () => `balance + ${deposit.amount}`,
              totalDeposit: () => `totalDeposit + ${deposit.amount}`,
            },
          );
        }
      }

      await queryRunner.commitTransaction();

      // F1/F2：入金审核结果推送（异步，不阻塞审核）
      void this.notifyReview(deposit, data.status, data.remark);
      // deposit_success / deposit_fail：入金审核结果（服务端口径），success 推进生命周期 deposited
      void this.trackService.trackServer(
        data.status === 1 ? 'deposit_success' : 'deposit_fail',
        deposit.userId,
        {
          amount: Number(deposit.amount),
          channel: 'visa',
          order_no: deposit.orderNo ?? `DEP${deposit.id}`,
          fail_reason: data.status === 1 ? '' : data.remark || '',
        },
      );
      // I2：好友首笔入金 → 通知邀请人（含 I4 档位可领取检测）
      void this.notificationService.pushInviteMilestone(deposit.userId, 'deposit');

      // 触发时机①：入金到账后（total_deposit 变更），按 20% 规则尝试自动解锁待解锁赠金
      if (data.status === 1) {
        // 记录入金入账流水
        try {
          await this.accountService.recordFlow({
            userId: deposit.userId,
            accountType: AccountType.REAL,
            flowType: FundFlowType.DEPOSIT,
            direction: FundFlowDirection.IN,
            amount: Number(deposit.amount),
            relatedNo: deposit.orderNo ?? `DEP${deposit.id}`,
            remark: `入金入账 ← ${deposit.userAccountNumber}`,
          });
        } catch (flowError) {
          // 流水失败不影响审核结果
        }

        try {
          const unlocked = await this.bonusService.tryUnlockBonus(deposit.userId);
          if (unlocked > 0) {
            console.log(`用户 ${deposit.userId} 入金达标，自动解锁赠金 ${unlocked}`);
          }
        } catch (unlockError) {
          // 解锁失败不影响入金审核结果，可由下次触发兜底
          console.error('入金后赠金解锁失败:', unlockError);
        }
      }

      return await this.findById(id);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /** F1/F2：入金审核结果推送 */
  private async notifyReview(
    deposit: DepositRecordEntity,
    status: number,
    remark?: string,
  ): Promise<void> {
    try {
      if (status === 1) {
        const currency = await this.notificationService.currencyOf(deposit.userId);
        await this.notificationService.push({
          userIds: [deposit.userId],
          templateCode: 'deposit_approved',
          vars: {
            amount: `${Number(deposit.amount).toLocaleString('en-US')} ${currency}`,
          },
          bizKey: `deposit_review:${deposit.id}`,
          relatedNo: deposit.orderNo ?? `DEP${deposit.id}`,
        });
      } else {
        const reasonI18n = await this.rejectReasonService.resolveI18n('deposit', deposit.remark || remark);
        await this.notificationService.push({
          userIds: [deposit.userId],
          templateCode: 'deposit_rejected',
          // 兜底默认值用英语（其余语言由 varsI18n 按用户语言命中，不再硬编码越南语）
          vars: { reason: reasonI18n?.['en'] ?? (deposit.remark || remark || '') },
          varsI18n: reasonI18nToVars(reasonI18n),
          bizKey: `deposit_review:${deposit.id}`,
          relatedNo: deposit.orderNo ?? `DEP${deposit.id}`,
        });
      }
    } catch (pushError) {
      // 推送失败不影响审核结果
    }
  }

  /**
   * 收单网关视角的入金记录（契约：GET /deposit/acquiring-records）
   * 映射为入金审核页的 AcquiringDeposit 结构，status：0→pending、1→auto、2→failed、3→refunded、4→chargeback
   */
  async findAcquiringRecords(
    page: number = 1,
    limit: number = 20,
    status?: string,
    query?: AdminListQuery,
  ): Promise<{
    records: Record<string, any>[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    summary: Record<string, number>;
  }> {
    const safePage = Math.max(Number(page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const statusMap: Record<string, number> = {
      pending: 0,
      auto: 1,
      failed: 2,
      refunded: 3,
      chargeback: 4,
    };
    const base: any = {};
    if (status && status !== 'all' && status in statusMap) {
      base.status = statusMap[status];
    }
    // 时间范围 + 国籍筛选（AUD-017 口径）
    const where = await buildAdminListWhere(this.dataSource, query, base);
    if (where === null) {
      return { records: [], total: 0, page: safePage, limit: safeLimit, totalPages: 0, summary: {} };
    }

    const [entities, total] = await this.depositRepository.findAndCount({
      where,
      relations: ['user'],
      order: { createTime: 'DESC' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    });

    // 汇总各状态数量（不受分页影响）
    const statusCounts: any[] = await this.depositRepository.query(
      'SELECT status, COUNT(*) AS cnt FROM deposit_records GROUP BY status',
    );
    const summary: Record<string, number> = {
      pending: 0,
      auto: 0,
      failed: 0,
      refunded: 0,
      chargeback: 0,
    };
    for (const row of statusCounts) {
      const key = Object.keys(statusMap).find((k) => statusMap[k] === Number(row.status));
      if (key) summary[key] = Number(row.cnt);
    }

    const records = entities.map((d: any) => {
      const user = d.user || {};
      const statusTextMap: Record<number, string> = {
        0: 'pending',
        1: 'auto',
        2: 'failed',
        3: 'refunded',
        4: 'chargeback',
      };
      const masked =
        String(d.userAccountNumber || '').length > 4
          ? `**** ${String(d.userAccountNumber).slice(-4)}`
          : String(d.userAccountNumber || '');
      return {
        id: d.id,
        orderNo: d.orderNo ?? `ACQ${String(d.id).padStart(8, '0')}`,
        depositId: d.id,
        userId: d.userId,
        userNickname: user.nickname || user.username || `用户${d.userId}`,
        userPhone: user.phone || '',
        // USD 单币种记账：金额为 USD 原值，两个历史字段统一返回 USD，不再做 VND 换算
        amountVnd: Number(d.amount),
        amountUsd: Number(d.amount),
        cardNumber: masked,
        userBankName: d.userBankName || '',
        systemBankName: d.systemBankName || '',
        threeDs: 'challenge',
        gateway: '模拟收单网关',
        callbackTime: d.createTime,
        status: statusTextMap[d.status] || 'pending',
        rawStatus: d.status,
        remark: d.remark,
        rejectReason: (d as any).rejectReason || null,
        reviewerId: d.reviewerId,
        reviewTime: d.reviewTime,
        createTime: d.createTime,
      };
    });

    return {
      records,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
      summary,
    };
  }

  /**
   * 入金动作处理（契约：POST /deposit/:id/actions）
   * makeup=补账（待审核/入账失败 → 入账并联动资产）；refund=退款（已入账则扣回）；
   * chargeback=拒付（留痕风控，不改资产）
   */
  async handleAction(
    id: number,
    action: 'makeup' | 'refund' | 'chargeback',
    reason: string | undefined,
    adminId: number,
  ): Promise<DepositRecordEntity | null> {
    // 运行时兜底：操作人必须为有效数字 ID（员工 JWT 的 'staff:x' 字符串id 严禁直写 int 列）
    adminId = assertReviewerId(adminId, '入金操作');
    const deposit = await this.depositRepository.findOne({ where: { id } });
    if (!deposit) {
      throw new NotFoundException('入金记录不存在');
    }

    if (action === 'makeup') {
      if (deposit.status !== 0 && deposit.status !== 2) {
        throw new BadRequestException('仅待审核或入账失败的记录可补账');
      }
      const credited = await this.review(id, {
        status: 1,
        remark: `补账入账${reason ? `：${reason}` : ''}`,
        reviewerId: adminId,
      });
      return credited;
    }

    if (action === 'refund') {
      if (deposit.status === 3) {
        throw new BadRequestException('该记录已退款，请勿重复操作');
      }
      if (deposit.status === 1) {
        // 已入账：扣回余额与累计入金（与入账同事务语义）
        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();
        try {
          const realAccount = await queryRunner.manager.findOne(UserAccountEntity, {
            where: { userId: deposit.userId, accountType: AccountType.REAL },
          });
          if (!realAccount || Number(realAccount.balance) < Number(deposit.amount)) {
            throw new BadRequestException('账户余额不足以扣回该笔入金');
          }
          await queryRunner.manager.update(
            UserAccountEntity,
            { id: realAccount.id },
            {
              balance: () => `balance - ${Number(deposit.amount)}`,
              totalDeposit: () => `totalDeposit - ${Number(deposit.amount)}`,
            },
          );
          await queryRunner.manager.update(DepositRecordEntity, id, {
            status: 3,
            remark: `已退款${reason ? `：${reason}` : ''}`,
            reviewerId: adminId,
            reviewTime: new Date(),
          });
          await queryRunner.commitTransaction();
        } catch (error) {
          await queryRunner.rollbackTransaction();
          throw error;
        } finally {
          await queryRunner.release();
        }

        try {
          await this.accountService.recordFlow({
            userId: deposit.userId,
            accountType: AccountType.REAL,
            flowType: FundFlowType.DEPOSIT_REFUND,
            direction: FundFlowDirection.OUT,
            amount: Number(deposit.amount),
            relatedNo: deposit.orderNo ?? `DEP${deposit.id}`,
            remark: `入金退款扣回${reason ? `：${reason}` : ''}`,
          });
        } catch (flowError) {
          // 流水失败不影响主流程
        }
        return await this.findById(id);
      }

      // 未入账记录：仅标记退款
      await this.depositRepository.update(id, {
        status: 3,
        remark: `已退款（未入账）${reason ? `：${reason}` : ''}`,
        reviewerId: adminId,
        reviewTime: new Date(),
      });
      return await this.findById(id);
    }

    // chargeback 拒付：留痕 + 风控备注，不改资产
    if (deposit.status === 4) {
      throw new BadRequestException('该记录已拒付，请勿重复操作');
    }
    await this.depositRepository.update(id, {
      status: 4,
      remark: `已拒付（风控留痕，资产不变）${reason ? `：${reason}` : ''}`,
      reviewerId: adminId,
      reviewTime: new Date(),
    });
    try {
      await this.accountService.recordFlow({
        userId: deposit.userId,
        accountType: AccountType.REAL,
        flowType: FundFlowType.DEPOSIT_CHARGEBACK,
        direction: FundFlowDirection.OUT,
        amount: 0,
        relatedNo: deposit.orderNo ?? `DEP${deposit.id}`,
        status: 'chargeback',
        remark: `入金拒付留痕${reason ? `：${reason}` : ''}`,
      });
    } catch (flowError) {
      // 流水失败不影响主流程
    }
    return await this.findById(id);
  }
}
