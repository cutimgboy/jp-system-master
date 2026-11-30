import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { NewbieTaskClaimEntity, NewbieClaimStatus } from '../campaign/entities/newbie-task-claim.entity';
import { ChallengeTaskClaimEntity, ChallengeClaimStatus } from '../campaign/entities/challenge-task-claim.entity';
import { CheckinRecordEntity, CheckinClaimEntity } from '../campaign/entities/checkin-record.entity';
import { InviteRewardClaimEntity } from '../rebate/entities/invite-reward-claim.entity';
import { RebateRecordEntity } from '../rebate/entities/rebate-record.entity';
import { CampaignConfigEntity } from '../rebate/entities/campaign-config.entity';
import { RewardClaimEntity } from '../reward/entities/reward-claim.entity';
import { UserEntity } from '../user/entities/user.entity';
import { NEWBIE_TASKS } from '../campaign/newbie.service';
import { CHALLENGE_TASKS } from '../campaign/challenge.service';
import { CHECKIN_TIERS } from '../campaign/checkin.service';

const pad2 = (n: number) => String(n).padStart(2, '0');
const fmtTime = (date: Date | string | null | undefined) => {
  if (!date) return '';
  const d = new Date(date);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
};
const round2 = (value: number) => Math.round(value * 100) / 100;

/** 统一奖励台账的活动来源（source 标记活动类型） */
export type RewardLedgerSource = 'newbie' | 'challenge' | 'checkin' | 'invite' | 'reward';

/** 统一奖励台账条目（CampaignRewardRecord 契约的超集，字段缺失用 null） */
export interface RewardLedgerItem {
  id: number;
  source: RewardLedgerSource;
  userId: number;
  nickname: string;
  /** 奖励内容：任务名称 / 邀请档位 / 打卡档位 / 开户奖励 */
  taskName: string | null;
  taskCategory: string | null;
  /** 达成该档位的好友（仅邀请活动） */
  friendId: number | null;
  friendNickname: string | null;
  /** 打卡签到月份（仅打卡活动） */
  month: string | null;
  amount: number;
  /** unclaimed=待领取（未入账）claimed=用户已领取 issued=系统已发放 */
  status: 'unclaimed' | 'claimed' | 'issued';
  time: string;
  note: string | null;
}

export type CampaignRuntimeKey = 'newbie' | 'challenge' | 'checkin' | 'invite' | 'rebate';

const CAMPAIGN_RUNTIME_NAMES: Record<CampaignRuntimeKey, string> = {
  newbie: '新手启航计划',
  challenge: '交易进阶挑战',
  checkin: '本月交易打卡挑战',
  invite: '邀请好友奖励',
  rebate: '交易返佣奖励',
};

const NEWBIE_TASK_BY_ID = new Map(NEWBIE_TASKS.map((task) => [task.id, task]));
const CHALLENGE_TASK_BY_ID = new Map(CHALLENGE_TASKS.map((task) => [task.id, task]));
const CHECKIN_TIER_BY_ID = new Map(CHECKIN_TIERS.map((tier) => [tier.id, tier]));

/**
 * 管理端-统一奖励台账 / 活动运行时配置
 * 台账：联合查询五类真实发放记录（新手任务/挑战任务/打卡/邀请档位/开户奖励），时间倒序合并
 * 运行时：启停状态（campaign_configs enabled）+ 参与/领取统计；生命周期窗口、参与范围、审计留痕暂无数据源返回 null
 */
@Injectable()
export class AdminRewardsService {
  constructor(
    @InjectRepository(NewbieTaskClaimEntity)
    private readonly newbieClaimRepository: Repository<NewbieTaskClaimEntity>,
    @InjectRepository(ChallengeTaskClaimEntity)
    private readonly challengeClaimRepository: Repository<ChallengeTaskClaimEntity>,
    @InjectRepository(CheckinRecordEntity)
    private readonly checkinRecordRepository: Repository<CheckinRecordEntity>,
    @InjectRepository(CheckinClaimEntity)
    private readonly checkinClaimRepository: Repository<CheckinClaimEntity>,
    @InjectRepository(InviteRewardClaimEntity)
    private readonly inviteClaimRepository: Repository<InviteRewardClaimEntity>,
    @InjectRepository(RebateRecordEntity)
    private readonly rebateRecordRepository: Repository<RebateRecordEntity>,
    @InjectRepository(CampaignConfigEntity)
    private readonly configRepository: Repository<CampaignConfigEntity>,
    @InjectRepository(RewardClaimEntity)
    private readonly rewardClaimRepository: Repository<RewardClaimEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
  ) {}

  /** 统一奖励台账：五类发放记录按时间倒序合并，limit 截断 */
  async getRewardLedger(limit = 200): Promise<RewardLedgerItem[]> {
    const capped = Math.min(Math.max(Math.floor(Number(limit)) || 200, 1), 500);
    const userById = new Map(
      (await this.userRepository.find()).map((user) => [user.id, user.nickname ?? `用户${user.id}`]),
    );
    const nicknameOf = (userId: number) => userById.get(userId) ?? `用户${userId}`;

    const [newbieRows, challengeRows, checkinRows, inviteRows, rewardRows] = await Promise.all([
      this.newbieClaimRepository.find({ order: { id: 'DESC' }, take: capped }),
      this.challengeClaimRepository.find({ order: { id: 'DESC' }, take: capped }),
      this.checkinClaimRepository.find({ order: { id: 'DESC' }, take: capped }),
      this.inviteClaimRepository.find({ order: { id: 'DESC' }, take: capped }),
      this.rewardClaimRepository.find({ order: { id: 'DESC' }, take: capped }),
    ]);

    const items: RewardLedgerItem[] = [];

    // 新手启航计划：claimable=待领取 / claimed=已领取 / expired=过期作废（保留留痕）
    for (const row of newbieRows) {
      const def = NEWBIE_TASK_BY_ID.get(row.taskId);
      const claimed = row.status === NewbieClaimStatus.CLAIMED;
      items.push({
        id: row.id,
        source: 'newbie',
        userId: row.userId,
        nickname: nicknameOf(row.userId),
        taskName: def?.name ?? row.taskId,
        taskCategory: def?.category ?? null,
        friendId: null,
        friendNickname: null,
        month: null,
        amount: Number(row.reward),
        status: claimed ? 'claimed' : 'unclaimed',
        time: fmtTime(claimed ? row.claimedAt ?? row.updateTime : row.updateTime),
        note:
          row.status === NewbieClaimStatus.CLAIMABLE
            ? '已达成，等待用户手动领取'
            : row.status === NewbieClaimStatus.EXPIRED
              ? '活动周期结束未领取，已过期作废'
              : null,
      });
    }

    // 交易进阶挑战：状态口径与新手任务一致（claimable/claimed/expired）
    for (const row of challengeRows) {
      const def = CHALLENGE_TASK_BY_ID.get(row.taskId);
      const claimed = row.status === ChallengeClaimStatus.CLAIMED;
      items.push({
        id: row.id,
        source: 'challenge',
        userId: row.userId,
        nickname: nicknameOf(row.userId),
        taskName: def?.name ?? row.taskId,
        taskCategory: row.periodType,
        friendId: null,
        friendNickname: null,
        month: row.periodType === 'month' ? row.periodKey : null,
        amount: Number(row.reward),
        status: claimed ? 'claimed' : 'unclaimed',
        time: fmtTime(claimed ? row.claimedAt ?? row.updateTime : row.updateTime),
        note:
          row.status === ChallengeClaimStatus.CLAIMABLE
            ? '已达成，等待用户手动领取'
            : row.status === ChallengeClaimStatus.EXPIRED
              ? '周期重置未领取，已过期作废'
              : null,
      });
    }

    // 本月交易打卡挑战：领取即发放（issued），档位奖励按月领取
    for (const row of checkinRows) {
      const tier = CHECKIN_TIER_BY_ID.get(row.tierId);
      items.push({
        id: row.id,
        source: 'checkin',
        userId: row.userId,
        nickname: nicknameOf(row.userId),
        taskName: tier?.name ?? row.tierId,
        taskCategory: null,
        friendId: null,
        friendNickname: null,
        month: row.month,
        amount: Number(row.reward),
        status: 'issued',
        time: fmtTime(row.claimedTime),
        note: null,
      });
    }

    // 邀请好友奖励：好友达成档位后邀请人领取（领取即发放）
    for (const row of inviteRows) {
      items.push({
        id: row.id,
        source: 'invite',
        userId: row.userId,
        nickname: nicknameOf(row.userId),
        taskName: `邀请档位 L${row.level}`,
        taskCategory: null,
        friendId: row.friendId,
        friendNickname: nicknameOf(row.friendId),
        month: null,
        amount: Number(row.amount),
        status: 'claimed',
        time: fmtTime(row.createTime),
        note: null,
      });
    }

    // 开户奖励（reward_claims：demo/real 账户一次性奖励领取）
    for (const row of rewardRows) {
      items.push({
        id: row.id,
        source: 'reward',
        userId: row.userId,
        nickname: nicknameOf(row.userId),
        taskName: `开户奖励（${row.accountType === 'demo' ? '模拟账户' : '真实账户'}）`,
        taskCategory: null,
        friendId: null,
        friendNickname: null,
        month: null,
        amount: Number(row.rewardAmount),
        status: 'issued',
        time: fmtTime(row.claimedAt),
        note: null,
      });
    }

    return items.sort((a, b) => (a.time < b.time ? 1 : -1)).slice(0, capped);
  }

  /** 活动启停：仅 newbie/challenge/checkin 有配置行（configKey='enabled'，缺省启用）；invite/rebate 返回 null 表示不支持 */
  async setCampaignEnabled(key: string, enabled: boolean) {
    const campaignKey = key as CampaignRuntimeKey;
    if (
      !Object.prototype.hasOwnProperty.call(CAMPAIGN_RUNTIME_NAMES, campaignKey) ||
      (campaignKey !== 'newbie' && campaignKey !== 'challenge' && campaignKey !== 'checkin')
    ) {
      return null;
    }
    const existing = await this.configRepository.findOne({
      where: { campaignKey, configKey: 'enabled' },
    });
    if (existing) {
      existing.value = enabled ? 1 : 0;
      await this.configRepository.save(existing);
    } else {
      await this.configRepository.insert({ campaignKey, configKey: 'enabled', value: enabled ? 1 : 0 });
    }
    const participantCount = await this.getParticipantCount(campaignKey);
    const claimStats = await this.getClaimStats(campaignKey);
    return {
      key: campaignKey,
      name: CAMPAIGN_RUNTIME_NAMES[campaignKey],
      enabled,
      paused: !enabled,
      startTime: null as string | null,
      endTime: null as string | null,
      scope: null as null,
      auditLogs: [] as Array<{ id: number; time: string; operator: string; action: string; detail: string }>,
      participantCount,
      claimCount: claimStats.count,
      issuedRewardUsd: claimStats.total,
    };
  }

  /** 活动运行时配置聚合：真实启停 + 参与/领取统计；无数据源字段返回 null（前端展示 '-'） */
  async getCampaignRuntime(key: string) {
    const campaignKey = key as CampaignRuntimeKey;
    if (!Object.prototype.hasOwnProperty.call(CAMPAIGN_RUNTIME_NAMES, campaignKey)) {
      throw new BadRequestException(`不支持的活动标识: ${key}`);
    }

    const [enabled, participantCount, claimStats] = await Promise.all([
      this.getEnabled(campaignKey),
      this.getParticipantCount(campaignKey),
      this.getClaimStats(campaignKey),
    ]);

    return {
      key: campaignKey,
      name: CAMPAIGN_RUNTIME_NAMES[campaignKey],
      /** null = 该活动暂无启停配置（邀请/返佣） */
      enabled,
      paused: enabled === null ? null : !enabled,
      // 定时上下线窗口暂无持久化数据源
      startTime: null as string | null,
      endTime: null as string | null,
      // 参与范围（国家/群体/渠道/排除名单）暂无持久化数据源
      scope: null as null,
      // 配置审计留痕暂无存储
      auditLogs: [] as Array<{ id: number; time: string; operator: string; action: string; detail: string }>,
      participantCount,
      claimCount: claimStats.count,
      issuedRewardUsd: claimStats.total,
    };
  }

  /** 启停状态：newbie/challenge/checkin 读 campaign_configs（缺省启用，与各活动 service 口径一致）；invite/rebate 无配置返回 null */
  private async getEnabled(key: CampaignRuntimeKey): Promise<boolean | null> {
    if (key !== 'newbie' && key !== 'challenge' && key !== 'checkin') return null;
    const row = await this.configRepository.findOne({
      where: { campaignKey: key, configKey: 'enabled' },
    });
    return row ? Number(row.value) > 0 : true;
  }

  /** 参与人数：对应 claim/participant 表 distinct 用户数（邀请/返佣按有邀请关系的邀请人数） */
  private async getParticipantCount(key: CampaignRuntimeKey): Promise<number> {
    switch (key) {
      case 'newbie': {
        const row = await this.newbieClaimRepository
          .createQueryBuilder('c')
          .select('COUNT(DISTINCT c.user_id)', 'cnt')
          .getRawOne<{ cnt: string }>();
        return Number(row?.cnt ?? 0);
      }
      case 'challenge': {
        const row = await this.challengeClaimRepository
          .createQueryBuilder('c')
          .select('COUNT(DISTINCT c.user_id)', 'cnt')
          .getRawOne<{ cnt: string }>();
        return Number(row?.cnt ?? 0);
      }
      case 'checkin': {
        const row = await this.checkinRecordRepository
          .createQueryBuilder('c')
          .select('COUNT(DISTINCT c.user_id)', 'cnt')
          .getRawOne<{ cnt: string }>();
        return Number(row?.cnt ?? 0);
      }
      case 'invite':
      case 'rebate':
        return this.userRepository.count({ where: { inviterId: Not(IsNull()) } });
    }
  }

  /** 领取统计：{ 笔数, 累计发放 USD }（返佣取已发放 status=2） */
  private async getClaimStats(key: CampaignRuntimeKey): Promise<{ count: number; total: number }> {
    const agg = (row: { cnt?: string; total?: string } | undefined) => ({
      count: Number(row?.cnt ?? 0),
      total: round2(Number(row?.total ?? 0)),
    });
    switch (key) {
      case 'newbie':
        return agg(
          await this.newbieClaimRepository
            .createQueryBuilder('c')
            .select('COUNT(*)', 'cnt')
            .addSelect('COALESCE(SUM(c.reward), 0)', 'total')
            .where('c.status = :status', { status: NewbieClaimStatus.CLAIMED })
            .getRawOne(),
        );
      case 'challenge':
        return agg(
          await this.challengeClaimRepository
            .createQueryBuilder('c')
            .select('COUNT(*)', 'cnt')
            .addSelect('COALESCE(SUM(c.reward), 0)', 'total')
            .where('c.status = :status', { status: ChallengeClaimStatus.CLAIMED })
            .getRawOne(),
        );
      case 'checkin':
        return agg(
          await this.checkinClaimRepository
            .createQueryBuilder('c')
            .select('COUNT(*)', 'cnt')
            .addSelect('COALESCE(SUM(c.reward), 0)', 'total')
            .getRawOne(),
        );
      case 'invite':
        return agg(
          await this.inviteClaimRepository
            .createQueryBuilder('c')
            .select('COUNT(*)', 'cnt')
            .addSelect('COALESCE(SUM(c.amount), 0)', 'total')
            .getRawOne(),
        );
      case 'rebate':
        return agg(
          await this.rebateRecordRepository
            .createQueryBuilder('c')
            .select('COUNT(*)', 'cnt')
            .addSelect('COALESCE(SUM(c.rebate_amount), 0)', 'total')
            .where('c.status = :status', { status: 2 })
            .getRawOne(),
        );
    }
  }
}
