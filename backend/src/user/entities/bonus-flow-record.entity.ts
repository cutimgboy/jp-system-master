import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { AccountType } from './user-account.entity';

/**
 * 赠金台账：entry_type
 * grant = 新增（发放/解锁），deduct = 扣除
 */
export enum BonusEntryType {
  GRANT = 'grant',
  DEDUCT = 'deduct',
}

/**
 * 赠金来源
 */
export enum BonusSource {
  ACTIVITY = 'activity', // 活动发放
  TASK = 'task', // 任务奖励
  INVITE = 'invite', // 邀请奖励
  MANUAL = 'manual', // 人工发放
  TRADE_DEDUCT = 'trade_deduct', // 交易扣除
  MANUAL_DEDUCT = 'manual_deduct', // 人工扣除
}

/**
 * 新增记录的领取状态：已入账 / 待领取 / 已失效
 * 注意：解锁留痕记录 claimState 为 NULL（不参与「已入账赠金」求和，避免重复计数）
 */
export enum BonusClaimState {
  CREDITED = 'credited',
  CLAIMABLE = 'claimable',
  EXPIRED = 'expired',
}

/**
 * 赠金台账记录（bonus_flow_records）
 * 所有赠金的发放、领取、解锁、扣减均在此留痕
 */
@Entity('bonus_flow_records')
@Index(['userId', 'accountType'])
export class BonusFlowRecordEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '用户ID' })
  userId: number;

  @Column({
    name: 'account_type',
    type: 'enum',
    enum: AccountType,
    default: AccountType.REAL,
    comment: '账户类型',
  })
  accountType: AccountType;

  @Column({
    name: 'entry_type',
    type: 'enum',
    enum: BonusEntryType,
    comment: 'grant=新增 deduct=扣除',
  })
  entryType: BonusEntryType;

  @Column({
    type: 'enum',
    enum: BonusSource,
    comment: '来源',
  })
  source: BonusSource;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    comment: '本笔变动金额（正数）',
  })
  amount: number;

  @Column({
    name: 'balance_after',
    type: 'decimal',
    precision: 18,
    scale: 2,
    comment: '变动后赠金余额（已解锁口径）',
  })
  balanceAfter: number;

  @Column({
    name: 'claim_state',
    type: 'enum',
    enum: BonusClaimState,
    nullable: true,
    comment: '仅新增记录：已入账/待领取/已失效',
  })
  claimState: BonusClaimState | null;

  @Column({
    name: 'claim_deadline',
    type: 'datetime',
    nullable: true,
    comment: '待领取截止时间',
  })
  claimDeadline: Date | null;

  @Column({
    name: 'ref_type',
    type: 'varchar',
    length: 20,
    comment: '关联类型：activity/order/admin/task/invite',
  })
  refType: string;

  @Column({ name: 'ref_id', type: 'int', comment: '关联ID' })
  refId: number;

  @Column({
    name: 'operator_id',
    type: 'int',
    nullable: true,
    comment: '管理员ID（系统操作为NULL）',
  })
  operatorId: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '备注' })
  remark: string | null;

  @Column({
    name: 'reason_key',
    type: 'varchar',
    length: 64,
    nullable: true,
    comment: '操作原因标识（人工发放/扣减）：客诉补偿/complaint_compensation 等，APP 按语言翻译展示',
  })
  reasonKey: string | null;

  @CreateDateColumn({ name: 'create_time', comment: '创建时间' })
  createTime: Date;
}
