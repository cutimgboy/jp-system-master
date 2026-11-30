import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { Repository } from 'typeorm';
import { RedisService } from '../redis/redis.service';
import { AdminAlertEntity } from './entities/admin-alert.entity';
import { AdminAlertEvent, LEVEL_DEDUP_WINDOWS, MODULE_DEFAULT_LINKS } from './alert.types';
import { AlertConfigService, normalizeLevel } from './alert-config.service';
import { AlertDispatcherService } from './alert-dispatcher.service';

/**
 * 后台事件通知统一入口（StaffAlertService.emit）：
 * - 整个方法 try/catch 包裹：通知失败绝不反噬业务，仅 log.error
 * - normalize：eventId = sha1(module|eventType|dedupKey|窗口桶)，窗口过期后同类事件可再次告警；deepLink 缺省按 module 默认映射
 * - 去重：先 Redis SET alert:dedup:{eventId} EX windowSec NX（未抢到静默丢弃），再落库（唯一键冲突视为并发去重）
 * - 恢复通知（recoverOf 存在）：不走去重，将原 open 记录标记 recovered 并作为恢复消息入队
 * - 全局开关：env STAFF_ALERT_ENABLED=false 或 notify_configs global.enabled=false → 只落库不入队（便于联调）
 */
@Injectable()
export class StaffAlertService {
  private readonly logger = new Logger(StaffAlertService.name);

  constructor(
    @InjectRepository(AdminAlertEntity)
    private readonly alertRepository: Repository<AdminAlertEntity>,
    private readonly config: AlertConfigService,
    private readonly redis: RedisService,
    private readonly dispatcher: AlertDispatcherService,
  ) {}

  /** 唯一对外入口：投递一条后台告警事件（同步落库 + 异步入队发送） */
  async emit(input: Omit<AdminAlertEvent, 'eventId'>): Promise<void> {
    try {
      // ── normalize ──
      const level = normalizeLevel(input.level);
      const moduleKey = input.module || 'system';
      const eventType = input.eventType || 'unknown.event';
      const dedupKey = input.dedupKey ?? eventType;
      const windowSec = input.dedupWindowSec ?? LEVEL_DEDUP_WINDOWS[level] ?? 600;
      // ── 事件级开关：events 配置中 enabled=false 的事件直接跳过（不存在/缺省视为开启）──
      if (!(await this.config.getEventSwitch(eventType))) {
        return;
      }

      const isRecovery = !!input.recoverOf;
      const now = new Date();
      // eventId 含时间窗口桶：窗口过期后同类事件再次发生会得到新 eventId，
      // 避免「窗口过期但 DB 唯一键仍在」导致事件永远无法再次落库
      const bucket = Math.floor(now.getTime() / 1000 / windowSec);
      const eventId = createHash('sha1').update(`${moduleKey}|${eventType}|${dedupKey}|${bucket}`).digest('hex');
      const deepLink = input.deepLink ?? MODULE_DEFAULT_LINKS[moduleKey] ?? '';

      // ── 恢复通知：将原 open 记录标记 recovered，历时按原事件起始时间计算 ──
      let originalOccurredAt: Date | null = null;
      if (isRecovery) {
        const original = await this.alertRepository.findOne({
          where: { dedupKey: input.recoverOf!, status: 'open' },
          order: { id: 'DESC' },
        });
        if (original) {
          await this.alertRepository.update(original.id, { status: 'recovered', recoveredAt: now });
          originalOccurredAt = original.occurredAt;
        }
      }

      // ── 去重前置（恢复通知不走去重）：窗口内重复事件不落库、不入队 ──
      if (!isRecovery) {
        const acquired = await this.redis.setNx(`alert:dedup:${eventId}`, '1', windowSec);
        if (!acquired) {
          return; // 窗口内重复事件：静默丢弃
        }
      }

      // ── 落库（恢复通知行本身记 recovered 状态）；唯一键冲突视为并发去重 ──
      let row: AdminAlertEntity;
      try {
        row = await this.alertRepository.save({
          eventId,
          module: moduleKey,
          eventType,
          level,
          title: input.title ?? '(无标题)',
          summary: input.summary ?? '',
          payload: input.payload ?? {},
          dedupKey,
          status: isRecovery ? 'recovered' : 'open',
          recoverOf: input.recoverOf ?? null,
          occurredAt: originalOccurredAt ?? input.occurredAt ?? now,
          recoveredAt: isRecovery ? now : null,
        });
      } catch (err) {
        if (isDuplicateEntryError(err)) {
          return; // 并发窗口内重复（Redis NX 已挡住绝大多数）：静默丢弃
        }
        throw err;
      }

      // ── 全局开关（env 优先）：关闭时只落库不入队，便于本地联调 ──
      const globalEnabled = (await this.config.getGlobal()).enabled;
      if (process.env.STAFF_ALERT_ENABLED === 'false' || !globalEnabled) {
        return;
      }

      // ── 入队发送 ──
      const event: AdminAlertEvent = {
        eventId,
        module: moduleKey,
        eventType,
        level,
        title: input.title ?? '(无标题)',
        summary: input.summary ?? '',
        payload: input.payload ?? {},
        dedupKey,
        dedupWindowSec: windowSec,
        recoverOf: input.recoverOf,
        occurredAt: row.occurredAt,
        deepLink,
        needApproval: input.needApproval,
        mentionRoles: input.mentionRoles,
      };
      await this.dispatcher.enqueue(row.id, event);
    } catch (error) {
      // 通知失败绝不反噬业务：只记错误日志
      this.logger.error(`后台事件通知 emit 失败: ${error?.['message'] ?? error}`);
    }
  }
}

/** MySQL 唯一键冲突（含 TypeORM 包装层） */
function isDuplicateEntryError(err: unknown): boolean {
  const candidates = [err, (err as { driverError?: { code?: string } })?.driverError];
  return candidates.some((e) => (e as { code?: string })?.code === 'ER_DUP_ENTRY');
}
