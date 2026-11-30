import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RedisService } from '../redis/redis.service';
import { AdminAlertEntity } from './entities/admin-alert.entity';
import { NotifySendLogEntity } from './entities/notify-send-log.entity';
import { NotifyDeadLetterEntity } from './entities/notify-dead-letter.entity';
import { AlertConfigService, ChannelConfig } from './alert-config.service';
import { AlertRoutingService, ResolvedRoute } from './alert-routing.service';
import { AlertRateLimitService } from './alert-ratelimit.service';
import { AlertRenderService } from './alert-render.service';
import { ALERT_QUEUE_KEY, ALERT_RETRY_KEY, AlertDispatcherService, AlertQueueJob, deserializeEvent } from './alert-dispatcher.service';
import { AdminAlertEvent } from './alert.types';
import { HeartbeatMonitorService } from './heartbeat-monitor.service';
import { ChannelAdapter, ChannelTarget, OutgoingMessage } from './channels/channel-adapter';

/** Worker 分布式锁 key（SET alert:worker:lock pid EX 30 NX） */
const WORKER_LOCK_KEY = 'alert:worker:lock';
/** 锁 TTL：仅作实例崩溃兜底，正常 tick 结束即释放 */
const WORKER_LOCK_TTL = 30;
/** 单 tick 消费预算（条），控制单次 cron 占用时长 */
const MAX_PER_TICK = 20;
/** 限流不过时的延迟重排时长（毫秒） */
const RATELIMIT_RETRY_MS = 15_000;

/**
 * 告警发送 Worker（每 5 秒一个 tick）：
 * - Redis 锁互斥（value=pid，TTL 兜底，finally 释放）；同实例 running 标志防 cron 重入
 * - tick 开始先把 alert:retry 中到期的重试任务回灌主队列（崩溃恢复）
 * - 单 tick 限量 20 条：限流不过 → 15s 后重排；失败按渠道 backoffSec 递增 attempt 重试；耗尽 → 死信 + 死信自举告警
 */
@Injectable()
export class AlertWorkerService {
  private readonly logger = new Logger(AlertWorkerService.name);
  /** 本实例是否正在处理（防同实例 cron 重入） */
  private running = false;

  constructor(
    private readonly redis: RedisService,
    private readonly config: AlertConfigService,
    private readonly routing: AlertRoutingService,
    private readonly rateLimit: AlertRateLimitService,
    private readonly render: AlertRenderService,
    private readonly dispatcher: AlertDispatcherService,
    private readonly heartbeat: HeartbeatMonitorService,
    @InjectRepository(NotifySendLogEntity)
    private readonly sendLogRepository: Repository<NotifySendLogEntity>,
    @InjectRepository(NotifyDeadLetterEntity)
    private readonly deadLetterRepository: Repository<NotifyDeadLetterEntity>,
    @Inject('ALERT_CHANNEL_ADAPTERS')
    private readonly adapters: ChannelAdapter[],
  ) {}

  private get client() {
    return this.redis.getClient();
  }

  /** 队列消费 tick */
  @Cron('*/5 * * * * *')
  async tick(): Promise<void> {
    void this.heartbeat.beat('alert-worker-tick');
    if (this.running) return;
    this.running = true;
    let locked = false;
    try {
      // 多实例只有一个 worker 进入 tick（value=pid 便于排查占用方）
      locked = await this.redis.setNx(WORKER_LOCK_KEY, String(process.pid), WORKER_LOCK_TTL);
      if (!locked) return;

      // 先恢复 stuck：到期的延迟重试任务全部回灌主队列
      await this.recoverRetries();

      // 主队列消费（单 tick 预算 20）
      let budget = MAX_PER_TICK;
      while (budget-- > 0) {
        const raw = await this.client.lpop(ALERT_QUEUE_KEY);
        if (!raw) break;
        await this.handleJob(JSON.parse(raw) as AlertQueueJob);
      }
    } catch (error) {
      this.logger.error(`告警 worker tick 异常: ${error?.['message'] ?? error}`);
    } finally {
      // releaseLock 失败不能阻断 running 重置：否则锁 TTL 兜底前 worker 将永久跳过 tick
      if (locked) {
        try {
          await this.redis.releaseLock(WORKER_LOCK_KEY);
        } catch (error) {
          this.logger.error(`告警 worker 释放锁失败（等待 TTL 兜底）: ${error?.['message'] ?? error}`);
        }
      }
      this.running = false;
    }
  }

  /** 崩溃恢复：alert:retry 中 score ≤ now 的任务回灌主队列 */
  private async recoverRetries(): Promise<void> {
    const members = await this.client.zrangebyscore(ALERT_RETRY_KEY, 0, Date.now());
    if (!members.length) return;
    await this.client.zrem(ALERT_RETRY_KEY, ...members);
    await this.client.rpush(ALERT_QUEUE_KEY, ...members);
    this.logger.log(`回灌延迟重试任务 ${members.length} 条`);
  }

  /** 处理一个队列任务：重试任务固定渠道目标；主队列任务先解析路由再逐渠道发送 */
  private async handleJob(job: AlertQueueJob): Promise<void> {
    const event = deserializeEvent(job.event);
    const routes: ResolvedRoute[] = job.channel && job.target
      ? [{ channel: job.channel, target: job.target }]
      : await this.routing.resolve(event);

    for (const route of routes) {
      await this.processRoute(job, event, route);
    }
  }

  /** 单渠道目标发送（含静默时段/限流/重试/死信全链路） */
  private async processRoute(job: AlertQueueJob, event: AdminAlertEvent, route: ResolvedRoute): Promise<void> {
    const targetKey = this.targetKey(route);
    const attempt = job.attempt + 1; // 本次是第几次尝试
    const channelConfig = await this.getChannelConfig(route.channel);

    // 事件级开关
    if (!(await this.config.getEventSwitch(event.eventType))) {
      await this.writeSendLog(job.alertId, route.channel, targetKey, 'skipped', 'event_disabled', null, null, null, attempt);
      return;
    }

    // 静默时段（胡志明时间）：allowLevels 之外的级别跳过
    const quietHours = await this.config.getQuietHours();
    if (quietHours && !this.inQuietHoursAllow(quietHours, event.level)) {
      await this.writeSendLog(job.alertId, route.channel, targetKey, 'skipped', 'quiet_hours', null, null, null, attempt);
      return;
    }

    // 渠道限流：不过则 15s 后重排（attempt 不递增，避免限流烧掉重试次数）
    if (!(await this.rateLimit.tryAcquire(route.channel, targetKey, channelConfig.rateLimitPerMin))) {
      await this.dispatcher.requeueLater(job.alertId, event, route.channel, route.target, RATELIMIT_RETRY_MS, job.attempt);
      return;
    }

    // 渲染 + 脱敏
    const msg = await this.buildMessage(event, route.channel);

    // 发送 + 记录流水
    const adapter = this.adapters.find((a) => a.channel === route.channel);
    const started = Date.now();
    let failed: string | null = null;
    try {
      if (!adapter) throw new Error(`渠道适配器未注册: ${route.channel}`);
      const result = await adapter.send(route.target, msg);
      const latency = Date.now() - started;
      if (result.ok) {
        await this.writeSendLog(job.alertId, route.channel, targetKey, 'success', null, result.httpStatus ?? null, result.respSummary, latency, attempt);
        return;
      }
      await this.writeSendLog(job.alertId, route.channel, targetKey, 'failed', null, result.httpStatus ?? null, result.respSummary, latency, attempt);
      failed = result.respSummary;
    } catch (error) {
      const latency = Date.now() - started;
      const reason = String(error?.['message'] ?? error).slice(0, 280);
      await this.writeSendLog(job.alertId, route.channel, targetKey, 'failed', null, null, reason, latency, attempt);
      failed = reason;
    }

    // 失败处理：未耗尽按 backoffSec 重排；耗尽进死信并自举告警
    if (failed !== null) {
      const nextAttempt = job.attempt + 1;
      if (nextAttempt < channelConfig.maxAttempts) {
        const backoffIndex = Math.min(nextAttempt - 1, channelConfig.backoffSec.length - 1);
        const delayMs = Math.max(1, channelConfig.backoffSec[backoffIndex]) * 1000;
        await this.dispatcher.requeueLater(job.alertId, event, route.channel, route.target, delayMs, nextAttempt);
        this.logger.warn(`告警发送失败第 ${nextAttempt} 次，${delayMs}ms 后重试: ${job.alertId} ${route.channel}→${targetKey} ${failed}`);
      } else {
        await this.writeDeadLetter(job, route, targetKey, failed, nextAttempt, msg);
        await this.sendDeadmanAlert(route.channel, targetKey, failed, job.alertId);
      }
    }
  }

  /** 组装渠道消息（telegram 文本 / 飞书卡片），统一执行脱敏 */
  private async buildMessage(event: AdminAlertEvent, channel: 'telegram' | 'feishu'): Promise<OutgoingMessage> {
    const base: OutgoingMessage = {
      title: event.title,
      text: '',
      eventId: event.eventId,
      deepLink: event.deepLink,
      needApproval: event.needApproval,
      level: event.level,
    };
    if (channel === 'telegram') {
      base.text = this.render.maskSensitive(await this.render.renderTelegram(event));
    } else {
      base.card = this.render.maskFeishuCard(await this.render.renderFeishuCard(event));
    }
    return base;
  }

  /** 写发送流水 */
  private async writeSendLog(
    alertId: number,
    channel: string,
    target: string,
    status: string,
    skipReason: string | null,
    httpStatus: number | null,
    respSummary: string | null,
    latencyMs: number | null,
    attempt: number,
  ): Promise<void> {
    try {
      await this.sendLogRepository.save({
        alertId,
        channel,
        target,
        status,
        skipReason,
        httpStatus,
        respSummary,
        latencyMs,
        attempt,
        sentAt: new Date(),
      });
    } catch (error) {
      this.logger.error(`发送流水写入失败: ${error?.['message'] ?? error}`);
    }
  }

  /** 死信落库（重试耗尽） */
  private async writeDeadLetter(job: AlertQueueJob, route: ResolvedRoute, targetKey: string, error: string, attempt: number, msg: OutgoingMessage): Promise<void> {
    try {
      await this.deadLetterRepository.save({
        alertId: job.alertId,
        channel: route.channel,
        target: targetKey,
        payload: { event: job.event, message: { title: msg.title, text: msg.text.slice(0, 1000), card: msg.card ?? null } },
        error: error.slice(0, 500),
        retryCount: attempt,
        resolvedAt: null,
      });
      this.logger.error(`告警发送重试耗尽进死信: alert=${job.alertId} ${route.channel}→${targetKey} ${error}`);
    } catch (e) {
      this.logger.error(`死信写入失败: ${e?.['message'] ?? e}`);
    }
  }

  /**
   * 死信自举：直接走 STAFF_DEADMAN_WEBHOOK_KEY（默认 TEST）飞书通道发一条 P1 告警，
   * 不走队列防止递归；失败仅 log。按天去重键防止同渠道同日死信刷屏。
   */
  private async sendDeadmanAlert(channel: string, target: string, error: string, alertId: number): Promise<void> {
    try {
      const webhookKey = process.env.STAFF_DEADMAN_WEBHOOK_KEY || 'TEST';
      const adapter = this.adapters.find((a) => a.channel === 'feishu');
      if (!adapter) return;
      const event = deserializeEvent({
        eventId: `dead-${alertId}-${channel}`,
        module: 'system',
        eventType: 'notify.deadletter',
        level: 'P1',
        title: '通知发送死信告警',
        summary: `渠道 ${channel}(${target}) 通知重试耗尽进入死信：${error}`,
        payload: { alertId, channel, target, error },
        dedupKey: `notify:dead:${channel}:${this.render.formatHCMDateId(new Date())}`,
        occurredAt: new Date().toISOString(),
        deepLink: '',
        needApproval: false,
        mentionRoles: ['ops'],
      });
      const card = this.render.maskFeishuCard(await this.render.renderFeishuCard(event));
      await adapter.send(
        { webhookKey },
        { title: event.title, text: '', eventId: event.eventId, level: event.level, card },
      );
    } catch (e) {
      this.logger.error(`死信自举告警发送失败（忽略）: ${e?.['message'] ?? e}`);
    }
  }

  /** 渠道参数（配置缺失用默认） */
  private async getChannelConfig(channel: string): Promise<ChannelConfig> {
    const channels = await this.config.getChannels();
    return channels[channel] ?? { enabled: true, rateLimitPerMin: 60, maxAttempts: 3, backoffSec: [60, 300, 1500] };
  }

  /** 静默时段判断：当前胡志明时间 HH:mm 是否落在 [start,end) 且级别在 allowLevels 内（支持跨天窗口） */
  private inQuietHoursAllow(quietHours: { start: string; end: string; allowLevels: string[] }, level: string): boolean {
    if (quietHours.allowLevels.includes(level)) return true;
    const hhmm = this.render.formatHCM(new Date()).slice(11, 16);
    const { start, end } = quietHours;
    const inWindow = start <= end ? hhmm >= start && hhmm < end : hhmm >= start || hhmm < end;
    return !inWindow;
  }

  /** 目标标识（流水/限流/死信通用） */
  private targetKey(route: ResolvedRoute): string {
    if (route.channel === 'telegram') {
      return `${route.target.chatId}${route.target.threadId ? ':' + route.target.threadId : ''}`;
    }
    return route.target.webhookKey ?? '';
  }
}
