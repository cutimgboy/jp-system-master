import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CheckinRecordEntity, CheckinClaimEntity } from './entities/checkin-record.entity';
import { CampaignConfigEntity } from '../rebate/entities/campaign-config.entity';
import { taskNameI18nVars } from './task-name-i18n';
import { UserEntity } from '../user/entities/user.entity';
import { TradeOrderEntity, AccountType as OrderAccountType, OrderStatus } from '../user/entities/trade-order.entity';
import { BonusService } from '../user/services/bonus.service';
import { BonusSource } from '../user/entities/bonus-flow-record.entity';
import { NotificationService } from '../notification/notification.service';

/** 打卡档位静态定义（与 APP 端 frontend/src/mock/checkinData.ts CHECKIN_REWARDS 一一对应；target=0 表示全勤档=当月实际天数） */
export interface CheckinTierDef {
  id: string;
  name: string;
  subtitle: string;
  /** 目标打卡天数，0 表示全勤档（=当月实际天数） */
  target: number;
  reward: number;
}

export const CHECKIN_TIERS: CheckinTierDef[] = [
  { id: 'checkin-7', name: '累计签到7天', subtitle: '小试牛刀，建立日常看盘好习惯', target: 7, reward: 1.0 },
  { id: 'checkin-14', name: '累计签到14天', subtitle: '渐入佳境，培养每日盯盘好习惯', target: 14, reward: 2.0 },
  { id: 'checkin-25', name: '累计签到25天', subtitle: '坚持到底，让自律成为盈利基石', target: 25, reward: 3.0 },
  { id: 'checkin-full', name: '本月全部打卡', subtitle: '满勤王者，解锁本月最高全勤奖', target: 0, reward: 5.0 },
];
const TIER_BY_ID = new Map(CHECKIN_TIERS.map((tier) => [tier.id, tier]));

const pad2 = (n: number) => String(n).padStart(2, '0');
const fmtTime = (date: Date | string | null | undefined) => {
  if (!date) return '';
  const d = new Date(date);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
};
const monthKeyOf = (date: Date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
const dateKeyOf = (date: Date) => `${monthKeyOf(date)}-${pad2(date.getDate())}`;
const daysInMonthOf = (now: Date) => new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

export interface CheckinTierRuntime {
  id: string;
  name: string;
  subtitle: string;
  reward: number;
  status: 'claimed' | 'claimable' | 'todo';
  progressTarget: number;
}

@Injectable()
export class CheckinService {
  private readonly logger = new Logger(CheckinService.name);

  constructor(
    @InjectRepository(CheckinRecordEntity)
    private readonly recordRepository: Repository<CheckinRecordEntity>,
    @InjectRepository(CheckinClaimEntity)
    private readonly claimRepository: Repository<CheckinClaimEntity>,
    @InjectRepository(CampaignConfigEntity)
    private readonly configRepository: Repository<CampaignConfigEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(TradeOrderEntity)
    private readonly orderRepository: Repository<TradeOrderEntity>,
    private readonly bonusService: BonusService,
    private readonly notificationService: NotificationService,
  ) {}

  // ── 配置（campaign_configs：campaignKey='checkin'/'checkin_tiers'）──

  async isEnabled(): Promise<boolean> {
    const row = await this.configRepository.findOne({
      where: { campaignKey: 'checkin', configKey: 'enabled' },
    });
    return row ? Number(row.value) > 0 : true;
  }

  async setEnabled(enabled: boolean): Promise<void> {
    const row = await this.configRepository.findOne({
      where: { campaignKey: 'checkin', configKey: 'enabled' },
    });
    if (row) {
      row.value = enabled ? 1 : 0;
      await this.configRepository.save(row);
    } else {
      await this.configRepository.save(
        this.configRepository.create({ campaignKey: 'checkin', configKey: 'enabled', value: enabled ? 1 : 0 }),
      );
    }
  }

  /** 档位奖励配置（campaignKey='checkin_tiers'，configKey=tierId 覆盖默认值） */
  async getTierRewards(): Promise<Map<string, number>> {
    const rows = await this.configRepository.find({ where: { campaignKey: 'checkin_tiers' } });
    const map = new Map<string, number>();
    for (const row of rows) {
      if (TIER_BY_ID.has(row.configKey)) map.set(row.configKey, Number(row.value));
    }
    return map;
  }

  async saveTierReward(tierId: string, reward: number): Promise<number> {
    const def = TIER_BY_ID.get(tierId);
    if (!def) {
      throw new NotFoundException('档位不存在');
    }
    const value = Number(reward);
    if (!Number.isFinite(value) || value < 0) {
      throw new BadRequestException('奖励金额必须 ≥ 0');
    }
    const row = await this.configRepository.findOne({
      where: { campaignKey: 'checkin_tiers', configKey: tierId },
    });
    if (row) {
      row.value = value;
      await this.configRepository.save(row);
    } else {
      await this.configRepository.save(
        this.configRepository.create({ campaignKey: 'checkin_tiers', configKey: tierId, value }),
      );
    }
    return value;
  }

  // ── 内部工具 ──

  private progressTargetOf(tier: CheckinTierDef, now: Date): number {
    return tier.target === 0 ? daysInMonthOf(now) : tier.target;
  }

  /** 补签资格：已完成 ≥1 笔真实平仓交易（与 APP「补签条件：完成 1 笔真实交易」一致） */
  private async hasRealTrade(userId: number): Promise<boolean> {
    const count = await this.orderRepository.count({
      where: { userId, accountType: OrderAccountType.REAL, status: OrderStatus.CLOSED },
    });
    return count > 0;
  }

  private async checkedCountOf(userId: number, month: string): Promise<number> {
    return this.recordRepository.count({ where: { userId, month } });
  }

  // ── APP 端运行时 ──

  /** APP 端打卡运行时（日历 + 档位进度 + 领取状态） */
  async getRuntime(userId: number) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    return this.buildRuntime(userId);
  }

  private async buildRuntime(userId: number) {
    const now = new Date();
    const month = monthKeyOf(now);
    const enabled = await this.isEnabled();
    const tierRewards = await this.getTierRewards();

    const [records, claims, makeupToday, makeupUnlocked] = await Promise.all([
      this.recordRepository.find({ where: { userId, month }, order: { day: 'ASC' } }),
      this.claimRepository.find({ where: { userId, month } }),
      this.recordRepository.findOne({ where: { userId, month, isMakeup: 1, makeupDate: dateKeyOf(now) } }),
      this.hasRealTrade(userId),
    ]);

    const checkedDays = records.map((record) => record.day);
    const checkedCount = checkedDays.length;
    const claimedIds = claims.map((claim) => claim.tierId);

    const rewards: CheckinTierRuntime[] = CHECKIN_TIERS.map((tier) => {
      const progressTarget = this.progressTargetOf(tier, now);
      const status: CheckinTierRuntime['status'] = claimedIds.includes(tier.id)
        ? 'claimed'
        : checkedCount >= progressTarget
          ? 'claimable'
          : 'todo';
      return {
        id: tier.id,
        name: tier.name,
        subtitle: tier.subtitle,
        reward: tierRewards.get(tier.id) ?? tier.reward,
        status: enabled ? status : 'todo',
        progressTarget,
      };
    });

    return {
      enabled,
      month,
      daysInMonth: daysInMonthOf(now),
      today: now.getDate(),
      checkedDays,
      checkedCount,
      claimedIds,
      lastMakeupDate: makeupToday ? dateKeyOf(now) : '',
      makeupUsedToday: Boolean(makeupToday),
      makeupUnlocked,
      rewards,
    };
  }

  // ── APP 端动作 ──

  /** 今日打卡 */
  async checkin(userId: number) {
    if (!(await this.isEnabled())) {
      throw new BadRequestException('活动未启用，暂无法打卡');
    }
    const now = new Date();
    const month = monthKeyOf(now);
    const day = now.getDate();
    const exists = await this.recordRepository.findOne({ where: { userId, month, day } });
    if (exists) {
      throw new BadRequestException('今日已打卡');
    }
    try {
      await this.recordRepository.save(
        this.recordRepository.create({ userId, month, day, isMakeup: 0, makeupDate: null }),
      );
    } catch (error: any) {
      // 并发打卡撞 (userId, month, day) 唯一索引：转译为业务提示，避免 500
      if (error?.code === 'ER_DUP_ENTRY' || error?.errno === 1062 || error?.driverError?.code === 'ER_DUP_ENTRY') {
        throw new BadRequestException('今日已打卡');
      }
      throw error;
    }
    // C3：打卡成功推送（异步）
    void (async () => {
      try {
        const count = await this.checkedCountOf(userId, month);
        await this.notificationService.push({
          userIds: [userId],
          templateCode: 'checkin_success',
          vars: { checkedCount: count },
          bizKey: `checkin_success:${userId}:${month}:${day}`,
        });
      } catch (pushError) {
        // 推送失败不影响打卡
      }
    })();
    return { ...(await this.buildRuntime(userId)), message: '打卡成功' };
  }

  /** 补签（仅限过去未打卡日期；每天限 1 次；需完成过 1 笔真实交易） */
  async makeup(userId: number, day: number) {
    if (!(await this.isEnabled())) {
      throw new BadRequestException('活动未启用，暂无法补签');
    }
    const now = new Date();
    const month = monthKeyOf(now);
    const target = Number(day);
    if (!Number.isInteger(target) || target < 1 || target >= now.getDate()) {
      throw new BadRequestException('补签仅限本月已过去的日期');
    }
    const exists = await this.recordRepository.findOne({ where: { userId, month, day: target } });
    if (exists) {
      throw new BadRequestException('该日期已打卡，无需补签');
    }
    const makeupToday = await this.recordRepository.findOne({
      where: { userId, month, isMakeup: 1, makeupDate: dateKeyOf(now) },
    });
    if (makeupToday) {
      throw new BadRequestException('今日补签次数已用完，请明天再来');
    }
    if (!(await this.hasRealTrade(userId))) {
      throw new BadRequestException('补签条件未满足：需先完成 1 笔真实交易');
    }
    try {
      await this.recordRepository.save(
        this.recordRepository.create({
          userId,
          month,
          day: target,
          isMakeup: 1,
          makeupDate: dateKeyOf(now),
        }),
      );
    } catch (error: any) {
      // 并发补签撞唯一索引：转译为业务提示，避免 500
      if (error?.code === 'ER_DUP_ENTRY' || error?.errno === 1062 || error?.driverError?.code === 'ER_DUP_ENTRY') {
        throw new BadRequestException('该日期已打卡，无需补签');
      }
      throw error;
    }
    return { ...(await this.buildRuntime(userId)), message: '补签成功' };
  }

  /** 领取档位奖励：达标校验 → 台账记录 → 赠金入账（活动发放，绕过 20% 上限） */
  async claim(userId: number, tierId: string) {
    const def = TIER_BY_ID.get(tierId);
    if (!def) {
      throw new NotFoundException('奖励档位不存在');
    }
    if (!(await this.isEnabled())) {
      throw new BadRequestException('活动未启用，暂无法领取');
    }
    const now = new Date();
    const month = monthKeyOf(now);

    const [count, claimed, tierRewards] = await Promise.all([
      this.checkedCountOf(userId, month),
      this.claimRepository.findOne({ where: { userId, month, tierId } }),
      this.getTierRewards(),
    ]);
    if (claimed) {
      throw new BadRequestException('该档位奖励已领取');
    }
    const progressTarget = this.progressTargetOf(def, now);
    if (count < progressTarget) {
      throw new BadRequestException(`打卡进度未达标（${count}/${progressTarget}），暂不可领取`);
    }

    const amount = tierRewards.get(tierId) ?? def.reward;
    const row = await this.claimRepository.save(
      this.claimRepository.create({ userId, month, tierId, reward: amount }),
    );

    await this.bonusService.grantBonus({
      userId,
      amount,
      source: BonusSource.ACTIVITY,
      entryMode: 'direct',
      bypassCap: true,
      refType: 'activity',
      refId: row.id,
      remark: `本月交易打卡挑战：${def.name}（${month}）`,
    });

    // C5：打卡档位奖励到账推送（异步）
    void (async () => {
      try {
        const currency = await this.notificationService.currencyOf(userId);
        await this.notificationService.push({
          userIds: [userId],
          templateCode: 'checkin_reward_claimed',
          vars: {
            tierName: def.name,
            rewardAmount: this.notificationService.formatUsd(amount, currency),
          },
          // 档位名称按语言翻译（模板各语言文案插值对应语言的档位名，缺失语言回落英文/中文）
          varsI18n: taskNameI18nVars(def.name, 'tierName'),
          bizKey: `checkin_claimed:${row.id}`,
          relatedNo: `CK${row.id}`,
        });
      } catch (pushError) {
        // 推送失败不影响领取
      }
    })();

    return {
      tierId,
      tierName: def.name,
      reward: amount,
      claimedTime: fmtTime(row.claimedTime),
      runtime: await this.buildRuntime(userId),
    };
  }

  // ── 管理端总览 ──

  /** 本月交易打卡挑战总览：campaign 配置 + 档位 + 参与用户 + 奖励明细 */
  async getAdminOverview() {
    const [enabled, tierRewards] = await Promise.all([this.isEnabled(), this.getTierRewards()]);
    const now = new Date();
    const month = monthKeyOf(now);
    const userById = new Map(
      (await this.userRepository.find()).map((user) => [user.id, user]),
    );

    const records = await this.recordRepository.find({ where: { month }, order: { createTime: 'ASC' } });
    const claims = await this.claimRepository.find({ order: { claimedTime: 'DESC' } });

    // 参与用户：本月有打卡记录的用户
    const recordsByUser = new Map<number, CheckinRecordEntity[]>();
    for (const record of records) {
      recordsByUser.set(record.userId, [...(recordsByUser.get(record.userId) ?? []), record]);
    }

    const claimsByUser = new Map<number, CheckinClaimEntity[]>();
    for (const claim of claims) {
      claimsByUser.set(claim.userId, [...(claimsByUser.get(claim.userId) ?? []), claim]);
    }

    const tiersWithReward = CHECKIN_TIERS.map((tier) => ({
      ...tier,
      targetText: tier.target === 0 ? '本月满勤（当月每天均打卡）' : `本月累计打卡 ≥ ${tier.target} 次（含补签）`,
      reward: tierRewards.get(tier.id) ?? tier.reward,
    }));

    const participants = [] as Array<Record<string, unknown>>;
    for (const [userId, userRecords] of recordsByUser.entries()) {
      const user = userById.get(userId);
      if (!user) continue;
      const userClaims = claimsByUser.get(userId) ?? [];
      const monthClaims = userClaims.filter((claim) => claim.month === month);
      const claimedTierIds = new Set(monthClaims.map((claim) => claim.tierId));
      const pendingReward = tiersWithReward.reduce((sum, tier) => {
        if (claimedTierIds.has(tier.id)) return sum;
        return userRecords.length >= this.progressTargetOf(tier, now) ? sum + tier.reward : sum;
      }, 0);
      const lastCheckin = userRecords.reduce<Date | null>(
        (latest, record) => (!latest || record.createTime > latest ? record.createTime : latest),
        null,
      );
      const firstCheckin = userRecords.reduce<Date | null>(
        (earliest, record) => (!earliest || record.createTime < earliest ? record.createTime : earliest),
        null,
      );

      participants.push({
        userId,
        nickname: user.nickname ?? `用户${userId}`,
        joinedTime: fmtTime(firstCheckin),
        monthKey: month,
        monthCount: userRecords.length,
        makeUpCount: userRecords.filter((record) => record.isMakeup === 1).length,
        monthClaimedReward: Math.round(monthClaims.reduce((sum, claim) => sum + Number(claim.reward), 0) * 100) / 100,
        monthPendingReward: Math.round(pendingReward * 100) / 100,
        totalReward: Math.round(userClaims.reduce((sum, claim) => sum + Number(claim.reward), 0) * 100) / 100,
        lastCheckin: fmtTime(lastCheckin),
      });
    }
    participants.sort((a, b) => Number(b.userId) - Number(a.userId));

    // 奖励明细：已领取记录（issued）+ 本月已达标未领取（unclaimed，跨月作废）
    const rewardRecords = [] as Array<Record<string, unknown>>;
    for (const claim of claims) {
      const def = TIER_BY_ID.get(claim.tierId);
      rewardRecords.push({
        id: claim.id,
        campaign: 'checkin' as const,
        userId: claim.userId,
        nickname: userById.get(claim.userId)?.nickname ?? `用户${claim.userId}`,
        source: `${def?.name ?? claim.tierId}（${claim.month}）`,
        taskCategory: null,
        taskName: def?.name ?? claim.tierId,
        month: claim.month,
        amount: Number(claim.reward),
        status: 'issued' as const,
        time: fmtTime(claim.claimedTime),
        note: null,
      });
    }
    // 本月达标未领取（达成时间 = 使累计次数达到目标的那次打卡时间）
    const claimedKeys = new Set(claims.map((claim) => `${claim.userId}:${claim.month}:${claim.tierId}`));
    for (const [userId, userRecords] of recordsByUser.entries()) {
      for (const [tierIndex, tier] of tiersWithReward.entries()) {
        const key = `${userId}:${month}:${tier.id}`;
        if (claimedKeys.has(key)) continue;
        const target = this.progressTargetOf(tier, now);
        if (userRecords.length < target) continue;
        rewardRecords.push({
          id: 200000 + userId * 10 + tierIndex,
          campaign: 'checkin' as const,
          userId,
          nickname: userById.get(userId)?.nickname ?? `用户${userId}`,
          source: `${tier.name}（${month}）`,
          taskCategory: null,
          taskName: tier.name,
          month,
          amount: tier.reward,
          status: 'unclaimed' as const,
          time: fmtTime(userRecords[target - 1].createTime),
          note: '已达标，等待用户手动领取',
        });
      }
    }
    rewardRecords.sort((a, b) => String(b.time).localeCompare(String(a.time)));

    return {
      campaign: {
        key: 'checkin',
        name: '本月交易打卡挑战',
        description: '按自然月开展，累计打卡（含补签）达标领取档位赠金，每月重置',
        enabled,
        scope: '全部注册用户',
        budgetNote: '单用户每月上限 = 当月档位奖励合计',
        rules: [
          '按自然月开展，每月自动开启新一期挑战',
          '进度按本月累计打卡次数统计（含补签），非连续签到，断签不影响已累计进度',
          '补签仅限过去日期，每天限 1 次，需完成 1 笔真实交易，补签本身无奖励',
          '达标后需用户手动领取；跨月未领取自动过期作废',
          '奖励为 USD 等值赠金，计入已解锁赠金，不可出金',
        ],
      },
      tiers: tiersWithReward,
      participants,
      records: rewardRecords,
    };
  }

  /**
   * 本月交易打卡挑战数据分析（活动数据 Tab，只读聚合，不触发任务同步）：
   * - summary：参与规模（全量/本月/今日打卡与打卡率）、补签占比、奖励成本（本月已发放/待领取/人均）
   * - tiers：各档位达成人数/达成率/已领取/待领取/金额（指导档位门槛与奖励调优）
   * - daily：本月每日打卡人数与补签次数趋势；monthly：跨月对比
   */
  async getAdminAnalytics() {
    const now = new Date();
    const month = monthKeyOf(now);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const userById = new Map(
      (await this.userRepository.find()).map((user) => [user.id, user]),
    );
    const allRecords = await this.recordRepository.find();
    const monthRecords = allRecords.filter((record) => record.month === month);
    const claims = await this.claimRepository.find();
    const monthClaims = claims.filter((claim) => claim.month === month);
    const tierRewards = await this.getTierRewards();

    const round2 = (value: number) => Math.round(value * 100) / 100;
    const rate = (part: number, base: number) => (base > 0 ? Math.round((part / base) * 1000) / 10 : null);

    const totalParticipants = new Set(allRecords.map((record) => record.userId)).size;
    const monthParticipants = new Set(monthRecords.map((record) => record.userId)).size;
    const todayCheckins = monthRecords.filter((record) => record.day === now.getDate()).length;
    const makeupTotal = monthRecords.filter((record) => record.isMakeup === 1).length;

    // 档位达成：按当月打卡次数（含补签）判定，full 档 = 当月实际天数全打
    const dayCountByUser = new Map<number, number>();
    for (const record of monthRecords) {
      dayCountByUser.set(record.userId, (dayCountByUser.get(record.userId) ?? 0) + 1);
    }
    const claimedByUser = new Map<number, Set<string>>();
    for (const claim of monthClaims) {
      claimedByUser.set(claim.userId, (claimedByUser.get(claim.userId) ?? new Set()).add(claim.tierId));
    }
    const tiers = CHECKIN_TIERS.map((tier) => {
      const target = this.progressTargetOf({ ...tier, target: tier.target }, now);
      const reward = tierRewards.get(tier.id) ?? tier.reward;
      const achievedUsers = [...dayCountByUser.values()].filter((count) => count >= target).length;
      const claimedUsers = [...claimedByUser.values()].filter((set) => set.has(tier.id)).length;
      const claimable = Math.max(achievedUsers - claimedUsers, 0);
      return {
        id: tier.id,
        name: tier.name,
        targetText: tier.target === 0 ? '本月满勤（当月每天均打卡）' : `本月累计打卡 ≥ ${tier.target} 次（含补签）`,
        target,
        reward,
        achievedUsers,
        achievedRate: rate(achievedUsers, monthParticipants),
        claimedUsers,
        claimable,
        claimedAmount: round2(claimedUsers * reward),
        pendingAmount: round2(claimable * reward),
      };
    });

    const monthClaimedAmount = round2(monthClaims.reduce((sum, claim) => sum + Number(claim.reward), 0));
    const pendingAmountTotal = round2(tiers.reduce((sum, tier) => sum + tier.pendingAmount, 0));

    // 本月每日打卡趋势
    const daily = Array.from({ length: daysInMonth }, (_, index) => ({
      day: index + 1,
      checkins: monthRecords.filter((record) => record.day === index + 1).length,
      makeups: monthRecords.filter((record) => record.day === index + 1 && record.isMakeup === 1).length,
    })).filter((item) => item.day <= now.getDate());

    // 跨月对比
    const monthKeys = [...new Set(allRecords.map((record) => record.month))].sort();
    const monthly = monthKeys.map((key) => {
      const keyRecords = allRecords.filter((record) => record.month === key);
      const keyClaims = claims.filter((claim) => claim.month === key);
      return {
        month: key,
        participants: new Set(keyRecords.map((record) => record.userId)).size,
        checkins: keyRecords.length,
        makeups: keyRecords.filter((record) => record.isMakeup === 1).length,
        claimedAmount: round2(keyClaims.reduce((sum, claim) => sum + Number(claim.reward), 0)),
        claimedCount: keyClaims.length,
        isCurrent: key === month,
      };
    });

    return {
      month,
      days_in_month: daysInMonth,
      today: now.getDate(),
      summary: {
        total_participants: totalParticipants,
        month_participants: monthParticipants,
        total_checkins: allRecords.length,
        month_checkins: monthRecords.length,
        today_checkins: todayCheckins,
        /** 今日打卡率：今日打卡人数 / 本月参与用户 */
        today_rate: rate(todayCheckins, monthParticipants),
        makeup_total: makeupTotal,
        /** 补签占比：本月补签打卡 / 本月全部打卡（高说明用户漏卡多，依赖真实交易补签） */
        makeup_rate: rate(makeupTotal, monthRecords.length),
        claimed_amount_total: round2(claims.reduce((sum, claim) => sum + Number(claim.reward), 0)),
        month_claimed_amount: monthClaimedAmount,
        month_pending_amount: pendingAmountTotal,
        /** 人均奖励成本：本月已发放奖励 / 本月参与用户 */
        avg_reward_cost: monthParticipants > 0 ? round2(monthClaimedAmount / monthParticipants) : null,
      },
      tiers,
      daily,
      monthly,
    };
  }
}
