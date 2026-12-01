import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

/**
 * 资金流水类型
 */
export enum FundFlowType {
  DEPOSIT = 'deposit', // 入金入账（审核通过）
  DEPOSIT_MAKEUP = 'deposit_makeup', // 入金补账
  DEPOSIT_REFUND = 'deposit_refund', // 入金退款（扣回）
  DEPOSIT_CHARGEBACK = 'deposit_chargeback', // 入金拒付（留痕，不改资产）
  WITHDRAWAL_APPLY = 'withdrawal_apply', // 出金申请（冻结）
  WITHDRAWAL_APPROVED = 'withdrawal_approved', // 出金打款成功
  WITHDRAWAL_REJECTED = 'withdrawal_rejected', // 出金驳回（解冻退回）
  TRADE_OPEN = 'trade_open', // 【已停用】开仓冻结不再写流水，仅保留枚举兼容历史解析
  TRADE_WIN = 'trade_win', // 交易盈利入账
  TRADE_LOSS = 'trade_loss', // 交易亏损扣除
  TRADE_DRAW = 'trade_draw', // 【已停用】持平结算不再写流水，仅保留枚举兼容历史解析
  CONDITIONAL_FREEZE = 'conditional_freeze', // 条件单冻结：限价/定时单创建即占用资金；撤单/过期/失败置 unfrozen，触发后备注改为已转持仓
  BONUS = 'bonus', // 赠金
  INVITE_REWARD = 'invite_reward', // 邀请好友档位奖励
  REBATE = 'rebate', // 交易返佣发放（冲正为出账）
  ADJUST = 'adjust', // 人工调整
}

/**
 * 资金流水方向
 */
export enum FundFlowDirection {
  IN = 'in', // 入账（余额增加）
  OUT = 'out', // 出账 / 冻结（余额减少或占用）
}

/**
 * 用户资金流水实体（fund_flows）
 * 记录用户每一笔资产变动，用于资金明细、用户详情-资金历史
 */
@Entity('fund_flows')
@Index(['userId', 'createdAt'])
@Index(['flowType', 'createdAt'])
export class FundFlowEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'flow_no', type: 'varchar', length: 40, unique: true, comment: '流水号' })
  flowNo: string;

  @Column({ name: 'user_id', type: 'int', comment: '用户ID' })
  userId: number;

  @Column({
    name: 'account_type',
    type: 'varchar',
    length: 10,
    default: 'real',
    comment: '账户类型：demo/real',
  })
  accountType: string;

  @Column({ name: 'flow_type', type: 'varchar', length: 30, comment: '流水类型' })
  flowType: FundFlowType;

  @Column({ type: 'enum', enum: FundFlowDirection, comment: '方向：in=入账，out=出账/冻结' })
  direction: FundFlowDirection;

  @Column({ type: 'decimal', precision: 18, scale: 2, comment: '变动金额（USD）' })
  amount: number;

  @Column({ type: 'varchar', length: 10, default: 'USD', comment: '记账币种（USD 单币种）' })
  currency: string;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    name: 'balance_after',
    comment: '变动后余额（USD）',
  })
  balanceAfter: number;

  @Column({ name: 'related_no', type: 'varchar', length: 50, nullable: true, comment: '关联单号（DEP/WD/ORD）' })
  relatedNo: string | null;

  @Column({ type: 'varchar', length: 20, default: 'success', comment: '状态：success/frozen/unfrozen' })
  status: string;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '备注' })
  remark: string | null;

  @Column({
    name: 'reason_key',
    type: 'varchar',
    length: 64,
    nullable: true,
    comment: '操作原因标识（人工调账/入金补录）：如 complaint_cash_compensation / payment_callback_missed，APP 按语言翻译展示',
  })
  reasonKey: string | null;

  @CreateDateColumn({ type: 'timestamp', comment: '创建时间' })
  createdAt: Date;
}
