import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RedisService } from '../redis/redis.service';
import { HeartbeatMonitorService } from '../alert/heartbeat-monitor.service';
import { NotificationService, BroadcastAudience } from './notification.service';
import { ScheduledBroadcastEntity } from './entities/scheduled-broadcast.entity';

/** 广播任务队列 key（LIST，元素为 jobId） */
const QUEUE_KEY = 'bcast:queue';
/** 处理中列表（崩溃恢复：tick 开始时回灌到主队列） */
const PROCESSING_KEY = 'bcast:processing';
const jobHashKey = (jobId: string) => `bcast:job:${jobId}`;
/** 任务哈希保留时长（发送进度可追溯） */
const JOB_TTL_SECONDS = 3 * 86400;
/** 游标分批大小（每批拉取的用户数） */
const CURSOR_BATCH = 2000;
/** ids 通道发送分批大小（与 sendToUsers 口径一致） */
const IDS_BATCH = 200;
/** 单个 worker tick 的处理上限（控制单次 cron 占用时长） */
const MAX_BATCHES_PER_TICK = 10;
const TICK_TIME_BUDGET_MS = 20_000;

export interface BroadcastEnqueueParams {
  templateCode: string;
  vars?: Record<string, string | number>;
  language?: string;
  audience: BroadcastAudience;
  /** 关联 scheduled_broadcasts.id：完成后回写状态/发送人数（立即群发不传） */
  taskId?: number;
}

interface BroadcastJob {
  kind: 'cursor' | 'ids';
  taskId: number;
  templateCode: string;
  vars: string;
  language: string;
  audience: string;
  /** ids 通道：预圈选的用户 ID 列表 JSON */
  ids: string;
  /** 游标通道：已发送到的最大用户 ID */
  cursor: number;
  sent: number;
}

/**
 * 广播队列（Redis 轻量实现，避免引入 BullMQ 新依赖）：
 * - 生产者：立即群发/定时群发统一入队（人群圈选不落内存，游标模式下 worker 按 keyset 分批拉取用户）
 * - 消费者：每 5 秒 tick，分布式锁保证多实例只有一个 worker；单 tick 限量防止长事务/长占用
 * - 进度：Redis hash 记录 cursor/sent，崩溃后任务回灌队列从游标续发（push 幂等落库，重复批次由站内信逐条落库可接受）
 * - 500 万用户量级下，单条群发从「一次读全量 ID + 同步循环数小时」变为异步分批消费，管理端接口立即返回
 */
@Injectable()
export class BroadcastQueueService {
  private readonly logger = new Logger(BroadcastQueueService.name);
  /** 本实例是否正在处理（防同实例 cron 重入；跨实例由 cron 分布式锁保证） */
  private running = false;

  constructor(
    private readonly notificationService: NotificationService,
    @InjectRepository(ScheduledBroadcastEntity)
    private readonly scheduledRepository: Repository<ScheduledBroadcastEntity>,
    private readonly redis: RedisService,
    private readonly heartbeat: HeartbeatMonitorService,
  ) {}

  private get client() {
    return this.redis.getClient();
  }

  /** 入队一条群发任务（custom 小人群走 ids 通道，其余走游标通道分批圈选） */
  async enqueue(params: BroadcastEnqueueParams): Promise<string> {
    const kind = params.audience?.type === 'custom' ? 'ids' : 'cursor';
    const idsJson = kind === 'ids' ? JSON.stringify(await this.notificationService.resolveAudienceIds(params.audience, params.language)) : '[]';
    const jobId = `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const job: BroadcastJob = {
      kind,
      taskId: params.taskId ?? 0,
      templateCode: params.templateCode,
      vars: JSON.stringify(params.vars ?? {}),
      language: params.language ?? 'all',
      audience: JSON.stringify(params.audience ?? { type: 'all' }),
      ids: idsJson,
      cursor: 0,
      sent: 0,
    };
    await this.client.hset(jobHashKey(jobId), this.flattenJob(job));
    await this.client.expire(jobHashKey(jobId), JOB_TTL_SECONDS);
    await this.client.lpush(QUEUE_KEY, jobId);
    this.logger.log(`群发任务已入队: ${jobId} 模板=${params.templateCode} 人群=${params.audience?.type} 定时任务#${params.taskId ?? 0}`);
    return jobId;
  }

  /** 队列消费 worker：每 5 秒一个 tick（跨实例由 cron 锁互斥，tick 结束主动释放锁） */
  @Cron('*/5 * * * * *')
  async processQueue() {
    void this.heartbeat.beat('broadcast-queue-tick');
    if (this.running) return;
    this.running = true;
    let locked = false;
    try {
      // 多实例只有一个 worker 进入 tick（TTL 仅作实例崩溃时的兜底过期，正常 tick 结束即释放）
      locked = await this.redis.acquireLock('cron:broadcast-worker', 55);
      if (!locked) return;
      await this.recoverProcessing();
      const deadline = Date.now() + TICK_TIME_BUDGET_MS;
      while (Date.now() < deadline) {
        const jobId = await this.client.lpop(QUEUE_KEY);
        if (!jobId) break;
        await this.client.lpush(PROCESSING_KEY, jobId);
        const raw = await this.client.hgetall(jobHashKey(jobId));
        if (!raw || Object.keys(raw).length === 0) {
          // 任务哈希已过期/丢失：丢弃
          await this.client.lrem(PROCESSING_KEY, 1, jobId);
          continue;
        }
        const job = this.unflattenJob(raw as Record<string, string>);
        const finished = await this.processJob(jobId, job, deadline);
        await this.client.lrem(PROCESSING_KEY, 1, jobId);
        if (!finished) {
          // 未发完：回灌队列头部，下个 tick 续发
          await this.client.lpush(QUEUE_KEY, jobId);
          break;
        }
      }
    } catch (error) {
      this.logger.error(`广播队列 worker 异常: ${error?.['message'] ?? error}`);
    } finally {
      // releaseLock 失败不能阻断 running 重置：否则锁 TTL 兜底前 worker 将永久跳过 tick
      if (locked) {
        try {
          await this.redis.releaseLock('cron:broadcast-worker');
        } catch (releaseError) {
          this.logger.error(`释放广播队列锁失败（等待 TTL 兜底）: ${releaseError?.['message'] ?? releaseError}`);
        }
      }
      this.running = false;
    }
  }

  /** 处理单个任务；返回 true 表示已终态（完成/失败），false 表示预算用尽需续发 */
  private async processJob(jobId: string, job: BroadcastJob, deadline: number): Promise<boolean> {
    try {
      if (job.kind === 'ids') {
        const ids: number[] = JSON.parse(job.ids || '[]');
        let sent = 0;
        for (let i = 0; i < ids.length; i += IDS_BATCH) {
          sent += await this.notificationService.push({
            userIds: ids.slice(i, i + IDS_BATCH),
            templateCode: job.templateCode,
            vars: JSON.parse(job.vars),
            triggerType: 'broadcast',
          });
        }
        await this.finalize(jobId, job, sent);
        return true;
      }

      // 游标通道：按 keyset 分批圈选发送
      const audience = JSON.parse(job.audience) as BroadcastAudience;
      const vars = JSON.parse(job.vars);
      let cursor = job.cursor;
      let sent = job.sent;
      for (let batch = 0; batch < MAX_BATCHES_PER_TICK && Date.now() < deadline; batch++) {
        const rows = await this.notificationService
          .audienceCursorQB(audience, job.language, cursor)
          .orderBy('u.id', 'ASC')
          .limit(CURSOR_BATCH)
          .getRawMany<{ id: number }>();
        if (!rows.length) {
          await this.finalize(jobId, job, sent);
          return true;
        }
        const userIds = rows.map((row) => Number(row.id));
        sent += await this.notificationService.push({
          userIds,
          templateCode: job.templateCode,
          vars,
          triggerType: 'broadcast',
        });
        cursor = userIds[userIds.length - 1];
        await this.client.hset(jobHashKey(jobId), { cursor: String(cursor), sent: String(sent) });
        if (rows.length < CURSOR_BATCH) {
          await this.finalize(jobId, job, sent);
          return true;
        }
      }
      this.logger.log(`群发任务进行中: ${jobId} 已发送 ${sent} 人（游标 ${cursor}）`);
      return false;
    } catch (error) {
      const reason = String(error?.['message'] ?? error).slice(0, 480);
      this.logger.error(`群发任务失败: ${jobId} 任务#${job.taskId} ${reason}`);
      if (job.taskId > 0) {
        await this.scheduledRepository.update(job.taskId, { status: 'failed', failReason: reason });
      }
      await this.client.del(jobHashKey(jobId));
      return true;
    }
  }

  /** 任务终态：回写定时任务状态 + 清理进度哈希 */
  private async finalize(jobId: string, job: BroadcastJob, sent: number): Promise<void> {
    if (job.taskId > 0) {
      await this.scheduledRepository.update(job.taskId, { status: 'sent', sentCount: sent, failReason: null });
    }
    await this.client.del(jobHashKey(jobId));
    this.logger.log(`群发任务完成: ${jobId} 任务#${job.taskId} → ${sent} 人`);
  }

  /** 崩溃恢复：上一次实例崩溃时残留在 processing 列表的任务回灌主队列（游标续发） */
  private async recoverProcessing(): Promise<void> {
    while (true) {
      const jobId = await this.client.rpoplpush(PROCESSING_KEY, QUEUE_KEY);
      if (!jobId) break;
    }
  }

  private flattenJob(job: BroadcastJob): Record<string, string> {
    return {
      kind: job.kind,
      taskId: String(job.taskId),
      templateCode: job.templateCode,
      vars: job.vars,
      language: job.language,
      audience: job.audience,
      ids: job.ids,
      cursor: String(job.cursor),
      sent: String(job.sent),
    };
  }

  private unflattenJob(raw: Record<string, string>): BroadcastJob {
    return {
      kind: (raw.kind as BroadcastJob['kind']) ?? 'cursor',
      taskId: Number(raw.taskId ?? 0) || 0,
      templateCode: raw.templateCode,
      vars: raw.vars,
      language: raw.language,
      audience: raw.audience,
      ids: raw.ids,
      cursor: Number(raw.cursor ?? 0) || 0,
      sent: Number(raw.sent ?? 0) || 0,
    };
  }
}
