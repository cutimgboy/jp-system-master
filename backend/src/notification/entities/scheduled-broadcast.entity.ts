import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * 运营定时群发任务表：
 * 创建时快照模板三语 title/body（模板后续改动不影响已排期任务展示），
 * 到点由 NotificationJobsService 每分钟扫描 pending 且 scheduleTime<=now 的记录执行群发。
 * status: pending=待发送 / sent=已发送 / cancelled=已撤回 / failed=发送失败
 */
@Entity('scheduled_broadcasts')
@Index('idx_scheduled_broadcasts_status_time', ['status', 'scheduleTime'])
export class ScheduledBroadcastEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 64, name: 'template_code', comment: '模板编码' })
  templateCode: string;

  @Column({ type: 'text', name: 'title_i18n', comment: '创建时模板标题快照 JSON' })
  titleI18n: string;

  @Column({ type: 'text', name: 'body_i18n', comment: '创建时模板内容快照 JSON' })
  bodyI18n: string;

  @Column({ type: 'varchar', length: 20, name: 'audience_type', comment: '人群类型：all/demo/deposited/real_traders/country/custom' })
  audienceType: string;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'audience_param', comment: '人群参数 JSON：{country} 或 {userIds}' })
  audienceParam: string | null;

  @Column({ type: 'varchar', length: 10, default: 'all', comment: '发送语言：all=按用户语言自动匹配' })
  language: string;

  @Column({ type: 'datetime', name: 'schedule_time', comment: '计划发送时间' })
  scheduleTime: Date;

  @Column({ type: 'varchar', length: 20, default: 'pending', comment: '状态：pending/queued(队列发送中)/sent/cancelled/failed' })
  status: string;

  @Column({ type: 'int', default: 0, name: 'sent_count', comment: '实际发送人数' })
  sentCount: number;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'fail_reason', comment: '失败原因' })
  failReason: string | null;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;
}
