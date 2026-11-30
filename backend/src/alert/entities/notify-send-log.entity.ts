import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index } from 'typeorm';

/**
 * 通知发送流水表：每条告警事件对每个渠道目标的发送记录
 * status：success=成功 / failed=失败 / skipped=跳过（quiet_hours/event_disabled）
 */
@Entity('notify_send_logs')
@Index('idx_notify_send_logs_alert', ['alertId'])
export class NotifySendLogEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', name: 'alert_id', comment: '关联 admin_alerts.id' })
  alertId: number;

  @Column({ type: 'varchar', length: 16, name: 'channel', comment: '渠道：telegram/feishu' })
  channel: string;

  @Column({ type: 'varchar', length: 200, name: 'target', comment: '发送目标标识（chatId 或 webhookKey）' })
  target: string;

  @Column({ type: 'varchar', length: 16, name: 'status', comment: '状态：success/failed/skipped' })
  status: string;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'skip_reason', comment: '跳过原因' })
  skipReason: string | null;

  @Column({ type: 'int', nullable: true, name: 'http_status', comment: '渠道 HTTP 响应码' })
  httpStatus: number | null;

  @Column({ type: 'varchar', length: 300, nullable: true, name: 'resp_summary', comment: '响应摘要/错误信息' })
  respSummary: string | null;

  @Column({ type: 'int', nullable: true, name: 'latency_ms', comment: '发送耗时（毫秒）' })
  latencyMs: number | null;

  @Column({ type: 'int', name: 'attempt', default: 1, comment: '第几次尝试' })
  attempt: number;

  @Column({ type: 'datetime', name: 'sent_at', comment: '发送时间' })
  sentAt: Date;

  @CreateDateColumn({ type: 'timestamp', name: 'create_time', comment: '创建时间' })
  createTime: Date;
}
