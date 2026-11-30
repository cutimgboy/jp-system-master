import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/** 返佣结算单状态 */
export const REBATE_STATUS = {
  PENDING: 0, // 待审核
  APPROVED: 1, // 已审核（待财务发放）
  PAID: 2, // 已发放
  REJECTED: 3, // 已拒绝
  REVERSED: 4, // 已冲正
} as const;

/**
 * 交易返佣周结算单实体
 * 每周一 00:10 按邀请关系（users.inviterId）结算上一自然周被邀请人真实平仓客损生成
 */
@Entity('rebate_records')
@Index('idx_rebate_records_week', ['weekLabel'])
@Index('idx_rebate_records_inviter', ['inviterId'])
@Index('uk_rebate_records_inviter_week', ['inviterId', 'weekLabel'], { unique: true })
export class RebateRecordEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'inviter_id', type: 'int', comment: '邀请人用户ID（结算对象）' })
  inviterId: number;

  @Column({ name: 'week_label', type: 'varchar', length: 16, comment: '结算周次，如 2026-W44' })
  weekLabel: string;

  @Column({ name: 'period_start', type: 'date', comment: '周期起始日（周一，YYYY-MM-DD）' })
  periodStart: string;

  @Column({ name: 'period_end', type: 'date', comment: '周期结束日（周日，YYYY-MM-DD）' })
  periodEnd: string;

  @Column({ name: 'valid_order_count', type: 'int', default: 0, comment: '有效平仓笔数（被邀请人合计）' })
  validOrderCount: number;

  @Column({
    name: 'customer_loss',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '客损合计（USD，被邀请人已平仓亏损单金额）',
  })
  customerLoss: number;

  @Column({
    name: 'rebate_rate',
    type: 'decimal',
    precision: 5,
    scale: 2,
    default: 15,
    comment: '结算时适用的返佣比例（%，全局或单独配置）',
  })
  rebateRate: number;

  @Column({
    name: 'rebate_amount',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '返佣金额（USD = 客损 × 比例）',
  })
  rebateAmount: number;

  @Column({
    name: 'locked_rate',
    type: 'decimal',
    precision: 18,
    scale: 6,
    default: 25400,
    comment: '结算时点 VND 锁定汇率（6 位精度）',
  })
  lockedRate: number;

  @Column({
    type: 'tinyint',
    default: REBATE_STATUS.PENDING,
    comment: '状态：0待审核 1已审核 2已发放 3已拒绝 4已冲正',
  })
  status: number;

  @Column({ name: 'reviewer_id', type: 'int', nullable: true, comment: '审核/发放操作人' })
  reviewerId: number | null;

  @Column({ name: 'review_time', type: 'datetime', nullable: true, comment: '审核时间' })
  reviewTime: Date | null;

  @Column({ name: 'paid_time', type: 'datetime', nullable: true, comment: '发放时间' })
  paidTime: Date | null;

  @Column({ name: 'reject_reason', type: 'varchar', length: 500, nullable: true, comment: '拒绝备注（留痕）' })
  rejectReason: string | null;

  @Column({ name: 'reverse_time', type: 'datetime', nullable: true, comment: '冲正时间' })
  reverseTime: Date | null;

  @Column({ name: 'reverse_reason', type: 'varchar', length: 500, nullable: true, comment: '冲正原因（留痕）' })
  reverseReason: string | null;

  @CreateDateColumn({ name: 'create_time', comment: '生成时间' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time', comment: '更新时间' })
  updateTime: Date;
}
