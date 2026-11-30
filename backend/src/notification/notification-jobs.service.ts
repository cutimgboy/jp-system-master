import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { LessThanOrEqual, Repository } from 'typeorm';
import { NotificationService, BroadcastAudience } from './notification.service';
import { ScheduledBroadcastEntity } from './entities/scheduled-broadcast.entity';
import { PushTemplateEntity } from './entities/push-template.entity';
import { BroadcastQueueService } from './broadcast-queue.service';
import { UserEntity } from '../user/entities/user.entity';
import { RedisService } from '../redis/redis.service';
import { UserAccountEntity, AccountType } from '../user/entities/user-account.entity';
import { NewbieTaskClaimEntity, NewbieClaimStatus } from '../campaign/entities/newbie-task-claim.entity';
import { CheckinRecordEntity } from '../campaign/entities/checkin-record.entity';
import { CheckinClaimEntity } from '../campaign/entities/checkin-record.entity';
import { ExchangeRateEntity } from '../exchange-rate/entities/exchange-rate.entity';
import { CampaignConfigEntity } from '../rebate/entities/campaign-config.entity';

const pad2 = (n: number) => String(n).padStart(2, '0');
const dateKeyOf = (date: Date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
const weekKeyOf = (date: Date) => {
  const target = new Date(date.getTime());
  const day = (target.getDay() + 6) % 7;
  target.setDate(target.getDate() - day);
  return dateKeyOf(target);
};

/** 打卡档位最高奖励（与 checkin.service CHECKIN_TIERS 对齐，campaign_configs 'checkin_tiers' 可覆盖） */
const CHECKIN_MAX_REWARD = 5;

/**
 * 定时推送任务（GMT+7 越南时区）：
 * - 每周一 10:00：新手计划剩余待领取提醒 / 新手计划即将过期提醒 / 打卡周提醒
 * - 每月 1 日 10:00：打卡挑战活动发布
 * - 每日 18:00：当日未打卡提醒（仅对本月已有打卡记录的用户）
 */
@Injectable()
export class NotificationJobsService {
  private readonly logger = new Logger(NotificationJobsService.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly broadcastQueue: BroadcastQueueService,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(UserAccountEntity)
    private readonly accountRepository: Repository<UserAccountEntity>,
    @InjectRepository(ScheduledBroadcastEntity)
    private readonly scheduledRepository: Repository<ScheduledBroadcastEntity>,
    @InjectRepository(PushTemplateEntity)
    private readonly templateRepository: Repository<PushTemplateEntity>,
    @InjectRepository(NewbieTaskClaimEntity)
    private readonly newbieClaimRepository: Repository<NewbieTaskClaimEntity>,
    @InjectRepository(CheckinRecordEntity)
    private readonly checkinRecordRepository: Repository<CheckinRecordEntity>,
    @InjectRepository(CheckinClaimEntity)
    private readonly checkinClaimRepository: Repository<CheckinClaimEntity>,
    @InjectRepository(ExchangeRateEntity)
    private readonly exchangeRateRepository: Repository<ExchangeRateEntity>,
    @InjectRepository(CampaignConfigEntity)
    private readonly campaignConfigRepository: Repository<CampaignConfigEntity>,
    private readonly redis: RedisService,
  ) {}

  /**
   * 定时任务分布式锁：多实例部署下同一 cron 只在持有锁的实例执行，
   * 避免重复推送/重复入金提醒（锁 TTL 大于任务最长执行时间，异常崩溃自动过期）。
   */
  private async withCronLock<T>(name: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T | undefined> {
    const lockKey = `cron:notification:${name}`;
    if (!(await this.redis.acquireLock(lockKey, ttlSeconds))) {
      return undefined;
    }
    try {
      return await fn();
    } finally {
      await this.redis.releaseLock(lockKey);
    }
  }

  /** 每周一 10:00（GMT+7） */
  @Cron('0 0 10 * * 1', { timeZone: 'Asia/Ho_Chi_Minh' })
  async weeklyJobs() {
    await this.withCronLock('weekly-jobs', 600, async () => {
      this.logger.log('定时推送（每周一）开始');
      await this.newbieWeeklyRemainder();
      await this.newbieExpiring();
      await this.checkinWeeklyReminder();
      this.logger.log('定时推送（每周一）结束');
    });
  }

  /** 每月 1 日 10:00（GMT+7） */
  @Cron('0 0 10 1 * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async monthlyStart() {
    await this.withCronLock('monthly-start', 600, async () => {
      this.logger.log('定时推送（每月 1 日）开始');
      await this.checkinMonthStarted();
      this.logger.log('定时推送（每月 1 日）结束');
    });
  }

  /** 每日 18:00（GMT+7） */
  @Cron('0 0 18 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async dailyReminder() {
    await this.withCronLock('daily-reminder', 600, async () => {
      await this.checkinDailyReminder();
    });
  }

  /** 运营定时群发：每分钟扫描到期（pending 且 scheduleTime<=now）任务并逐条执行 */
  @Cron(CronExpression.EVERY_MINUTE)
  async scheduledBroadcasts() {
    await this.withCronLock('scheduled-broadcasts', 240, async () => {
      const due = await this.scheduledRepository.find({
        where: { status: 'pending', scheduleTime: LessThanOrEqual(new Date()) },
        order: { scheduleTime: 'ASC' },
        take: 20,
      });
      for (const row of due) {
        await this.executeScheduledBroadcast(row);
      }
    });
  }

  /** 执行单条定时群发：模板校验 → 入广播队列异步发送（状态改 queued 防重复扫描，完成后由队列 worker 回写 sent/failed） */
  private async executeScheduledBroadcast(row: ScheduledBroadcastEntity): Promise<void> {
    try {
      const template = await this.templateRepository.findOne({ where: { templateCode: row.templateCode } });
      if (!template) {
        row.status = 'failed';
        row.failReason = `模板 ${row.templateCode} 不存在`;
        await this.scheduledRepository.save(row);
        return;
      }
      if (!template.isEnabled) {
        row.status = 'failed';
        row.failReason = '模板已停用';
        await this.scheduledRepository.save(row);
        return;
      }
      let audience: BroadcastAudience = { type: row.audienceType as BroadcastAudience['type'] };
      if (row.audienceParam) {
        try {
          const param = JSON.parse(row.audienceParam) as Partial<BroadcastAudience>;
          audience = { ...audience, ...param };
        } catch {
          row.status = 'failed';
          row.failReason = '人群参数解析失败';
          await this.scheduledRepository.save(row);
          return;
        }
      }
      // 入广播队列：状态先改 queued（每分钟扫描器只取 pending），worker 分批发完回写 sent/sentCount
      row.status = 'queued';
      await this.scheduledRepository.save(row);
      await this.broadcastQueue.enqueue({
        templateCode: row.templateCode,
        vars: this.notificationService.buildBroadcastVars(template),
        language: row.language,
        audience,
        taskId: row.id,
      });
      this.logger.log(`定时群发已入队: 任务#${row.id} ${row.templateCode}`);
    } catch (error) {
      row.status = 'failed';
      row.failReason = String(error?.['message'] ?? error).slice(0, 480);
      await this.scheduledRepository.save(row);
      this.logger.error(`定时群发执行失败: 任务#${row.id} ${error?.['message'] ?? error}`);
    }
  }

  /** N2：新手计划剩余待领取（每周一） */
  private async newbieWeeklyRemainder() {
    if (!(await this.isCampaignEnabled('newbie'))) return;
    const claimableRows = await this.newbieClaimRepository.find({
      where: { status: NewbieClaimStatus.CLAIMABLE },
    });
    const rowsByUser = new Map<number, NewbieTaskClaimEntity[]>();
    for (const row of claimableRows) {
      rowsByUser.set(row.userId, [...(rowsByUser.get(row.userId) ?? []), row]);
    }
    if (!rowsByUser.size) return;
    await this.notificationService.loadRates();
    const weekKey = weekKeyOf(new Date());
    for (const [userId, rows] of rowsByUser.entries()) {
      const totalUsd = rows.reduce((sum, row) => sum + Number(row.reward), 0);
      if (!(totalUsd > 0)) continue;
      const currency = await this.currencyOf(userId);
      await this.notificationService.push({
        userIds: [userId],
        templateCode: 'newbie_weekly_remainder',
        vars: { remainAmount: this.notificationService.formatUsd(totalUsd, currency) },
        bizKey: `newbie_weekly:${userId}:${weekKey}`,
      });
    }
    this.logger.log(`新手周提醒完成：${rowsByUser.size} 人`);
  }

  /** N5：新手计划 3 天内过期提醒（每周一） */
  private async newbieExpiring() {
    if (!(await this.isCampaignEnabled('newbie'))) return;
    const users = await this.userRepository.find({ where: { status: 1 } });
    const claimableRows = await this.newbieClaimRepository.find({
      where: { status: NewbieClaimStatus.CLAIMABLE },
    });
    const remainByUser = new Map<number, number>();
    for (const row of claimableRows) {
      remainByUser.set(row.userId, (remainByUser.get(row.userId) ?? 0) + Number(row.reward));
    }
    await this.notificationService.loadRates();
    for (const user of users) {
      const remainUsd = remainByUser.get(user.id) ?? 0;
      if (!(remainUsd > 0)) continue;
      const start = user.createTime ? new Date(user.createTime) : null;
      if (!start) continue;
      const daysLeft = Math.ceil((start.getTime() + 30 * 86400000 - Date.now()) / 86400000);
      if (daysLeft < 0 || daysLeft > 3) continue;
      const currency = await this.currencyOf(user.id);
      await this.notificationService.push({
        userIds: [user.id],
        templateCode: 'newbie_expiring',
        vars: {
          daysLeft: Math.max(daysLeft, 0),
          remainAmount: this.notificationService.formatUsd(remainUsd, currency),
        },
        bizKey: `newbie_expiring:${user.id}:${dateKeyOf(new Date())}`,
      });
    }
  }

  /** C2：打卡周提醒（每周一，本月已有打卡记录的用户） */
  private async checkinWeeklyReminder() {
    if (!(await this.isCampaignEnabled('checkin'))) return;
    const now = new Date();
    const month = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
    const records = await this.checkinRecordRepository.find({ where: { month } });
    const countByUser = new Map<number, number>();
    for (const record of records) {
      countByUser.set(record.userId, (countByUser.get(record.userId) ?? 0) + 1);
    }
    const weekKey = weekKeyOf(now);
    for (const [userId, count] of countByUser.entries()) {
      await this.notificationService.push({
        userIds: [userId],
        templateCode: 'checkin_weekly_reminder',
        vars: { checkedCount: count },
        bizKey: `checkin_weekly:${userId}:${weekKey}`,
      });
    }
    this.logger.log(`打卡周提醒完成：${countByUser.size} 人`);
  }

  /** C1：打卡活动月度发布（每月 1 日，全部启用用户） */
  private async checkinMonthStarted() {
    if (!(await this.isCampaignEnabled('checkin'))) return;
    const now = new Date();
    const monthNum = now.getMonth() + 1;
    const users = await this.userRepository.find({ where: { status: 1 } });
    await this.notificationService.loadRates();
    for (const user of users) {
      const currency = await this.currencyOf(user.id);
      await this.notificationService.push({
        userIds: [user.id],
        templateCode: 'checkin_month_started',
        vars: {
          month: monthNum,
          rewardAmount: this.notificationService.formatUsd(await this.maxCheckinReward(), currency),
        },
        bizKey: `checkin_month:${user.id}:${now.getFullYear()}-${pad2(monthNum)}`,
      });
    }
    this.logger.log(`打卡月度发布完成：${users.length} 人`);
  }

  /** C4：当日未打卡提醒（每日 18:00，本月已有打卡且未满勤的用户） */
  private async checkinDailyReminder() {
    if (!(await this.isCampaignEnabled('checkin'))) return;
    const now = new Date();
    const month = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
    const day = now.getDate();
    const records = await this.checkinRecordRepository.find({ where: { month } });
    const byUser = new Map<number, Set<number>>();
    for (const record of records) {
      const set = byUser.get(record.userId) ?? new Set<number>();
      set.add(record.day);
      byUser.set(record.userId, set);
    }
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    for (const [userId, days] of byUser.entries()) {
      if (days.has(day)) continue;
      if (days.size >= daysInMonth) continue; // 已满勤无需提醒
      await this.notificationService.push({
        userIds: [userId],
        templateCode: 'checkin_daily_reminder',
        bizKey: `checkin_daily:${userId}:${dateKeyOf(now)}`,
      });
    }
  }

  private async isCampaignEnabled(key: 'newbie' | 'checkin'): Promise<boolean> {
    const row = await this.campaignConfigRepository.findOne({
      where: { campaignKey: key, configKey: 'enabled' },
    });
    return row ? Number(row.value) > 0 : true;
  }

  private async maxCheckinReward(): Promise<number> {
    const rows = await this.campaignConfigRepository.find({ where: { campaignKey: 'checkin_tiers' } });
    let max = CHECKIN_MAX_REWARD;
    for (const row of rows) {
      max = Math.max(max, Number(row.value) || 0);
    }
    return max;
  }

  private async currencyOf(userId: number): Promise<string> {
    const account = await this.accountRepository.findOne({
      where: { userId, accountType: AccountType.REAL },
    });
    return account?.currency ?? 'VND';
  }
}
