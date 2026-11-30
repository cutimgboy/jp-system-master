import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 反馈回复（官方跟进内容；预留 isOfficial 便于后续扩展用户补充说明）
 */
@Entity('feedback_replies')
export class FeedbackReplyEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int', comment: '反馈ID（feedback_records.id）' })
  feedbackId: number;

  @Column({ type: 'varchar', length: 1000, comment: '回复内容' })
  content: string;

  @Column({ type: 'tinyint', width: 1, default: 1, comment: '是否官方回复（1官方，0用户补充）' })
  isOfficial: number;

  @Column({ type: 'varchar', length: 50, nullable: true, comment: '回复人（后台操作人）' })
  author: string | null;

  @CreateDateColumn({ type: 'timestamp', comment: '回复时间' })
  createTime: Date;
}
