import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { UserEntity } from './user.entity';

/**
 * 账户类型
 */
export enum AccountType {
  DEMO = 'demo', // 模拟账户
  REAL = 'real', // 真实账户
}

/**
 * 用户账户实体
 * 管理用户的账户余额和资金变动
 */
@Entity('user_accounts')
@Index(['userId', 'accountType'], { unique: true })
export class UserAccountEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '用户ID' })
  userId: number;

  @Column({
    name: 'account_type',
    type: 'enum',
    enum: AccountType,
    default: AccountType.DEMO,
    comment: '账户类型：demo=模拟账户，real=真实账户',
  })
  accountType: AccountType;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '账户余额',
  })
  balance: number;

  @Column({
    name: 'frozen_balance',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '冻结金额（交易中）',
  })
  frozenBalance: number;

  @Column({
    name: 'total_deposit',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '累计充值',
  })
  totalDeposit: number;

  @Column({
    name: 'total_withdrawal',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '累计提现',
  })
  totalWithdrawal: number;

  @Column({
    name: 'total_profit',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '累计盈利',
  })
  totalProfit: number;

  @Column({
    name: 'total_loss',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '累计亏损',
  })
  totalLoss: number;

  @Column({
    type: 'varchar',
    length: 10,
    default: 'USD',
    comment: '记账币种（USD 单币种账户，其他币种仅按汇率换算展示）',
  })
  currency: string;

  // ===== 赠金字段（仅真实账户使用；赠金上限 = 可取金额（balance − frozen_balance）× 4，即真实可取金额占比 ≥ 20%）=====

  @Column({
    name: 'bonus_unlocked',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '已解锁赠金',
  })
  bonusUnlocked: number;

  @Column({
    name: 'bonus_frozen',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '冻结赠金（交易中占用）',
  })
  bonusFrozen: number;

  @Column({
    name: 'bonus_deducted',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '累计已扣赠金',
  })
  bonusDeducted: number;

  @Column({
    name: 'bonus_pending',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '待解锁赠金（入金达标后自动解锁）',
  })
  bonusPending: number;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '更新时间' })
  updatedAt: Date;

  // 关联用户（多对一关系，一个用户可以有多个账户）
  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;

  /**
   * 获取可用余额（交易/展示口径）
   * 可用余额 = 真实余额 + 已激活赠金 − 正在交易中的订单冻结资金
   * （balance 为真实资金；bonus_unlocked 为已激活赠金；frozen_balance + bonus_frozen 为交易中冻结的真实资金与赠金）
   */
  getAvailableBalance(): number {
    const cents =
      Math.round(Number(this.balance) * 100) -
      Math.round(Number(this.frozenBalance) * 100) +
      Math.round(Number(this.bonusUnlocked) * 100) -
      Math.round(Number(this.bonusFrozen) * 100);
    return cents / 100;
  }

  /**
   * 获取可取金额（真实资金口径，不含赠金）
   * 提现校验与赠金 1:4 上限抵押均基于可取金额：balance − frozen_balance
   */
  getWithdrawableBalance(): number {
    return Number(this.balance) - Number(this.frozenBalance);
  }

  /**
   * 获取总资产
   */
  getTotalAssets(): number {
    return Number(this.balance);
  }

  /**
   * 获取净盈亏
   */
  getNetProfit(): number {
    return Number(this.totalProfit) - Number(this.totalLoss);
  }
}
