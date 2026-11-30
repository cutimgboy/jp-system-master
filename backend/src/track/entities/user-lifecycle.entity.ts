import { Column, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 用户生命周期快照表（user_lifecycle_ds）：每用户一行，记录最深所处阶段与各阶段首次达成时间。
 * - deepest_stage 按注册 → 开户通过 → 模拟交易 → 入金 → 真实交易 → 出金 单向推进（不回退）；
 * - 各阶段首次时间仅首次写入（first_*），后续重复事件不覆盖；
 * - 由 TrackService 在写入服务端事件时同步更新（register_success / kyc_review_result=approved /
 *   trade_settled=demo / deposit_success / trade_settled=real / withdraw_success）。
 */
export const LIFECYCLE_STAGES = [
  'registered',
  'kyc_passed',
  'demo_traded',
  'deposited',
  'real_traded',
  'withdrawn',
] as const;

export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];

@Entity('user_lifecycle_ds')
@Index('uk_user_lifecycle_user', ['userId'], { unique: true })
export class UserLifecycleEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '用户ID' })
  userId: number;

  @Column({
    name: 'deepest_stage',
    type: 'varchar',
    length: 16,
    default: 'registered',
    comment: '最深生命周期阶段：registered/kyc_passed/demo_traded/deposited/real_traded/withdrawn',
  })
  deepestStage: LifecycleStage;

  @Column({ name: 'registered_at', type: 'datetime', nullable: true, comment: '注册成功时间' })
  registeredAt: Date | null;

  @Column({ name: 'kyc_passed_at', type: 'datetime', nullable: true, comment: 'KYC 审核首次通过时间' })
  kycPassedAt: Date | null;

  @Column({ name: 'first_demo_trade_at', type: 'datetime', nullable: true, comment: '首笔模拟交易结算时间' })
  firstDemoTradeAt: Date | null;

  @Column({ name: 'first_deposit_at', type: 'datetime', nullable: true, comment: '首笔入金到账时间' })
  firstDepositAt: Date | null;

  @Column({ name: 'first_real_trade_at', type: 'datetime', nullable: true, comment: '首笔真实交易结算时间' })
  firstRealTradeAt: Date | null;

  @Column({ name: 'first_withdraw_at', type: 'datetime', nullable: true, comment: '首笔出金打款时间' })
  firstWithdrawAt: Date | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', comment: '更新时间' })
  updatedAt: Date;
}
