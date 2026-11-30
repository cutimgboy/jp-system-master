import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { AdminAlertEvent } from './alert.types';
import { ChannelTarget } from './channels/channel-adapter';

/** 队列元素（主队列与延迟重试 zset 共用同一结构；attempt = 已失败次数） */
export interface AlertQueueJob {
  alertId: number;
  attempt: number;
  /** 重试任务固定渠道/目标（null = 主队列任务，由 Worker 自行解析路由） */
  channel: 'telegram' | 'feishu' | null;
  target: ChannelTarget | null;
  event: SerializedEvent;
  /** 重试任务随机数，避免同内容 zset 成员互相覆盖 */
  nonce?: string;
}

/** 事件序列化形态（occurredAt 落 ISO 字符串） */
export type SerializedEvent = Omit<AdminAlertEvent, 'occurredAt'> & { occurredAt: string };

/** 主队列 key（LIST，RPUSH 生产 / LPOP 消费，保证先进先发） */
export const ALERT_QUEUE_KEY = 'alert:queue';
/** 延迟重试 zset key（score = 到期时间戳毫秒） */
export const ALERT_RETRY_KEY = 'alert:retry';

/**
 * 告警事件派发器：主队列入队 + zset 延迟重试
 */
@Injectable()
export class AlertDispatcherService {
  constructor(private readonly redis: RedisService) {}

  private get client() {
    return this.redis.getClient();
  }

  /** 主队列入队（Worker 每次取队首解析路由后逐渠道发送） */
  async enqueue(alertId: number, event: AdminAlertEvent): Promise<void> {
    const job: AlertQueueJob = { alertId, attempt: 0, channel: null, target: null, event: serializeEvent(event) };
    await this.client.rpush(ALERT_QUEUE_KEY, JSON.stringify(job));
  }

  /** 延迟重试入队：zadd alert:retry score=now+delayMs，到期后 Worker 回灌主队列 */
  async requeueLater(
    alertId: number,
    event: AdminAlertEvent,
    channel: 'telegram' | 'feishu',
    target: ChannelTarget,
    delayMs: number,
    attempt: number,
  ): Promise<void> {
    const job: AlertQueueJob = {
      alertId,
      attempt,
      channel,
      target,
      event: serializeEvent(event),
      nonce: Math.random().toString(36).slice(2, 8),
    };
    await this.client.zadd(ALERT_RETRY_KEY, Date.now() + delayMs, JSON.stringify(job));
  }
}

/** 事件序列化（入队前把 Date 转 ISO 字符串） */
export function serializeEvent(event: AdminAlertEvent): SerializedEvent {
  return {
    ...event,
    occurredAt: event.occurredAt instanceof Date ? event.occurredAt.toISOString() : String(event.occurredAt),
  };
}

/** 事件反序列化 */
export function deserializeEvent(raw: SerializedEvent): AdminAlertEvent {
  return { ...raw, occurredAt: new Date(raw.occurredAt) };
}
