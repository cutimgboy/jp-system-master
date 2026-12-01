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
 * 交易订单类型
 */
export enum TradeType {
  BULL = 'bull', // 看涨
  BEAR = 'bear', // 看跌
}

/**
 * 订单类型：市价即时下单 / 限价条件单 / 定时条件单
 */
export enum OrderType {
  MARKET = 'market', // 市价单（现状，创建即开仓）
  LIMIT = 'limit', // 限价单（触发价条件满足后开仓）
  TIME = 'time', // 时间单（到点整分开仓）
}

/**
 * 订单状态
 */
export enum OrderStatus {
  PENDING = 'pending', // 待开仓（保留历史含义，新流程不使用）
  TRIGGER_PENDING = 'trigger_pending', // 待触发（条件单创建后）
  OPEN = 'open', // 已开仓（交易中）
  CLOSED = 'closed', // 已平仓
  CANCELLED = 'cancelled', // 已取消/已撤单
  EXPIRED = 'expired', // 已过期（条件单有效期结束未触发）
  FAILED = 'failed', // 触发失败（品种下架/禁交易等）
}

/**
 * 订单结果
 */
export enum OrderResult {
  PENDING = 'pending', // 待结算
  WIN = 'win', // 盈利
  LOSS = 'loss', // 亏损
  DRAW = 'draw', // 平局
}

/**
 * 订单出资来源（下单冻结时按真实可用余额 : 已解锁赠金可用余额比例拆分）
 */
export enum FundSource {
  REAL_CASH = 'real_cash', // 全部真实余额
  BONUS = 'bonus', // 全部赠金
  MIXED = 'mixed', // 真实余额 + 赠金混合
}

/**
 * 下单交易平台：APP 端 / Web 端（后台订单列表展示用，便于按端区分客诉与运营）
 */
export enum OrderPlatform {
  APP = 'app', // APP 端（含 H5）
  WEB = 'web', // Web 端（官网网页版）
  UNKNOWN = 'unknown', // 无法识别下单端口（客户端未上报）：不再静默归类为 APP
}

/**
 * 交易订单实体
 */
@Entity('trade_orders')
@Index(['userId', 'accountType', 'status'])
@Index(['userId', 'accountType', 'createdAt'])
@Index(['stockCode', 'status'])
@Index(['status', 'expectedCloseTime'])
@Index(['accountType', 'createdAt'])
@Index(['accountType', 'status', 'createdAt'])
@Index(['status', 'orderType', 'triggerTime'])
@Index(['stockCode', 'status', 'orderType'])
@Index(['userId', 'accountType', 'orderType', 'status'])
@Index(['status', 'expireAt'])
export class TradeOrderEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    name: 'order_no',
    type: 'varchar',
    length: 32,
    nullable: true,
    unique: true,
    comment: '交易订单号：TR+yyyymmdd+8位随机（存量旧数据可为 NULL）',
  })
  orderNo: string | null;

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
    name: 'platform',
    type: 'varchar',
    length: 16,
    default: OrderPlatform.UNKNOWN,
    comment: '下单交易平台：app=APP 端，web=Web 端，unknown=未识别（存量订单默认 app）',
  })
  platform: OrderPlatform;

  @Column({
    name: 'stock_code',
    type: 'varchar',
    length: 20,
    comment: '股票代码',
  })
  stockCode: string;

  @Column({
    name: 'stock_name',
    type: 'varchar',
    length: 100,
    nullable: true,
    comment: '股票名称',
  })
  stockName: string;

  @Column({
    name: 'trade_type',
    type: 'enum',
    enum: TradeType,
    comment: '交易类型：bull=看涨，bear=看跌',
  })
  tradeType: TradeType;

  @Column({
    name: 'order_type',
    type: 'enum',
    enum: OrderType,
    default: OrderType.MARKET,
    comment: '订单类型：market=市价，limit=限价，time=时间',
  })
  orderType: OrderType;

  @Column({
    name: 'trigger_price',
    type: 'decimal',
    precision: 18,
    scale: 6,
    nullable: true,
    comment: '限价单触发价',
  })
  triggerPrice: number | null;

  @Column({
    name: 'trigger_time',
    type: 'datetime',
    nullable: true,
    comment: '时间单触发时刻（分钟级，秒位固定为 00）',
  })
  triggerTime: Date | null;

  @Column({
    name: 'expire_at',
    type: 'datetime',
    nullable: true,
    comment: '条件单有效期截止（限价单必填；时间单兜底为触发时刻+24h）',
  })
  expireAt: Date | null;

  @Column({
    name: 'triggered_at',
    type: 'datetime',
    nullable: true,
    comment: '实际触发时间',
  })
  triggeredAt: Date | null;

  @Column({
    name: 'cancel_reason',
    type: 'varchar',
    length: 32,
    nullable: true,
    comment: '撤单/过期原因：user/expired/admin/risk',
  })
  cancelReason: string | null;

  @Column({
    name: 'cancelled_at',
    type: 'datetime',
    nullable: true,
    comment: '撤单/过期时间',
  })
  cancelledAt: Date | null;

  @Column({
    name: 'fail_reason',
    type: 'varchar',
    length: 64,
    nullable: true,
    comment: '触发失败原因：product_inactive/trade_banned/market_closed/price_stale/internal_error',
  })
  failReason: string | null;

  @Column({
    type: 'enum',
    enum: OrderStatus,
    default: OrderStatus.PENDING,
    comment: '订单状态',
  })
  status: OrderStatus;

  @Column({
    type: 'enum',
    enum: OrderResult,
    default: OrderResult.PENDING,
    comment: '订单结果',
  })
  result: OrderResult;

  @Column({
    name: 'investment_amount',
    type: 'decimal',
    precision: 18,
    scale: 2,
    comment: '投资金额',
  })
  investmentAmount: number;

  @Column({
    name: 'fund_source',
    type: 'varchar',
    length: 20,
    default: FundSource.REAL_CASH,
    comment: '出资来源：real_cash=全部真实余额，bonus=全部赠金，mixed=混合出资',
  })
  fundSource: FundSource;

  @Column({
    name: 'real_cash_portion',
    type: 'decimal',
    precision: 18,
    scale: 2,
    nullable: true,
    comment: '真实余额出资金额（存量订单为 NULL，结算时回退投资金额）',
  })
  realCashPortion: number | null;

  @Column({
    name: 'bonus_portion',
    type: 'decimal',
    precision: 18,
    scale: 2,
    nullable: true,
    comment: '赠金出资金额（存量订单为 NULL）',
  })
  bonusPortion: number | null;

  @Column({
    name: 'bonus_deducted',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '亏损时按比例扣减的赠金额',
  })
  bonusDeducted: number;

  @Column({
    name: 'profit_rate',
    type: 'decimal',
    precision: 5,
    scale: 2,
    default: 92,
    comment: '盈利率（%）',
  })
  profitRate: number;

  @Column({
    name: 'open_price',
    type: 'decimal',
    precision: 18,
    scale: 6,
    nullable: true,
    comment: '开仓价格（条件单待触发时为 NULL）',
  })
  openPrice: number | null;

  @Column({
    name: 'open_rate',
    type: 'decimal',
    precision: 18,
    scale: 6,
    nullable: true,
    comment: '下单时刻 USD/记账币种汇率（USD 结算折算用）',
  })
  openRate: number | null;

  @Column({
    type: 'tinyint',
    width: 1,
    default: 0,
    comment: '是否人工结算（行情断链超时等人工介入）',
  })
  manualSettled: boolean;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    comment: '结算备注（人工结算原因/核定说明）',
  })
  remark: string | null;

  @Column({
    name: 'settle_status',
    type: 'varchar',
    length: 16,
    default: 'pending',
    comment: '结算状态：pending=待结算，settled=已用权威行情结算，stale_pending=行情 stale 待重试，manual=需人工介入',
  })
  settleStatus: 'pending' | 'settled' | 'stale_pending' | 'manual';

  @Column({
    name: 'settle_reason',
    type: 'varchar',
    length: 32,
    nullable: true,
    comment: '结算被拒原因：stale/halted/future/missing 等',
  })
  settleReason: string | null;

  @Column({
    name: 'settle_price_raw',
    type: 'varchar',
    length: 32,
    nullable: true,
    comment: '结算取价原始字符串（避免浮点往返误差，便于审计）',
  })
  settlePriceRaw: string | null;

  @Column({
    name: 'settle_epoch',
    type: 'int',
    nullable: true,
    comment: '结算时行情采集任期（追溯是哪一任采集者写入的价格）',
  })
  settleEpoch: number | null;

  @Column({
    name: 'close_price',
    type: 'decimal',
    precision: 18,
    scale: 6,
    nullable: true,
    comment: '平仓价格',
  })
  closePrice: number;

  @Column({
    name: 'profit_loss',
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    comment: '盈亏金额',
  })
  profitLoss: number;

  @Column({
    name: 'duration_seconds',
    type: 'int',
    comment: '交易时长（秒）',
  })
  durationSeconds: number;

  @Column({
    name: 'open_time',
    type: 'timestamp',
    nullable: true,
    comment: '开仓时间（条件单待触发时为 NULL）',
  })
  openTime: Date | null;

  @Column({
    name: 'entry_chart_time',
    type: 'bigint',
    nullable: true,
    comment: '开仓点K线时间（unix秒，行情源口径）：用于切页/刷新后按K线时间轴精确恢复开仓标识，避免用服务端时钟 openTime 与行情源时间错位',
  })
  entryChartTime: number | null;

  @Column({
    name: 'close_time',
    type: 'timestamp',
    nullable: true,
    comment: '平仓时间',
  })
  closeTime: Date;

  @Column({
    name: 'result_acknowledged_at',
    type: 'timestamp',
    nullable: true,
    comment: '结算结果已确认时间（用户点击「重新交易」时写入）：已确认的结算单不再在交易页回显，避免刷新后回滚为旧的「重新交易」态',
  })
  resultAcknowledgedAt: Date | null;

  @Column({
    name: 'expected_close_time',
    type: 'timestamp',
    nullable: true,
    comment: '预期平仓时间（条件单待触发时为 NULL，触发瞬间按持仓时长计算）',
  })
  expectedCloseTime: Date | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '更新时间' })
  updatedAt: Date;

  // 关联用户
  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;

  /**
   * 计算预期收益
   */
  getExpectedProfit(): number {
    return Number(this.investmentAmount) * (Number(this.profitRate) / 100);
  }

  /**
   * 计算预期总收益（本金+利润）
   */
  getExpectedTotalReturn(): number {
    return Number(this.investmentAmount) + this.getExpectedProfit();
  }

  /**
   * 判断是否持平
   */
  isDraw(): boolean {
    if (!this.openPrice || !this.closePrice) return false;
    return Number(this.closePrice) === Number(this.openPrice);
  }

  /**
   * 判断是否盈利
   */
  isWin(): boolean {
    if (!this.openPrice || !this.closePrice) return false;

    const priceChange = Number(this.closePrice) - Number(this.openPrice);

    if (this.tradeType === TradeType.BULL) {
      return priceChange > 0;
    } else {
      return priceChange < 0;
    }
  }

  /**
   * 计算实际盈亏
   */
  calculateProfitLoss(): number {
    if (this.isDraw()) {
      // 持平：不盈利也不亏损
      return 0;
    } else if (this.isWin()) {
      // 盈利：返还利润（92%）
      return this.getExpectedProfit();
    } else {
      // 亏损：损失本金
      return -Number(this.investmentAmount);
    }
  }
}
