import { RejectReasonService, reasonI18nToVars } from '../common/reject-reason.service';
import { assertReviewerId } from '../common/reviewer-id';
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, DataSource, EntityManager } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { RebateRecordEntity, REBATE_STATUS } from './entities/rebate-record.entity';
import { RebateConfigEntity } from './entities/rebate-config.entity';
import { InviteRewardClaimEntity } from './entities/invite-reward-claim.entity';
import { RebateFreezeEntity } from './entities/rebate-freeze.entity';
import { CampaignConfigEntity } from './entities/campaign-config.entity';
import { UserEntity } from '../user/entities/user.entity';
import { UserLoginLogEntity } from '../user/entities/user-login-log.entity';
import { UserIdentityEntity } from '../user/entities/user-identity.entity';
import { UserAccountEntity, AccountType } from '../user/entities/user-account.entity';
import { FundFlowType, FundFlowDirection } from '../user/entities/fund-flow.entity';
import { AccountService } from '../user/services/account.service';
import { BonusService } from '../user/services/bonus.service';
import { TradeOrderEntity, OrderStatus, OrderResult, TradeType } from '../user/entities/trade-order.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { WithdrawalRecordEntity } from '../withdrawal/entities/withdrawal-record.entity';
import { ExchangeRateEntity } from '../exchange-rate/entities/exchange-rate.entity';
import { NotificationService } from '../notification/notification.service';
import { RedisService } from '../redis/redis.service';

/** 默认全局返佣比例（%） */
export const DEFAULT_REBATE_RATE = 15;
/** 邀请档位默认奖励金额（USD） */
const DEFAULT_LEVEL_REWARDS: Record<number, number> = { 1: 5, 2: 25, 3: 80 };
/** 档位达成条件：单笔入金（USD）下限 + 真实有效交易（已平仓）笔数下限 */
export const LEVEL_CONDITIONS: Record<number, { deposit: number; trades: number }> = {
  1: { deposit: 50, trades: 5 },
  2: { deposit: 200, trades: 30 },
  3: { deposit: 500, trades: 100 },
};
const levelConditionText = (level: number) =>
  `单笔入金 ≥ ${LEVEL_CONDITIONS[level].deposit} USD 且有效交易 ≥ ${LEVEL_CONDITIONS[level].trades} 笔`;
/** 归因有效期：绑定后 10 年内好友交易计入邀请人 */
const ATTRIBUTION_YEARS = 10;

const p2 = (n: number) => String(n).padStart(2, '0');

const fmtTime = (time: Date | string | null | undefined): string => {
  if (!time) return '';
  const d = typeof time === 'string' ? new Date(time) : time;
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
};

/** 取周一 00:00（自然周起点） */
const mondayOf = (date: Date): Date => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};

const dateStr = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

/** ISO 周次标签，如 2026-W44 */
const isoWeekLabel = (monday: Date): string => {
  const target = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate());
  target.setDate(target.getDate() + 3); // 本周周四（ISO 周所属年）
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  firstThursday.setDate(firstThursday.getDate() - ((firstThursday.getDay() + 6) % 7) + 3);
  const week = 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 24 * 3600 * 1000));
  return `${target.getFullYear()}-W${p2(week)}`;
};

export interface WeekRange {
  weekLabel: string; // 2026-W44
  start: string; // YYYY-MM-DD（周一）
  end: string; // YYYY-MM-DD（周日）
  startDateTime: Date;
  endDateTime: Date; // 不含（下一周一 00:00）
}

export const weekRangeOfMonday = (monday: Date): WeekRange => {
  const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate());
  const endDate = new Date(start.getTime() + 7 * 24 * 3600 * 1000);
  const endSunday = new Date(start.getTime() + 6 * 24 * 3600 * 1000);
  return {
    weekLabel: isoWeekLabel(start),
    start: dateStr(start),
    end: dateStr(endSunday),
    startDateTime: start,
    endDateTime: endDate,
  };
};

/** 友好周标签：W44（10/26 - 11/01） */
const friendlyWeekLabel = (range: WeekRange): string =>
  `W${range.weekLabel.split('-W')[1]}（${range.start.slice(5).replace('-', '/')} - ${range.end.slice(5).replace('-', '/')}）`;

/** 可疑邀请风险链路（与 admin mock operations.InviteRiskChain 同构） */
export interface InviteRiskChainDto {
  inviterId: number;
  inviterNickname: string;
  /** 可疑被邀请人数 */
  suspiciousFriends: number;
  /** 被邀请总数 */
  totalFriends: number;
  /** 同设备（User-Agent 一致）关联好友数 */
  sameDeviceCount: number;
  /** 同 IP 关联好友数 */
  sameIpCount: number;
  /** KYC 证件号重复好友数 */
  duplicatedIdCount: number;
  riskLevel: 'high' | 'mid';
  evidence: string;
  detectedTime: string;
}

/** 好友资产快照（邀请关系维度聚合，USD 口径：入金/出金/订单金额字段即账户计价） */
interface FriendSnapshot {
  friendId: number;
  friendNickname: string;
  friendPhone: string;
  registerChannel: 'google' | 'facebook' | 'phone' | 'email';
  attributedTime: string;
  registerTime: string;
  level: number;
  inviteValid: boolean;
  maxSingleDeposit: number;
  tradeCount: number;
  netDeposit: number;
  totalDeposit: number;
  totalWithdrawal: number;
  totalProfitLoss: number;
  customerLoss: number;
  weekRebate: number;
  monthRebate: number;
  hasRealTrade: boolean;
  weeklyRecords: Array<{
    weekLabel: string;
    orderCount: number;
    customerLoss: number;
    rebate: number;
    status: 'unsettled' | 'pending_review' | 'paid';
  }>;
}

@Injectable()
export class RebateService implements OnModuleInit {
  private readonly logger = new Logger(RebateService.name);

  constructor(
    @InjectRepository(RebateRecordEntity)
    private readonly recordRepository: Repository<RebateRecordEntity>,
    @InjectRepository(RebateConfigEntity)
    private readonly configRepository: Repository<RebateConfigEntity>,
    @InjectRepository(InviteRewardClaimEntity)
    private readonly claimRepository: Repository<InviteRewardClaimEntity>,
    @InjectRepository(RebateFreezeEntity)
    private readonly freezeRepository: Repository<RebateFreezeEntity>,
    @InjectRepository(CampaignConfigEntity)
    private readonly campaignConfigRepository: Repository<CampaignConfigEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(UserLoginLogEntity)
    private readonly loginLogRepository: Repository<UserLoginLogEntity>,
    @InjectRepository(UserIdentityEntity)
    private readonly identityRepository: Repository<UserIdentityEntity>,
    @InjectRepository(TradeOrderEntity)
    private readonly orderRepository: Repository<TradeOrderEntity>,
    @InjectRepository(DepositRecordEntity)
    private readonly depositRepository: Repository<DepositRecordEntity>,
    @InjectRepository(WithdrawalRecordEntity)
    private readonly withdrawalRepository: Repository<WithdrawalRecordEntity>,
    @InjectRepository(ExchangeRateEntity)
    private readonly exchangeRateRepository: Repository<ExchangeRateEntity>,
    private readonly dataSource: DataSource,
    private readonly accountService: AccountService,
    private readonly bonusService: BonusService,
    private readonly notificationService: NotificationService,
    private readonly rejectReasonService: RejectReasonService,
    private readonly redis: RedisService,
  ) {}

  /**
   * 可疑邀请风控链路（管理端-邀请风控 Tab）：
   * 基于真实数据计算——users.inviterId 邀请关系 + user_login_logs 最近成功登录（IP / User-Agent）
   * + user_identities 实名证件号；同一邀请人名下好友与同组其他账号（含邀请人）
   * 登录 IP 相同 → 同 IP 可疑，User-Agent 相同 → 同设备可疑，证件号重复 → KYC 实名重复。
   * 某维度无真实数据时该维度计数为 0；无可疑链路返回空数组。
   */
  async getInviteRisk(): Promise<InviteRiskChainDto[]> {
    // 1) 邀请关系分组（无邀请关系直接返回空）
    const linked = await this.userRepository
      .createQueryBuilder('u')
      .select(['u.id AS userId', 'u.nickname AS nickname', 'u.inviterId AS inviterId'])
      .where('u.inviterId IS NOT NULL')
      .getRawMany<{ userId: number; nickname: string | null; inviterId: number }>();
    if (linked.length === 0) return [];

    const friendIdsByInviter = new Map<number, number[]>();
    for (const row of linked) {
      const inviterId = Number(row.inviterId);
      const list = friendIdsByInviter.get(inviterId) ?? [];
      list.push(Number(row.userId));
      friendIdsByInviter.set(inviterId, list);
    }

    const inviterIds = [...friendIdsByInviter.keys()];
    const memberUserIds = [...inviterIds, ...linked.map((row) => Number(row.userId))];
    const [inviterUsers, loginRows, identityRows] = await Promise.all([
      this.userRepository.find({ where: { id: In(inviterIds) }, select: ['id', 'nickname'] }),
      // 2) 涉及用户（邀请人 + 好友）的成功登录记录（同 IP / 同设备证据）
      this.loginLogRepository
        .createQueryBuilder('l')
        .select(['l.userId AS userId', 'l.ip AS ip', 'l.userAgent AS userAgent'])
        .where('l.userId IN (:...ids)', { ids: memberUserIds })
        .andWhere('l.result = 1')
        .orderBy('l.createTime', 'DESC')
        .getRawMany<{ userId: number; ip: string; userAgent: string }>(),
      // 3) 实名证件号（证件重复证据，KYC 实名去重口径）
      this.identityRepository
        .createQueryBuilder('i')
        .select(['i.userId AS userId', 'i.idNumber AS idNumber'])
        .where('i.userId IN (:...ids)', { ids: memberUserIds })
        .getRawMany<{ userId: number; idNumber: string | null }>(),
    ]);

    const nicknameById = new Map<number, string>(
      inviterUsers.map((user): [number, string] => [user.id, user.nickname || `UID ${user.id}`]),
    );
    // 每个用户取最近一次成功登录（已按登录时间倒序，首个即最新）
    const latestLoginByUser = new Map<number, { ip: string; userAgent: string }>();
    for (const row of loginRows) {
      const userId = Number(row.userId);
      if (!latestLoginByUser.has(userId)) {
        latestLoginByUser.set(userId, { ip: (row.ip || '').trim(), userAgent: (row.userAgent || '').trim() });
      }
    }
    const idNumberByUser = new Map<number, string>();
    for (const row of identityRows) {
      const idNumber = (row.idNumber || '').trim();
      if (idNumber) idNumberByUser.set(Number(row.userId), idNumber);
    }

    const detectedTime = fmtTime(new Date());
    const chains: InviteRiskChainDto[] = [];
    for (const [inviterId, friendIds] of friendIdsByInviter) {
      const memberIds = [inviterId, ...friendIds];
      const sameIpFriends = new Set<number>();
      const sameDeviceFriends = new Set<number>();
      const duplicatedIdFriends = new Set<number>();
      for (const friendId of friendIds) {
        const login = latestLoginByUser.get(friendId);
        if (login?.ip && memberIds.some((id) => id !== friendId && latestLoginByUser.get(id)?.ip === login.ip)) {
          sameIpFriends.add(friendId);
        }
        if (
          login?.userAgent &&
          memberIds.some((id) => id !== friendId && latestLoginByUser.get(id)?.userAgent === login.userAgent)
        ) {
          sameDeviceFriends.add(friendId);
        }
        const idNumber = idNumberByUser.get(friendId);
        if (idNumber && memberIds.some((id) => id !== friendId && idNumberByUser.get(id) === idNumber)) {
          duplicatedIdFriends.add(friendId);
        }
      }
      const suspiciousFriends = new Set<number>([...sameIpFriends, ...sameDeviceFriends, ...duplicatedIdFriends]);
      if (suspiciousFriends.size === 0) continue;

      const evidenceParts: string[] = [];
      if (sameDeviceFriends.size > 0) {
        evidenceParts.push(`${sameDeviceFriends.size} 名被邀请人与同邀请人下其他账号同设备（User-Agent 一致）`);
      }
      if (sameIpFriends.size > 0) {
        evidenceParts.push(`${sameIpFriends.size} 名被邀请人登录 IP 与同邀请人下其他账号相同`);
      }
      if (duplicatedIdFriends.size > 0) {
        evidenceParts.push(`${duplicatedIdFriends.size} 名被邀请人实名证件号重复`);
      }

      chains.push({
        inviterId,
        inviterNickname: nicknameById.get(inviterId) ?? `UID ${inviterId}`,
        suspiciousFriends: suspiciousFriends.size,
        totalFriends: friendIds.length,
        sameDeviceCount: sameDeviceFriends.size,
        sameIpCount: sameIpFriends.size,
        duplicatedIdCount: duplicatedIdFriends.size,
        riskLevel: duplicatedIdFriends.size > 0 || suspiciousFriends.size >= 2 ? 'high' : 'mid',
        evidence: evidenceParts.join('；'),
        detectedTime,
      });
    }

    // 高风险在前，同级按可疑人数降序
    return chains.sort((a, b) =>
      a.riskLevel === b.riskLevel ? b.suspiciousFriends - a.suspiciousFriends : a.riskLevel === 'high' ? -1 : 1,
    );
  }

  /** 启动时初始化邀请档位奖励默认配置（幂等） */
  async onModuleInit(): Promise<void> {
    try {
      for (const [level, reward] of Object.entries(DEFAULT_LEVEL_REWARDS)) {
        const key = `L${level}`;
        const exists = await this.campaignConfigRepository.findOne({
          where: { campaignKey: 'invite_levels', configKey: key },
        });
        if (!exists) {
          await this.campaignConfigRepository.save(
            this.campaignConfigRepository.create({ campaignKey: 'invite_levels', configKey: key, value: reward }),
          );
        }
      }
    } catch (error) {
      this.logger.warn(`邀请档位奖励配置初始化失败（可忽略）: ${error?.['message'] ?? error}`);
    }
  }

  // ── 周结算生成 ──

  /** 每周一 00:10 结算上一自然周（周一至周日）被邀请人真实平仓客损，生成周结算单（Redis 分布式锁：多实例仅一台执行，防重复生成结算单/重复发钱） */
  @Cron('0 10 0 * * 1', { name: 'rebate-weekly-settlement' })
  async cronWeeklySettlement(): Promise<void> {
    const lockKey = 'cron:rebate:weekly-settlement';
    if (!(await this.redis.acquireLock(lockKey, 900))) {
      return;
    }
    try {
      const lastMonday = new Date(mondayOf(new Date()).getTime() - 7 * 24 * 3600 * 1000);
      const result = await this.generateWeeklySettlements(dateStr(lastMonday));
      if (result.created > 0) {
        this.logger.log(`定时结算完成：${result.weekLabel} 生成 ${result.created} 张返佣周结算单`);
      }
    } finally {
      await this.redis.releaseLock(lockKey);
    }
  }

  /**
   * 生成指定周（周一为起点，默认上一周）的返佣结算单：
   * 以 users.inviterId 邀请关系为口径，聚合该周内被邀请人真实账户已平仓亏损单金额（客损），
   * 客损 × 适用比例（单独配置优先于全局）= 返佣金额；当周无有效客损的邀请人不生成。
   */
  async generateWeeklySettlements(weekStart?: string): Promise<{ weekLabel: string; created: number }> {
    let monday: Date;
    if (weekStart) {
      monday = new Date(`${weekStart}T00:00:00`);
      if (Number.isNaN(monday.getTime()) || (monday.getDay() + 6) % 7 !== 0) {
        throw new BadRequestException('weekStart 必须为有效日期且是周一（YYYY-MM-DD）');
      }
    } else {
      monday = new Date(mondayOf(new Date()).getTime() - 7 * 24 * 3600 * 1000);
    }
    const range = weekRangeOfMonday(monday);

    // 邀请关系：被邀请人 → 邀请人
    const relations = await this.userRepository
      .createQueryBuilder('u')
      .select('u.id AS friendId')
      .addSelect('u.inviterId AS inviterId')
      .where('u.inviterId IS NOT NULL')
      .getRawMany<{ friendId: number; inviterId: number }>();
    if (!relations.length) {
      return { weekLabel: range.weekLabel, created: 0 };
    }

    const inviterMap = new Map<number, number[]>();
    for (const rel of relations) {
      inviterMap.set(Number(rel.inviterId), [...(inviterMap.get(Number(rel.inviterId)) ?? []), Number(rel.friendId)]);
    }
    const friendIds = relations.map((rel) => Number(rel.friendId));

    // 该周内被邀请人真实账户已平仓亏损单（客损口径）
    const lossRows = await this.orderRepository
      .createQueryBuilder('o')
      .select('o.userId AS userId')
      .addSelect('COUNT(*) AS cnt')
      .addSelect('COALESCE(SUM(o.investmentAmount), 0) AS lossSum')
      .where('o.accountType = :accountType', { accountType: AccountType.REAL })
      .andWhere('o.status = :status', { status: OrderStatus.CLOSED })
      .andWhere('o.result = :result', { result: OrderResult.LOSS })
      .andWhere('o.closeTime >= :start AND o.closeTime < :end', {
        start: range.startDateTime,
        end: range.endDateTime,
      })
      .andWhere('o.userId IN (:...friendIds)', { friendIds })
      .groupBy('o.userId')
      .getRawMany<{ userId: number; cnt: string; lossSum: string }>();
    const lossByFriend = new Map(lossRows.map((row) => [Number(row.userId), row]));
    // 记账币种 → USD 换算系数（订单金额为各账户记账币种口径）
    const usdFactor = await this.getUsdFactorMap(friendIds);

    // 已存在的结算单（幂等跳过）
    const existing = await this.recordRepository.find({ where: { weekLabel: range.weekLabel } });
    const existingInviterIds = new Set(existing.map((record) => record.inviterId));

    const rates = await this.getRateMap();
    let created = 0;
    for (const [inviterId, friends] of inviterMap.entries()) {
      if (existingInviterIds.has(inviterId)) continue;
      let count = 0;
      let loss = 0;
      for (const friendId of friends) {
        const row = lossByFriend.get(friendId);
        if (!row) continue;
        count += Number(row.cnt);
        loss += Number(row.lossSum) * (usdFactor.get(friendId) ?? 1);
      }
      if (count === 0) continue; // 当周无有效客损不生成
      const rate = rates.get(inviterId) ?? rates.get(0) ?? DEFAULT_REBATE_RATE;
      await this.recordRepository.save(
        this.recordRepository.create({
          inviterId,
          weekLabel: range.weekLabel,
          periodStart: range.start,
          periodEnd: range.end,
          validOrderCount: count,
          customerLoss: Math.round(loss * 100) / 100,
          rebateRate: rate,
          rebateAmount: Math.round(loss * (rate / 100) * 100) / 100,
          // 返佣一律 USD 直发（本地货币展示由资产页币种切换完成），locked_rate 字段废弃，写 1 兼容历史列
          lockedRate: 1,
          status: REBATE_STATUS.PENDING,
        }),
      );
      created += 1;
    }
    return { weekLabel: range.weekLabel, created };
  }

  /**
   * 账户记账币种 → USD 换算系数（每 1 单位记账币种折合 USD）：
   * USD=1；其余按 exchange_rates.ratePerUsd 取倒数（VND≈1/25450）。
   * 订单/入金/出金金额均为账户记账币种口径，返佣聚合前必须折算，避免 VND 账户金额被当 USD 放大。
   * 用户无账户/币种缺失时按 USD（系数 1）兼容历史数据。
   */
  private async getUsdFactorMap(userIds: number[]): Promise<Map<number, number>> {
    const map = new Map<number, number>();
    if (!userIds.length) return map;
    const uniqueIds = Array.from(new Set(userIds));
    const accounts = await this.dataSource.getRepository(UserAccountEntity)
      .createQueryBuilder('a')
      .select('a.userId AS userId')
      .addSelect('a.accountType AS accountType')
      .addSelect('a.currency AS currency')
      .where('a.userId IN (:...ids)', { ids: uniqueIds })
      .getRawMany<{ userId: number; accountType: string; currency: string | null }>();
    // 每用户取币种：真实账户优先，其次任意账户
    const currencyByUser = new Map<number, string | null>();
    for (const account of accounts) {
      const existing = currencyByUser.get(Number(account.userId));
      if (existing === undefined || (account.accountType === AccountType.REAL && existing !== null)) {
        currencyByUser.set(Number(account.userId), account.currency ?? null);
      }
    }
    const rates = await this.exchangeRateRepository.find();
    const factorByCurrency = new Map<string, number>([['USD', 1]]);
    for (const rate of rates) {
      const ratePerUsd = Number(rate.ratePerUsd);
      if (ratePerUsd > 0) {
        factorByCurrency.set(rate.currencyCode, 1 / ratePerUsd);
      }
    }
    for (const userId of uniqueIds) {
      const currency = currencyByUser.get(userId);
      map.set(userId, (currency && factorByCurrency.get(currency)) || 1);
    }
    return map;
  }

  /** 返佣比例映射：0 = 全局默认，其余为邀请人单独配置 */
  private async getRateMap(): Promise<Map<number, number>> {
    const configs = await this.configRepository.find();
    const map = new Map<number, number>();
    for (const config of configs) {
      map.set(config.userId ?? 0, Number(config.rate));
    }
    return map;
  }

  // ── 结算单列表 / 详情 ──

  /** 结算单列表（活动管理-奖励明细 与 审核管理共用，形状对齐前端 RebateRecord） */
  async listRecords(params: { page?: number; limit?: number; week?: string; status?: number }) {
    const safePage = Math.max(Number(params.page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(params.limit) || 20, 1), 200);

    const qb = this.recordRepository.createQueryBuilder('r').orderBy('r.weekLabel', 'DESC').addOrderBy('r.rebateAmount', 'DESC');
    if (params.week && params.week !== 'all') {
      qb.andWhere('r.weekLabel = :week', { week: params.week });
    }
    if (params.status !== undefined && params.status !== null && !Number.isNaN(params.status) && params.status >= 0) {
      qb.andWhere('r.status = :status', { status: params.status });
    }

    const total = await qb.getCount();
    const records = await qb
      .skip((safePage - 1) * safeLimit)
      .take(safeLimit)
      .getMany();

    // 邀请人昵称 / 邀请码（邀请关系串联展示）
    const inviterIds = Array.from(new Set(records.map((record) => record.inviterId)));
    const inviters = inviterIds.length
      ? await this.userRepository.find({ where: { id: In(inviterIds) } })
      : [];
    const inviterById = new Map(inviters.map((user) => [user.id, user]));

    return {
      records: records.map((record) =>
        this.toRecordDto(record, {
          nickname: inviterById.get(record.inviterId)?.nickname ?? '',
          inviteCode: inviterById.get(record.inviterId)?.inviteCode ?? null,
        }),
      ),
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    };
  }

  /** 审核列表（与列表同形状，独立路由语义供审核页调用） */
  async listForReview(params: { page?: number; limit?: number; week?: string; status?: number }) {
    return this.listRecords(params);
  }

  private toRecordDto(
    record: RebateRecordEntity,
    user?: { nickname: string; inviteCode: string | null },
  ) {
    return {
      id: record.id,
      weekLabel: record.weekLabel,
      periodStart: record.periodStart,
      periodEnd: `${record.periodStart} ~ ${record.periodEnd}`,
      userId: record.inviterId,
      userNickname: user?.nickname || `用户${record.inviterId}`,
      userInviteCode: user?.inviteCode ?? null,
      validOrderCount: record.validOrderCount,
      customerLoss: Number(record.customerLoss),
      rebateAmount: Number(record.rebateAmount),
      rebateRate: Number(record.rebateRate),
      lockedRate: Number(record.lockedRate),
      status: record.status,
      reviewerId: record.reviewerId,
      reviewTime: fmtTime(record.reviewTime) || null,
      paidTime: fmtTime(record.paidTime) || null,
      rejectReason: record.rejectReason,
      reverseTime: fmtTime(record.reverseTime) || null,
      reverseReason: record.reverseReason,
    };
  }

  /** 结算单明细：被邀请人本周返佣额度 + 已平仓订单（审核页/返佣页明细弹窗） */
  async getRecordDetail(recordId: number) {
    const record = await this.recordRepository.findOne({ where: { id: recordId } });
    if (!record) {
      throw new NotFoundException('返佣结算单不存在');
    }
    const inviter = await this.userRepository.findOne({ where: { id: record.inviterId } });
    const range = weekRangeOfMonday(new Date(`${record.periodStart}T00:00:00`));

    const relations = await this.userRepository
      .createQueryBuilder('u')
      .select('u.id AS friendId')
      .addSelect('u.nickname AS nickname')
      .where('u.inviterId = :inviterId', { inviterId: record.inviterId })
      .getRawMany<{ friendId: number; nickname: string }>();
    const friendIds = relations.map((rel) => Number(rel.friendId));

    // 该周期内被邀请人的真实已平仓订单
    const orders =
      friendIds.length === 0
        ? []
        : await this.orderRepository
            .createQueryBuilder('o')
            .where('o.accountType = :accountType', { accountType: AccountType.REAL })
            .andWhere('o.status = :status', { status: OrderStatus.CLOSED })
            .andWhere('o.closeTime >= :start AND o.closeTime < :end', {
              start: range.startDateTime,
              end: range.endDateTime,
            })
            .andWhere('o.userId IN (:...ids)', { ids: friendIds })
            .orderBy('o.closeTime', 'DESC')
            .getMany();

    // 好友资产快照（累计口径，返佣按本单适用比例）
    const snapshots = await this.buildFriendSnapshots(friendIds, record.inviterId);
    const nicknameById = new Map(relations.map((rel) => [Number(rel.friendId), rel.nickname]));

    return {
      record: this.toRecordDto(record, { nickname: inviter?.nickname ?? '', inviteCode: inviter?.inviteCode ?? null }),
      friends: snapshots.filter((snapshot) => orders.some((order) => order.userId === snapshot.friendId)),
      orders: orders.map((order) => this.toOrderDto(order, nicknameById)),
    };
  }

  // ── 审核流转 ──

  /** 审核流转：approve 通过 / reject 拒绝 / paid 确认发放 / reverse 冲正（风控冻结拦截通过与发放） */
  async reviewRecord(
    recordId: number,
    action: 'approve' | 'reject' | 'paid' | 'reverse',
    reviewerId: number,
    reason?: string,
  ) {
    // 运行时兜底：审核人必须为有效数字 ID（员工 JWT 的 'staff:x' 字符串id 严禁直写 int 列）
    reviewerId = assertReviewerId(reviewerId, '返佣审核');
    const record = await this.recordRepository.findOne({ where: { id: recordId } });
    if (!record) {
      throw new NotFoundException('返佣结算单不存在');
    }
    const frozen = await this.freezeRepository.findOne({ where: { inviterId: record.inviterId } });
    const inviter = await this.userRepository.findOne({ where: { id: record.inviterId } });
    const inviterLabel = `${inviter?.nickname ?? `用户${record.inviterId}`}（UID ${record.inviterId}）`;

    if ((action === 'approve' || action === 'paid') && frozen) {
      throw new BadRequestException(
        `邀请人 ${inviterLabel} 已被风控冻结，禁止审核通过与发放；请先在「邀请好友奖励-邀请风控」解除冻结`,
      );
    }

    if (action === 'approve') {
      if (record.status !== REBATE_STATUS.PENDING) throw new BadRequestException('仅待审核单据可通过审核');
      record.status = REBATE_STATUS.APPROVED;
      record.reviewerId = reviewerId;
      record.reviewTime = new Date();
    } else if (action === 'reject') {
      if (record.status !== REBATE_STATUS.PENDING) throw new BadRequestException('仅待审核单据可拒绝');
      const trimmed = reason?.trim();
      if (!trimmed) throw new BadRequestException('拒绝备注必填');
      record.status = REBATE_STATUS.REJECTED;
      record.reviewerId = reviewerId;
      record.reviewTime = new Date();
      record.rejectReason = trimmed;
    } else if (action === 'paid') {
      if (record.status !== REBATE_STATUS.APPROVED) throw new BadRequestException('仅已审核单据可确认发放');
      record.status = REBATE_STATUS.PAID;
      record.reviewerId = reviewerId;
      record.paidTime = new Date();
    } else {
      if (record.status !== REBATE_STATUS.PAID) throw new BadRequestException('仅已发放单据可冲正');
      const trimmed = reason?.trim();
      if (!trimmed) throw new BadRequestException('冲正原因必填');
      record.status = REBATE_STATUS.REVERSED;
      record.reverseTime = new Date();
      record.reverseReason = trimmed;
    }

    // 状态流转 + 资产入账/扣回同事务：paid 贷记真实余额，reverse 扣回已发放返佣
    const saved = await this.dataSource.transaction(async (manager) => {
      const savedRecord = await manager.save(record);
      if (action === 'paid') {
        await this.settleRebateBalance(savedRecord, 'paid', manager);
      } else if (action === 'reverse') {
        await this.settleRebateBalance(savedRecord, 'reverse', manager);
      }
      return savedRecord;
    });
    // 系统推送（异步，不阻塞审核事务）：paid 到账 / reverse 冲正 / reject 拒绝
    void this.notifyReviewRecord(saved, action, reason);
    return this.toRecordDto(saved, { nickname: inviter?.nickname ?? '', inviteCode: inviter?.inviteCode ?? null });
  }

  /** 审核节点系统推送（R1 到账 / R3 冲正 / V5 拒绝） */
  private async notifyReviewRecord(
    record: RebateRecordEntity,
    action: 'approve' | 'reject' | 'paid' | 'reverse',
    reason?: string,
  ): Promise<void> {
    try {
      if (action === 'paid') {
        const amountText = await this.rebateAmountText(record);
        await this.notificationService.push({
          userIds: [record.inviterId],
          templateCode: 'rebate_paid',
          vars: { rebateAmount: amountText, validOrders: Number(record.validOrderCount) || 0 },
          bizKey: `rebate_paid:${record.id}`,
          relatedNo: `RB${record.id}`,
        });
      } else if (action === 'reverse') {
        const amountText = await this.rebateAmountText(record);
        await this.notificationService.push({
          userIds: [record.inviterId],
          templateCode: 'rebate_reversed',
          vars: { period: record.weekLabel, rebateAmount: amountText },
          bizKey: `rebate_reverse:${record.id}`,
          relatedNo: `RB${record.id}`,
        });
      } else if (action === 'reject') {
        const reasonI18n = await this.rejectReasonService.resolveI18n('rebate', record.rejectReason ?? reason);
        await this.notificationService.push({
          userIds: [record.inviterId],
          templateCode: 'rebate_rejected',
          // 兜底默认值用英语（其余语言由 varsI18n 按用户语言命中，不再硬编码越南语）
          vars: { reason: reasonI18n?.['en'] ?? record.rejectReason ?? reason ?? '' },
          varsI18n: reasonI18nToVars(reasonI18n),
          bizKey: `rebate_reject:${record.id}`,
          relatedNo: `RB${record.id}`,
        });
      }
    } catch (error) {
      this.logger.warn(`返佣审核推送失败（不影响审核）: ${error?.['message'] ?? error}`);
    }
  }

  /** 返佣金额展示文本：一律 USD 口径（本地货币换算由资产页币种切换展示完成） */
  private async rebateAmountText(record: RebateRecordEntity): Promise<string> {
    return `${Number(record.rebateAmount).toFixed(2)} USD`;
  }

  /**
   * 返佣发放/冲正入账：结算单金额即为 USD，直接贷记（paid）/扣回（reverse）邀请人
   * 真实账户余额（现金，可提现），不按锁定汇率折算；本地货币显示由资产页币种切换完成。
   * 留痕资金流水（FundFlowType.REBATE，关联单号 RB{id}）
   */
  private async settleRebateBalance(
    record: RebateRecordEntity,
    action: 'paid' | 'reverse',
    manager: EntityManager,
  ): Promise<void> {
    const amountUsd = Math.round(Number(record.rebateAmount) * 100) / 100;
    if (!(amountUsd > 0)) return;

    const account = await manager.findOne(UserAccountEntity, {
      where: { userId: record.inviterId, accountType: AccountType.REAL },
    });
    if (!account) {
      throw new BadRequestException(`邀请人真实账户不存在（UID ${record.inviterId}），无法${action === 'paid' ? '发放返佣' : '冲正扣回'}`);
    }
    if (action === 'reverse' && Number(account.balance) < amountUsd) {
      throw new BadRequestException(
        `邀请人账户余额（${Number(account.balance)}）不足以扣回本单返佣（${amountUsd}），请先核实账户资金`,
      );
    }
    account.balance = Number(account.balance) + (action === 'paid' ? amountUsd : -amountUsd);
    await manager.save(account);
    await this.accountService.recordFlow({
      userId: record.inviterId,
      accountType: AccountType.REAL,
      flowType: FundFlowType.REBATE,
      direction: action === 'paid' ? FundFlowDirection.IN : FundFlowDirection.OUT,
      amount: amountUsd,
      relatedNo: `RB${record.id}`,
      remark:
        action === 'paid'
          ? `交易返佣发放（${record.weekLabel}，USD ${amountUsd}）`
          : `交易返佣冲正扣回（${record.weekLabel}，USD ${amountUsd}）`,
      manager,
    });
  }

  // ── 比例配置 ──

  /** 返佣比例配置：全局默认 + 邀请人单独覆盖 */
  async getConfig() {
    const configs = await this.configRepository.find();
    const globalRow = configs.find((config) => config.userId === null);
    const overrides: Record<number, number> = {};
    for (const config of configs) {
      if (config.userId !== null) overrides[config.userId] = Number(config.rate);
    }
    return {
      globalRate: globalRow ? Number(globalRow.rate) : DEFAULT_REBATE_RATE,
      overrides,
    };
  }

  /** 保存比例配置：传 userId 为邀请人单独配置，否则为全局默认 */
  async saveConfig(data: { rate: number; userId?: number | null }) {
    const rate = Number(data.rate);
    if (Number.isNaN(rate) || rate < 0 || rate > 100) {
      throw new BadRequestException('返佣比例必须在 0 - 100 之间');
    }
    if (data.userId != null) {
      const userId = Number(data.userId);
      const row = await this.configRepository.findOne({ where: { userId } });
      if (row) {
        row.rate = rate;
        await this.configRepository.save(row);
      } else {
        await this.configRepository.save(this.configRepository.create({ userId, rate }));
      }
    } else {
      const globalRow = await this.configRepository
        .createQueryBuilder('c')
        .where('c.userId IS NULL')
        .getOne();
      if (globalRow) {
        globalRow.rate = rate;
        await this.configRepository.save(globalRow);
      } else {
        await this.configRepository.save(this.configRepository.create({ userId: null, rate }));
      }
    }
    return this.getConfig();
  }

  // ── 风控冻结 ──

  /** 冻结邀请人列表（存在记录即冻结） */
  async listFrozen() {
    const rows = await this.freezeRepository.find({ order: { frozenAt: 'DESC' } });
    const inviters = rows.length
      ? await this.userRepository.find({ where: { id: In(rows.map((row) => row.inviterId)) } })
      : [];
    const nameById = new Map(inviters.map((user) => [user.id, user.nickname]));
    return {
      ids: rows.map((row) => row.inviterId),
      chains: rows.map((row) => ({
        inviterId: row.inviterId,
        inviterNickname: nameById.get(row.inviterId) ?? `用户${row.inviterId}`,
        reason: row.reason,
        frozenAt: fmtTime(row.frozenAt),
      })),
    };
  }

  /** 冻结/解除冻结（存在记录即冻结，解除删除记录） */
  async setFrozen(inviterId: number, frozen: boolean, operatorId: number, reason?: string) {
    const inviter = await this.userRepository.findOne({ where: { id: inviterId } });
    if (!inviter) {
      throw new NotFoundException('邀请人不存在');
    }
    const existing = await this.freezeRepository.findOne({ where: { inviterId } });
    if (frozen) {
      if (!existing) {
        await this.freezeRepository.save(
          this.freezeRepository.create({ inviterId, reason: reason?.trim() || null, frozenBy: operatorId }),
        );
      }
    } else if (existing) {
      await this.freezeRepository.delete(existing.id);
    }
    return this.listFrozen();
  }

  // ── 邀请好友奖励活动 ──

  /** 邀请档位奖励金额配置（L1/L2/L3 → USD） */
  async getLevelRewards(): Promise<Record<number, number>> {
    const rows = await this.campaignConfigRepository.find({ where: { campaignKey: 'invite_levels' } });
    const map: Record<number, number> = { ...DEFAULT_LEVEL_REWARDS };
    for (const row of rows) {
      const level = Number(row.configKey.replace('L', ''));
      if (level >= 1 && level <= 3) map[level] = Number(row.value);
    }
    return map;
  }

  /** 更新邀请档位奖励金额 */
  async saveLevelReward(level: number, reward: number) {
    if (![1, 2, 3].includes(level)) {
      throw new BadRequestException('档位仅支持 L1/L2/L3');
    }
    const value = Number(reward);
    if (Number.isNaN(value) || value < 0) {
      throw new BadRequestException('奖励金额必须 ≥ 0');
    }
    const key = `L${level}`;
    const existing = await this.campaignConfigRepository.findOne({
      where: { campaignKey: 'invite_levels', configKey: key },
    });
    if (existing) {
      existing.value = value;
      await this.campaignConfigRepository.save(existing);
    } else {
      await this.campaignConfigRepository.save(
        this.campaignConfigRepository.create({ campaignKey: 'invite_levels', configKey: key, value }),
      );
    }
    return this.getLevelRewards();
  }

  /**
   * 邀请好友奖励活动总览：
   * campaign 配置 + participants（按邀请关系聚合的参与邀请人）+ records（档位奖励明细）
   */
  async getInviteCampaign() {
    const levelRewards = await this.getLevelRewards();
    const relations = await this.userRepository
      .createQueryBuilder('u')
      .select('u.id AS friendId')
      .addSelect('u.inviterId AS inviterId')
      .where('u.inviterId IS NOT NULL')
      .getRawMany<{ friendId: number; inviterId: number }>();

    // 参与用户 = 全部已注册用户（每个注册用户默认生成邀请码、自动参与邀请活动）
    const allUsers = await this.userRepository.find({ order: { createTime: 'DESC' } });
    const userById = new Map(allUsers.map((user) => [user.id, user]));

    const friendIds = relations.map((rel) => Number(rel.friendId));
    const snapshots = await this.buildFriendSnapshots(friendIds);
    const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.friendId, snapshot]));

    const claims = await this.claimRepository.find({ order: { createTime: 'DESC' } });
    const claimsByInviter = new Map<number, InviteRewardClaimEntity[]>();
    for (const claim of claims) {
      claimsByInviter.set(claim.userId, [...(claimsByInviter.get(claim.userId) ?? []), claim]);
    }

    // 返佣周结算单（参与用户客损/返佣统计口径）
    const rebateRecords = await this.recordRepository.find();
    const rebatesByInviter = new Map<number, RebateRecordEntity[]>();
    for (const record of rebateRecords) {
      rebatesByInviter.set(record.inviterId, [...(rebatesByInviter.get(record.inviterId) ?? []), record]);
    }

    const participants = allUsers.map((user) => {
      const inviterId = user.id;
      const inviter = userById.get(inviterId);
      const friends = relations
        .filter((rel) => Number(rel.inviterId) === inviterId)
        .map((rel) => snapshotById.get(Number(rel.friendId)))
        .filter((snapshot): snapshot is FriendSnapshot => Boolean(snapshot));
      const ownClaims = claimsByInviter.get(inviterId) ?? [];
      const claimedLevels = new Set(ownClaims.map((claim) => claim.level));
      const claimable = friends.reduce(
        (sum, friend) =>
          sum +
          [1, 2, 3].reduce(
            (levelSum, level) =>
              levelSum + (friend.level >= level && !claimedLevels.has(level) ? levelRewards[level] ?? 0 : 0),
            0,
          ),
        0,
      );
      const ownRebates = rebatesByInviter.get(inviterId) ?? [];
      const validRebates = ownRebates.filter(
        (record) => record.status !== REBATE_STATUS.REJECTED && record.status !== REBATE_STATUS.REVERSED,
      );
      const rebateStatus: 'unsettled' | 'pending_review' | 'paid' = ownRebates.some(
        (record) => record.status === REBATE_STATUS.PENDING,
      )
        ? 'pending_review'
        : ownRebates.some((record) => record.status === REBATE_STATUS.PAID)
          ? 'paid'
          : 'unsettled';
      return {
        userId: inviterId,
        nickname: inviter?.nickname ?? `用户${inviterId}`,
        inviteCode: inviter?.inviteCode ?? null,
        joinedTime: fmtTime(inviter?.createTime),
        invitedCount: friends.length,
        validCount: friends.filter((friend) => friend.inviteValid).length,
        depositFriends: friends.filter((friend) => friend.totalDeposit > 0).length,
        maxLevel: friends.reduce((max, friend) => Math.max(max, friend.level), 0),
        claimedReward: Math.round(ownClaims.reduce((sum, claim) => sum + Number(claim.amount), 0) * 100) / 100,
        claimableReward: Math.round(claimable * 100) / 100,
        customerLoss: Math.round(validRebates.reduce((sum, record) => sum + Number(record.customerLoss), 0) * 100) / 100,
        rebateAmount: Math.round(validRebates.reduce((sum, record) => sum + Number(record.rebateAmount), 0) * 100) / 100,
        rebateStatus,
      };
    });

    // 奖励明细：已领取记录（落库）+ 当前达成待领取（按档位动态合成）
    const records = [
      ...claims.map((claim) => {
        const friend = snapshotById.get(claim.friendId);
        return {
          id: claim.id,
          campaign: 'invite' as const,
          userId: claim.userId,
          nickname: userById.get(claim.userId)?.nickname ?? `用户${claim.userId}`,
          source: `邀请档位 L${claim.level}`,
          taskCategory: null,
          taskName: `邀请档位 L${claim.level}`,
          friendId: claim.friendId,
          friendNickname: friend?.friendNickname ?? `用户${claim.friendId}`,
          friendNetDepositUsd: friend?.netDeposit ?? null,
          friendTotalDepositUsd: friend?.totalDeposit ?? null,
          friendTotalWithdrawalUsd: friend?.totalWithdrawal ?? null,
          friendTotalProfitLossUsd: friend?.totalProfitLoss ?? null,
          friendCustomerLossUsd: friend?.customerLoss ?? null,
          amount: Number(claim.amount),
          status: 'claimed' as const,
          time: fmtTime(claim.createTime),
          note: `好友 ${friend?.friendNickname ?? `用户${claim.friendId}`} 达成`,
        };
      }),
      ...participants.flatMap((participant) => {
        const ownClaims = new Set((claimsByInviter.get(participant.userId) ?? []).map((claim) => claim.level));
        const inviterFriends = relations
          .filter((rel) => Number(rel.inviterId) === participant.userId)
          .map((rel) => snapshotById.get(Number(rel.friendId)))
          .filter((snapshot): snapshot is FriendSnapshot => Boolean(snapshot));
        return inviterFriends.flatMap((friend) =>
          [1, 2, 3]
            .filter((level) => friend.level >= level && !ownClaims.has(level))
            .map((level) => ({
              id: -(participant.userId * 100 + level),
              campaign: 'invite' as const,
              userId: participant.userId,
              nickname: participant.nickname,
              source: `邀请档位 L${level}`,
              taskCategory: null,
              taskName: `邀请档位 L${level}`,
              friendId: friend.friendId,
              friendNickname: friend.friendNickname,
              friendNetDepositUsd: friend.netDeposit,
              friendTotalDepositUsd: friend.totalDeposit,
              friendTotalWithdrawalUsd: friend.totalWithdrawal,
              friendTotalProfitLossUsd: friend.totalProfitLoss,
              friendCustomerLossUsd: friend.customerLoss,
              amount: levelRewards[level] ?? 0,
              status: 'unclaimed' as const,
              time: fmtTime(new Date()),
              note: '已达成，等待用户手动领取',
            })),
        );
      }),
    ];

    return {
      campaign: {
        key: 'invite',
        name: '邀请好友奖励',
        description: '邀请好友注册并入金交易，好友达成档位后邀请人可领取对应奖励',
        enabled: true,
        scope: '全部用户 / 全部地区',
        budgetNote: '档位奖励支出，领取有效期自达成日起 1 年',
        rules: [
          '好友归因有效期：绑定邀请关系起 10 年内有效',
          '档位达成：好友单笔入金与有效交易笔数同时满足对应档位条件',
          '奖励领取有效期：自达成日起 1 年，超期未领自动作废',
          '发放方式：邀请人手动领取，每日结算到账',
        ],
      },
      participants,
      records,
      levelRewards,
    };
  }

  /**
   * 邀请好友活动数据分析（活动数据 Tab，只读聚合）：
   * - summary：裂变规模（邀请人/被邀数/K因子）/有效邀请率/奖励成本与待领取/被邀用户入金与 ROI
   * - funnel：被邀用户 KYC/入金/真实交易转化（user_lifecycle_ds 口径）
   * - level_stats：L1/L2/L3 档位达成/领取/待领取（指导档位门槛与奖励调优）
   * - daily：被邀注册与奖励领取日趋势；top_inviters：邀请人数 Top10
   */
  async getInviteCampaignAnalytics() {
    const levelRewards = await this.getLevelRewards();
    const relations = await this.userRepository
      .createQueryBuilder('u')
      .select('u.id AS friendId')
      .addSelect('u.inviterId AS inviterId')
      .where('u.inviterId IS NOT NULL')
      .getRawMany<{ friendId: number; inviterId: number }>();
    const friendIds = relations.map((rel) => Number(rel.friendId));
    const snapshots = friendIds.length ? await this.buildFriendSnapshots(friendIds) : [];
    const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.friendId, snapshot]));
    const claims = await this.claimRepository.find();

    const round2 = (value: number) => Math.round(value * 100) / 100;
    const rate = (part: number, base: number) => (base > 0 ? Math.round((part / base) * 1000) / 10 : null);
    const n = (v: unknown) => Number(v) || 0;

    const inviters = new Set(relations.map((rel) => Number(rel.inviterId))).size;
    const invitedTotal = snapshots.length;
    const validTotal = snapshots.filter((snapshot) => snapshot.inviteValid).length;
    const claimedAmount = round2(claims.reduce((sum, claim) => sum + Number(claim.amount), 0));

    // 档位维度统计：达成（好友×档位配对）/ 已领取 / 待领取
    const achievedByLevel = { 1: 0, 2: 0, 3: 0 };
    const claimableByLevel = { 1: 0, 2: 0, 3: 0 };
    let claimableAmount = 0;
    for (const rel of relations) {
      const friend = snapshotById.get(Number(rel.friendId));
      if (!friend) continue;
      const inviterId = Number(rel.inviterId);
      const claimedLevels = new Set(
        claims.filter((claim) => claim.userId === inviterId && claim.friendId === friend.friendId).map((claim) => claim.level),
      );
      for (const level of [1, 2, 3]) {
        if (friend.level >= level) {
          achievedByLevel[level] += 1;
          if (!claimedLevels.has(level)) {
            claimableByLevel[level] += 1;
            claimableAmount += levelRewards[level] ?? 0;
          }
        }
      }
    }

    // 被邀用户资金与行为（快照口径，USD）
    const depositFriends = snapshots.filter((snapshot) => snapshot.totalDeposit > 0);
    const friendsDepositTotal = round2(snapshots.reduce((sum, snapshot) => sum + snapshot.totalDeposit, 0));
    const friendsNetDepositTotal = round2(snapshots.reduce((sum, snapshot) => sum + snapshot.netDeposit, 0));
    const realTradedFriends = snapshots.filter((snapshot) => snapshot.hasRealTrade).length;

    // 被邀用户转化漏斗：入金/真实交易取好友资产快照口径（与 summary 一致）；KYC 唯一来源为生命周期快照
    let kycPassed = 0;
    if (friendIds.length) {
      const funnelRows = await this.claimRepository.query(
        `SELECT SUM(kyc_passed_at IS NOT NULL) AS kyc_passed
         FROM user_lifecycle_ds
         WHERE user_id IN (?)`,
        [friendIds],
      );
      kycPassed = Number(funnelRows?.[0]?.kyc_passed) || 0;
    }

    // 日趋势：被邀注册（归因时间 invitedAt，缺省取注册时间）+ 奖励领取
    const [dailyInvitedRows, dailyClaimRows] = await Promise.all([
      this.userRepository.query(
        `SELECT DATE_FORMAT(COALESCE(invitedAt, createTime), '%Y-%m-%d') AS day, COUNT(*) AS new_invited
         FROM users WHERE inviterId IS NOT NULL
         GROUP BY day ORDER BY day ASC`,
      ),
      this.claimRepository.query(
        `SELECT DATE_FORMAT(create_time, '%Y-%m-%d') AS day,
          COUNT(*) AS claims,
          COALESCE(SUM(amount), 0) AS amount
         FROM invite_reward_claims
         GROUP BY day ORDER BY day ASC`,
      ),
    ]);
    const dayMap = new Map<string, { day: string; new_invited: number; claims: number; claim_amount: number }>();
    for (const row of dailyInvitedRows) {
      dayMap.set(String(row.day), { day: String(row.day), new_invited: n(row.new_invited), claims: 0, claim_amount: 0 });
    }
    for (const row of dailyClaimRows) {
      const day = String(row.day);
      const item = dayMap.get(day) ?? { day, new_invited: 0, claims: 0, claim_amount: 0 };
      item.claims = n(row.claims);
      item.claim_amount = round2(n(row.amount));
      dayMap.set(day, item);
    }

    // TOP 邀请人排行（按被邀人数降序，最多 10）
    const friendsByInviter = new Map<number, FriendSnapshot[]>();
    for (const rel of relations) {
      const friend = snapshotById.get(Number(rel.friendId));
      if (!friend) continue;
      const inviterId = Number(rel.inviterId);
      friendsByInviter.set(inviterId, [...(friendsByInviter.get(inviterId) ?? []), friend]);
    }
    const claimsByInviter = new Map<number, InviteRewardClaimEntity[]>();
    for (const claim of claims) {
      claimsByInviter.set(claim.userId, [...(claimsByInviter.get(claim.userId) ?? []), claim]);
    }
    const allUsers = await this.userRepository.find();
    const userById = new Map(allUsers.map((user) => [user.id, user]));
    const topInviters = [...friendsByInviter.entries()]
      .map(([inviterId, friends]) => {
        const claimedLevels = new Set((claimsByInviter.get(inviterId) ?? []).map((claim) => `${claim.friendId}-${claim.level}`));
        const claimable = friends.reduce(
          (sum, friend) =>
            sum + [1, 2, 3].reduce((levelSum, level) => levelSum + (friend.level >= level && !claimedLevels.has(`${friend.friendId}-${level}`) ? levelRewards[level] ?? 0 : 0), 0),
          0,
        );
        return {
          userId: inviterId,
          nickname: userById.get(inviterId)?.nickname ?? `用户${inviterId}`,
          inviteCode: userById.get(inviterId)?.inviteCode ?? null,
          invitedCount: friends.length,
          validCount: friends.filter((friend) => friend.inviteValid).length,
          friendsDeposit: round2(friends.reduce((sum, friend) => sum + friend.totalDeposit, 0)),
          claimedReward: round2((claimsByInviter.get(inviterId) ?? []).reduce((sum, claim) => sum + Number(claim.amount), 0)),
          claimableReward: round2(claimable),
        };
      })
      .sort((a, b) => b.invitedCount - a.invitedCount || b.friendsDeposit - a.friendsDeposit)
      .slice(0, 10);

    return {
      summary: {
        /** 发起邀请用户数（有被邀关系的邀请人去重） */
        inviters,
        invited_total: invitedTotal,
        /** K 因子：被邀注册数 / 发起邀请人数（人均邀请数） */
        k_factor: inviters > 0 ? Math.round((invitedTotal / inviters) * 10) / 10 : null,
        valid_total: validTotal,
        valid_rate: rate(validTotal, invitedTotal),
        claimed_amount: claimedAmount,
        claimable_amount: round2(claimableAmount),
        /** 被邀用户入金渗透率：有入金好友占比 */
        deposit_rate: rate(depositFriends.length, invitedTotal),
        real_trade_rate: rate(realTradedFriends, invitedTotal),
        friends_deposit_total: friendsDepositTotal,
        friends_net_deposit_total: friendsNetDepositTotal,
        /** ROI：被邀用户净入金 ÷ 已发放档位奖励 */
        roi: claimedAmount > 0 ? Math.round((friendsNetDepositTotal / claimedAmount) * 100) / 100 : null,
      },
      funnel: {
        invited: invitedTotal,
        kyc_passed: kycPassed,
        deposited: depositFriends.length,
        real_traded: realTradedFriends,
        kyc_rate: rate(kycPassed, invitedTotal),
        deposit_rate: rate(depositFriends.length, invitedTotal),
        real_trade_rate: rate(realTradedFriends, invitedTotal),
      },
      level_stats: [1, 2, 3].map((level) => ({
        level,
        name: `L${level}`,
        reward: levelRewards[level] ?? 0,
        achieved: achievedByLevel[level],
        /** 档位达成率：达成好友数 / 被邀好友总数 */
        achieved_rate: rate(achievedByLevel[level], invitedTotal),
        claimed: claims.filter((claim) => claim.level === level).length,
        claimable: claimableByLevel[level],
        claimed_amount: round2(claims.filter((claim) => claim.level === level).reduce((sum, claim) => sum + Number(claim.amount), 0)),
      })),
      daily: [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day)),
      top_inviters: topInviters,
    };
  }

  /**
   * 交易返佣奖励活动数据分析（活动数据 Tab，只读聚合，rebate_records 口径）：
   * - summary：结算规模（单据/邀请人/覆盖周数）、客损与返佣金额（按状态拆分）、结算效率（平均审核/发放时长）
   * - weekly：按结算周聚合客损/应计返佣/已发放（周趋势）
   * - top_inviters：按邀请人聚合客损贡献与返佣收益 Top10
   * 状态：0待审核 1已审核 2已发放 3已拒绝 4已冲正；客损/应计口径排除已拒绝与已冲正单据（与参与用户 Tab 一致）
   */
  async getRebateCampaignAnalytics() {
    const records = await this.recordRepository.find();
    const round2 = (value: number) => Math.round(value * 100) / 100;
    const rate = (part: number, base: number) => (base > 0 ? Math.round((part / base) * 1000) / 10 : null);

    const sumAmount = (rows: RebateRecordEntity[], field: 'customerLoss' | 'rebateAmount') =>
      round2(rows.reduce((sum, row) => sum + Number(row[field]), 0));
    // 有效口径：非已拒绝(3)/已冲正(4)
    const valid = records.filter((row) => row.status !== 3 && row.status !== 4);
    const byStatus = (status: number) => records.filter((row) => row.status === status);

    const customerLossTotal = sumAmount(valid, 'customerLoss');
    const accruedTotal = sumAmount(valid, 'rebateAmount');
    const paidTotal = sumAmount(byStatus(2), 'rebateAmount');
    const pendingTotal = sumAmount(byStatus(0), 'rebateAmount');
    const reviewedTotal = sumAmount(byStatus(1), 'rebateAmount');
    const rejectedTotal = sumAmount(byStatus(3), 'rebateAmount');
    const reversedTotal = sumAmount(byStatus(4), 'rebateAmount');

    // 结算效率：已审核/已发放单据的平均时长（小时）
    const hours = (rows: RebateRecordEntity[], at: (row: RebateRecordEntity) => Date | null) => {
      const spans = rows
        .map((row) => (at(row) ? (new Date(at(row) as Date).getTime() - new Date(row.createTime).getTime()) / 3600000 : null))
        .filter((span): span is number => span !== null && Number.isFinite(span) && span >= 0);
      return spans.length ? Math.round((spans.reduce((sum, span) => sum + span, 0) / spans.length) * 10) / 10 : null;
    };
    const avgReviewHours = hours(records.filter((row) => row.reviewTime), (row) => row.reviewTime);
    const avgPayHours = hours(records.filter((row) => row.paidTime), (row) => row.paidTime);

    // 渗透：有结算单的邀请人 / 发起邀请用户总数
    const inviterIds = [...new Set(records.map((row) => row.inviterId))];
    const [inviterRows] = await this.userRepository.query(
      `SELECT COUNT(DISTINCT inviterId) AS total FROM users WHERE inviterId IS NOT NULL`,
    );
    const inviterTotal = Number(inviterRows?.total) || 0;

    // 周趋势
    const weeklyMap = new Map<string, { week: string; records: number; customer_loss: number; rebate_amount: number; paid_amount: number }>();
    for (const row of valid) {
      const item = weeklyMap.get(row.weekLabel) ?? {
        week: row.weekLabel,
        records: 0,
        customer_loss: 0,
        rebate_amount: 0,
        paid_amount: 0,
      };
      item.records += 1;
      item.customer_loss = round2(item.customer_loss + Number(row.customerLoss));
      item.rebate_amount = round2(item.rebate_amount + Number(row.rebateAmount));
      if (row.status === 2) {
        item.paid_amount = round2(item.paid_amount + Number(row.rebateAmount));
      }
      weeklyMap.set(row.weekLabel, item);
    }

    // TOP 邀请人
    const allUsers = await this.userRepository.find();
    const userById = new Map(allUsers.map((user) => [user.id, user]));
    const topInviters = inviterIds
      .map((inviterId) => {
        const own = records.filter((row) => row.inviterId === inviterId);
        const ownValid = own.filter((row) => row.status !== 3 && row.status !== 4);
        return {
          userId: inviterId,
          nickname: userById.get(inviterId)?.nickname ?? `用户${inviterId}`,
          weeks: new Set(ownValid.map((row) => row.weekLabel)).size,
          records: ownValid.length,
          customerLoss: sumAmount(ownValid, 'customerLoss'),
          rebateAccrued: sumAmount(ownValid, 'rebateAmount'),
          rebatePaid: sumAmount(own.filter((row) => row.status === 2), 'rebateAmount'),
          rebatePending: sumAmount(own.filter((row) => row.status === 0 || row.status === 1), 'rebateAmount'),
        };
      })
      .sort((a, b) => b.customerLoss - a.customerLoss)
      .slice(0, 10);

    return {
      summary: {
        records_total: records.length,
        records_valid: valid.length,
        /** 产生结算单的邀请人数 */
        inviters: inviterIds.length,
        /** 发起邀请用户总数（users.inviterId 非空去重） */
        inviter_total: inviterTotal,
        /** 返佣渗透率：产生结算单邀请人 / 发起邀请用户 */
        inviter_penetration: rate(inviterIds.length, inviterTotal),
        weeks: new Set(valid.map((row) => row.weekLabel)).size,
        customer_loss_total: customerLossTotal,
        accrued_total: accruedTotal,
        paid_total: paidTotal,
        pending_total: pendingTotal,
        reviewed_total: reviewedTotal,
        rejected_total: rejectedTotal,
        reversed_total: reversedTotal,
        /** 已发放占应计比例（%） */
        paid_rate: rate(paidTotal, accruedTotal),
        /** 实际返佣支出率 = 已发放返佣 / 客损（应≈全局比例 15%，验证配置一致性） */
        rebate_ratio: rate(paidTotal, customerLossTotal),
        avg_review_hours: avgReviewHours,
        avg_pay_hours: avgPayHours,
      },
      weekly: [...weeklyMap.values()].sort((a, b) => a.week.localeCompare(b.week)),
      top_inviters: topInviters,
    };
  }

  // ── 用户详情-邀请好友（MockInviteFriend 形状）──

  /** 某邀请人的好友列表（含档位、奖励、交易返佣维度），供用户详情「邀请好友」标签 */
  async listInviteFriends(inviterId: number) {
    const invitees = await this.userRepository.find({
      where: { inviterId },
      order: { invitedAt: 'DESC' },
    });
    const snapshots = await this.buildFriendSnapshots(
      invitees.map((user) => user.id),
      inviterId,
    );
    const claims = await this.claimRepository.find({ where: { userId: inviterId } });
    const claimedByFriend = new Map<number, Set<number>>();
    for (const claim of claims) {
      const set = claimedByFriend.get(claim.friendId) ?? new Set<number>();
      set.add(claim.level);
      claimedByFriend.set(claim.friendId, set);
    }
    const levelRewards = await this.getLevelRewards();

    return invitees.map((invitee) => {
      const snapshot = snapshots.find((item) => item.friendId === invitee.id);
      const claimed = claimedByFriend.get(invitee.id) ?? new Set<number>();
      const level = snapshot?.level ?? 0;
      const claimableLevels = [1, 2, 3].filter((lv) => level >= lv && !claimed.has(lv));
      const claimable = claimableLevels.reduce((sum, lv) => sum + (levelRewards[lv] ?? 0), 0);
      return {
        id: invitee.id,
        inviterId,
        friendId: invitee.id,
        friendNickname: invitee.nickname ?? `用户${invitee.id}`,
        friendPhone: invitee.phone ?? '',
        registerChannel: invitee.googleId
          ? ('google' as const)
          : invitee.facebookId
            ? ('facebook' as const)
            : invitee.phone
              ? ('phone' as const)
              : ('email' as const),
        attributedTime: fmtTime(invitee.invitedAt ?? invitee.createTime),
        registerTime: fmtTime(invitee.createTime),
        level: level as 0 | 1 | 2 | 3,
        levelConditions: [1, 2, 3].map((lv) => `L${lv}：${levelConditionText(lv)}`),
        claimedLevels: Array.from(claimed).sort(),
        claimableReward: claimable > 0 ? Math.round(claimable * 100) / 100 : null,
        rewardStatus: (claimable > 0 || claimed.size === 0 ? 'unclaimed' : 'claimed') as
          | 'claimed'
          | 'unclaimed'
          | 'expired',
        expiredReward: 0,
        inviteValid: isAttributionValid(invitee.invitedAt),
        netDeposit: snapshot?.netDeposit ?? 0,
        totalDeposit: snapshot?.totalDeposit ?? 0,
        totalWithdrawal: snapshot?.totalWithdrawal ?? 0,
        totalProfitLoss: snapshot?.totalProfitLoss ?? 0,
        customerLoss: snapshot?.customerLoss ?? 0,
        weekRebate: snapshot?.weekRebate ?? 0,
        monthRebate: snapshot?.monthRebate ?? 0,
        hasRealTrade: snapshot?.hasRealTrade ?? false,
        weeklyRecords: snapshot?.weeklyRecords ?? [],
      };
    });
  }

  // ── APP 邀请好友奖励（用户端） ──

  /** 返佣汇总（资产总览-累计返佣额度卡片口径）：已发放合计 + 待发放（待审核/已审核）合计 */
  async getRebateSummary() {
    const rows = await this.recordRepository
      .createQueryBuilder('r')
      .select('r.status', 'status')
      .addSelect('COALESCE(SUM(r.rebateAmount), 0)', 'total')
      .addSelect('COUNT(*)', 'cnt')
      .groupBy('r.status')
      .getRawMany<{ status: string; total: string; cnt: string }>();
    let paidTotal = 0;
    let pendingTotal = 0;
    let paidCount = 0;
    let pendingCount = 0;
    for (const row of rows) {
      const status = Number(row.status);
      if (status === REBATE_STATUS.PAID) {
        paidTotal = Number(row.total);
        paidCount = Number(row.cnt);
      } else if (status === REBATE_STATUS.PENDING || status === REBATE_STATUS.APPROVED) {
        pendingTotal += Number(row.total);
        pendingCount += Number(row.cnt);
      }
    }
    return {
      paidTotal: Math.round(paidTotal * 100) / 100,
      pendingTotal: Math.round(pendingTotal * 100) / 100,
      paidCount,
      pendingCount,
    };
  }

  /** 邀请奖励运行时（APP 邀请页）：好友档位进度/可领取 + 奖励汇总 + 返佣汇总 */
  async getInviteRewardsRuntime(userId: number) {
    const invitees = await this.userRepository.find({
      where: { inviterId: userId },
      order: { invitedAt: 'DESC' },
    });
    const snapshots = await this.buildFriendSnapshots(invitees.map((user) => user.id));
    const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.friendId, snapshot]));
    const claims = await this.claimRepository.find({ where: { userId } });
    const claimedByFriend = new Map<number, number[]>();
    for (const claim of claims) {
      claimedByFriend.set(claim.friendId, [...(claimedByFriend.get(claim.friendId) ?? []), claim.level]);
    }
    const levelRewards = await this.getLevelRewards();

    const friends = invitees.map((invitee) => {
      const snapshot = snapshotById.get(invitee.id);
      const achieved = snapshot?.level ?? 0;
      const claimed = claimedByFriend.get(invitee.id) ?? [];
      const claimedSet = new Set(claimed);
      const claimableLevel = [3, 2, 1].find((lv) => achieved >= lv && !claimedSet.has(lv)) ?? 0;
      const targetLevel = [1, 2, 3].find((lv) => !claimedSet.has(lv)) ?? 3;
      const totalEarned = claimed.reduce((sum, lv) => sum + (levelRewards[lv] ?? 0), 0);
      return {
        id: String(invitee.id),
        friendId: invitee.id,
        nickname: invitee.nickname ?? `用户${invitee.id}`,
        depositCurrent: snapshot?.maxSingleDeposit ?? 0,
        depositTarget: LEVEL_CONDITIONS[targetLevel].deposit,
        tradeCurrent: snapshot?.tradeCount ?? 0,
        tradeTarget: LEVEL_CONDITIONS[targetLevel].trades,
        claimedLevels: [...claimed].sort((a, b) => a - b),
        displayLevel: Math.max(achieved, 1),
        status: (claimableLevel > 0 ? 'claimable' : achieved >= 3 ? 'completed' : 'in_progress') as
          | 'in_progress'
          | 'claimable'
          | 'completed',
        claimableLevel,
        claimableReward: claimableLevel > 0 ? levelRewards[claimableLevel] ?? null : null,
        totalEarned,
      };
    });

    // 汇总：邀请奖励已发 / 待领，返佣已发放 / 待结算（待审核 + 待发放）
    const issuedTotal = claims.reduce((sum, claim) => sum + Number(claim.amount), 0);
    const pendingInvite = friends.reduce(
      (sum, friend) => sum + (friend.claimableReward ?? 0),
      0,
    );
    const paidRows = await this.recordRepository.find({ where: { inviterId: userId, status: REBATE_STATUS.PAID } });
    const pendingRows = await this.recordRepository
      .createQueryBuilder('r')
      .where('r.inviterId = :userId', { userId })
      .andWhere('r.status IN (:...statuses)', { statuses: [REBATE_STATUS.PENDING, REBATE_STATUS.APPROVED] })
      .getMany();
    const rebateTotal = paidRows.reduce((sum, record) => sum + Number(record.rebateAmount), 0);
    const pendingRebate = pendingRows.reduce((sum, record) => sum + Number(record.rebateAmount), 0);

    const rateMap = await this.getRateMap();
    const rebateRate = rateMap.get(userId) ?? rateMap.get(0) ?? DEFAULT_REBATE_RATE;
    const tradeFriends = snapshots.map((snapshot) => ({
      id: String(snapshot.friendId),
      friendId: snapshot.friendId,
      nickname: snapshot.friendNickname,
      totalRebate: Math.round(snapshot.customerLoss * (rebateRate / 100) * 100) / 100,
      weekRebate: snapshot.weekRebate,
      monthRebate: snapshot.monthRebate,
    }));

    return {
      summary: {
        issuedTotal: Math.round(issuedTotal * 100) / 100,
        inviteTotal: Math.round(issuedTotal * 100) / 100,
        rebateTotal: Math.round(rebateTotal * 100) / 100,
        pendingTotal: Math.round((pendingInvite + pendingRebate) * 100) / 100,
        grandTotal: Math.round((issuedTotal + rebateTotal) * 100) / 100,
      },
      // 活动规则展示口径：当前邀请人适用的返佣比例 + 后台配置的 L1/L2/L3 档位条件与奖励
      rebateRate,
      levels: [1, 2, 3].map((level) => ({
        level,
        deposit: LEVEL_CONDITIONS[level].deposit,
        trades: LEVEL_CONDITIONS[level].trades,
        reward: Math.round((levelRewards[level] ?? 0) * 100) / 100,
      })),
      friends,
      tradeFriends,
    };
  }

  /**
   * APP 领取邀请档位奖励：
   * 校验归因有效期 / 档位达成 / 未重复领取（更高档已领则低档作废）→
   * 落领取台账 → 现金直发真实余额（可交易可出金，不入赠金台账）→ 邀请奖励资金流水留痕
   * 注：新手启航/每月打卡/交易进阶挑战等活动奖励仍走赠金（待解锁）通道，仅邀请奖励为现金直发。
   */
  async claimInviteReward(userId: number, friendId: number, level: number) {
    if (![1, 2, 3].includes(level)) {
      throw new BadRequestException('奖励档位无效');
    }
    const friend = await this.userRepository.findOne({ where: { id: friendId } });
    if (!friend || Number(friend.inviterId) !== Number(userId)) {
      throw new NotFoundException('邀请关系不存在');
    }
    if (!isAttributionValid(friend.invitedAt)) {
      throw new BadRequestException('邀请归因已过有效期，无法领取');
    }
    const snapshots = await this.buildFriendSnapshots([friendId], userId);
    const snapshot = snapshots[0];
    if (!snapshot || snapshot.level < level) {
      throw new BadRequestException(`好友尚未达成 L${level} 档位条件（${levelConditionText(level)}）`);
    }
    const existing = await this.claimRepository.findOne({ where: { userId, level } });
    if (existing) {
      throw new BadRequestException(`L${level} 档位奖励已领取，请勿重复领取`);
    }
    const higherClaimed = await this.claimRepository
      .createQueryBuilder('c')
      .where('c.userId = :userId', { userId })
      .andWhere('c.level > :level', { level })
      .getOne();
    if (higherClaimed) {
      throw new BadRequestException(`已领取更高档位 L${higherClaimed.level}，低档奖励按活动规则作废`);
    }

    const levelRewards = await this.getLevelRewards();
    const amount = Math.round((levelRewards[level] ?? 0) * 100) / 100;
    if (!(amount > 0)) {
      throw new BadRequestException('该档位奖励金额未配置');
    }
    const claim = await this.claimRepository.save(
      this.claimRepository.create({ userId, friendId, level, amount }),
    );
    // 现金直发真实账户余额（可交易可出金），不入 bonus_pending/bonus_unlocked 赠金口径；
    // 余额增加同事务触发「可取金额 × 4」待解锁赠金补升
    await this.bonusService.creditRealBalance(userId, amount, {
      remark: `邀请好友档位奖励 L${level}（好友 ${snapshot.friendNickname}）`,
    });
    try {
      await this.accountService.recordFlow({
        userId,
        accountType: AccountType.REAL,
        flowType: FundFlowType.INVITE_REWARD,
        direction: FundFlowDirection.IN,
        amount,
        relatedNo: `IR${claim.id}`,
        remark: `邀请好友档位奖励 L${level}（现金入账，可直接交易或提现）`,
      });
    } catch (flowError) {
      this.logger.warn(`邀请奖励资金流水记录失败（不影响入账）: ${flowError?.['message'] ?? flowError}`);
    }
    // I5：邀请奖励到账推送（异步，不阻塞领取）
    void (async () => {
      try {
        const currency = await this.notificationService.currencyOf(userId);
        await this.notificationService.push({
          userIds: [userId],
          templateCode: 'invite_reward_claimed',
          vars: {
            rewardAmount: this.notificationService.formatUsd(amount, currency),
            level,
          },
          bizKey: `invite_claimed:${claim.id}`,
          relatedNo: `IR${claim.id}`,
        });
      } catch (pushError) {
        this.logger.warn(`邀请奖励到账推送失败: ${pushError?.['message'] ?? pushError}`);
      }
    })();
    return {
      id: claim.id,
      level,
      amount,
      reward: amount,
      claimedTime: fmtTime(claim.createTime),
      message: '领取成功，奖励已发放到您的账户',
    };
  }

  // ── 内部聚合 ──

  /**
   * 好友资产快照（批量聚合）：
   * 成功入金/已打款出金 + 真实账户已平仓订单盈亏与客损 + 档位达成 + 近 4 周返佣明细。
   * 传 inviterId 时返佣按该邀请人适用比例计算，周结算状态对齐其周结算单。
   */
  private async buildFriendSnapshots(friendIds: number[], inviterId?: number): Promise<FriendSnapshot[]> {
    if (!friendIds.length) return [];
    const users = await this.userRepository.find({ where: { id: In(friendIds) } });
    const userById = new Map(users.map((user) => [user.id, user]));

    // 成功入金 / 已打款出金
    const depositRows = await this.depositRepository
      .createQueryBuilder('d')
      .select('d.userId AS userId')
      .addSelect('COALESCE(SUM(d.amount), 0) AS total')
      .addSelect('COALESCE(MAX(d.amount), 0) AS maxSingle')
      .where('d.status = 1')
      .andWhere('d.userId IN (:...ids)', { ids: friendIds })
      .groupBy('d.userId')
      .getRawMany<{ userId: number; total: string; maxSingle: string }>();
    const depositByUser = new Map(depositRows.map((row) => [Number(row.userId), row]));

    const withdrawRows = await this.withdrawalRepository
      .createQueryBuilder('w')
      .select('w.userId AS userId')
      .addSelect('COALESCE(SUM(w.amount), 0) AS total')
      .where('w.status = 1')
      .andWhere('w.userId IN (:...ids)', { ids: friendIds })
      .groupBy('w.userId')
      .getRawMany<{ userId: number; total: string }>();
    const withdrawByUser = new Map(withdrawRows.map((row) => [Number(row.userId), row]));

    // 真实账户已平仓订单聚合（笔数 / 盈亏 / 客损 = 亏损单金额）
    const orderRows = await this.orderRepository
      .createQueryBuilder('o')
      .select('o.userId AS userId')
      .addSelect('COUNT(*) AS cnt')
      .addSelect('COALESCE(SUM(o.profitLoss), 0) AS plSum')
      .addSelect(`COALESCE(SUM(CASE WHEN o.result = '${OrderResult.LOSS}' THEN o.investmentAmount ELSE 0 END), 0) AS lossSum`)
      .where('o.accountType = :real')
      .andWhere('o.status = :closed')
      .setParameters({ real: AccountType.REAL, closed: OrderStatus.CLOSED })
      .andWhere('o.userId IN (:...ids)', { ids: friendIds })
      .groupBy('o.userId')
      .getRawMany<{ userId: number; cnt: string; plSum: string; lossSum: string }>();
    const orderByUser = new Map(orderRows.map((row) => [Number(row.userId), row]));

    // 近 4 周逐周客损（本周 + 前 3 周）
    const thisMonday = mondayOf(new Date());
    const weeks: WeekRange[] = [];
    for (let i = 0; i < 4; i++) {
      weeks.push(weekRangeOfMonday(new Date(thisMonday.getTime() - i * 7 * 24 * 3600 * 1000)));
    }
    const earliestStart = weeks[weeks.length - 1].startDateTime;
    const weekLossRows = await this.orderRepository
      .createQueryBuilder('o')
      .select('o.userId AS userId')
      .addSelect(`DATE_FORMAT(o.closeTime, '%Y-%m-%d') AS closeDate`)
      .addSelect('COUNT(*) AS cnt')
      .addSelect('COALESCE(SUM(o.investmentAmount), 0) AS lossSum')
      .where('o.accountType = :real')
      .andWhere('o.status = :closed')
      .andWhere(`o.result = '${OrderResult.LOSS}'`)
      .setParameters({ real: AccountType.REAL, closed: OrderStatus.CLOSED })
      .andWhere('o.closeTime >= :start', { start: earliestStart })
      .andWhere('o.userId IN (:...ids)', { ids: friendIds })
      .groupBy('o.userId')
      .addGroupBy('closeDate')
      .getRawMany<{ userId: number; closeDate: string; cnt: string; lossSum: string }>();

    // 邀请人适用比例（单独配置优先于全局）与周结算单状态
    const rateMap = await this.getRateMap();
    const rebateRate = inviterId ? (rateMap.get(inviterId) ?? rateMap.get(0) ?? DEFAULT_REBATE_RATE) : (rateMap.get(0) ?? DEFAULT_REBATE_RATE);
    const rebateRecords = inviterId
      ? await this.recordRepository.find({ where: { inviterId } })
      : [];
    const recordByWeek = new Map(rebateRecords.map((record) => [record.weekLabel, record]));

    // 记账币种 → USD 换算系数（入金/出金/订单金额为各账户记账币种口径）
    const usdFactor = await this.getUsdFactorMap(friendIds);

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    return friendIds.map((friendId) => {
      // 记账币种 → USD 折算系数（USD 账户=1，VND 账户≈1/25450）
      const factor = usdFactor.get(friendId) ?? 1;
      const user = userById.get(friendId);
      const deposit = depositByUser.get(friendId);
      const withdraw = withdrawByUser.get(friendId);
      const order = orderByUser.get(friendId);
      const maxSingle = deposit ? Number(deposit.maxSingle) * factor : 0;
      const realCount = order ? Number(order.cnt) : 0;
      let level = 0;
      for (const lv of [3, 2, 1]) {
        const condition = LEVEL_CONDITIONS[lv];
        if (maxSingle >= condition.deposit && realCount >= condition.trades) {
          level = lv;
          break;
        }
      }

      const weeklyRecords = weeks
        .map((range) => {
          const rows = weekLossRows.filter(
            (row) => Number(row.userId) === friendId && row.closeDate >= range.start && row.closeDate <= range.end,
          );
          if (!rows.length) return null;
          const loss = rows.reduce((sum, row) => sum + Number(row.lossSum), 0) * factor;
          const record = recordByWeek.get(range.weekLabel);
          const status: 'unsettled' | 'pending_review' | 'paid' =
            record?.status === REBATE_STATUS.PAID
              ? 'paid'
              : record &&
                (record.status === REBATE_STATUS.PENDING || record.status === REBATE_STATUS.APPROVED)
                ? 'pending_review'
                : 'unsettled';
          return {
            weekLabel: friendlyWeekLabel(range),
            orderCount: rows.reduce((sum, row) => sum + Number(row.cnt), 0),
            customerLoss: Math.round(loss * 100) / 100,
            rebate: Math.round(loss * (rebateRate / 100) * 100) / 100,
            status,
          };
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      const weekLoss = weekLossRows
        .filter((row) => Number(row.userId) === friendId && row.closeDate >= weeks[0].start)
        .reduce((sum, row) => sum + Number(row.lossSum), 0) * factor;
      const monthLoss = weekLossRows
        .filter((row) => Number(row.userId) === friendId && new Date(`${row.closeDate}T00:00:00`) >= monthStart)
        .reduce((sum, row) => sum + Number(row.lossSum), 0) * factor;

      const totalDeposit = deposit ? Number(deposit.total) * factor : 0;
      const totalWithdrawal = withdraw ? Number(withdraw.total) * factor : 0;

      return {
        friendId,
        friendNickname: user?.nickname ?? `用户${friendId}`,
        friendPhone: user?.phone ?? '',
        registerChannel: user?.googleId
          ? ('google' as const)
          : user?.facebookId
            ? ('facebook' as const)
            : user?.phone
              ? ('phone' as const)
              : ('email' as const),
        attributedTime: fmtTime(user?.invitedAt ?? user?.createTime),
        registerTime: fmtTime(user?.createTime),
        level,
        inviteValid: isAttributionValid(user?.invitedAt ?? null),
        maxSingleDeposit: Math.round(maxSingle * 100) / 100,
        tradeCount: realCount,
        netDeposit: Math.round((totalDeposit - totalWithdrawal) * 100) / 100,
        totalDeposit: Math.round(totalDeposit * 100) / 100,
        totalWithdrawal: Math.round(totalWithdrawal * 100) / 100,
        totalProfitLoss: order ? Math.round(Number(order.plSum) * factor * 100) / 100 : 0,
        customerLoss: order ? Math.round(Number(order.lossSum) * factor * 100) / 100 : 0,
        weekRebate: Math.round(weekLoss * (rebateRate / 100) * 100) / 100,
        monthRebate: Math.round(monthLoss * (rebateRate / 100) * 100) / 100,
        hasRealTrade: realCount > 0,
        weeklyRecords,
      };
    });
  }

  /** 订单 → 明细弹窗形状（MockOrder 兼容：订单金额即 USD 计价，出资拆分读订单真实字段，存量订单回退全额真实出资） */
  private toOrderDto(order: TradeOrderEntity, nicknameById?: Map<number, string>) {
    return {
      id: order.id,
      userId: order.userId,
      userNickname: nicknameById?.get(order.userId) ?? `用户${order.userId}`,
      accountType: order.accountType,
      stockCode: order.stockCode,
      stockName: order.stockName ?? order.stockCode,
      tradeType: order.tradeType === TradeType.BULL ? 'bull' : 'bear',
      status: order.status,
      result: order.result,
      investmentAmount: Number(order.investmentAmount),
      profitRate: Number(order.profitRate),
      profitLoss: Number(order.profitLoss),
      openRate: 1,
      realCashPortion: Number(order.realCashPortion ?? order.investmentAmount),
      bonusPortion: Number(order.bonusPortion ?? 0),
      bonusDeducted: Number(order.bonusDeducted ?? 0),
      openPrice: order.openPrice != null ? Number(order.openPrice) : null,
      closePrice: order.closePrice != null ? Number(order.closePrice) : null,
      durationSeconds: order.durationSeconds,
      openTime: fmtTime(order.openTime),
      closeTime: fmtTime(order.closeTime),
      priceStale: false,
      manualSettled: false,
      remark: null as string | null,
    };
  }
}

/** 归因是否在有效期内（绑定起 10 年） */
const isAttributionValid = (invitedAt: Date | null): boolean => {
  if (!invitedAt) return false;
  const limit = new Date(invitedAt.getTime());
  limit.setFullYear(limit.getFullYear() + ATTRIBUTION_YEARS);
  return limit.getTime() > Date.now();
};
