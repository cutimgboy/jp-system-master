import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 新手启航计划任务领取状态
 * claimable = 已达成待领取；claimed = 已领取入账；expired = 活动周期结束未领取作废
 */
export enum NewbieClaimStatus {
  CLAIMABLE = 'claimable',
  CLAIMED = 'claimed',
  EXPIRED = 'expired',
}

/**
 * 新手启航计划任务达成/领取记录（newbie_task_claims）
 * 任务达成评估通过后物化 claimable 行（锁定当时奖励金额），用户领取后标记 claimed 并发放赠金
 */
@Entity('newbie_task_claims')
@Index('uk_newbie_task_claims', ['userId', 'taskId'], { unique: true })
export class NewbieTaskClaimEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '用户ID' })
  userId: number;

  @Column({ name: 'task_id', type: 'varchar', length: 50, comment: '任务ID（与APP端任务清单对齐）' })
  taskId: string;

  @Column({
    type: 'enum',
    enum: NewbieClaimStatus,
    default: NewbieClaimStatus.CLAIMABLE,
    comment: 'claimable=待领取 claimed=已领取 expired=已过期',
  })
  status: NewbieClaimStatus;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    comment: '达成时锁定的奖励金额（USD）',
  })
  reward: number;

  @Column({ name: 'claimed_at', type: 'datetime', nullable: true, comment: '领取时间' })
  claimedAt: Date | null;

  @CreateDateColumn({ name: 'create_time', comment: '达成时间（物化时间）' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time', comment: '更新时间' })
  updateTime: Date;
}
