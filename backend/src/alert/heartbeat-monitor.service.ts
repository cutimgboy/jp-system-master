import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RedisService } from '../redis/redis.service';
import { StaffAlertService } from './alert.service';

/**
 * 心跳注册表：任务名 → 预期 staleSec（超过该秒数未跳动视为失效）。
 * staleSec 取 cron 周期的合理放大倍数（高频任务留足抖动余量，低频任务 ×1.5~2.5）。
 */
export const HEARTBEAT_REGISTRY: Record<string, { staleSec: number; description: string }> = {
  'alert-worker-tick': { staleSec: 60, description: '告警发送 Worker tick（5s）' },
  'broadcast-queue-tick': { staleSec: 120, description: '广播队列 Worker tick（5s）' },
  'approval-timeout-scan': { staleSec: 120, description: '审批超时扫描（10s）' },
  'svc-reply-timeout': { staleSec: 300, description: '客服回复超时扫描（1min）' },
  'fx-stale-scan': { staleSec: 1500, description: '汇率失效扫描（10min）' },
};

/** Redis Hash：field=任务名，value=最后心跳毫秒时间戳 */
const HEARTBEAT_KEY = 'alert:heartbeat';

/**
 * 心跳监测（后台事件通知 P4，事件 E24）：
 * - 各 cron 任务入口第一行调用 beat(name)（心跳=调度存活，不做锁语义），写 Redis Hash
 * - Monitor 每 60s 检查注册表：超过 staleSec 未跳动 → emit heartbeat.stale（P0，全员群广播）
 * - 恢复：心跳重新出现且未超期 → emit recoverOf 指向原告警闭环
 * - 无首次心跳记录的任务跳过检查（启动宽限）；Redis 异常静默（通知失败不反噬业务）
 */
@Injectable()
export class HeartbeatMonitorService {
  private readonly logger = new Logger(HeartbeatMonitorService.name);
  /** 当前处于失效告警态的任务（内存态，重启后重新判定） */
  private readonly alerted = new Set<string>();

  constructor(
    private readonly redis: RedisService,
    private readonly staffAlert: StaffAlertService,
  ) {}

  /** 记录一次心跳（Redis 失败仅 log，不影响任务本身） */
  async beat(jobName: string): Promise<void> {
    try {
      await this.redis.getClient().hset(HEARTBEAT_KEY, jobName, String(Date.now()));
    } catch (error) {
      this.logger.error(`心跳写入失败 ${jobName}: ${error?.['message'] ?? error}`);
    }
  }

  /** 心跳快照（供后台页面展示：注册表 + 最后心跳 + 是否超期） */
  async snapshot(): Promise<Array<{ jobName: string; description: string; staleSec: number; lastBeatAt: string | null; stale: boolean }>> {
    let raw: Record<string, string> = {};
    try {
      raw = await this.redis.getClient().hgetall(HEARTBEAT_KEY);
    } catch {
      raw = {};
    }
    const now = Date.now();
    return Object.entries(HEARTBEAT_REGISTRY).map(([jobName, meta]) => {
      const lastMs = raw[jobName] ? Number(raw[jobName]) : NaN;
      const lastBeatAt = Number.isFinite(lastMs) ? new Date(lastMs).toISOString() : null;
      return {
        jobName,
        description: meta.description,
        staleSec: meta.staleSec,
        lastBeatAt,
        stale: Number.isFinite(lastMs) ? now - lastMs > meta.staleSec * 1000 : false,
      };
    });
  }

  /** 每分钟检查注册表内任务心跳是否超期 */
  @Cron(CronExpression.EVERY_MINUTE)
  async check(): Promise<void> {
    let raw: Record<string, string> = {};
    try {
      raw = await this.redis.getClient().hgetall(HEARTBEAT_KEY);
    } catch (error) {
      this.logger.error(`心跳检查读取失败: ${error?.['message'] ?? error}`);
      return;
    }
    const now = Date.now();
    for (const [jobName, meta] of Object.entries(HEARTBEAT_REGISTRY)) {
      const lastMs = raw[jobName] ? Number(raw[jobName]) : NaN;
      const dedupKey = `cron:stale:${jobName}`;
      // 无首次心跳：启动宽限，跳过
      if (!Number.isFinite(lastMs)) continue;
      const overdueSec = Math.round((now - lastMs) / 1000);
      if (now - lastMs > meta.staleSec * 1000) {
        if (this.alerted.has(jobName)) continue;
        this.alerted.add(jobName);
        await this.staffAlert.emit({
          module: 'system',
          eventType: 'heartbeat.stale',
          level: 'P0',
          title: '定时任务失效',
          summary: `定时任务 ${jobName}（${meta.description}）已 ${overdueSec} 秒无心跳（阈值 ${meta.staleSec} 秒）`,
          payload: { jobName, description: meta.description, lastBeatAt: new Date(lastMs).toISOString(), overdueSec, staleSec: meta.staleSec },
          dedupKey,
          deepLink: '/system/accounts',
          mentionRoles: ['ops'],
          occurredAt: new Date(),
        });
        this.logger.error(`定时任务心跳超期: ${jobName} ${overdueSec}s > ${meta.staleSec}s`);
      } else if (this.alerted.has(jobName)) {
        // 恢复：心跳重新出现且未超期，闭环原 open 告警
        this.alerted.delete(jobName);
        await this.staffAlert.emit({
          module: 'system',
          eventType: 'heartbeat.stale-recover',
          level: 'P2',
          title: '定时任务恢复',
          summary: `定时任务 ${jobName} 心跳已恢复`,
          payload: { jobName, lastBeatAt: new Date(lastMs).toISOString() },
          dedupKey,
          recoverOf: dedupKey,
          occurredAt: new Date(),
        });
        this.logger.log(`定时任务心跳恢复: ${jobName}`);
      }
    }
  }
}
