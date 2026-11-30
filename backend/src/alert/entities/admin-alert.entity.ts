import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index } from 'typeorm';

/**
 * 后台告警事件表：一条 = 一次业务异常/恢复事件
 * status：open=待处理 / recovered=已恢复（恢复通知由 recover_of 关联原事件 dedup_key）
 */
@Entity('admin_alerts')
@Index('uk_admin_alerts_event', ['eventId'], { unique: true })
@Index('idx_admin_alerts_dedup', ['dedupKey', 'status'])
export class AdminAlertEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 64, name: 'event_id', comment: '事件唯一ID（sha1(module|eventType|dedupKey)）' })
  eventId: string;

  @Column({ type: 'varchar', length: 32, name: 'module', comment: '业务模块' })
  module: string;

  @Column({ type: 'varchar', length: 64, name: 'event_type', comment: '事件类型' })
  eventType: string;

  @Column({ type: 'varchar', length: 8, name: 'level', comment: '级别：P0/P1/P2' })
  level: string;

  @Column({ type: 'varchar', length: 200, name: 'title', comment: '标题' })
  title: string;

  @Column({ type: 'varchar', length: 500, name: 'summary', comment: '摘要' })
  summary: string;

  @Column({ type: 'json', name: 'payload', comment: '附加数据' })
  payload: Record<string, unknown>;

  @Column({ type: 'varchar', length: 128, name: 'dedup_key', comment: '业务去重键' })
  dedupKey: string;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'open', comment: '状态：open/recovered' })
  status: string;

  @Column({ type: 'varchar', length: 128, nullable: true, name: 'recover_of', comment: '恢复指向的原事件 dedup_key' })
  recoverOf: string | null;

  @Column({ type: 'datetime', name: 'occurred_at', comment: '事件发生时间' })
  occurredAt: Date;

  @Column({ type: 'datetime', nullable: true, name: 'recovered_at', comment: '恢复时间' })
  recoveredAt: Date | null;

  @CreateDateColumn({ type: 'timestamp', name: 'create_time', comment: '创建时间' })
  createTime: Date;
}
