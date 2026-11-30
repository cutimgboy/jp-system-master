import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 交易进阶挑战任务领取状态
 * claimable = 已达标待领取；claimed = 已领取入账；expired = 周期重置未领取作废
 */
export enum ChallengeClaimStatus {
  CLAIMABLE = 'claimable',
  CLAIMED = 'claimed',
  EXPIRED = 'expired',
}

/** 周期类型：week=本周任务（每周一 00:00 重置）/ month=本月任务（每月 1 日重置） */
export type ChallengePeriodType = 'week' | 'month';

/**
 * 交易进阶挑战任务达成/领取记录（challenge_task_claims）
 * 达成评估通过后物化 claimable 行（锁定当时奖励金额），用户领取后标记 claimed 并发放赠金；
 * 周期切换（每周一/每月 1 日 UTC+8）后，旧周期未领取的 claimable 行标记 expired 作废，不可补领
 */
@Entity('challenge_task_claims')
@Index('uk_challenge_task_claims', ['userId', 'periodType', 'periodKey', 'taskId'], { unique: true })
@Index('idx_challenge_claims_user', ['userId'])
export class ChallengeTaskClaimEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '用户ID' })
  userId: number;

  @Column({ name: 'period_type', type: 'varchar', length: 10, comment: '周期类型 week/month' })
  periodType: ChallengePeriodType;

  /** 周期键：week=当周周一所在月 'YYYY-MM-Wn'；month='YYYY-MM' */
  @Column({ name: 'period_key', type: 'varchar', length: 16, comment: '周期键 YYYY-MM-Wn / YYYY-MM' })
  periodKey: string;

  @Column({ name: 'task_id', type: 'varchar', length: 50, comment: '任务ID（与挑战任务清单对齐）' })
  taskId: string;

  @Column({
    type: 'enum',
    enum: ChallengeClaimStatus,
    default: ChallengeClaimStatus.CLAIMABLE,
    comment: 'claimable=待领取 claimed=已领取 expired=已过期',
  })
  status: ChallengeClaimStatus;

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
