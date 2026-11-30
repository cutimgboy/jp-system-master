import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** 高危操作审批单类型：人工调账 / 入金补录 / 赠金发放 / 赠金扣减 / 大额出金二审 */
export const ADMIN_APPROVAL_KINDS = ['balance', 'deposit_backfill', 'bonus_grant', 'bonus_deduct', 'withdrawal'] as const;
export type AdminApprovalKind = (typeof ADMIN_APPROVAL_KINDS)[number];

/** 审批单状态：待审批 / 已通过（已执行）/ 已驳回 */
export type AdminApprovalStatus = 'pending' | 'approved' | 'rejected';

/**
 * 高危资金操作二级审批单（admin_approvals）：
 * 人工调账/入金补录/赠金发放/赠金扣减提交后先落审批单，审批人在「审核管理-二级审批」通过后才真正执行；
 * 禁止提交人自审批（applicantId 与审批人比对）。
 */
@Entity('admin_approvals')
@Index('idx_admin_approvals_status', ['status'])
@Index('idx_admin_approvals_user', ['userId'])
export class AdminApprovalEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 32, comment: '操作类型：balance/deposit_backfill/bonus_grant/bonus_deduct' })
  kind: AdminApprovalKind;

  @Column({ type: 'int', comment: '目标用户 ID' })
  userId: number;

  @Column({ type: 'varchar', length: 128, nullable: true, comment: '目标用户昵称快照' })
  userNickname: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true, comment: '目标用户手机号快照' })
  userPhone: string | null;

  @Column('decimal', { precision: 18, scale: 2, comment: '操作金额（USD，赠金扣减/负数调账为负值）' })
  amount: number;

  @Column({ type: 'varchar', length: 16, default: 'USD', comment: '记账币种（平台统一 USD）' })
  currency: string;

  @Column({ type: 'varchar', length: 32, nullable: true, comment: '关联业务单号（withdrawal 二审为出金单号 WD…，追溯出金单）' })
  orderNo: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '操作原因文案（原因下拉 label：补充备注）' })
  reason: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '操作原因标识（多语言 key）' })
  reasonKey: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true, comment: '赠金来源（bonus_grant 专用）' })
  source: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true, comment: '赠金入账方式：direct/pending' })
  entryMode: string | null;

  @Column({ type: 'varchar', length: 16, default: 'pending', comment: '状态：pending-待审批，approved-已通过执行，rejected-已驳回' })
  status: AdminApprovalStatus;

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '提交人 ID（staff 或 legacy 管理员，字符串化存储）' })
  applicantId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '提交人姓名' })
  applicantName: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '审批人 ID' })
  reviewerId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '审批人姓名' })
  reviewerName: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '审批备注' })
  reviewRemark: string | null;

  @Column({ type: 'datetime', nullable: true, comment: '审批时间' })
  reviewedAt: Date | null;

  @CreateDateColumn({ type: 'timestamp', comment: '提交时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', comment: '更新时间' })
  updateTime: Date;
}
