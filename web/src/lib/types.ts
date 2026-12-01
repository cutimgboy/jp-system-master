export type AccountType = 'real' | 'demo';

export interface Quote {
  code: string;
  tradeCode?: string;
  name: string;
  nameCn?: string;
  nameVn?: string;
  type: string;
  price: number;
  bidPrice: number;
  askPrice: number;
  change: number;
  changePercent: number;
  high: number;
  low: number;
  open: number;
  volume?: number;
  timestamp: number;
  /** 后端暂未下发，存在时用于迷你走势 */
  series?: number[];
  source?: 'real' | 'mock';
}

export interface AccountRecord {
  id: number;
  accountType: AccountType;
  balance: string | number;
  frozenBalance: string | number;
  totalDeposit: string | number;
  totalWithdrawal: string | number;
  bonusUnlocked?: string | number;
  bonusFrozen?: string | number;
  currency: string;
}

export interface BalanceSummary {
  balance: number;
  frozenBalance: number;
  availableBalance: number;
  totalProfit: number;
  totalLoss: number;
  netProfit: number;
}

export interface AssetDetail {
  accountType: AccountType;
  currency: string;
  balance: number;
  frozenBalance: number;
  availableBalance: number;
  totalProfitLoss: number;
  unlockedBonus: number;
  frozenBonus: number;
  deductedBonus: number;
  pendingBonus: number;
  bonusLimit: number;
  totalDeposit: number;
  totalWithdrawal: number;
  totalProfit: number;
  totalLoss: number;
}

export interface TradeStats {
  totalOrders: number;
  openOrders: number;
  closedOrders: number;
  winOrders: number;
  lossOrders: number;
  winRate: number;
  totalProfit: number;
  totalLoss: number;
  netProfit: number;
  todayProfitLoss: number;
  /** 按品种类型聚合的订单占比 */
  typeBreakdown?: Array<{ type: string; orders: number; netProfit: number }>;
}

export type OrderKind = 'market' | 'limit' | 'time';

export interface OpenOrder {
  id: number;
  orderNo: string | null;
  stockCode: string;
  stockName: string | null;
  tradeType: 'bull' | 'bear';
  investmentAmount: number;
  profitRate: number;
  openPrice: number;
  expectedCloseTime: string;
  openTime: string;
  status: string;
  orderType?: OrderKind;
  triggerPrice?: number | null;
  triggerTime?: string | null;
  expireAt?: string | null;
}

/** 待触发条件单（GET /trade/conditional-orders） */
export interface ConditionalOrder {
  id: number;
  orderNo: string | null;
  stockCode: string;
  stockName: string | null;
  tradeType: 'bull' | 'bear';
  orderType: 'limit' | 'time';
  investmentAmount: number;
  profitRate: number;
  triggerPrice: number | null;
  triggerTime: string | null;
  expireAt: string | null;
  status: string;
  durationSeconds: number;
  createdAt: string;
}

export interface ClosedOrder {
  id: number;
  stockCode: string;
  stockName: string | null;
  tradeType: 'bull' | 'bear';
  investmentAmount: number;
  profitLoss: number;
  result: 'win' | 'loss' | 'draw' | 'pending';
  status?: string;
  openTime: string;
  closeTime: string;
  openPrice?: number;
  closePrice?: number;
  profitRate?: number;
  durationSeconds?: number;
  expectedCloseTime?: string;
  orderNo?: string | null;
  accountType?: string;
  settleStatus?: string;
  entryChartTime?: number | null;
  /** 结算结果确认时间：为空表示尚未确认（交易页据此弹结算结果） */
  resultAcknowledgedAt?: string | null;
  orderType?: OrderKind;
  triggerPrice?: number | null;
  triggerTime?: string | null;
  triggeredAt?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  failReason?: string | null;
}

export interface NewbieTask {
  id: string;
  category: string;
  reward: number;
  status: 'todo' | 'claimable' | 'claimed';
}

export interface NewbieRuntime {
  enabled: boolean;
  tasks: NewbieTask[];
  claimedTotal: number;
  remainingReward: number;
  totalReward: number;
  daysLeft: number;
}

export interface ChallengeTask {
  id: string;
  metric: string;
  name: string;
  subtitle: string;
  target: number;
  reward: number;
  progress: number;
  completed: boolean;
  status: 'todo' | 'claimable' | 'claimed';
}

export interface ChallengePeriod {
  tasks: ChallengeTask[];
  claimedTotal: number;
  resetAt: string;
  countdown: { days: number; hours?: number; totalMs: number };
}

export interface ChallengeRuntime {
  enabled: boolean;
  unlocked: boolean;
  rewardPool: number;
  weekly: ChallengePeriod;
  monthly: ChallengePeriod;
}

/** 邀请好友：后台配置的档位条件与奖励 */
export interface InviteLevel {
  level: number;
  deposit: number;
  trades: number;
  reward: number;
}

/** 邀请好友：好友档位进度（与 APP 邀请页同口径） */
export interface InviteFriendRuntime {
  id: string;
  friendId: number;
  nickname: string;
  depositCurrent: number;
  depositTarget: number;
  tradeCurrent: number;
  tradeTarget: number;
  claimedLevels: number[];
  displayLevel: number;
  status: 'in_progress' | 'claimable' | 'completed';
  claimableLevel: number;
  claimableReward: number | null;
  totalEarned: number;
}

/** 邀请好友：好友返佣贡献 */
export interface InviteTradeFriend {
  id: string;
  friendId: number;
  nickname: string;
  totalRebate: number;
  weekRebate: number;
  monthRebate: number;
}

/** 邀请好友奖励运行时（GET /user/invite/rewards） */
export interface InviteRewardsRuntime {
  summary: {
    issuedTotal: number;
    inviteTotal: number;
    rebateTotal: number;
    pendingTotal: number;
    grandTotal: number;
  };
  rebateRate: number;
  levels: InviteLevel[];
  friends: InviteFriendRuntime[];
  tradeFriends: InviteTradeFriend[];
}

/** 我的邀请码与邀请链接（GET /user/invite/info） */
export interface InviteInfo {
  inviteCode: string;
  inviteLink: string;
  inviteeCount: number;
  friends: Array<{ id: number; nickname: string | null; status: number; createTime: string }>;
}

export interface WeeklyBoardEntry {
  rank: number;
  trades: number;
  userId: number;
  winRate: number;
  maskName: boolean;
  nickname: string;
  amountUsd: number;
  profitUsd: number;
  nationality?: string;
}

export interface WeeklyBoardDay {
  date: string;
  dayLabel: string;
  entries: WeeklyBoardEntry[];
}

export interface WeeklyBoardBoard {
  daily: WeeklyBoardDay[];
}

export interface WeeklyBoardWeek {
  week: string;
  rangeText: string;
  startDate: string;
  status: string;
  participants: number;
  boards: {
    winrate?: WeeklyBoardBoard;
    profit?: WeeklyBoardBoard;
    amount?: WeeklyBoardBoard;
  };
}

export interface MarketHoliday {
  date: string;
  name: string;
  symbols: string[];
}

export interface HotTrade {
  code: string;
  [key: string]: unknown;
}

export interface Sentiment {
  code: string;
  hasData: boolean;
  buyVolume: number;
  sellVolume: number;
  buyRatio: number;
  sellRatio: number;
  latestPrice: number;
  latestTime: string | null;
}

export interface UserMessage {
  id: number;
  title: string;
  content: string;
  type: string;
  jumpPage?: string | null;
  /** Web 端跳转路由（后台按 Web 页面单独配置；为空时按 jumpPage 回退映射） */
  jumpPageWeb?: string | null;
  jumpParams?: Record<string, unknown> | null;
  isRead: boolean;
  createTime: string;
}

export interface ExchangeRate {
  code: string;
  name: string;
  symbol?: string;
  ratePerUsd: number;
  enabled?: boolean;
}

export interface CountryConfig {
  countryCode: string;
  countryNameZh: string;
  currencyCode: string;
  defaultDisplayCurrency?: string;
  switchableCurrencies?: string[];
  displayDecimals?: number;
  /** 本币投资金额步长（下单页投资金额 +/- 按钮步长，本币口径，0 = 自动） */
  investmentStep?: number;
  /** 单笔最低入金（USD），0 表示不限 */
  minDepositUsd?: number;
  /** 单笔最低出金（USD），0 表示不限 */
  minWithdrawUsd?: number;
}

export interface BankCard {
  id: number;
  bankName: string;
  accountName: string;
  /** 服务端已脱敏，仅形如 **** **** **** 1234 */
  accountNumber: string;
  cardBrand: string;
  cardType: string;
  cardTail: string | null;
  expiry: string | null;
  verifyStatus: number;
  status: number;
  createTime: string;
}

/** 后台配置的出入金渠道（用户侧仅下发已启用渠道） */
export interface PaymentChannel {
  id: number;
  type: 'deposit' | 'withdraw';
  name: string;
  region: string;
  provider: string;
  cardBrand: string;
  /** 手续费率（%） */
  feeRate: number;
  /** 固定手续费（USD/笔） */
  feeFixedUsd: number | null;
  /** 单笔限额（USD），0 表示不限 */
  perTxLimit: number;
  /** 日累计限额（USD），0 表示不限 */
  dailyLimit: number;
  currencies: string[];
  threeDs: boolean;
  originalCardOnly: boolean;
  enabled: boolean;
  systemBankName: string | null;
  systemAccountName: string | null;
  systemAccountNumber: string | null;
}

export interface DepositRecord {
  id: number;
  orderNo: string | null;
  amount: number | string;
  status: number;
  remark: string | null;
  createTime: string;
  userBankName?: string | null;
}

export interface WithdrawalRecord {
  id: number;
  orderNo: string | null;
  accountType: AccountType;
  amount: number | string;
  fee: number;
  actualAmount: number;
  /** 0-待审核，1-已打款，2-已驳回，3-一审通过待二审 */
  status: number;
  createTime: string;
}

export interface BonusRecord {
  id: number;
  accountType: AccountType;
  entryType: string;
  source: string;
  amount: number;
  balanceAfter: number;
  claimState: string | null;
  claimDeadline: string | null;
  refType: string | null;
  remark: string | null;
  reasonKey: string | null;
  createTime: string;
}

export interface FundFlow {
  id: number;
  flowNo: string;
  flowType: string;
  direction: 'in' | 'out' | string;
  amount: number;
  balanceAfter: number;
  reasonKey: string | null;
  remark: string | null;
  createTime: string;
}
