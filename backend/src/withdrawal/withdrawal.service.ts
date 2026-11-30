import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { assertReviewerId } from '../common/reviewer-id';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { AdminListQuery, buildAdminListWhere } from '../common/admin-list-query';
import { RejectReasonService, reasonI18nToVars } from '../common/reject-reason.service';
import { WithdrawalRecordEntity } from './entities/withdrawal-record.entity';
import { SystemConfigEntity, WITHDRAWAL_SECONDARY_THRESHOLD_KEY } from './entities/system-config.entity';
import { UserAccountEntity, AccountType } from '../user/entities/user-account.entity';
import { UserAccountOpenEntity } from '../user/entities/user-account-open.entity';
import { CountryConfigEntity } from '../country-config/entities/country-config.entity';
import { PaymentChannelService } from '../payment-channel/payment-channel.service';
import { BankCardService } from '../bank-card/services/bank-card.service';
import { CreateWithdrawalDto } from './dto/create-withdrawal.dto';
import { AccountService } from '../user/services/account.service';
import { BonusService } from '../user/services/bonus.service';
import { ApprovalService, type ApprovalOperator } from '../user/services/approval.service';
import { FundFlowType, FundFlowDirection } from '../user/entities/fund-flow.entity';
import { NotificationService } from '../notification/notification.service';
import { TrackService } from '../track/track.service';
import { generateUniqueBusinessNo } from '../common/order-no.util';

/**
 * 出金申请服务
 * 提交时冻结资金（仅 frozenBalance 增加，冻结全额；balance 为总资产口径含冻结部分，可用=balance−frozenBalance），
 * 并按启用出金渠道锁定手续费快照
 * （无启用渠道拦截提交；feeRate=0/固定费为空为合法 0 费率配置）；
 * 审核通过（已打款）按净额 actualAmount=amount-fee 出账并累计；驳回则解冻全额退回余额
 *
 * 大额出金二级审批流（system_configs.withdrawal_secondary_threshold_usd，0=关闭）：
 * 超阈值出金单提交时标记 requireSecondary=1，一审通过仅进入二审（status=3，资金保持冻结，生成大额出金二审审批单），
 * 二审通过（二级审批页）才真正打款出账；一审驳回或二审驳回均解冻终止。前端状态在二审期间持续展示「审核中」。
 */
@Injectable()
export class WithdrawalService implements OnModuleInit {
  constructor(
    @InjectRepository(WithdrawalRecordEntity)
    private readonly withdrawalRepository: Repository<WithdrawalRecordEntity>,
    private readonly accountService: AccountService,
    private readonly bonusService: BonusService,
    @InjectRepository(UserAccountEntity)
    private readonly userAccountRepository: Repository<UserAccountEntity>,
    private readonly dataSource: DataSource,
    private readonly paymentChannelService: PaymentChannelService,
    private readonly bankCardService: BankCardService,
    private readonly notificationService: NotificationService,
    private readonly trackService: TrackService,
    private readonly rejectReasonService: RejectReasonService,
    private readonly approvalService: ApprovalService,
  ) {}

  /** 注册大额出金二审执行器：审批通过打款 / 驳回解冻的真正实现留在本服务（避免模块循环依赖） */
  onModuleInit() {
    this.approvalService.registerWithdrawalSecondary({
      onApprove: async (record, operator) => {
        await this.approveSecondary(record.orderNo, Number(operator.id));
      },
      onReject: async (record, operator, remark) => {
        await this.rejectSecondary(record.orderNo, Number(operator.id), remark);
      },
    });
  }

  /** 用户开户国家配置（匹配口径与 customer-service 一致：国家代码/中文名/英文名） */
  private async countryConfigOf(userId: number): Promise<CountryConfigEntity | null> {
    const open = await this.dataSource.getRepository(UserAccountOpenEntity).findOne({ where: { userId } });
    const country = (open?.country || '').trim();
    if (!country) return null;
    const repo = this.dataSource.getRepository(CountryConfigEntity);
    const upper = country.toUpperCase();
    return (
      (await repo.findOne({ where: { countryCode: upper } })
        ?? await repo.findOne({ where: { countryNameZh: country } })
        ?? await repo.findOne({ where: { countryNameEn: country } })) ?? null
    );
  }

  /**
   * 用户开户国家 → 渠道地区匹配码（ISO alpha-2 优先；配置表匹配不到时用原值大写兜底；
   * 未开户/历史数据无国家返回空串，调用方按「国家未知」保持原口径）
   */
  private async countryCodeOf(userId: number): Promise<string> {
    const config = await this.countryConfigOf(userId);
    if (config?.countryCode) return config.countryCode;
    const open = await this.dataSource.getRepository(UserAccountOpenEntity).findOne({ where: { userId } });
    const country = (open?.country || '').trim();
    return country ? country.toUpperCase() : '';
  }

  /** 取第一个启用的出金渠道（无启用渠道或接口异常返回 null）；携带国家码时按渠道地区（region）过滤 */
  private async pickWithdrawChannel(countryCode = ''): Promise<Record<string, any> | null> {
    try {
      const channels = await this.paymentChannelService.findEnabledByTypeForCountry('withdraw', countryCode);
      return channels.length > 0 ? channels[0] : null;
    } catch {
      return null;
    }
  }

  /** 大额出金二级审批阈值（USD，system_configs，读取失败/未配置按 0=关闭兜底） */
  async getSecondaryThreshold(): Promise<number> {
    try {
      const row = await this.dataSource.getRepository(SystemConfigEntity).findOne({
        where: { configKey: WITHDRAWAL_SECONDARY_THRESHOLD_KEY },
      });
      const value = Number(row?.configValue);
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
      return 0;
    }
  }

  /** 管理端：读取二级审批阈值配置 */
  async getSecondaryConfig(): Promise<{ threshold: number; enabled: boolean }> {
    const threshold = await this.getSecondaryThreshold();
    return { threshold, enabled: threshold > 0 };
  }

  /** 管理端：更新二级审批阈值配置（0=关闭；负数/非法值拦截） */
  async updateSecondaryConfig(threshold: number, operator: { name: string }): Promise<{ threshold: number; enabled: boolean }> {
    const value = Number(threshold);
    if (!Number.isFinite(value) || value < 0) {
      throw new BadRequestException('阈值必须为不小于 0 的金额（0=关闭二级审批）');
    }
    const repo = this.dataSource.getRepository(SystemConfigEntity);
    const normalized = Math.round(value * 100) / 100;
    const existing = await repo.findOne({ where: { configKey: WITHDRAWAL_SECONDARY_THRESHOLD_KEY } });
    if (existing) {
      existing.configValue = String(normalized);
      await repo.save(existing);
    } else {
      await repo.save(repo.create({
        configKey: WITHDRAWAL_SECONDARY_THRESHOLD_KEY,
        configValue: String(normalized),
        remark: '大额出金二级审批阈值（USD，0=关闭二级审批）',
      }));
    }
    return { threshold: normalized, enabled: normalized > 0 };
  }

  /**
   * 锁定出金手续费快照（下单时计算落库，审核不重算）：
   * - 无启用出金渠道：直接拦截提交（禁止静默按 0 费率兜底导致展示与实际不一致）
   * - feeRate=0 且固定费为空：合法 0 费率配置，fee=0 照常落库快照（actualAmount=amount）
   * - 手续费 = amount × feeRate% + feeFixedUsd（出金全链路 USD 结算，固定费直接相加），
   *   与 APP 端预估口径一致（手续费不超过出金金额）
   */
  private async lockWithdrawFee(amount: number, countryCode = ''): Promise<{
    channelId: number;
    fee: number;
    actualAmount: number;
    feeRateSnapshot: number;
    feeFixedUsdSnapshot: number | null;
  }> {
    // 按开户国家匹配出金渠道（fail-closed）：国家已知但无覆盖该国的启用渠道时同样拦截提交
    const channel = await this.pickWithdrawChannel(countryCode);
    if (!channel) {
      throw new BadRequestException({
        code: 'WITHDRAW_CHANNEL_UNAVAILABLE',
        message: countryCode
          ? '您所在国家/地区暂未开通出金渠道，如有疑问请联系在线客服。'
          : '当前暂无可用出金渠道，请稍后再试',
      });
    }

    let fee = Math.round(((amount * Number(channel.feeRate ?? 0)) / 100) * 100) / 100;
    const feeFixedUsd = channel.feeFixedUsd != null ? Number(channel.feeFixedUsd) : null;
    if (feeFixedUsd && feeFixedUsd > 0) {
      fee += feeFixedUsd;
    }
    // 与前端一致：手续费不超过出金金额（极端配置兜底）
    fee = Math.min(amount, Math.round(fee * 100) / 100);
    const actualAmount = Math.round((amount - fee) * 100) / 100;
    if (actualAmount <= 0) {
      throw new BadRequestException({
        code: 'WITHDRAW_FEE_EXCEED',
        message: '出金金额不足以覆盖手续费，请调整金额后重新提交',
      });
    }

    return {
      channelId: Number(channel.id),
      fee,
      actualAmount,
      feeRateSnapshot: Number(channel.feeRate ?? 0),
      feeFixedUsdSnapshot: feeFixedUsd,
    };
  }

  /**
   * 服务端限额校验（后台配置此前仅前端校验，直接调接口可绕过）：
   * - 开户国家配置 min_withdraw_usd：单笔最低出金额度（0=不限）
   * - 出金渠道单笔限额 per_tx_limit（0=不限）
   * - 出金渠道日累计限额 daily_limit（0=不限）：当日已提交且未驳回（待审核+审核通过）出金单合计 + 本笔
   */
  private async validateWithdrawLimits(userId: number, amountUsd: number): Promise<void> {
    const config = await this.countryConfigOf(userId);
    const minWithdrawUsd = Number(config?.minWithdrawUsd ?? 0);
    if (minWithdrawUsd > 0 && amountUsd < minWithdrawUsd) {
      // 用户端报错错误码化（方案 §5.3）：前端按 code + 用户语言映射文案，中文 message 作兜底
      throw new BadRequestException({
        code: 'WITHDRAW_MIN_LIMIT',
        message: `根据监管合规要求，单笔最低出金金额为${minWithdrawUsd} USD，请调整金额后重新提交。`,
        params: { min: minWithdrawUsd },
      });
    }

    // 渠道限额校验按开户国家匹配渠道（国家未知保持原口径）；国家已知无渠道时 channel 为 null，
    // 限额校验跳过，由 lockWithdrawFee 统一 fail-closed 拦截提交
    const channel = await this.pickWithdrawChannel(await this.countryCodeOf(userId));
    if (!channel) return;

    const perTxLimit = Number(channel.perTxLimit ?? 0);
    if (perTxLimit > 0 && amountUsd > perTxLimit) {
      throw new BadRequestException({
        code: 'WITHDRAW_PER_TX_LIMIT',
        message: `超出出金渠道单笔限额（${perTxLimit} USD），请调整金额后重新提交。`,
        params: { limit: perTxLimit },
      });
    }

    const dailyLimit = Number(channel.dailyLimit ?? 0);
    if (dailyLimit > 0) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const row: { sum: string | number | null } | undefined = await this.withdrawalRepository
        .createQueryBuilder('w')
        .select('COALESCE(SUM(w.amount), 0)', 'sum')
        .where('w.userId = :userId', { userId })
        .andWhere('w.status IN (:...statuses)', { statuses: [0, 1] })
        .andWhere('w.createTime >= :start', { start: startOfDay })
        .getRawOne();
      const todaySum = Number(row?.sum ?? 0);
      if (todaySum + amountUsd > dailyLimit) {
        throw new BadRequestException({
          code: 'WITHDRAW_DAILY_LIMIT',
          message: `超出出金渠道日累计限额（${dailyLimit} USD），今日已提交 ${Number(todaySum.toFixed(2))} USD，请明日再试或调整金额。`,
          params: { limit: dailyLimit, today: Number(todaySum.toFixed(2)) },
        });
      }
    }
  }

  /**
   * 创建出金申请（登录态，契约：POST /withdraw）
   * 校验金额并冻结：frozenBalance 增加（balance 不动，保持总资产口径），创建 status=0 记录
   * 退回卡信息：传 bankCardId 时服务端按 id+登录用户解析本人正常状态卡片（OCT 原卡退回依赖真实卡号，不信任前端回传）；
   * 未传 bankCardId 时才使用请求体中的退回卡信息（兼容旧客户端）
   */
  async create(userId: number, data: CreateWithdrawalDto): Promise<WithdrawalRecordEntity> {
    if (!(data.amount > 0)) {
      throw new BadRequestException({ code: 'WITHDRAW_AMOUNT_INVALID', message: '出金金额必须大于0' });
    }

    // 服务端限额校验：开户国家最低出金额度 + 出金渠道单笔/日累计限额（此前仅前端校验）
    await this.validateWithdrawLimits(userId, Number(data.amount));

    let userBankName = data.userBankName;
    let userAccountName = data.userAccountName;
    let userAccountNumber = data.userAccountNumber;
    if (data.bankCardId) {
      const card = await this.bankCardService.findActiveByUserAndId(data.bankCardId, userId);
      if (!card) {
        throw new BadRequestException({ code: 'WITHDRAW_CARD_NOT_FOUND', message: '银行卡不存在或已停用，请重新选择' });
      }
      userBankName = card.bankName;
      userAccountName = card.accountName;
      userAccountNumber = card.accountNumber;
    }
    if (!userBankName || !userAccountName || !userAccountNumber) {
      throw new BadRequestException({ code: 'WITHDRAW_CARD_REQUIRED', message: '请选择出金银行卡' });
    }

    const account = await this.userAccountRepository.findOne({
      where: {
        userId,
        accountType: data.accountType as AccountType,
      },
    });

    const available = account
      ? Number(account.balance) - Number(account.frozenBalance)
      : 0;
    if (!account || data.amount > available) {
      throw new BadRequestException({ code: 'WITHDRAW_INSUFFICIENT', message: '可出金余额不足' });
    }

    // 出金单号：WD+yyyymmdd+8位随机，查库重试确保唯一
    const orderNo = await generateUniqueBusinessNo('WD', async (no) => {
      const exists = await this.withdrawalRepository.findOne({ where: { orderNo: no } });
      return Boolean(exists);
    });

    // 锁定手续费快照（按开户国家匹配渠道；无启用渠道此处拦截提交；0 费率为合法配置，fee=0 照常落库）
    const feeInfo = await this.lockWithdrawFee(Number(data.amount), await this.countryCodeOf(userId));

    // 大额出金二级审批标记：下单时按当次阈值固化到单据（后续阈值调整不影响已提交单据）
    const secondaryThreshold = await this.getSecondaryThreshold();
    const requireSecondary = secondaryThreshold > 0 && Number(data.amount) >= secondaryThreshold ? 1 : 0;

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 冻结资金：仅增加冻结金额（balance 为总资产口径含冻结部分，不在冻结时扣减；
      // 打款成功时才实际扣减 balance，驳回仅释放冻结，避免可用余额被双扣）
      await queryRunner.manager.update(
        UserAccountEntity,
        { id: account.id },
        {
          frozenBalance: () => `frozenBalance + ${Number(data.amount)}`,
        },
      );

      const record = await queryRunner.manager.save(
        WithdrawalRecordEntity,
        this.withdrawalRepository.create({
          orderNo,
          userId,
          accountType: data.accountType,
          amount: data.amount,
          channelId: feeInfo.channelId,
          fee: feeInfo.fee,
          feeRateSnapshot: feeInfo.feeRateSnapshot,
          feeFixedUsdSnapshot: feeInfo.feeFixedUsdSnapshot,
          actualAmount: feeInfo.actualAmount,
          status: 0, // 待审核
          requireSecondary,
          userBankName,
          userAccountName,
          userAccountNumber,
        }),
      );

      await queryRunner.commitTransaction();

      // 记录出金申请流水（冻结）
      try {
        await this.accountService.recordFlow({
          userId,
          accountType: data.accountType as AccountType,
          flowType: FundFlowType.WITHDRAWAL_APPLY,
          direction: FundFlowDirection.OUT,
          amount: Number(data.amount),
          relatedNo: record.orderNo ?? `WD${record.id}`,
          status: 'frozen',
          remark: `出金申请冻结 → ${userAccountNumber}`,
        });
      } catch (flowError) {
        // 流水失败不影响主流程
      }

      return record;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 获取用户的出金记录（登录态，契约：GET /withdraw/list），按时间倒序
   */
  async findByUserId(userId: number): Promise<Record<string, any>[]> {
    const records = await this.withdrawalRepository.find({
      where: { userId },
      order: { createTime: 'DESC' },
    });
    return records.map((record) => this.toUserDto(record));
  }

  /**
   * 用户侧出金详情（契约：GET /withdraw/:id），仅允许查询本人记录，decimal 列转数字
   */
  async findDetailForUser(id: number, userId: number): Promise<Record<string, any> | null> {
    const record = await this.withdrawalRepository.findOne({
      where: { id, userId },
    });
    if (!record) return null;
    return this.toUserDto(record);
  }

  /**
   * 用户侧出金记录（decimal 列转数字）
   * fee/actualAmount 为下单锁定的落库快照（存量单迁移回填 actualAmount=amount）
   */
  private toUserDto(record: WithdrawalRecordEntity): Record<string, any> {
    return {
      ...record,
      amount: Number(record.amount),
      fee: Number(record.fee ?? 0),
      actualAmount: Number(record.actualAmount ?? record.amount),
    };
  }

  /**
   * 管理端：出金审核列表（契约：GET /admin/reviews/withdrawals）
   * 映射为审核页所需的展示字段（昵称、手续费、退回卡、原卡校验等）
   */
  /** 管理端出金审核列表：支持时间范围（提交时间）与用户国籍筛选（AUD-017 口径） */
  async findAllAdmin(query?: AdminListQuery): Promise<Record<string, any>[]> {
    const where = await buildAdminListWhere(this.dataSource, query);
    // 国籍筛选无匹配用户 → 直接空集
    if (where === null) {
      return [];
    }
    const records = await this.withdrawalRepository.find({
      where,
      relations: ['user'],
      order: { createTime: 'DESC' },
    });

    // 渠道映射：优先按订单锁定的 channelId 取渠道（快照口径），
    // 存量单（channelId 为空）回退第一个启用渠道仅用于展示收单机构
    let channels: Record<string, any>[] = [];
    try {
      channels = await this.paymentChannelService.findEnabledByType('withdraw');
    } catch (error) {
      channels = [];
    }
    const channelMap = new Map<number, Record<string, any>>(channels.map((c) => [Number(c.id), c]));
    const fallbackChannel = channels.length > 0 ? channels[0] : null;

    return records.map((record) => {
      const amount = Number(record.amount);
      // 手续费/净额读下单锁定的落库快照（不再按渠道实时估算，保证与用户所见及打款金额一致）
      const fee = Number(record.fee ?? 0);
      const actualAmount = Number(record.actualAmount ?? 0) || amount;
      const channel = (record.channelId != null ? channelMap.get(Number(record.channelId)) : null) ?? fallbackChannel;

      return {
        id: record.id,
        orderNo: record.orderNo ?? null,
        userId: record.userId,
        nickname: record.user?.nickname || `用户${record.userId}`,
        amount,
        fee,
        actualAmount,
        cardNumber: record.userAccountNumber,
        cardHolder: record.userAccountName,
        issuer: record.userBankName,
        acquirer: channel?.provider ?? null,
        octTxnId: null,
        cardMatch: true,
        lockedRate: 0,
        appliedTime: record.createTime,
        status: this.toAdminStatus(record.status),
        reason: record.rejectReason,
        reviewerId: record.reviewerId,
        requireSecondary: record.requireSecondary === 1,
        note: null,
        accountType: record.accountType,
        rawStatus: record.status,
        createTime: record.createTime,
      };
    });
  }

  /**
   * 记录状态 → 审核页状态（驳回时金额已解冻退回；3=一审通过待二审，审核中不可再审）
   */
  private toAdminStatus(status: number): 'pending' | 'approved' | 'rejected' | 'secondary_pending' | 'frozen_fail' {
    if (status === 1) {
      return 'approved';
    }
    if (status === 2) {
      return 'rejected';
    }
    if (status === 3) {
      return 'secondary_pending';
    }
    return 'pending';
  }

  /**
   * 根据ID获取出金记录
   */
  private async findById(id: number): Promise<WithdrawalRecordEntity | null> {
    return await this.withdrawalRepository.findOne({
      where: { id },
      relations: ['user'],
    });
  }

  /**
   * 一审审核通过：
   * - 普通单：直接打款出账（status=1）
   * - 大额单（requireSecondary=1）：仅进入二审（status=3，资金保持冻结，不打款不扣减），
   *   生成「大额出金二审」审批单进入二级审批待办，二审通过后才执行打款
   * （契约：POST /admin/reviews/withdrawals/:id/approve）
   */
  async approve(id: number, reviewerId: number, applicant?: { id?: number; name: string }): Promise<Record<string, any> | null> {
    // 运行时兜底：审核人必须为有效数字 ID（员工 JWT 的 'staff:x' 字符串id 严禁直写 int 列）
    reviewerId = assertReviewerId(reviewerId, '出金审核');
    const record = await this.findById(id);
    if (!record) {
      throw new NotFoundException('出金记录不存在');
    }
    if (record.status !== 0) {
      throw new BadRequestException('该出金记录已审核，不能重复处理');
    }

    // 大额出金二级审批：一审通过仅进入二审，冻结资金原封不动，等待二审复核打款
    if (record.requireSecondary === 1) {
      const orderNoText = record.orderNo ?? `WD${record.id}`;
      await this.withdrawalRepository.update(id, {
        status: 3, // 一审通过待二审：前端持续展示「审核中」
        reviewerId,
        reviewTime: new Date(),
      });
      const approval = await this.approvalService.create({
        kind: 'withdrawal',
        userId: record.userId,
        amount: Number(record.amount),
        orderNo: orderNoText,
        reason: `大额出金二审（一审已通过，出金单号 ${orderNoText}）`,
        applicant: applicant?.name ? applicant : { id: reviewerId, name: `一审审核员${reviewerId}` },
      });
      const fresh = (await this.findById(id)) as WithdrawalRecordEntity;
      return {
        ...this.toUserDto(fresh),
        secondaryApprovalId: approval.id,
        secondaryPending: true,
      };
    }

    return this.executePayout(record, reviewerId);
  }

  /** 二审通过（二级审批页触发）：执行打款出账（仅 status=3 可执行） */
  async approveSecondary(orderNo: string | null, reviewerId: number): Promise<Record<string, any> | null> {
    reviewerId = assertReviewerId(reviewerId, '大额出金二审');
    const orderNoText = (orderNo ?? '').trim();
    if (!orderNoText) {
      throw new BadRequestException('二审审批单缺少关联出金单号，无法执行打款');
    }
    const record = await this.withdrawalRepository.findOne({ where: { orderNo: orderNoText } });
    if (!record) {
      throw new NotFoundException('二审审批单关联的出金记录不存在');
    }
    if (record.status !== 3) {
      throw new BadRequestException('该出金单不处于待二审状态，无法执行打款');
    }
    return this.executePayout(record, reviewerId);
  }

  /**
   * 打款出账（一审普通单直接通过 / 二审通过共用）：
   * status → 1、balance 扣减（资金实际出账）+ frozenBalance 释放、totalWithdrawal 按净额增加
   */
  private async executePayout(record: WithdrawalRecordEntity, reviewerId: number): Promise<Record<string, any> | null> {
    const id = record.id;
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const locked = await queryRunner.manager.findOne(WithdrawalRecordEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!locked) {
        throw new NotFoundException('出金记录不存在');
      }
      if (locked.status !== 0 && locked.status !== 3) {
        throw new BadRequestException('该出金记录已审核，不能重复处理');
      }

      // 净额打款口径（下单锁定快照，审核不重算）：冻结全额释放，
      // 累计出金按净额（amount-fee，用户实际到账），手续费差额留存平台
      const fee = Number(locked.fee ?? 0);
      const actualAmount = Number(locked.actualAmount ?? 0) || Number(locked.amount);

      await queryRunner.manager.update(WithdrawalRecordEntity, id, {
        status: 1,
        reviewerId,
        reviewTime: new Date(),
      });

      const account = await queryRunner.manager.findOne(UserAccountEntity, {
        where: {
          userId: locked.userId,
          accountType: locked.accountType as AccountType,
        },
      });
      if (account) {
        await queryRunner.manager.update(
          UserAccountEntity,
          { id: account.id },
          {
            balance: () => `balance - ${Number(locked.amount)}`,
            // GREATEST 下限保护：异常数据（如历史负冻结）不会向更负传播（AUD-013 资金安全口径）
            frozenBalance: () => `GREATEST(frozenBalance - ${Number(locked.amount)}, 0)`,
            totalWithdrawal: () => `totalWithdrawal + ${actualAmount}`,
          },
        );
      }

      await queryRunner.commitTransaction();

      // 更新出金申请流水状态为打款成功（单条流水口径，避免流出合计双计；金额改写为净额，与 totalWithdrawal 对账一致）
      try {
        await this.accountService.updateFlowStatus(
          locked.orderNo ?? `WD${locked.id}`,
          'success',
          fee > 0 ? `出金打款成功：手续费 ${fee.toFixed(2)} USD，实际到账 ${actualAmount.toFixed(2)} USD` : '出金打款成功（免手续费）',
          actualAmount,
        );
      } catch (flowError) {
        // 流水失败不影响主流程
      }

      // 出金打款后可取金额下降：同步赠金抵押状态，超出上限的已解锁赠金降级回待解锁（真实账户）
      if (locked.accountType === AccountType.REAL) {
        try {
          await this.bonusService.tryUnlockBonus(locked.userId, {
            demoteRemark: '出金打款后可取金额下降，赠金退回待解锁',
            remark: '可取金额达标自动解锁',
          });
        } catch (syncError) {
          // 同步失败不影响出金主流程
        }
      }

      // F4：出金成功（已打款）推送（异步，不阻塞审核）
      void this.notifyResult(locked, 'approved');

      // withdraw_success：出金打款成功（服务端口径），推进生命周期 withdrawn（金额=实际到账净额）
      void this.trackService.trackServer('withdraw_success', locked.userId, {
        amount: actualAmount,
        fee,
        order_no: locked.orderNo ?? `WD${locked.id}`,
      });

      return this.toUserDto((await this.findById(id)) as WithdrawalRecordEntity);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 一审审核驳回：status=2、解冻（仅 frozenBalance 释放；balance 未曾扣减，无需回加）
   * 大额单（requireSecondary=1）一审驳回同样走此路径终止流程（此时尚未进入二审）。
   * （契约：POST /admin/reviews/withdrawals/:id/reject）
   */
  async reject(id: number, reviewerId: number, reason?: string): Promise<Record<string, any> | null> {
    // 运行时兜底：审核人必须为有效数字 ID（员工 JWT 的 'staff:x' 字符串id 严禁直写 int 列）
    reviewerId = assertReviewerId(reviewerId, '出金审核');
    const record = await this.findById(id);
    if (!record) {
      throw new NotFoundException('出金记录不存在');
    }
    if (record.status !== 0) {
      throw new BadRequestException('该出金记录已审核，不能重复处理');
    }
    return this.releaseFrozen(record, reviewerId, reason);
  }

  /** 二审驳回（二级审批页触发）：流程终止并解冻资金，不重复扣减（仅 status=3 可驳回） */
  async rejectSecondary(orderNo: string | null, reviewerId: number, reason?: string): Promise<Record<string, any> | null> {
    reviewerId = assertReviewerId(reviewerId, '大额出金二审');
    const orderNoText = (orderNo ?? '').trim();
    if (!orderNoText) {
      throw new BadRequestException('二审审批单缺少关联出金单号，无法执行驳回解冻');
    }
    const record = await this.withdrawalRepository.findOne({ where: { orderNo: orderNoText } });
    if (!record) {
      throw new NotFoundException('二审审批单关联的出金记录不存在');
    }
    if (record.status !== 3) {
      throw new BadRequestException('该出金单不处于待二审状态，无法驳回');
    }
    // 二审驳回原因带前缀，便于与一审驳回区分（多语言未命中时展示原文兜底）
    return this.releaseFrozen(record, reviewerId, reason ? `二审驳回：${reason}` : '二审驳回');
  }

  /** 驳回解冻共用：status → 2、仅释放冻结金额（balance 未曾扣减），流水退回 + 赠金状态回补 */
  private async releaseFrozen(
    record: WithdrawalRecordEntity,
    reviewerId: number,
    reason?: string,
  ): Promise<Record<string, any> | null> {
    const id = record.id;
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const locked = await queryRunner.manager.findOne(WithdrawalRecordEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!locked) {
        throw new NotFoundException('出金记录不存在');
      }
      if (locked.status !== 0 && locked.status !== 3) {
        throw new BadRequestException('该出金记录已审核，不能重复处理');
      }

      await queryRunner.manager.update(WithdrawalRecordEntity, id, {
        status: 2,
        rejectReason: reason || null,
        reviewerId,
        reviewTime: new Date(),
      });

      const account = await queryRunner.manager.findOne(UserAccountEntity, {
        where: {
          userId: locked.userId,
          accountType: locked.accountType as AccountType,
        },
      });
      if (account) {
        await queryRunner.manager.update(
          UserAccountEntity,
          { id: account.id },
          {
            // GREATEST 下限保护：异常数据（如历史负冻结）驳回解冻不会向更负传播（AUD-013 资金安全口径）
            frozenBalance: () => `GREATEST(frozenBalance - ${Number(locked.amount)}, 0)`,
          },
        );
      }

      await queryRunner.commitTransaction();

      // 更新出金申请流水为驳回退回（解冻净额0，单条流水口径）
      try {
        await this.accountService.updateFlowStatus(
          locked.orderNo ?? `WD${locked.id}`,
          'unfrozen',
          `出金驳回解冻退回${reason ? `：${reason}` : ''}`,
        );
      } catch (flowError) {
        // 流水失败不影响主流程
      }

      // 出金驳回资金退回，可取金额回升：同步赠金抵押状态（待解锁赠金可自动补升）（真实账户）
      if (locked.accountType === AccountType.REAL) {
        try {
          await this.bonusService.tryUnlockBonus(locked.userId);
        } catch (syncError) {
          // 同步失败不影响驳回主流程
        }
      }

      // F5：出金拒绝（资金退回）推送（异步，不阻塞审核）
      void this.notifyResult(locked, 'rejected', reason);

      return this.toUserDto((await this.findById(id)) as WithdrawalRecordEntity);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /** F4/F5：出金审核结果推送 */
  private async notifyResult(
    record: WithdrawalRecordEntity,
    result: 'approved' | 'rejected',
    reason?: string,
  ): Promise<void> {
    try {
      const currency = await this.notificationService.currencyOf(record.userId);
      const amountText = `${Number(record.amount).toLocaleString('en-US')} ${currency}`;
      if (result === 'approved') {
        await this.notificationService.push({
          userIds: [record.userId],
          templateCode: 'withdraw_paid',
          vars: { amount: amountText },
          bizKey: `withdraw_review:${record.id}`,
          relatedNo: record.orderNo ?? `WD${record.id}`,
        });
      } else {
        const reasonI18n = await this.rejectReasonService.resolveI18n('withdrawal', record.rejectReason || reason);
        await this.notificationService.push({
          userIds: [record.userId],
          templateCode: 'withdraw_rejected',
          // 兜底默认值用英语（其余语言由 varsI18n 按用户语言命中，不再硬编码越南语）
          vars: { reason: reasonI18n?.['en'] ?? (record.rejectReason || reason || '') },
          varsI18n: reasonI18nToVars(reasonI18n),
          bizKey: `withdraw_review:${record.id}`,
          relatedNo: record.orderNo ?? `WD${record.id}`,
        });
      }
    } catch (pushError) {
      // 推送失败不影响审核结果
    }
  }
}
