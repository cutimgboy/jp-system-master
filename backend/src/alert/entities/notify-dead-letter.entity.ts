import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index } from 'typeorm';

/**
 * 通知死信表：渠道重试耗尽后的最终失败记录，可人工补发后写 resolved_at 结案
 */
@Entity('notify_dead_letters')
@Index('idx_notify_dead_letters_alert', ['alertId'])
export class NotifyDeadLetterEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', name: 'alert_id', comment: '关联 admin_alerts.id' })
  alertId: number;

  @Column({ type: 'varchar', length: 16, name: 'channel', comment: '渠道：telegram/feishu' })
  channel: string;

  @Column({ type: 'varchar', length: 200, name: 'target', comment: '发送目标标识' })
  target: string;

  @Column({ type: 'json', name: 'payload', comment: '当时的完整消息载荷' })
  payload: Record<string, unknown>;

  @Column({ type: 'varchar', length: 500, name: 'error', comment: '最终失败原因' })
  error: string;

  @Column({ type: 'int', name: 'retry_count', default: 0, comment: '已重试次数' })
  retryCount: number;

  @Column({ type: 'datetime', nullable: true, name: 'resolved_at', comment: '人工处理完成时间' })
  resolvedAt: Date | null;

  @CreateDateColumn({ type: 'timestamp', name: 'create_time', comment: '创建时间' })
  createTime: Date;
}
