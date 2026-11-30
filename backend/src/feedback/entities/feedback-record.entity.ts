import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 用户意见反馈记录
 * status: pending-待处理，processing-处理中，replied-已回复，closed-已关闭
 * 官方回复存 feedback_replies 表（isOfficial=1），回复后状态自动置为 replied
 */
@Entity('feedback_records')
export class FeedbackRecordEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int', comment: '用户ID' })
  userId: number;

  @Column({ type: 'varchar', length: 1000, comment: '反馈内容' })
  content: string;

  @Column({ type: 'json', nullable: true, comment: '截图URL数组（最多4张，/uploads/...）' })
  images: string[] | null;

  @Column({ type: 'varchar', length: 20, default: 'pending', comment: '处理状态：pending待处理，processing处理中，replied已回复，closed已关闭' })
  status: 'pending' | 'processing' | 'replied' | 'closed';

  @CreateDateColumn({ type: 'timestamp', comment: '提交时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', comment: '更新时间' })
  updateTime: Date;
}
