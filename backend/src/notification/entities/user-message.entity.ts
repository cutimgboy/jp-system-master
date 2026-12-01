import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index } from 'typeorm';

/**
 * 用户站内信表：APP 消息中心「我的消息」（系统推送 + 运营单发/群发落库）
 */
@Entity('user_messages')
@Index('idx_user_messages_user', ['userId', 'createTime'])
export class UserMessageEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', name: 'user_id' })
  userId: number;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'template_code', comment: '来源模板编码（人工消息为空）' })
  templateCode: string | null;

  @Column({ type: 'int', nullable: true, name: 'record_id', comment: '关联推送记录 ID（push_records.id，用户已读时回写 read_at）' })
  recordId: number | null;

  @Column({ type: 'varchar', length: 200, name: 'title' })
  title: string;

  @Column({ type: 'text', name: 'content' })
  content: string;

  @Column({ type: 'text', nullable: true, name: 'title_i18n', comment: '多语言标题快照 JSON {lang: text}（APP 按当前语言选取，缺失语言英文兜底）' })
  titleI18n: string | null;

  @Column({ type: 'text', nullable: true, name: 'content_i18n', comment: '多语言内容快照 JSON {lang: text}' })
  contentI18n: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'jump_page', comment: 'APP 跳转页（空=消息中心）' })
  jumpPage: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'jump_page_web', comment: 'Web 端跳转路由快照（空=按 APP 跳转页自动映射）' })
  jumpPageWeb: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'jump_params', comment: '跳转参数 JSON' })
  jumpParams: string | null;

  @Column({ type: 'varchar', length: 20, name: 'type', default: 'info', comment: '消息类型：success/warning/info/celebration' })
  type: string;

  @Column({ type: 'tinyint', name: 'is_read', default: 0, comment: '是否已读' })
  isRead: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;
}
