import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index } from 'typeorm';

/**
 * 推送记录表：每条系统推送的发送流水（消息管理-发送记录）
 * triggerType：auto=系统自动 / test=测试发送 / broadcast=运营群发 / manual=人工单发
 */
@Entity('push_records')
@Index('idx_push_records_user', ['userId', 'createTime'])
@Index('idx_push_records_template', ['templateCode', 'createTime'])
@Index('uk_push_records_bizkey', ['userId', 'bizKey'], { unique: true })
export class PushRecordEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', name: 'user_id' })
  userId: number;

  @Column({ type: 'varchar', length: 64, name: 'template_code' })
  templateCode: string;

  @Column({ type: 'varchar', length: 20, name: 'scene_group' })
  sceneGroup: string;

  @Column({ type: 'varchar', length: 200, name: 'title', comment: '渲染后标题' })
  title: string;

  @Column({ type: 'text', name: 'body', comment: '渲染后内容' })
  body: string;

  @Column({ type: 'varchar', length: 10, name: 'language', comment: '发送语言' })
  language: string;

  @Column({ type: 'varchar', length: 50, name: 'jump_page' })
  jumpPage: string;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'jump_params', comment: '跳转参数 JSON' })
  jumpParams: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true, name: 'biz_key', comment: '业务幂等键（防重复发送）' })
  bizKey: string | null;

  @Column({ type: 'varchar', length: 20, name: 'trigger_type', default: 'auto', comment: '触发方式：auto/test/broadcast/manual' })
  triggerType: string;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'related_no', comment: '关联业务单号' })
  relatedNo: string | null;

  @Column({ type: 'varchar', length: 20, name: 'status', default: 'sent', comment: '状态：sent/failed' })
  status: string;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'fail_reason' })
  failReason: string | null;

  @Column({ type: 'datetime', nullable: true, name: 'read_at', comment: '用户已读时间' })
  readAt: Date | null;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;
}
