/**
 * 用户管理模块演示数据
 *
 * 后台用户管理相关接口（/admin/users 等）尚未开发，页面按「接口优先、
 * 失败回退演示数据」策略实现。后端接口就绪后可直接删除本文件，
 * 数据结构即为目标接口契约（与 ADMIN_USER_MANAGEMENT_PRD.md 对齐）。
 */

export type RegisterChannel = 'phone' | 'email' | 'google' | 'facebook';
export type KycStatus = -1 | 0 | 1 | 2; // -1 未提交，0 待审核，1 已通过，2 已拒绝
export type OpenStep =
  | 'country'
  | 'personal'
  | 'employment'
  | 'suitability'
  | 'knowledge'
  | 'identity'
  | 'address'
  | 'done';

export interface MockAccount {
  accountType: 'demo' | 'real';
  /** 平台账户统一 USD 单币种记账，所有金额均为 USD */
  balance: number;
  frozenBalance: number;
  totalDeposit: number;
  totalWithdrawal: number;
  totalProfit: number;
  totalLoss: number;
  bonusUnlocked: number;
  bonusFrozen: number;
  bonusDeducted: number;
  /** 待解锁赠金（可取金额达标后自动解锁，上限 = 可取金额 × 4） */
  bonusPending: number;
}

export interface MockUserProfile {
  country: string;
  nationality: string;
  acceptNotUs: boolean;
  acceptPrivacy: boolean;
  acceptNotPep: boolean;
  inviteCode: string | null;
  fullName: string;
  birthDate: string;
  language: string;
  employmentStatus: string;
  industry: string;
  jobTitle: string;
  sourceOfFunds: string;
  companyName: string;
  investAnswers: { question: string; answer: string }[];
  investPassed: boolean;
  knowledgeAnswers: { question: string; answer: string }[];
  knowledgePassed: boolean;
  idType: string;
  idNumber: string;
  idFront: string;
  idBack: string;
  selfie: string;
  identitySkipped: boolean;
  detailAddress: string;
  city: string;
  zipCode: string;
  addressProof: string;
  addressSkipped: boolean;
  /** 地址验证审核状态：-1 未提交 / 0 审核中 / 1 已通过 / 2 已拒绝 */
  addressStatus: -1 | 0 | 1 | 2;
  currentStep: OpenStep;
  completedTime: string | null;
  draftUpdateTime: string;
}

export interface MockUser {
  id: number;
  username: string;
  phone: string;
  email: string;
  nickname: string;
  avatar?: string | null;
  registerChannel: RegisterChannel;
  status: 0 | 1;
  role: string;
  createTime: string;
  lastLoginTime: string;
  /** 最近一次入金时间（真实账户，null 表示从未入金） */
  lastDepositTime: string | null;
  /** 最近一次真实账户交易时间（null 表示从未真实交易） */
  lastRealTradeTime: string | null;
  /** 最近一次模拟账户交易时间（null 表示从未模拟交易） */
  lastDemoTradeTime: string | null;
  kycStatus: KycStatus;
  kycRemark: string | null;
  profile: MockUserProfile;
  realAccount: MockAccount;
  demoAccount: MockAccount;
  /** 今日真实账户盈亏（后端按用户国家时区交易日统计已平仓真实订单盈亏；缺省视为 0） */
  todayRealPnl?: number;
  /** 今日模拟账户盈亏（后端按用户国家时区交易日统计已平仓模拟订单盈亏；缺省视为 0） */
  todayDemoPnl?: number;
  /** 安全设置（缺省视为：已设资金密码、未开启两步验证、无注销申请） */
  security?: MockSecurity;
  /** 登录密码是否已设置（后端 /admin/users/:id 返回；缺省视为已设置） */
  hasPassword?: boolean;
  /** 邀请归属：该用户被谁邀请（null 表示自然注册，无邀请人） */
  invitedBy?: MockInvitedBy | null;
  /** 我的专属邀请码（注册成功后生成，null 表示尚未生成） */
  ownInviteCode?: string | null;
  /** 邀请人用户 ID（与 invitedBy 二选一，优先使用后端字段） */
  inviterId?: number | null;
  /** 邀请人昵称 */
  inviterName?: string | null;
  /** 邀请关系绑定时间 */
  invitedAt?: string | null;
  /** 已邀请好友数量 */
  inviteeCount?: number;
  /** 运营备注与标签（后端 GET /admin/users/:id 回包 remark 字段；未设置时 tags 为空数组） */
  remark?: MockRemark;
  /** 出入金限制：1-禁止出入金（后端入金接口拦截），0-未限制（缺省视为未限制） */
  depositBanStatus?: number;
  /** 出入金限制原因标识（reasonKey 落库，APP 入金报错按用户语言翻译） */
  depositBanReasonKey?: string | null;
  /** 出入金限制原因文案（后台所选原因+补充说明） */
  depositBanReason?: string | null;
  /** 交易限制：1-禁止交易（仅真实账户下单拦截），0-未限制（缺省视为未限制） */
  tradeBanStatus?: number;
  /** 交易限制原因标识（reasonKey 落库，APP 下单报错按用户语言翻译） */
  tradeBanReasonKey?: string | null;
  /** 交易限制原因文案（后台所选原因+补充说明） */
  tradeBanReason?: string | null;
}

/** 用户安全设置 */
export interface MockSecurity {
  /** 是否已设置资金密码 */
  fundPasswordSet: boolean;
  /** 是否开启两步验证（2FA） */
  twoFactorEnabled: boolean;
  /** 注销账户申请状态 */
  deletionStatus: 'none' | 'pending' | 'rejected' | 'completed';
  deletionAppliedTime?: string | null;
  deletionReason?: string | null;
}

/** 邀请归属 */
export interface MockInvitedBy {
  inviterId: number;
  inviterNickname: string;
  /** 邀请关系绑定渠道 */
  bindChannel: RegisterChannel;
  /** 绑定时间 */
  bindTime: string;
}

/** 用户登录日志 */
export interface MockLoginLog {
  id: number;
  userId: number;
  time: string;
  ip: string;
  location: string;
  device: string;
  deviceId?: string;
  browser: string;
  result: 'success' | 'failed';
  remark: string | null;
}

/** 管理员操作审计日志（针对单个用户） */
export interface MockAuditLog {
  id: number;
  userId: number;
  operatorId: number;
  operatorName: string;
  action: string;
  detail: string;
  time: string;
}

/** 用户运营备注与标签 */
export interface MockRemark {
  tags: string[];
  note: string;
  updateTime: string;
}

/** 查询用户安全设置（含缺省回退） */
export const securityOf = (user: MockUser): MockSecurity =>
  user.security ?? { fundPasswordSet: true, twoFactorEnabled: false, deletionStatus: 'none', deletionAppliedTime: null, deletionReason: null };

/** 查询用户运营备注与标签（后端 GET /admin/users/:id 回包 remark 字段，缺省视为无备注无标签） */
export const remarkOf = (user: MockUser): MockRemark =>
  user.remark ?? { tags: [], note: '', updateTime: '' };

/** 用户出入金银行信息（Visa 信用卡口径，契约对齐 GET /admin/users/:id/bank-cards） */
export interface MockBankCard {
  id: number;
  userId: number;
  /** 卡组织品牌（出入金渠道仅支持 Visa 信用卡） */
  cardBrand: 'VISA';
  /** 卡类型：credit-信用卡 */
  cardType: 'credit';
  /** 卡号后四位 */
  cardTail: string;
  /** 卡BIN（前6位） */
  cardBin: string;
  /** BIN国家/地区码（ISO 3166-1 alpha-2） */
  cardBinCountry: string;
  /** 发卡行 */
  cardIssuingBank: string;
  /** 持卡人姓名 */
  accountName: string;
  /** 脱敏卡号（管理端不展示完整卡号） */
  accountNumber: string;
  /** 有效期（MM/YY） */
  expiry: string;
  /** 验证状态：1-验证通过（3DS/预授权），0-待验证 */
  verifyStatus: 0 | 1;
  /** 状态：1-正常，0-停用（风控停用后用户出入金不可选） */
  status: 0 | 1;
  createTime: string;
}

export interface MockWithdrawRecord {
  id: number;
  userId: number;
  /** 平台出金单号（WD+yyyymmdd+8位随机，接口下发；Mock 数据无此字段） */
  orderNo?: string | null;
  /** 申请金额（USD） */
  amount: number;
  /** 发卡行（Visa 信用卡，出金=原卡退回 OCT） */
  bankName: string;
  /** 持卡人姓名 */
  accountName: string;
  /** 信用卡卡号（脱敏，须与入金卡一致） */
  accountNumber: string;
  /** 状态（OCT 原路退回口径）：0 待审核 / 1 审核通过·OCT 处理中 / 2 OCT 打款成功（原路退回原卡）/ 3 已拒绝 / 4 OCT 打款失败·金额解冻（可重新申请） */
  status: 0 | 1 | 2 | 3 | 4;
  /** 出金手续费（USD，审核通过时确定并从打款金额中扣减） */
  feeUsd: number;
  /** OCT 实际打款净额（USD）：仅打款成功有值 */
  actualAmountUsd?: number | null;
  reviewerId: number | null;
  reviewTime: string | null;
  remark: string | null;
  createTime: string;
}

export type FundBizType =
  | 'deposit'
  | 'withdraw'
  | 'profit'
  | 'loss'
  | 'rebate'
  | 'activity_reward'
  | 'adjust'
  | 'deposit_makeup'
  | 'deposit_refund'
  | 'deposit_chargeback'
  | 'withdrawal_apply'
  | 'bonus'
  | 'invite_reward'
  // 后端原始 flowType（GET /admin/fund-flows 直接透传，见 admin-fund-flow.controller.ts serializeFlow）
  | 'trade_win'
  | 'trade_loss'
  // 条件单冻结（限价/定时创建即占用资金，非现金流出）
  | 'conditional_freeze';

export interface MockFundFlow {
  id: number;
  /** 后端流水号（FF 前缀），mock 数据为空则前端展示 F{id} */
  flowNo?: string;
  userId: number;
  accountType: 'demo' | 'real';
  bizType: FundBizType;
  direction: 'in' | 'out';
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  refType: string;
  refId: number;
  /** 原始关联单号（新版 DP/WD/TR 单号直接展示；Mock 数据无此字段） */
  relatedNo?: string | null;
  /** 渠道流水号：入金=Visa 收单网关流水（APY/C2P）、出金=OCT 原路退回流水，其他业务为 null */
  channelRef?: string | null;
  /** 手续费（USD）：仅出入金流水有值（入金 0=平台承担收单费；出金=渠道费快照），其他业务为 null */
  feeUsd?: number | null;
  /** 实际到账金额（USD）：仅出入金流水有值（出金=OCT 打款净额；入金=入账金额），其他业务为 null */
  actualAmountUsd?: number | null;
  status: 0 | 1 | 2; // 0 处理中 1 成功 2 失败
  operatorId: number | null;
  remark: string | null;
  createTime: string;
}

export type OrderFundSource = 'real_cash' | 'bonus' | 'mixed';

export interface MockOrder {
  id: number;
  userId: number;
  /** 平台交易订单号（TR+yyyymmdd+8位随机，接口下发；Mock 数据无此字段） */
  orderNo?: string | null;
  accountType: 'demo' | 'real';
  /** 下单交易平台：app=APP 端，web=Web 端，unknown=未识别；存量/演示数据为 null 时展示「—」 */
  platform?: 'app' | 'web' | 'unknown' | null;
  stockCode: string;
  stockName: string;
  tradeType: 'bull' | 'bear';
  investmentAmount: number;
  profitRate: number;
  openPrice: number;
  closePrice: number | null;
  profitLoss: number;
  status: 'pending' | 'trigger_pending' | 'open' | 'closed' | 'cancelled' | 'expired' | 'failed';
  /** 订单类型：market=市价，limit=限价，time=时间 */
  orderType?: 'market' | 'limit' | 'time';
  triggerPrice?: number | null;
  triggerTime?: string | null;
  expireAt?: string | null;
  triggeredAt?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  failReason?: string | null;
  result: 'pending' | 'win' | 'loss' | 'draw';
  fundSource: OrderFundSource;
  realCashPortion: number;
  bonusPortion: number;
  bonusDeducted: number;
  priceStale: boolean;
  /** 结算备注：人工结算时记录的真实情况（如行情断链超时、人工核定说明） */
  remark?: string | null;
  /** 是否人工结算（区别于行情恢复后的自动结算） */
  manualSettled?: boolean;
  rebateAmount: number;
  rebateStatus: 'unsettled' | 'pending_review' | 'paid';
  /** 用户国家默认展示币种（后端 /admin/orders 下发；用于本币换算参考行） */
  displayCurrency?: string | null;
  displayRatePerUsd?: number | null;
  displaySymbol?: string | null;
  /** 下单用户国家（后端 /admin/orders 下发；资产总览按各订单用户时区归「今日」用） */
  userCountry?: string | null;
  durationSeconds: number;
  openTime: string;
  closeTime: string | null;
  createdAt: string;
}

export const VND_PER_USD = 25400; // 演示汇率，仅用于展示换算

/**
 * 演示数据「今日」统计基准日。
 * 演示模式下「今日入金/今日交易」等卡片按此日期过滤；接口就绪后由服务端按自然日统计，删除本常量。
 */
export const MOCK_TODAY = '2026-11-04';

/**
 * 返佣结算周期号：以 2026-10-12（周一）为周期起点，每 7 天一个周期（W42 起）。
 * 订单需携带所属周期号，供「返佣管理」按周期汇总计算客损返佣时对账勾稽。
 */
export const settlementCycleOf = (time: string): string => {
  const t = new Date(time.replace(' ', 'T')).getTime();
  const base = new Date('2026-10-12T00:00:00').getTime();
  const week = Math.floor((t - base) / (7 * 86400000));
  return `R2026W${42 + week}`;
};

export const fundBizTypeText: Record<FundBizType, string> = {
  deposit: '入金',
  deposit_makeup: '入金补账',
  deposit_refund: '入金退款',
  deposit_chargeback: '入金拒付',
  withdraw: '出金',
  withdrawal_apply: '出金',
  profit: '交易盈利',
  loss: '交易亏损',
  rebate: '客损返佣',
  activity_reward: '活动奖励',
  bonus: '赠金',
  invite_reward: '邀请奖励',
  adjust: '人工调账',
  trade_win: '交易盈利',
  trade_loss: '交易亏损',
  conditional_freeze: '条件单冻结',
};

export const fundBizTypeTone: Record<FundBizType, 'blue' | 'green' | 'yellow' | 'red' | 'violet' | 'cyan' | 'slate'> = {
  deposit: 'blue',
  deposit_makeup: 'blue',
  deposit_refund: 'yellow',
  deposit_chargeback: 'red',
  withdraw: 'cyan',
  withdrawal_apply: 'cyan',
  profit: 'green',
  loss: 'red',
  rebate: 'green',
  activity_reward: 'violet',
  bonus: 'violet',
  invite_reward: 'violet',
  adjust: 'yellow',
  trade_win: 'green',
  trade_loss: 'red',
  conditional_freeze: 'yellow',
};

/** 出金状态文案（OCT 原路退回口径：审核通过后 OCT 原路退回原卡） */
export const withdrawStatusText: Record<number, string> = {
  0: '申请中',
  1: '审核通过·OCT 处理中',
  2: 'OCT 打款成功',
  3: '已拒绝',
  4: '打款失败（金额已解冻）',
};

/**
 * 入金状态（Visa 收单回调口径，无凭证、无人工审核环节）：
 * 0 收单处理中（网关处理中，等待回调）/ 1 入账异常待补账（回调成功但记账失败）/ 2 自动入账成功 /
 * 3 网关扣款失败（用户未扣款可重试，无需人工）/ 4 已退款（OCT 原路退回）/ 5 拒付处理中（chargeback，冻结出金）
 */
export type DepositApplyStatus = 0 | 1 | 2 | 3 | 4 | 5;

export const depositApplyStatusText: Record<DepositApplyStatus, string> = {
  0: '收单处理中',
  1: '入账异常待补账',
  2: '自动入账成功',
  3: '网关扣款失败',
  4: '已退款',
  5: '拒付处理中',
};

export const depositApplyStatusTone: Record<DepositApplyStatus, 'yellow' | 'blue' | 'green' | 'red' | 'slate'> = {
  0: 'yellow',
  1: 'red',
  2: 'green',
  3: 'slate',
  4: 'blue',
  5: 'red',
};

export interface MockDepositRecord {
  id: number;
  userId: number;
  /** 平台入金单号（DP+yyyymmdd+8位随机，接口下发；Mock 数据无此字段） */
  orderNo?: string | null;
  /** 申请金额（USD，平台账户统一 USD 单币种记账） */
  amount: number;
  /** 发卡行（Visa 信用卡） */
  bankName: string;
  /** 持卡人姓名 */
  accountName: string;
  /** 信用卡卡号（脱敏） */
  accountNumber: string;
  /** 支付渠道（当前仅支持 Visa 信用卡） */
  channel: 'visa';
  /** 收单网关（如 AsiaPay / 2C2P） */
  acquirer: string;
  /** 收单网关交易流水号（APY/C2P 风格） */
  acquirerTxnId: string;
  /** 3DS 验证是否通过 */
  threeDs: boolean;
  /** BIN 发卡国家（ISO 两位码，如 VN/TH/PH） */
  binCountry: string;
  status: DepositApplyStatus;
  /** 手续费（USD）：Visa 收单手续费由平台承担，用户全额入账，当前恒为 0 */
  feeUsd?: number | null;
  /** 实际入账 USD 金额（仅自动入账成功有值） */
  creditedUsd: number | null;
  /** 处理人 ID（自动入账为系统，null；补账/退款/拒付为操作人） */
  reviewerId: number | null;
  /** 处理时间（自动入账为回调入账时间；补账/退款/拒付为操作时间） */
  reviewTime: string | null;
  /** 处理备注（补账/退款/拒付留痕，无人工审核环节） */
  remark: string | null;
  createTime: string;
}

export const openStepIndex: Record<OpenStep, number> = {
  country: 1,
  personal: 2,
  employment: 3,
  suitability: 4,
  knowledge: 5,
  identity: 6,
  address: 7,
  done: 8,
};

const real = (over: Partial<MockAccount> = {}): MockAccount => ({
  accountType: 'real',
  balance: 0,
  frozenBalance: 0,
  totalDeposit: 0,
  totalWithdrawal: 0,
  totalProfit: 0,
  totalLoss: 0,
  bonusUnlocked: 0,
  bonusFrozen: 0,
  bonusDeducted: 0,
  bonusPending: 0,
  ...over,
});

// 模拟账户与真实账户统一以 USD 单币种记账
const demo = (over: Partial<MockAccount> = {}): MockAccount => ({
  accountType: 'demo',
  balance: 10000,
  frozenBalance: 0,
  totalDeposit: 0,
  totalWithdrawal: 0,
  totalProfit: 0,
  totalLoss: 0,
  bonusUnlocked: 0,
  bonusFrozen: 0,
  bonusDeducted: 0,
  bonusPending: 0,
  ...over,
});

const profileDefaults: MockUserProfile = {
  country: '越南',
  nationality: '越南',
  acceptNotUs: true,
  acceptPrivacy: true,
  acceptNotPep: false,
  inviteCode: null,
  fullName: '',
  birthDate: '',
  language: 'vi',
  employmentStatus: '',
  industry: '',
  jobTitle: '',
  sourceOfFunds: '',
  companyName: '',
  investAnswers: [],
  investPassed: false,
  knowledgeAnswers: [],
  knowledgePassed: false,
  idType: '',
  idNumber: '',
  idFront: '',
  idBack: '',
  selfie: '',
  identitySkipped: false,
  detailAddress: '',
  city: '',
  zipCode: '',
  addressProof: '',
  addressSkipped: false,
  addressStatus: -1,
  currentStep: 'country',
  completedTime: null,
  draftUpdateTime: '2026-11-01 10:00:00',
};

export const mockUsers: MockUser[] = [
  {
    id: 1001,
    username: 'nguyen_van_a',
    phone: '+84901234567',
    email: 'nguyen.van.a@gmail.com',
    nickname: 'Nguyễn Văn A',
    registerChannel: 'phone',
    status: 1,
    role: 'user',
    createTime: '2026-10-12 09:24:00',
    lastLoginTime: '2026-11-03 08:41:00',
    lastDepositTime: '2026-10-13 11:00:00', lastRealTradeTime: '2026-11-04 20:02:00', lastDemoTradeTime: '2026-11-02 10:06:00',
    kycStatus: 1,
    kycRemark: null,
    profile: {
      ...profileDefaults,
      fullName: 'Nguyễn Văn A',
      birthDate: '1992/05/18',
      acceptNotPep: true,
      inviteCode: 'JPM7X2',
      employmentStatus: 'employed',
      industry: 'finance',
      jobTitle: 'senior',
      sourceOfFunds: 'salary',
      companyName: 'VPBank',
      investAnswers: [
        { question: '投资目的', answer: '资产增值' },
        { question: '可承受亏损', answer: '年收入的 10%-30%' },
        { question: '投资经验', answer: '1-3 年' },
      ],
      investPassed: true,
      knowledgeAnswers: [
        { question: '二元期权到期结算机制', answer: 'true' },
        { question: '亏损上限为本金', answer: 'true' },
      ],
      knowledgePassed: true,
      idType: 'CCCD',
      idNumber: '079192051234',
      idFront: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=identity%20card%20front%20mockup%20flat%20lay%20document%20photo%2C%20generic%20blank%20template%2C%20soft%20studio%20light&image_size=landscape_4_3',
      idBack: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=identity%20card%20back%20mockup%20flat%20lay%20document%20photo%2C%20generic%20blank%20template%2C%20soft%20studio%20light&image_size=landscape_4_3',
      selfie: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=asian%20man%20holding%20blank%20white%20card%20next%20to%20face%2C%20neutral%20background%2C%20verification%20selfie%20photo%20style&image_size=square',
      detailAddress: '25 Nguyễn Huệ, Quận 1',
      city: 'Ho Chi Minh',
      zipCode: '700000',
      addressProof: '',
      addressSkipped: true,
      currentStep: 'done',
      completedTime: '2026-10-12 10:02:00',
      draftUpdateTime: '2026-10-12 10:02:00',
    },
    realAccount: real({
      balance: 52500000,
      frozenBalance: 5000000,
      totalDeposit: 50000000,
      totalWithdrawal: 8000000,
      totalProfit: 15800000,
      totalLoss: 9200000,
      bonusUnlocked: 8000000,
      bonusFrozen: 2000000,
      bonusDeducted: 1500000,
      bonusPending: 4000000,
    }),
    demoAccount: demo({ totalProfit: 620, totalLoss: 310, balance: 10310 }),
    security: { fundPasswordSet: true, twoFactorEnabled: true, deletionStatus: 'none', deletionAppliedTime: null, deletionReason: null },
    invitedBy: { inviterId: 1002, inviterNickname: 'Trần Thị B', bindChannel: 'facebook', bindTime: '2026-10-10 18:30:00' },
    inviterId: 1002,
    inviterName: 'Trần Thị B',
    invitedAt: '2026-10-10 18:30:00',
    ownInviteCode: 'JPMA7K2',
    inviteeCount: 3,
  },
  {
    id: 1002,
    username: 'tran_thi_b',
    phone: '+84913579246',
    email: 'tran.thi.b@outlook.com',
    nickname: 'Trần Thị B',
    registerChannel: 'email',
    status: 1,
    role: 'user',
    createTime: '2026-10-18 14:33:00',
    lastLoginTime: '2026-11-02 21:15:00',
    lastDepositTime: '2026-10-19 10:20:00', lastRealTradeTime: '2026-11-02 21:30:05', lastDemoTradeTime: '2026-11-01 14:40:05',
    kycStatus: 0,
    kycRemark: null,
    profile: {
      ...profileDefaults,
      fullName: 'Trần Thị B',
      birthDate: '1996/11/02',
      acceptNotPep: true,
      inviteCode: null,
      employmentStatus: 'self_employed',
      industry: 'retail',
      jobTitle: 'owner',
      sourceOfFunds: 'business_income',
      companyName: 'B Shop',
      investAnswers: [
        { question: '投资目的', answer: '短期收益' },
        { question: '可承受亏损', answer: '年收入的 30% 以上' },
        { question: '投资经验', answer: '无经验' },
      ],
      investPassed: false,
      knowledgeAnswers: [
        { question: '二元期权到期结算机制', answer: 'true' },
        { question: '亏损上限为本金', answer: 'true' },
      ],
      knowledgePassed: true,
      idType: 'Passport',
      idNumber: 'C88421596',
      idFront: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=passport%20document%20page%20flat%20lay%2C%20generic%20blank%20template%2C%20soft%20light%2C%20photo&image_size=landscape_4_3',
      idBack: '',
      selfie: '',
      detailAddress: '88 Lê Lợi, Hai Bà Trưng',
      city: 'Hanoi',
      zipCode: '100000',
      addressProof: 'kyc/1002-bank-statement.pdf',
      addressSkipped: false,
      addressStatus: 0,
      currentStep: 'done',
      completedTime: '2026-10-18 15:10:00',
      draftUpdateTime: '2026-10-18 15:10:00',
    },
    realAccount: real({ balance: 127000000, frozenBalance: 12000000, totalDeposit: 120000000, totalProfit: 9500000, totalLoss: 7000000, bonusUnlocked: 5000000, bonusFrozen: 5000000, bonusPending: 2000000 }),
    demoAccount: demo(),
    ownInviteCode: 'JPMB3X9',
    inviteeCount: 1,
  },
  {
    id: 1003,
    username: 'le_hung_c',
    phone: '+84987654321',
    email: 'le.hung.c@gmail.com',
    nickname: 'Lê Hùng C',
    registerChannel: 'google',
    status: 1,
    role: 'user',
    createTime: '2026-10-25 19:05:00',
    lastLoginTime: '2026-11-01 12:20:00',
    lastDepositTime: null, lastRealTradeTime: null, lastDemoTradeTime: '2026-10-28 16:40:05',
    kycStatus: -1,
    kycRemark: null,
    profile: {
      ...profileDefaults,
      fullName: 'Lê Hùng C',
      birthDate: '1988/03/27',
      acceptNotPep: true,
      employmentStatus: 'employed',
      industry: 'it',
      jobTitle: 'mid',
      sourceOfFunds: 'salary',
      companyName: 'FPT Software',
      investAnswers: [{ question: '投资目的', answer: '资产增值' }],
      investPassed: false,
      currentStep: 'employment',
      draftUpdateTime: '2026-10-26 08:12:00',
    },
    realAccount: real({ balance: 20000000, totalDeposit: 20000000 }),
    demoAccount: demo(),
  },
  {
    id: 1004,
    username: 'pham_minh_d',
    phone: '+84902224466',
    email: '',
    nickname: 'Phạm Minh D',
    registerChannel: 'phone',
    status: 0,
    role: 'user',
    createTime: '2026-09-30 11:47:00',
    lastLoginTime: '2026-10-20 16:55:00',
    lastDepositTime: '2026-10-02 10:15:00', lastRealTradeTime: '2026-11-02 15:20:05', lastDemoTradeTime: '2026-11-03 10:00:05',
    kycStatus: 1,
    kycRemark: null,
    profile: {
      ...profileDefaults,
      fullName: 'Phạm Minh D',
      birthDate: '1985/07/09',
      acceptNotPep: true,
      employmentStatus: 'retired',
      industry: 'other',
      jobTitle: '',
      sourceOfFunds: 'savings',
      investAnswers: [
        { question: '投资目的', answer: '资产增值' },
        { question: '可承受亏损', answer: '年收入的 10%-30%' },
      ],
      investPassed: true,
      knowledgeAnswers: [
        { question: '二元期权到期结算机制', answer: 'true' },
        { question: '亏损上限为本金', answer: 'true' },
      ],
      knowledgePassed: true,
      idType: 'CCCD',
      idNumber: '079185094512',
      idFront: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=identity%20card%20front%20mockup%20flat%20lay%2C%20generic%20blank%20template%2C%20neutral%20light&image_size=landscape_4_3',
      idBack: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=identity%20card%20back%20mockup%20flat%20lay%2C%20generic%20blank%20template%2C%20neutral%20light&image_size=landscape_4_3',
      selfie: '',
      detailAddress: '12 Trần Phú',
      city: 'Da Nang',
      zipCode: '550000',
      addressProof: '',
      addressSkipped: true,
      currentStep: 'done',
      completedTime: '2026-10-01 09:30:00',
      draftUpdateTime: '2026-10-01 09:30:00',
    },
    realAccount: real({ balance: 89000000, totalDeposit: 85000000, totalWithdrawal: 15000000, totalProfit: 22000000, totalLoss: 14000000, bonusUnlocked: 12000000, bonusDeducted: 2000000, bonusPending: 3000000 }),
    demoAccount: demo({ totalProfit: 300, totalLoss: 200 }),
  },
  {
    id: 1005,
    username: 'hoang_thao_e',
    phone: '',
    email: 'hoang.thao.e@gmail.com',
    nickname: 'Hoàng Thảo E',
    registerChannel: 'facebook',
    status: 1,
    role: 'user',
    createTime: '2026-11-01 20:12:00',
    lastLoginTime: '2026-11-03 07:05:00',
    lastDepositTime: null, lastRealTradeTime: null, lastDemoTradeTime: '2026-11-03 10:12:05',
    kycStatus: -1,
    kycRemark: null,
    profile: {
      ...profileDefaults,
      inviteCode: 'JPM9K4T',
      currentStep: 'personal',
      draftUpdateTime: '2026-11-02 22:40:00',
    },
    realAccount: real(),
    demoAccount: demo(),
  },
  {
    id: 1006,
    username: 'vu_dat_f',
    phone: '+84905557788',
    email: '',
    nickname: 'Vũ Đạt F',
    registerChannel: 'phone',
    status: 1,
    role: 'user',
    createTime: '2026-10-08 08:20:00',
    lastLoginTime: '2026-11-03 09:12:00',
    lastDepositTime: '2026-10-09 09:40:00', lastRealTradeTime: '2026-11-01 22:05:10', lastDemoTradeTime: null,
    kycStatus: 1,
    kycRemark: null,
    profile: {
      ...profileDefaults,
      fullName: 'Vũ Đạt F',
      birthDate: '1999/01/25',
      acceptNotPep: true,
      employmentStatus: 'student',
      industry: '',
      jobTitle: '',
      sourceOfFunds: 'family_support',
      investAnswers: [{ question: '投资目的', answer: '学习交易' }],
      investPassed: false,
      knowledgeAnswers: [
        { question: '二元期权到期结算机制', answer: 'true' },
        { question: '亏损上限为本金', answer: 'true' },
      ],
      knowledgePassed: true,
      idType: 'CCCD',
      idNumber: '079199083211',
      idFront: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=identity%20card%20front%20mockup%20flat%20lay%2C%20generic%20blank%20template%2C%20soft%20light&image_size=landscape_4_3',
      idBack: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=identity%20card%20back%20mockup%20flat%20lay%2C%20generic%20blank%20template%2C%20soft%20light&image_size=landscape_4_3',
      selfie: '',
      detailAddress: '45 Nguyễn Trãi, Thanh Xuân',
      city: 'Hanoi',
      zipCode: '100000',
      addressProof: '',
      addressSkipped: true,
      currentStep: 'done',
      completedTime: '2026-10-08 09:00:00',
      draftUpdateTime: '2026-10-08 09:00:00',
    },
    realAccount: real({ balance: 4500000, totalDeposit: 5000000, totalProfit: 1200000, totalLoss: 1700000, bonusUnlocked: 3000000, bonusDeducted: 500000, bonusPending: 1500000 }),
    demoAccount: demo({ totalProfit: 80, totalLoss: 90 }),
    security: {
      fundPasswordSet: true,
      twoFactorEnabled: false,
      deletionStatus: 'pending',
      deletionAppliedTime: '2026-11-03 09:05:00',
      deletionReason: '不再使用该平台，申请注销账户并删除个人信息',
    },
  },
  {
    // 泰国用户：入金用户（历史演示数据原按 THB 记账，模块加载时统一折算 USD）
    id: 1007,
    username: 'somchai_j',
    phone: '+66812345678',
    email: '',
    nickname: 'Somchai Jaidee',
    registerChannel: 'google',
    status: 1,
    role: 'user',
    createTime: '2026-10-28 13:05:00',
    lastLoginTime: '2026-11-04 08:40:00',
    lastDepositTime: '2026-10-29 14:20:00', lastRealTradeTime: null, lastDemoTradeTime: '2026-10-30 11:15:00',
    kycStatus: 1,
    kycRemark: null,
    profile: {
      ...profileDefaults,
      country: '泰国',
      nationality: '泰国',
      fullName: 'Somchai Jaidee',
      birthDate: '1988/07/12',
      language: 'English',
      acceptPrivacy: true,
      acceptNotPep: true,
      inviteCode: 'JPM7H2K',
      employmentStatus: 'employed',
      industry: 'finance',
      jobTitle: 'Account Manager',
      sourceOfFunds: 'salary',
      companyName: 'Bangkok Capital Co.',
      investAnswers: [
        { question: '投资目的', answer: '短期收益' },
        { question: '可承受亏损', answer: '年收入的 10% 以内' },
        { question: '投资经验', answer: '1-3 年' },
      ],
      investPassed: true,
      knowledgeAnswers: [
        { question: '二元期权到期结算机制', answer: 'true' },
        { question: '亏损上限为本金', answer: 'true' },
      ],
      knowledgePassed: true,
      idType: 'Passport',
      idNumber: 'AB1234567',
      idFront: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=passport%20photo%20page%20flat%20lay%2C%20generic%20blank%20template%2C%20soft%20light&image_size=landscape_4_3',
      idBack: '',
      selfie: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=portrait%20selfie%20holding%20blank%20card%2C%20neutral%20background%2C%20realistic%20photo&image_size=portrait_4_3',
      detailAddress: '88 Sukhumvit Rd, Watthana',
      city: 'Bangkok',
      zipCode: '10110',
      addressProof: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=utility%20bill%20document%20photo%2C%20generic%20blank%20template%2C%20flat%20lay%2C%20soft%20light&image_size=landscape_4_3',
      currentStep: 'done',
      completedTime: '2026-10-28 14:00:00',
      draftUpdateTime: '2026-10-28 14:00:00',
    },
    realAccount: real({ balance: 32500, totalDeposit: 32500 }),
    demoAccount: demo({ totalProfit: 1200, totalLoss: 1500 }),
  },
  {
    // 印度尼西亚用户：注册用户（未入金未交易，开户进行中；历史演示数据原按 IDR 记账，模块加载时统一折算 USD）
    id: 1008,
    username: '',
    phone: '',
    email: 'sari.wulandari@gmail.com',
    nickname: 'Sari Wulandari',
    registerChannel: 'email',
    status: 1,
    role: 'user',
    createTime: '2026-11-03 19:22:00',
    lastLoginTime: '2026-11-04 07:55:00',
    lastDepositTime: null, lastRealTradeTime: null, lastDemoTradeTime: null,
    kycStatus: -1,
    kycRemark: null,
    profile: {
      ...profileDefaults,
      country: '印度尼西亚',
      nationality: '印度尼西亚',
      fullName: 'Sari Wulandari',
      birthDate: '1995/03/08',
      language: 'English',
      inviteCode: 'JPM3Q9X',
      employmentStatus: 'self_employed',
      industry: 'retail',
      jobTitle: 'Shop Owner',
      sourceOfFunds: 'business_income',
      currentStep: 'identity',
      completedTime: null,
      draftUpdateTime: '2026-11-03 20:10:00',
    },
    realAccount: real({}),
    demoAccount: demo({}),
  },
  {
    // 菲律宾用户：注册用户（已开户已实名，未入金；历史演示数据原按 PHP 记账，模块加载时统一折算 USD）
    id: 1009,
    username: 'maria_s',
    phone: '+639171234567',
    email: '',
    nickname: 'Maria Santos',
    registerChannel: 'phone',
    status: 1,
    role: 'user',
    createTime: '2026-10-15 10:40:00',
    lastLoginTime: '2026-11-02 21:30:00',
    lastDepositTime: null, lastRealTradeTime: null, lastDemoTradeTime: '2026-10-20 15:00:00',
    kycStatus: 1,
    kycRemark: null,
    profile: {
      ...profileDefaults,
      country: '菲律宾',
      nationality: '菲律宾',
      fullName: 'Maria Santos',
      birthDate: '1992/11/30',
      language: 'English',
      acceptPrivacy: true,
      acceptNotPep: true,
      employmentStatus: 'employed',
      industry: 'education',
      jobTitle: 'Teacher',
      sourceOfFunds: 'salary',
      companyName: 'Manila Academy',
      investAnswers: [
        { question: '投资目的', answer: '长期增值' },
        { question: '可承受亏损', answer: '年收入的 10% 以内' },
        { question: '投资经验', answer: '无经验' },
      ],
      investPassed: true,
      knowledgeAnswers: [
        { question: '二元期权到期结算机制', answer: 'true' },
        { question: '亏损上限为本金', answer: 'true' },
      ],
      knowledgePassed: true,
      idType: 'Passport',
      idNumber: 'P7654321',
      idFront: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=passport%20photo%20page%20flat%20lay%2C%20generic%20blank%20template%2C%20soft%20light&image_size=landscape_4_3',
      idBack: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=passport%20photo%20page%20flat%20lay%2C%20generic%20blank%20template%2C%20soft%20light&image_size=landscape_4_3',
      selfie: '',
      detailAddress: '12 Mabini St, Ermita',
      city: 'Manila',
      zipCode: '1000',
      addressSkipped: true,
      currentStep: 'done',
      completedTime: '2026-10-15 11:30:00',
      draftUpdateTime: '2026-10-15 11:30:00',
    },
    realAccount: real({}),
    demoAccount: demo({ totalProfit: 600, totalLoss: 450 }),
  },
  {
    // 印度用户：入金用户（历史演示数据原按 INR 记账，模块加载时统一折算 USD）
    id: 1010,
    username: 'rahul_v',
    phone: '+919812345678',
    email: '',
    nickname: 'Rahul Verma',
    registerChannel: 'google',
    status: 1,
    role: 'user',
    createTime: '2026-11-01 16:48:00',
    lastLoginTime: '2026-11-04 09:02:00',
    lastDepositTime: '2026-11-02 18:05:00', lastRealTradeTime: null, lastDemoTradeTime: null,
    kycStatus: 1,
    kycRemark: null,
    profile: {
      ...profileDefaults,
      country: '印度',
      nationality: '印度',
      fullName: 'Rahul Verma',
      birthDate: '1990/05/19',
      language: 'English',
      acceptPrivacy: true,
      acceptNotPep: true,
      inviteCode: 'JPM8D4R',
      employmentStatus: 'employed',
      industry: 'it',
      jobTitle: 'Software Engineer',
      sourceOfFunds: 'salary',
      companyName: 'InfoTech Pvt Ltd',
      investAnswers: [
        { question: '投资目的', answer: '短期收益' },
        { question: '可承受亏损', answer: '年收入的 10% 以内' },
        { question: '投资经验', answer: '3 年以上' },
      ],
      investPassed: true,
      knowledgeAnswers: [
        { question: '二元期权到期结算机制', answer: 'true' },
        { question: '亏损上限为本金', answer: 'true' },
      ],
      knowledgePassed: true,
      idType: 'PAN Card',
      idNumber: 'ABCDE1234F',
      idFront: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=identity%20card%20front%20mockup%20flat%20lay%2C%20generic%20blank%20template%2C%20soft%20light&image_size=landscape_4_3',
      idBack: '',
      selfie: '',
      detailAddress: 'Plot 42, MG Road',
      city: 'Bengaluru',
      zipCode: '560001',
      addressProof: 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=bank%20statement%20document%20photo%2C%20generic%20blank%20template%2C%20flat%20lay%2C%20soft%20light&image_size=landscape_4_3',
      currentStep: 'done',
      completedTime: '2026-11-01 17:30:00',
      draftUpdateTime: '2026-11-01 17:30:00',
    },
    realAccount: real({ balance: 83900, totalDeposit: 83900 }),
    demoAccount: demo({}),
  },
];

// 用户绑定卡：出入金渠道仅支持 Visa 信用卡（入金=收单扣款，出金=OCT 原卡退回），发卡行/BIN 国家由 BIN 路由解析
export const mockBankCards: MockBankCard[] = [
  { id: 301, userId: 1001, cardBrand: 'VISA', cardType: 'credit', cardTail: '4421', cardBin: '414708', cardBinCountry: 'VN', cardIssuingBank: 'Vietcombank', accountName: 'NGUYEN VAN A', accountNumber: '**** **** **** 4421', expiry: '09/28', verifyStatus: 1, status: 1, createTime: '2026-10-12 10:30:00' },
  { id: 302, userId: 1002, cardBrand: 'VISA', cardType: 'credit', cardTail: '8830', cardBin: '405365', cardBinCountry: 'VN', cardIssuingBank: 'Techcombank', accountName: 'TRAN THI B', accountNumber: '**** **** **** 8830', expiry: '04/27', verifyStatus: 1, status: 1, createTime: '2026-10-18 16:02:00' },
  { id: 303, userId: 1002, cardBrand: 'VISA', cardType: 'credit', cardTail: '1174', cardBin: '422963', cardBinCountry: 'VN', cardIssuingBank: 'MB Bank', accountName: 'TRAN THI B', accountNumber: '**** **** **** 1174', expiry: '11/29', verifyStatus: 1, status: 1, createTime: '2026-10-20 11:45:00' },
  { id: 304, userId: 1004, cardBrand: 'VISA', cardType: 'credit', cardTail: '5590', cardBin: '436502', cardBinCountry: 'VN', cardIssuingBank: 'BIDV', accountName: 'PHAM MINH D', accountNumber: '**** **** **** 5590', expiry: '02/28', verifyStatus: 1, status: 0, createTime: '2026-10-02 14:10:00' },
  { id: 305, userId: 1006, cardBrand: 'VISA', cardType: 'credit', cardTail: '2287', cardBin: '458720', cardBinCountry: 'VN', cardIssuingBank: 'VietinBank', accountName: 'VU DAT F', accountNumber: '**** **** **** 2287', expiry: '01/26', verifyStatus: 1, status: 1, createTime: '2026-10-09 18:22:00' },
];

// 出金记录：仅支持 Visa 信用卡原卡退回（OCT），卡号须与该用户入金卡一致
export const mockWithdrawRecords: MockWithdrawRecord[] = [
  {
    id: 501,
    userId: 1001,
    amount: 8000000,
    bankName: 'Vietcombank',
    accountName: 'NGUYEN VAN A',
    accountNumber: '**** **** **** 4821',
    status: 2,
    feeUsd: 3.15,
    reviewerId: 1,
    reviewTime: '2026-10-28 15:20:00',
    remark: 'OCT 原卡退回打款完成',
    createTime: '2026-10-28 10:05:00',
  },
  {
    id: 502,
    userId: 1004,
    amount: 15000000,
    bankName: 'BIDV',
    accountName: 'PHAM MINH D',
    accountNumber: '**** **** **** 9902',
    status: 1,
    feeUsd: 5.91,
    reviewerId: 1,
    reviewTime: '2026-10-30 09:44:00',
    remark: null,
    createTime: '2026-10-30 09:02:00',
  },
  {
    id: 503,
    userId: 1006,
    amount: 1000000,
    bankName: 'VietinBank',
    accountName: 'VU DAT F',
    accountNumber: '**** **** **** 5510',
    status: 0,
    feeUsd: 0.39,
    reviewerId: null,
    reviewTime: null,
    remark: null,
    createTime: '2026-11-02 20:31:00',
  },
];

// 入金收单记录：与资金流水 bizType=deposit 的入账记录对账（refId 对应入金单 id）

// 出入金当前仅支持 Visa 信用卡：入金=收单网关回调自动入账（选卡→3DS→扣款→回调→自动入账，无凭证无人工审核），出金=审核通过后 OCT 原路退回原卡
// bankName=发卡行 / accountName=持卡人 / accountNumber=卡号（脱敏）
export const mockDepositRecords: MockDepositRecord[] = [
  {
    id: 601,
    userId: 1001,
    amount: 50000000,
    bankName: 'Vietcombank',
    accountName: 'NGUYEN VAN A',
    accountNumber: '**** **** **** 4821',
    channel: 'visa',
    acquirer: 'AsiaPay 收单',
    acquirerTxnId: 'APY88102',
    threeDs: true,
    binCountry: 'VN',
    status: 2,
    creditedUsd: 1968.5,
    reviewerId: null,
    reviewTime: '2026-10-13 11:00:00',
    remark: null,
    createTime: '2026-10-13 10:32:00',
  },
  {
    // 演示「入账异常待补账」：网关扣款成功但平台记账失败，需在审核管理-入金审核人工补账
    id: 602,
    userId: 1002,
    amount: 120000000,
    bankName: 'Techcombank',
    accountName: 'TRAN THI B',
    accountNumber: '**** **** **** 7733',
    channel: 'visa',
    acquirer: '2C2P 收单',
    acquirerTxnId: 'C2P55094',
    threeDs: true,
    binCountry: 'VN',
    status: 1,
    creditedUsd: null,
    reviewerId: null,
    reviewTime: null,
    remark: '网关扣款成功，记账事务超时待补账',
    createTime: '2026-10-19 09:47:00',
  },
  {
    id: 603,
    userId: 1004,
    amount: 85000000,
    bankName: 'BIDV',
    accountName: 'PHAM MINH D',
    accountNumber: '**** **** **** 9902',
    channel: 'visa',
    acquirer: 'AsiaPay 收单',
    acquirerTxnId: 'APY87761',
    threeDs: true,
    binCountry: 'VN',
    status: 2,
    creditedUsd: 3345.14,
    reviewerId: null,
    reviewTime: '2026-10-05 09:00:00',
    remark: null,
    createTime: '2026-10-05 08:21:00',
  },
  {
    // 演示「收单处理中」：网关已受理等待回调，超时未回调自动触发查询补单，无需人工
    id: 604,
    userId: 1001,
    amount: 20000000,
    bankName: 'Vietcombank',
    accountName: 'NGUYEN VAN A',
    accountNumber: '**** **** **** 4821',
    channel: 'visa',
    acquirer: 'AsiaPay 收单',
    acquirerTxnId: 'APY88477',
    threeDs: true,
    binCountry: 'VN',
    status: 0,
    creditedUsd: null,
    reviewerId: null,
    reviewTime: null,
    remark: null,
    createTime: '2026-11-04 09:12:00',
  },
  {
    // 演示「网关扣款失败」：用户未扣款，可直接重试，无需人工处理
    id: 605,
    userId: 1001,
    amount: 10000000,
    bankName: 'Vietcombank',
    accountName: 'NGUYEN VAN A',
    accountNumber: '**** **** **** 4821',
    channel: 'visa',
    acquirer: '2C2P 收单',
    acquirerTxnId: 'C2P54855',
    threeDs: false,
    binCountry: 'VN',
    status: 3,
    creditedUsd: null,
    reviewerId: null,
    reviewTime: '2026-10-25 16:40:00',
    remark: '3DS 验证未通过，发卡行拒绝扣款，用户未扣款可直接重试',
    createTime: '2026-10-25 15:58:00',
  },
  {
    // 演示「已退款」：入账后用户申请退款，OCT 原路退回原卡
    id: 606,
    userId: 1006,
    amount: 5000000,
    bankName: 'VietinBank',
    accountName: 'VU DAT F',
    accountNumber: '**** **** **** 5510',
    channel: 'visa',
    acquirer: 'AsiaPay 收单',
    acquirerTxnId: 'APY88390',
    threeDs: true,
    binCountry: 'VN',
    status: 4,
    creditedUsd: null,
    reviewerId: 1,
    reviewTime: '2026-11-03 10:05:00',
    remark: 'OCT 原路退回已发起',
    createTime: '2026-11-03 09:36:00',
  },
  {
    // 演示「拒付处理中」：发卡行拒付（chargeback）已登记，该用户出金冻结
    id: 607,
    userId: 1007,
    amount: 32500,
    bankName: 'Bangkok Bank',
    accountName: 'SOMCHAI JAIDEE',
    accountNumber: '**** **** **** 3308',
    channel: 'visa',
    acquirer: '2C2P 收单',
    acquirerTxnId: 'C2P55231',
    threeDs: true,
    binCountry: 'TH',
    status: 5,
    creditedUsd: 1000.0,
    reviewerId: 1,
    reviewTime: '2026-10-29 13:50:00',
    remark: '发卡行拒付已登记，出金冻结',
    createTime: '2026-10-29 13:20:00',
  },
  {
    id: 608,
    userId: 1010,
    amount: 83900,
    bankName: 'HDFC Bank',
    accountName: 'RAHUL VERMA',
    accountNumber: '**** **** **** 6615',
    channel: 'visa',
    acquirer: 'AsiaPay 收单',
    acquirerTxnId: 'APY88215',
    threeDs: true,
    binCountry: 'IN',
    status: 2,
    creditedUsd: 1000.0,
    reviewerId: null,
    reviewTime: '2026-11-02 17:40:00',
    remark: null,
    createTime: '2026-11-02 17:05:00',
  },
];

export const mockFundFlows: MockFundFlow[] = [
  // 入金流水：Visa 收单回调自动入账（无凭证无人工审核，operatorId 为 null 表示系统自动入账）
  { id: 9001, userId: 1001, accountType: 'real', bizType: 'deposit', direction: 'in', amount: 50000000, balanceBefore: 0, balanceAfter: 50000000, refType: 'DEPOSIT', refId: 601, channelRef: 'APY88102', status: 1, operatorId: null, remark: 'Visa 收单回调自动入账 · 流水 APY88102', createTime: '2026-10-13 11:00:00' },
  { id: 9011, userId: 1007, accountType: 'real', bizType: 'deposit', direction: 'in', amount: 32500, balanceBefore: 0, balanceAfter: 32500, refType: 'DEPOSIT', refId: 607, channelRef: 'C2P55231', status: 1, operatorId: null, remark: 'Visa 收单回调自动入账 · 流水 C2P55231', createTime: '2026-10-29 14:20:00' },
  { id: 9012, userId: 1010, accountType: 'real', bizType: 'deposit', direction: 'in', amount: 83900, balanceBefore: 0, balanceAfter: 83900, refType: 'DEPOSIT', refId: 608, channelRef: 'APY88215', status: 1, operatorId: null, remark: 'Visa 收单回调自动入账 · 流水 APY88215', createTime: '2026-11-02 18:05:00' },
  { id: 9005, userId: 1001, accountType: 'real', bizType: 'profit', direction: 'in', amount: 4600000, balanceBefore: 60000000, balanceAfter: 64600000, refType: 'order', refId: 7001, status: 1, operatorId: null, remark: 'BTC 看涨获胜 92%', createTime: '2026-10-20 09:32:00' },
  { id: 9006, userId: 1001, accountType: 'real', bizType: 'loss', direction: 'out', amount: 4000000, balanceBefore: 64600000, balanceAfter: 60600000, refType: 'order', refId: 7002, status: 1, operatorId: null, remark: 'XAU 看跌落败，赠金等比扣除 1,500,000', createTime: '2026-10-22 14:10:00' },
  { id: 9008, userId: 1001, accountType: 'real', bizType: 'rebate', direction: 'in', amount: 620000, balanceBefore: 60600000, balanceAfter: 61220000, refType: 'rebate', refId: 801, status: 0, operatorId: null, remark: '第 44 周客损返佣 15%（待财务审核）', createTime: '2026-10-27 00:05:00' },
  { id: 9009, userId: 1001, accountType: 'real', bizType: 'withdraw', direction: 'out', amount: 8000000, balanceBefore: 61220000, balanceAfter: 53220000, refType: 'withdraw', refId: 501, channelRef: 'OCT77012', status: 1, operatorId: 1, remark: '审核通过，OCT 原路退回原卡 · 流水 OCT77012', createTime: '2026-10-28 15:20:00' },
  { id: 9010, userId: 1001, accountType: 'real', bizType: 'adjust', direction: 'in', amount: 1280000, balanceBefore: 53220000, balanceAfter: 54500000, refType: 'ticket', refId: 901, status: 1, operatorId: 1, remark: '断联订单手动补偿（工单 #901）', createTime: '2026-10-30 16:40:00' },
  { id: 9013, userId: 1001, accountType: 'demo', bizType: 'activity_reward', direction: 'in', amount: 500, balanceBefore: 9810, balanceAfter: 10310, refType: 'activity', refId: 5, status: 1, operatorId: null, remark: '签到累计奖励', createTime: '2026-11-01 08:00:00' },
  // 602 入账异常待补账：回调成功但记账失败，流水保持「处理中」待补账完成
  { id: 9012, userId: 1002, accountType: 'real', bizType: 'deposit', direction: 'in', amount: 120000000, balanceBefore: 0, balanceAfter: 120000000, refType: 'DEPOSIT', refId: 602, channelRef: 'C2P55094', status: 0, operatorId: null, remark: '网关回调成功，记账事务超时待补账 · 流水 C2P55094', createTime: '2026-10-19 10:15:00' },
  { id: 9014, userId: 1004, accountType: 'real', bizType: 'deposit', direction: 'in', amount: 85000000, balanceBefore: 4000000, balanceAfter: 89000000, refType: 'DEPOSIT', refId: 603, channelRef: 'APY87761', status: 1, operatorId: null, remark: 'Visa 收单回调自动入账 · 流水 APY87761', createTime: '2026-10-05 09:00:00' },
  { id: 9015, userId: 1006, accountType: 'real', bizType: 'loss', direction: 'out', amount: 500000, balanceBefore: 5000000, balanceAfter: 4500000, refType: 'order', refId: 7005, status: 1, operatorId: null, remark: 'ETH 看涨落败', createTime: '2026-10-15 21:40:00' },
];

export const mockOrders: MockOrder[] = [
  { id: 7001, userId: 1001, accountType: 'real', stockCode: 'BTC', stockName: 'Bitcoin', tradeType: 'bull', investmentAmount: 5000000, profitRate: 92, openPrice: 68432.510000, closePrice: 68512.220000, profitLoss: 4600000, status: 'closed', result: 'win', fundSource: 'real_cash', realCashPortion: 5000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 300000, rebateStatus: 'paid', durationSeconds: 60, openTime: '2026-10-20 09:31:00', closeTime: '2026-10-20 09:32:00', createdAt: '2026-10-20 09:30:00' },
  { id: 7002, userId: 1001, accountType: 'real', stockCode: 'XAU', stockName: '黄金', tradeType: 'bear', investmentAmount: 4000000, profitRate: 92, openPrice: 2745.300000, closePrice: 2746.110000, profitLoss: -4000000, status: 'closed', result: 'loss', fundSource: 'mixed', realCashPortion: 2500000, bonusPortion: 1500000, bonusDeducted: 1500000, priceStale: false, rebateAmount: 320000, rebateStatus: 'unsettled', durationSeconds: 120, openTime: '2026-10-22 14:08:00', closeTime: '2026-10-22 14:10:00', createdAt: '2026-10-22 14:08:00' },
  { id: 7003, userId: 1001, accountType: 'real', stockCode: 'AAPL', stockName: '苹果', tradeType: 'bull', investmentAmount: 3000000, profitRate: 92, openPrice: 232.180000, closePrice: null, profitLoss: 0, status: 'open', result: 'pending', fundSource: 'real_cash', realCashPortion: 3000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 0, rebateStatus: 'unsettled', durationSeconds: 300, openTime: '2026-11-03 09:15:00', closeTime: null, createdAt: '2026-11-03 09:15:00' },
  { id: 7004, userId: 1002, accountType: 'real', stockCode: 'ETH', stockName: 'Ethereum', tradeType: 'bull', investmentAmount: 12000000, profitRate: 92, openPrice: 3512.440000, closePrice: 3512.440000, profitLoss: 0, status: 'closed', result: 'draw', fundSource: 'bonus', realCashPortion: 0, bonusPortion: 12000000, bonusDeducted: 0, priceStale: false, rebateAmount: 0, rebateStatus: 'unsettled', durationSeconds: 180, openTime: '2026-10-25 20:00:00', closeTime: '2026-10-25 20:03:00', createdAt: '2026-10-25 20:00:00' },
  { id: 7005, userId: 1006, accountType: 'real', stockCode: 'ETH', stockName: 'Ethereum', tradeType: 'bull', investmentAmount: 500000, profitRate: 92, openPrice: 3498.120000, closePrice: 3490.870000, profitLoss: -500000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 500000, bonusPortion: 0, bonusDeducted: 0, priceStale: true, rebateAmount: 0, rebateStatus: 'unsettled', durationSeconds: 60, openTime: '2026-10-15 21:39:00', closeTime: '2026-10-15 21:40:00', createdAt: '2026-10-15 21:39:00' },
  { id: 7006, userId: 1004, accountType: 'real', stockCode: 'TSLA', stockName: '特斯拉', tradeType: 'bear', investmentAmount: 10000000, profitRate: 92, openPrice: 248.640000, closePrice: 246.980000, profitLoss: 9200000, status: 'closed', result: 'win', fundSource: 'real_cash', realCashPortion: 10000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 640000, rebateStatus: 'paid', durationSeconds: 300, openTime: '2026-10-24 22:05:00', closeTime: '2026-10-24 22:10:00', createdAt: '2026-10-24 22:05:00' },
  { id: 7007, userId: 1002, accountType: 'real', stockCode: 'MSFT', stockName: '微软', tradeType: 'bull', investmentAmount: 8000000, profitRate: 92, openPrice: 418.220000, closePrice: null, profitLoss: 0, status: 'cancelled', result: 'pending', fundSource: 'real_cash', realCashPortion: 8000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 0, rebateStatus: 'unsettled', durationSeconds: 120, openTime: '2026-10-26 10:12:00', closeTime: null, createdAt: '2026-10-26 10:12:00' },
  { id: 7008, userId: 1001, accountType: 'real', stockCode: 'US30', stockName: '道琼斯指数', tradeType: 'bear', investmentAmount: 3000000, profitRate: 92, openPrice: 42310.600000, closePrice: 42180.200000, profitLoss: -3000000, status: 'closed', result: 'loss', fundSource: 'mixed', realCashPortion: 2000000, bonusPortion: 1000000, bonusDeducted: 1000000, priceStale: true, rebateAmount: 0, rebateStatus: 'unsettled', durationSeconds: 60, openTime: '2026-10-28 21:30:00', closeTime: '2026-10-28 21:31:00', createdAt: '2026-10-28 21:30:00' },
  { id: 7009, userId: 1001, accountType: 'real', stockCode: 'XAU', stockName: '黄金', tradeType: 'bull', investmentAmount: 2000000, profitRate: 92, openPrice: 2738.150000, closePrice: 2741.020000, profitLoss: 1840000, status: 'closed', result: 'win', fundSource: 'real_cash', realCashPortion: 2000000, bonusPortion: 0, bonusDeducted: 0, priceStale: true, rebateAmount: 0, rebateStatus: 'unsettled', durationSeconds: 120, openTime: '2026-11-02 15:02:00', closeTime: '2026-11-02 15:04:00', createdAt: '2026-11-02 15:02:00' },
  { id: 7010, userId: 1001, accountType: 'demo', stockCode: 'BTC', stockName: 'Bitcoin', tradeType: 'bull', investmentAmount: 200, profitRate: 92, openPrice: 69120.440000, closePrice: 69120.440000, profitLoss: 184, status: 'closed', result: 'win', fundSource: 'real_cash', realCashPortion: 200, bonusPortion: 0, bonusDeducted: 0, priceStale: true, rebateAmount: 0, rebateStatus: 'unsettled', durationSeconds: 60, openTime: '2026-11-02 10:05:00', closeTime: '2026-11-02 10:06:00', createdAt: '2026-11-02 10:05:00' },
  { id: 7011, userId: 1001, accountType: 'real', stockCode: 'ETH', stockName: 'Ethereum', tradeType: 'bear', investmentAmount: 1000000, profitRate: 92, openPrice: 3478.900000, closePrice: 3485.320000, profitLoss: -1000000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 1000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 0, rebateStatus: 'unsettled', durationSeconds: 120, openTime: '2026-11-04 20:00:00', closeTime: '2026-11-04 20:02:00', createdAt: '2026-11-04 20:00:00' },
  // ── 被邀请人订单：交易返佣按「结算周内已平仓亏损单的真实出资」计提客损（USD 口径），与 RebateRecord 客损可勾稽 ──
  // W44（10/26 - 11/01）
  { id: 7012, userId: 1006, accountType: 'real', stockCode: 'ETH', stockName: 'Ethereum', tradeType: 'bear', investmentAmount: 5800000, profitRate: 92, openPrice: 3398.440000, closePrice: 3412.850000, profitLoss: -5800000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 5800000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 870000, rebateStatus: 'unsettled', durationSeconds: 60, openTime: '2026-10-27 21:44:00', closeTime: '2026-10-27 21:45:00', createdAt: '2026-10-27 21:44:00' },
  { id: 7013, userId: 1006, accountType: 'real', stockCode: 'XAU', stockName: '黄金', tradeType: 'bear', investmentAmount: 4000000, profitRate: 92, openPrice: 2751.620000, closePrice: 2759.980000, profitLoss: -4000000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 4000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 600000, rebateStatus: 'unsettled', durationSeconds: 60, openTime: '2026-10-29 20:09:00', closeTime: '2026-10-29 20:10:00', createdAt: '2026-10-29 20:09:00' },
  { id: 7014, userId: 2001, accountType: 'real', stockCode: 'BTC', stockName: 'Bitcoin', tradeType: 'bear', investmentAmount: 12000000, profitRate: 92, openPrice: 71230.550000, closePrice: 71420.300000, profitLoss: -12000000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 12000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 1800000, rebateStatus: 'unsettled', durationSeconds: 120, openTime: '2026-10-27 15:28:00', closeTime: '2026-10-27 15:30:00', createdAt: '2026-10-27 15:28:00' },
  { id: 7015, userId: 2001, accountType: 'real', stockCode: 'US30', stockName: '道琼斯指数', tradeType: 'bull', investmentAmount: 8000000, profitRate: 92, openPrice: 42480.150000, closePrice: 42398.620000, profitLoss: -8000000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 8000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 1200000, rebateStatus: 'unsettled', durationSeconds: 300, openTime: '2026-10-30 22:00:00', closeTime: '2026-10-30 22:05:00', createdAt: '2026-10-30 22:00:00' },
  { id: 7016, userId: 2003, accountType: 'real', stockCode: 'ETH', stockName: 'Ethereum', tradeType: 'bear', investmentAmount: 1500000, profitRate: 92, openPrice: 3402.160000, closePrice: 3415.720000, profitLoss: -1500000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 1500000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 225000, rebateStatus: 'unsettled', durationSeconds: 60, openTime: '2026-10-31 21:39:00', closeTime: '2026-10-31 21:40:00', createdAt: '2026-10-31 21:39:00' },
  { id: 7017, userId: 2002, accountType: 'real', stockCode: 'BTC', stockName: 'Bitcoin', tradeType: 'bear', investmentAmount: 40000000, profitRate: 92, openPrice: 70555.400000, closePrice: 70905.150000, profitLoss: -40000000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 40000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 6000000, rebateStatus: 'unsettled', durationSeconds: 120, openTime: '2026-10-28 23:48:00', closeTime: '2026-10-28 23:50:00', createdAt: '2026-10-28 23:48:00' },
  // W43（10/19 - 10/25）
  { id: 7018, userId: 1006, accountType: 'real', stockCode: 'XAU', stockName: '黄金', tradeType: 'bull', investmentAmount: 6000000, profitRate: 92, openPrice: 2738.900000, closePrice: 2729.470000, profitLoss: -6000000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 6000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 900000, rebateStatus: 'unsettled', durationSeconds: 60, openTime: '2026-10-20 21:14:00', closeTime: '2026-10-20 21:15:00', createdAt: '2026-10-20 21:14:00' },
  { id: 7019, userId: 2001, accountType: 'real', stockCode: 'ETH', stockName: 'Ethereum', tradeType: 'bull', investmentAmount: 10000000, profitRate: 92, openPrice: 3362.440000, closePrice: 3319.510000, profitLoss: -10000000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 10000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 1500000, rebateStatus: 'unsettled', durationSeconds: 180, openTime: '2026-10-22 14:37:00', closeTime: '2026-10-22 14:40:00', createdAt: '2026-10-22 14:37:00' },
  { id: 7020, userId: 2003, accountType: 'real', stockCode: 'BTC', stockName: 'Bitcoin', tradeType: 'bear', investmentAmount: 900000, profitRate: 92, openPrice: 68945.300000, closePrice: 69060.450000, profitLoss: -900000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 900000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 135000, rebateStatus: 'unsettled', durationSeconds: 60, openTime: '2026-10-24 10:34:00', closeTime: '2026-10-24 10:35:00', createdAt: '2026-10-24 10:34:00' },
  { id: 7021, userId: 2002, accountType: 'real', stockCode: 'XAU', stockName: '黄金', tradeType: 'bull', investmentAmount: 25000000, profitRate: 92, openPrice: 2708.350000, closePrice: 2684.800000, profitLoss: -25000000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 25000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 3750000, rebateStatus: 'unsettled', durationSeconds: 300, openTime: '2026-10-21 22:25:00', closeTime: '2026-10-21 22:30:00', createdAt: '2026-10-21 22:25:00' },
  // W42（10/12 - 10/18）
  { id: 7022, userId: 2002, accountType: 'real', stockCode: 'US30', stockName: '道琼斯指数', tradeType: 'bear', investmentAmount: 20000000, profitRate: 92, openPrice: 43980.660000, closePrice: 44120.350000, profitLoss: -20000000, status: 'closed', result: 'loss', fundSource: 'real_cash', realCashPortion: 20000000, bonusPortion: 0, bonusDeducted: 0, priceStale: false, rebateAmount: 3000000, rebateStatus: 'unsettled', durationSeconds: 120, openTime: '2026-10-16 21:18:00', closeTime: '2026-10-16 21:20:00', createdAt: '2026-10-16 21:18:00' },
];

export const orderStatusText: Record<MockOrder['status'], string> = {
  pending: '待开仓',
  trigger_pending: '待触发',
  open: '持仓中',
  closed: '已平仓',
  cancelled: '已撤销',
  expired: '已过期',
  failed: '触发失败',
};

/** 订单类型文案（市价/限价/时间） */
export const orderTypeText: Record<'market' | 'limit' | 'time', string> = {
  market: '市价',
  limit: '限价',
  time: '时间',
};

/** 交易平台文案：APP 端 / Web 端；未识别展示「未知」，演示数据无该字段展示 — */
export function orderPlatformText(order: MockOrder): string {
  if (order.platform === 'web') return 'Web 端';
  if (order.platform === 'app') return 'APP 端';
  if (order.platform === 'unknown') return '未知';
  return '—';
}

/** 条件单触发条件展示：限价 ≥/≤ 价格；时间 HH:mm；市价 — */
export function orderTriggerText(order: MockOrder): string {
  if (order.orderType === 'limit') {
    const price = Number(order.triggerPrice ?? 0);
    return `${order.tradeType === 'bull' ? '≥' : '≤'} ${price.toFixed(4)}`;
  }
  if (order.orderType === 'time' && order.triggerTime) {
    const date = new Date(order.triggerTime);
    if (!Number.isNaN(date.getTime())) {
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }
  }
  return '—';
}

/** 撤单/过期原因文案 */
export function orderCancelReasonText(order: MockOrder): string {
  if (order.cancelReason === 'expired') return '已过期';
  if (order.cancelReason === 'admin' || order.cancelReason === 'risk') return '后台撤单';
  if (order.cancelReason === 'user') return '用户撤单';
  return '—';
}

export const orderResultText: Record<MockOrder['result'], string> = {
  pending: '待结算',
  win: '盈利',
  loss: '亏损',
  draw: '平局',
};

export const fundSourceText: Record<OrderFundSource, string> = {
  real_cash: '真实出资',
  bonus: '赠金出资',
  mixed: '混合出资',
};

/** ISO 时间 → 'YYYY-MM-DD HH:mm:ss' 本地时间（与演示数据/页面展示口径一致） */
export function formatApiTime(value: unknown): string {
  if (!value) return '';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * 后端 /admin/orders 订单 → 页面通用 MockOrder 形状。
 * 出资拆分/赠金扣减读后端订单真实字段（fundSource/realCashPortion/bonusPortion/bonusDeducted），
 * 存量订单（未记录拆分字段）按真实出资全额兜底；金额统一 USD 口径。
 */
export function mapApiOrder(raw: Record<string, any>): MockOrder {
  const investmentAmount = Number(raw.investmentAmount || 0);
  const fundSource: OrderFundSource =
    raw.fundSource === 'bonus' || raw.fundSource === 'mixed' ? raw.fundSource : 'real_cash';
  return {
    id: Number(raw.id),
    orderNo: raw.orderNo ?? null,
    userId: Number(raw.userId),
    accountType: raw.accountType === 'real' ? 'real' : 'demo',
    platform: raw.platform === 'web' ? 'web' : raw.platform === 'app' ? 'app' : raw.platform === 'unknown' ? 'unknown' : null,
    stockCode: raw.stockCode ?? '',
    stockName: raw.stockName ?? raw.stockCode ?? '',
    tradeType: raw.tradeType === 'bear' ? 'bear' : 'bull',
    investmentAmount,
    profitRate: Number(raw.profitRate || 92),
    openPrice: Number(raw.openPrice || 0),
    closePrice: raw.closePrice != null ? Number(raw.closePrice) : null,
    profitLoss: Number(raw.profitLoss || 0),
    status: (raw.status ?? 'open') as MockOrder['status'],
    result: (raw.result ?? 'pending') as MockOrder['result'],
    orderType: raw.orderType === 'limit' || raw.orderType === 'time' ? raw.orderType : 'market',
    triggerPrice: raw.triggerPrice != null ? Number(raw.triggerPrice) : null,
    triggerTime: raw.triggerTime ?? null,
    expireAt: raw.expireAt ?? null,
    triggeredAt: raw.triggeredAt ?? null,
    cancelReason: raw.cancelReason ?? null,
    cancelledAt: raw.cancelledAt ?? null,
    failReason: raw.failReason ?? null,
    fundSource,
    realCashPortion: raw.realCashPortion != null ? Number(raw.realCashPortion) : investmentAmount,
    bonusPortion: raw.bonusPortion != null ? Number(raw.bonusPortion) : 0,
    bonusDeducted: Number(raw.bonusDeducted ?? 0),
    priceStale: false,
    remark: raw.remark ?? null,
    manualSettled: Boolean(Number(raw.manualSettled)),
    rebateAmount: 0,
    rebateStatus: 'unsettled',
    displayCurrency: raw.displayCurrency ?? null,
    displayRatePerUsd: raw.displayRatePerUsd != null ? Number(raw.displayRatePerUsd) : null,
    displaySymbol: raw.displaySymbol ?? null,
    durationSeconds: Number(raw.durationSeconds || 0),
    openTime: formatApiTime(raw.openTime),
    closeTime: raw.closeTime ? formatApiTime(raw.closeTime) : null,
    createdAt: formatApiTime(raw.createdAt),
    userCountry: (raw.userCountry ?? null) as string | null,
  };
}

// 通用格式化工具（页面间复用；平台账户统一 USD 单币种记账）
export const formatUsdAmount = (value: number) =>
  `$${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** 国家地区 → 本币与演示汇率（1 USD 兑本币，仅用于本币参考展示行） */
const regionCurrencyMap: Record<string, { currency: string; rate: number }> = {
  越南: { currency: 'VND', rate: VND_PER_USD },
  泰国: { currency: 'THB', rate: 32.5 },
  印度尼西亚: { currency: 'IDR', rate: 15850 },
  菲律宾: { currency: 'PHP', rate: 58.2 },
  印度: { currency: 'INR', rate: 83.9 },
};

/** 查询用户国家地区对应的本币与汇率（1 USD 兑本币）；无匹配返回 null */
export const regionCurrencyOf = (nationality?: string | null): { currency: string; rate: number } | null => {
  if (!nationality) return null;
  return regionCurrencyMap[nationality] ?? null;
};

/** 资产类数值主展示：USD 两位小数（平台账户统一 USD 单币种记账） */
export const formatUsdPrimary = (amount: number) =>
  `${Number(amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;

/** USD 金额按用户国家地区换算本币参考行；无匹配地区返回 null */
export const formatLocalApprox = (amount: number, nationality?: string | null): string | null => {
  const conf = nationality ? regionCurrencyMap[nationality] : null;
  if (!conf) return null;
  return `≈ ${Math.round(Number(amount || 0) * conf.rate).toLocaleString('en-US')} ${conf.currency}`;
};

/** USD 金额按订单用户的国家币种换算本币参考行（后端下发 displayCurrency/displayRatePerUsd）；无信息返回 null */
export const formatOrderLocalApprox = (
  amount: number,
  order: Pick<MockOrder, 'displayCurrency' | 'displayRatePerUsd'>,
): string | null => {
  const currency = order?.displayCurrency;
  const rate = Number(order?.displayRatePerUsd || 0);
  if (!currency || !Number.isFinite(rate) || rate <= 0) return null;
  const decimals = rate >= 1000 ? 0 : 2;
  return `≈ ${(Number(amount || 0) * rate).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })} ${currency}`;
};

export const maskPhone = (phone: string) => {
  if (!phone) return '-';
  if (phone.length <= 5) return phone;
  return `${phone.slice(0, 5)}****${phone.slice(-3)}`;
};

export const maskAccountNumber = (no: string) => {
  if (!no) return '-';
  if (no.length <= 6) return no;
  return `${no.slice(0, 4)}****${no.slice(-4)}`;
};

export const registerChannelText: Record<RegisterChannel, string> = {
  phone: '手机注册',
  email: '邮箱注册',
  google: 'Google',
  facebook: 'Facebook',
};

export const kycStatusMeta: Record<KycStatus, { text: string; tone: 'slate' | 'yellow' | 'green' | 'red' }> = {
  [-1]: { text: '未提交', tone: 'slate' },
  0: { text: '待审核', tone: 'yellow' },
  1: { text: '已通过', tone: 'green' },
  2: { text: '已拒绝', tone: 'red' },
};

export const openStepText: Record<OpenStep, string> = {
  country: '国家信息',
  personal: '个人信息',
  employment: '就业信息',
  suitability: '适用性评估',
  knowledge: '知识评估',
  identity: '身份验证',
  address: '地址验证',
  done: '已完成',
};

// 模拟接口：后端接口就绪后由 /admin/users 系列接口替代
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchUsersMock(): Promise<MockUser[]> {
  await delay(300);
  return mockUsers;
}

export async function fetchUserDetailMock(userId: number): Promise<MockUser | null> {
  await delay(200);
  return mockUsers.find((user) => user.id === userId) ?? null;
}

export async function fetchBankCardsMock(): Promise<MockBankCard[]> {
  await delay(200);
  return mockBankCards;
}

export async function fetchWithdrawRecordsMock(): Promise<MockWithdrawRecord[]> {
  await delay(200);
  return mockWithdrawRecords;
}

export async function fetchDepositRecordsMock(): Promise<MockDepositRecord[]> {
  await delay(200);
  return mockDepositRecords;
}

/* ============ 赠金明细（台账式：新增 / 扣除） ============ */

export type BonusEntryType = 'grant' | 'deduct';

export const bonusEntryTypeText: Record<BonusEntryType, string> = {
  grant: '新增',
  deduct: '扣除',
};

export type BonusSource = 'activity' | 'task' | 'invite' | 'manual' | 'trade_deduct' | 'manual_deduct';

export const bonusSourceText: Record<BonusSource, string> = {
  activity: '活动发放',
  task: '任务奖励',
  invite: '邀请奖励',
  manual: '人工发放',
  trade_deduct: '交易扣除',
  manual_deduct: '人工扣除',
};

/** 新增记录的领取状态：任务中心奖励达到可领取状态后需用户手动领取才入账，超期未领取自动失效 */
export type BonusClaimState = 'credited' | 'claimable' | 'expired';

export const bonusClaimStateText: Record<BonusClaimState, string> = {
  credited: '已入账',
  claimable: '待领取',
  expired: '已失效',
};

export const bonusClaimStateTone: Record<BonusClaimState, 'green' | 'yellow' | 'slate'> = {
  credited: 'green',
  claimable: 'yellow',
  expired: 'slate',
};

export interface MockBonusFlow {
  id: number;
  userId: number;
  accountType: 'real' | 'demo';
  entryType: BonusEntryType;
  source: BonusSource;
  /** 本笔金额（USD，正数） */
  amount: number;
  /** 变动后赠金余额（USD） */
  balanceAfter: number;
  /** 仅新增记录：领取状态（扣除记录无此概念） */
  claimState?: BonusClaimState;
  /** 仅待领取记录：领取截止时间，超期未领取自动失效 */
  claimDeadline?: string;
  refType: 'activity' | 'order' | 'admin' | 'task' | 'invite';
  refId: number;
  operatorId: number | null;
  remark: string;
  createTime: string;
}

export const mockBonusFlows: MockBonusFlow[] = [
  { id: 6001, userId: 1001, accountType: 'real', entryType: 'grant', source: 'activity', amount: 8000000, balanceAfter: 8000000, claimState: 'credited', refType: 'activity', refId: 1, operatorId: null, remark: '新手启航计划-首次入金赠金', createTime: '2026-10-13 11:01:00' },
  { id: 6002, userId: 1001, accountType: 'real', entryType: 'grant', source: 'manual', amount: 1500000, balanceAfter: 9500000, claimState: 'credited', refType: 'admin', refId: 1, operatorId: 1, remark: '客诉补偿', createTime: '2026-10-20 09:30:00' },
  { id: 6003, userId: 1001, accountType: 'real', entryType: 'deduct', source: 'trade_deduct', amount: 1500000, balanceAfter: 8000000, refType: 'order', refId: 7002, operatorId: null, remark: 'XAUUSD 看跌落败，按出资比例等比扣除赠金', createTime: '2026-10-22 14:10:00' },
  { id: 6004, userId: 1001, accountType: 'real', entryType: 'grant', source: 'task', amount: 2000000, balanceAfter: 10000000, claimState: 'credited', refType: 'task', refId: 3, operatorId: null, remark: '每日签到累计任务奖励（用户已领取）', createTime: '2026-11-01 00:05:00' },
  { id: 6005, userId: 1002, accountType: 'real', entryType: 'grant', source: 'invite', amount: 5000000, balanceAfter: 5000000, claimState: 'credited', refType: 'invite', refId: 2001, operatorId: null, remark: '邀请好友奖励', createTime: '2026-10-19 10:16:00' },
  { id: 6006, userId: 1002, accountType: 'real', entryType: 'grant', source: 'task', amount: 2000000, balanceAfter: 5000000, claimState: 'claimable', claimDeadline: '2026-11-15 23:59:59', refType: 'task', refId: 3, operatorId: null, remark: '邀请任务奖励已达成，待用户在任务中心领取', createTime: '2026-11-03 00:00:00' },
  { id: 6007, userId: 1004, accountType: 'real', entryType: 'grant', source: 'activity', amount: 3000000, balanceAfter: 3000000, claimState: 'credited', refType: 'activity', refId: 2, operatorId: null, remark: '入金满额赠金活动', createTime: '2026-10-28 16:40:00' },
  { id: 6008, userId: 1005, accountType: 'real', entryType: 'grant', source: 'activity', amount: 2000000, balanceAfter: 0, claimState: 'expired', refType: 'activity', refId: 2, operatorId: null, remark: '入金满额赠金活动（超期未领取，自动失效）', createTime: '2026-09-20 12:00:00' },
];

/* ============ 历史演示数据一次性折算：统一 USD 单币种 ============ */
// 历史演示数据按用户本币记账（平台统一 USD 单币种记账前的旧口径），模块加载时按
// userId → 旧记账汇率映射表一次性折算为 USD（保留两位小数）；此后全站金额均为 USD。
// 1007 原为 THB(32.5)、1008 原为 IDR(15850)、1009 原为 PHP(58.2)、1010 原为 INR(83.9)，其余默认 VND(25400)。
const LEGACY_ACCOUNT_RATE: Record<number, number> = { 1007: 32.5, 1008: 15850, 1009: 58.2, 1010: 83.9 };
const LEGACY_DEFAULT_RATE = 25400;
const legacyToUsd = (value: number, rate: number) => Math.round((Number(value || 0) / rate) * 100) / 100;

// 真实账户资产金额（demoAccount 本就是 USD，不动）
mockUsers.forEach((user) => {
  const rate = LEGACY_ACCOUNT_RATE[user.id] ?? LEGACY_DEFAULT_RATE;
  const account = user.realAccount;
  const amountKeys = [
    'balance',
    'frozenBalance',
    'bonusUnlocked',
    'bonusFrozen',
    'bonusPending',
    'bonusDeducted',
    'totalDeposit',
    'totalWithdrawal',
    'totalProfit',
    'totalLoss',
  ] as const;
  amountKeys.forEach((key) => {
    account[key] = legacyToUsd(account[key], rate);
  });
});

// 真实账户资金流水（demo 流水不动）
mockFundFlows.forEach((flow) => {
  if (flow.accountType !== 'real') return;
  const rate = LEGACY_ACCOUNT_RATE[flow.userId] ?? LEGACY_DEFAULT_RATE;
  flow.amount = legacyToUsd(flow.amount, rate);
  flow.balanceBefore = legacyToUsd(flow.balanceBefore, rate);
  flow.balanceAfter = legacyToUsd(flow.balanceAfter, rate);
});

// 出入金申请记录（amount 折算为 USD；feeUsd/creditedUsd 本就是 USD，不动）
mockDepositRecords.forEach((record) => {
  record.amount = legacyToUsd(record.amount, LEGACY_ACCOUNT_RATE[record.userId] ?? LEGACY_DEFAULT_RATE);
});
mockWithdrawRecords.forEach((record) => {
  record.amount = legacyToUsd(record.amount, LEGACY_ACCOUNT_RATE[record.userId] ?? LEGACY_DEFAULT_RATE);
});

// 订单金额（真实账户折算，demo 订单不动）
mockOrders.forEach((order) => {
  if (order.accountType !== 'real') return;
  const rate = LEGACY_ACCOUNT_RATE[order.userId] ?? LEGACY_DEFAULT_RATE;
  order.investmentAmount = legacyToUsd(order.investmentAmount, rate);
  order.profitLoss = legacyToUsd(order.profitLoss, rate);
  order.realCashPortion = legacyToUsd(order.realCashPortion, rate);
  order.bonusPortion = legacyToUsd(order.bonusPortion, rate);
  order.bonusDeducted = legacyToUsd(order.bonusDeducted, rate);
  order.rebateAmount = legacyToUsd(order.rebateAmount, rate);
});

// 赠金明细（真实账户折算，demo 不动）
mockBonusFlows.forEach((flow) => {
  if (flow.accountType !== 'real') return;
  const rate = LEGACY_ACCOUNT_RATE[flow.userId] ?? LEGACY_DEFAULT_RATE;
  flow.amount = legacyToUsd(flow.amount, rate);
  flow.balanceAfter = legacyToUsd(flow.balanceAfter, rate);
});

export async function fetchFundFlowsMock(): Promise<MockFundFlow[]> {
  await delay(250);
  return mockFundFlows;
}

// 邀请好友关系数据（口径：归因以首次点击链接为准，有效期 10 年；禁止自邀；
// 逐级达成可叠加领取，奖励领取有效期 1 年；返佣按好友真实客损 × 15% 周结算）
export interface InviteWeekRecord {
  weekLabel: string; // 周区间（周一为起点，UTC）
  orderCount: number; // 好友当周真实订单笔数
  customerLoss: number; // 当周真实客损（USD）
  rebate: number; // 客损 × 15%（USD）
  status: 'unsettled' | 'pending_review' | 'paid'; // 周结算状态
}

export interface MockInviteFriend {
  id: number;
  inviterId: number;
  friendId: number;
  friendNickname: string;
  friendPhone: string;
  registerChannel: RegisterChannel;
  attributedTime: string; // 首次点击邀请链接（归因时点）
  registerTime: string;
  level: 0 | 1 | 2 | 3; // 当前达成档位（0 未达成）
  levelConditions: string[]; // 各档位达成条件描述（L1/L2/L3）
  claimedLevels: number[]; // 已领取档位
  claimableReward: number | null; // 当前可领取奖励（USD）
  rewardStatus: 'claimed' | 'unclaimed' | 'expired'; // 奖励状态：已领取 / 未领取 / 已失效
  expiredReward: number; // 已失效未领取奖励（USD）
  inviteValid: boolean; // 归因是否在有效期内
  // 交易奖励（返佣）维度：被邀请人资产与交易口径
  netDeposit: number; // 净入金（USD）
  totalDeposit: number; // 累计入金（USD）
  totalWithdrawal: number; // 累计出金（USD）
  totalProfitLoss: number; // 累计总盈亏（USD，正盈负亏）
  customerLoss: number; // 累计真实客损（USD，去除赠金出资）
  weekRebate: number; // 本周返佣额度（USD）
  monthRebate: number; // 本月返佣额度（USD）
  hasRealTrade: boolean; // 是否为交易用户
  weeklyRecords: InviteWeekRecord[]; // 过往每周交易与返佣明细
}

export const inviteLevelRewards: Record<number, number> = { 1: 5, 2: 25, 3: 80 };

export const inviteRebateStatusText: Record<InviteWeekRecord['status'], string> = {
  unsettled: '未结算',
  pending_review: '待结算（未审核）',
  paid: '已发放',
};

const inviteLevelConditions = [
  'L1：单笔入金 ≥ 50 USD 且有效交易 ≥ 5 笔',
  'L2：单笔入金 ≥ 200 USD 且有效交易 ≥ 30 笔',
  'L3：单笔入金 ≥ 500 USD 且有效交易 ≥ 100 笔',
];

export const mockInviteFriends: MockInviteFriend[] = [
  {
    id: 1101,
    inviterId: 1001,
    friendId: 1005,
    friendNickname: 'Hoàng Thảo E',
    friendPhone: '',
    registerChannel: 'facebook',
    attributedTime: '2026-10-28 18:02:11',
    registerTime: '2026-11-01 20:12:00',
    level: 0,
    levelConditions: inviteLevelConditions,
    claimedLevels: [],
    claimableReward: null,
    rewardStatus: 'unclaimed',
    expiredReward: 0,
    inviteValid: true,
    netDeposit: 0,
    totalDeposit: 0,
    totalWithdrawal: 0,
    totalProfitLoss: 0,
    customerLoss: 0,
    weekRebate: 0,
    monthRebate: 0,
    hasRealTrade: false,
    weeklyRecords: [],
  },
  {
    id: 1102,
    inviterId: 1001,
    friendId: 1006,
    friendNickname: 'Vũ Đạt F',
    friendPhone: '+84905557788',
    registerChannel: 'phone',
    attributedTime: '2026-10-06 09:15:40',
    registerTime: '2026-10-08 08:20:00',
    level: 2,
    levelConditions: inviteLevelConditions,
    claimedLevels: [1, 2],
    claimableReward: null,
    rewardStatus: 'claimed',
    expiredReward: 0,
    inviteValid: true,
    // 与订单 T7012/T7013（W44）/T7018（W43）/T7005（W42）勾稽：累计客损 = 385.83 + 236.22 + 19.69 = 641.74
    netDeposit: 750.0,
    totalDeposit: 800.0,
    totalWithdrawal: 50.0,
    totalProfitLoss: -641.74,
    customerLoss: 641.74,
    weekRebate: 57.87,
    monthRebate: 93.3,
    hasRealTrade: true,
    weeklyRecords: [
      { weekLabel: 'W44（10/26 - 11/01）', orderCount: 2, customerLoss: 385.83, rebate: 57.87, status: 'unsettled' },
      { weekLabel: 'W43（10/19 - 10/25）', orderCount: 1, customerLoss: 236.22, rebate: 35.43, status: 'pending_review' },
      { weekLabel: 'W42（10/12 - 10/18）', orderCount: 1, customerLoss: 19.69, rebate: 2.95, status: 'paid' },
      { weekLabel: 'W41（10/05 - 10/11）', orderCount: 5, customerLoss: 142.7, rebate: 21.4, status: 'paid' },
    ],
  },
  {
    id: 1103,
    inviterId: 1001,
    friendId: 2001,
    friendNickname: 'Đặng Quốc H',
    friendPhone: '+84906668899',
    registerChannel: 'google',
    attributedTime: '2026-09-12 21:44:00',
    registerTime: '2026-09-14 10:05:00',
    level: 3,
    levelConditions: inviteLevelConditions,
    claimedLevels: [1, 2, 3],
    claimableReward: null,
    rewardStatus: 'claimed',
    expiredReward: 0,
    inviteValid: true,
    // 与订单 T7014/T7015（W44）/T7019（W43）勾稽：累计客损 = 787.40 + 393.70 + 486.10 + 520.30 + 538.70 = 2726.20
    netDeposit: 3340.5,
    totalDeposit: 3600.0,
    totalWithdrawal: 259.5,
    totalProfitLoss: -2726.2,
    customerLoss: 2726.2,
    weekRebate: 118.11,
    monthRebate: 177.17,
    hasRealTrade: true,
    weeklyRecords: [
      { weekLabel: 'W44（10/26 - 11/01）', orderCount: 2, customerLoss: 787.4, rebate: 118.11, status: 'unsettled' },
      { weekLabel: 'W43（10/19 - 10/25）', orderCount: 1, customerLoss: 393.7, rebate: 59.06, status: 'pending_review' },
      { weekLabel: 'W42（10/12 - 10/18）', orderCount: 11, customerLoss: 486.1, rebate: 72.92, status: 'paid' },
      { weekLabel: 'W41（10/05 - 10/11）', orderCount: 16, customerLoss: 520.3, rebate: 78.05, status: 'paid' },
      { weekLabel: 'W40（09/28 - 10/04）', orderCount: 9, customerLoss: 538.7, rebate: 80.8, status: 'paid' },
    ],
  },
  {
    id: 1104,
    inviterId: 1002,
    friendId: 1001,
    friendNickname: 'Nguyễn Văn A',
    friendPhone: '+84901234567',
    registerChannel: 'phone',
    attributedTime: '2026-10-10 12:00:00',
    registerTime: '2026-10-12 09:24:00',
    // 与 1001 真实订单对账（USD）：
    // 盈亏（订单层面，含赠金出资）= +181.10 - 157.48 - 118.11 + 72.44 - 39.37 = -61.42 USD
    // 真实客损（亏损单真实出资扣减）= 98.43 + 78.74 + 39.37 = 216.54 USD
    // 有效交易 5 笔（T7001/T7002/T7008/T7009/T7011），单笔入金 1,968.50 USD ≥ 50 → 达成 L1，待领取
    level: 1,
    levelConditions: inviteLevelConditions,
    claimedLevels: [],
    claimableReward: 5,
    rewardStatus: 'unclaimed',
    expiredReward: 0,
    inviteValid: true,
    netDeposit: 1653.54,
    totalDeposit: 1968.5,
    totalWithdrawal: 314.96,
    totalProfitLoss: -61.42,
    customerLoss: 216.54,
    weekRebate: 0,
    monthRebate: 0,
    hasRealTrade: true,
    weeklyRecords: [
      { weekLabel: 'W45（11/02 - 11/08）', orderCount: 2, customerLoss: 39.37, rebate: 5.91, status: 'unsettled' },
      { weekLabel: 'W44（10/26 - 11/01）', orderCount: 1, customerLoss: 78.74, rebate: 11.81, status: 'pending_review' },
      { weekLabel: 'W43（10/19 - 10/25）', orderCount: 2, customerLoss: 98.43, rebate: 14.76, status: 'pending_review' },
    ],
  },
  {
    id: 1105,
    inviterId: 1004,
    friendId: 2002,
    friendNickname: 'Bùi Thị K',
    friendPhone: '+84907779900',
    registerChannel: 'email',
    attributedTime: '2025-08-02 15:30:00',
    registerTime: '2025-08-03 19:45:00',
    // 演示「未领取档位被覆盖后作废」：逐步达成 L1（已领 5 USD）→ 2025-09 达成 L2，
    // 领取有效期 1 年，2026-09 超期未领 → L2 的 25 USD 作废
    level: 2,
    levelConditions: inviteLevelConditions,
    claimedLevels: [1],
    claimableReward: null,
    rewardStatus: 'expired',
    expiredReward: 25,
    inviteValid: true,
    // 与订单 T7017（W44）/T7021（W43）勾稽：累计客损 = 1574.80 + 984.25 = 2559.05（W42 单据已拒绝不计入）
    netDeposit: 3000.0,
    totalDeposit: 3000.0,
    totalWithdrawal: 0,
    totalProfitLoss: -2559.05,
    customerLoss: 2559.05,
    weekRebate: 236.22,
    monthRebate: 236.22,
    hasRealTrade: true,
    weeklyRecords: [
      { weekLabel: 'W44（10/26 - 11/01）', orderCount: 1, customerLoss: 1574.8, rebate: 236.22, status: 'unsettled' },
      { weekLabel: 'W43（10/19 - 10/25）', orderCount: 1, customerLoss: 984.25, rebate: 147.64, status: 'paid' },
    ],
  },
  {
    id: 1106,
    inviterId: 1001,
    friendId: 2003,
    friendNickname: 'Lê Thị M',
    friendPhone: '+84901112233',
    registerChannel: 'facebook',
    attributedTime: '2026-10-20 11:05:00',
    registerTime: '2026-10-21 14:30:00',
    level: 1,
    levelConditions: inviteLevelConditions,
    claimedLevels: [],
    claimableReward: 5,
    rewardStatus: 'unclaimed',
    expiredReward: 0,
    inviteValid: true,
    // 与订单 T7016（W44）/T7020（W43）勾稽：累计客损 = 59.06 + 35.43 = 94.49
    netDeposit: 150.0,
    totalDeposit: 150.0,
    totalWithdrawal: 0,
    totalProfitLoss: -94.49,
    customerLoss: 94.49,
    weekRebate: 8.86,
    monthRebate: 8.86,
    hasRealTrade: true,
    weeklyRecords: [
      { weekLabel: 'W44（10/26 - 11/01）', orderCount: 1, customerLoss: 59.06, rebate: 8.86, status: 'unsettled' },
      { weekLabel: 'W43（10/19 - 10/25）', orderCount: 1, customerLoss: 35.43, rebate: 5.31, status: 'pending_review' },
    ],
  },
];

/** 用户登录日志（演示数据，按 userId 过滤） */
export const mockLoginLogs: MockLoginLog[] = [
  { id: 501, userId: 1001, time: '2026-11-04 09:05:12', ip: '113.161.72.44', location: '越南 · 胡志明市', device: 'iPhone 15 Pro', browser: 'Safari Mobile', result: 'success', remark: null },
  { id: 502, userId: 1001, time: '2026-11-03 21:47:30', ip: '113.161.72.44', location: '越南 · 胡志明市', device: 'iPhone 15 Pro', browser: 'Safari Mobile', result: 'success', remark: null },
  { id: 503, userId: 1001, time: '2026-11-03 08:12:09', ip: '42.115.89.201', location: '越南 · 河内', device: 'Windows PC', browser: 'Chrome 141', result: 'failed', remark: '登录密码错误 1 次' },
  { id: 504, userId: 1001, time: '2026-11-02 20:30:55', ip: '42.115.89.201', location: '越南 · 河内', device: 'Windows PC', browser: 'Chrome 141', result: 'success', remark: null },
  { id: 505, userId: 1002, time: '2026-11-04 07:55:00', ip: '27.72.98.10', location: '越南 · 岘港', device: 'Xiaomi 14', browser: 'Chrome Mobile', result: 'success', remark: null },
  { id: 506, userId: 1006, time: '2026-11-03 09:12:00', ip: '14.191.34.77', location: '越南 · 河内', device: 'Redmi Note 13', browser: 'Chrome Mobile', result: 'success', remark: null },
  { id: 507, userId: 1006, time: '2026-11-01 23:40:18', ip: '14.191.34.77', location: '越南 · 河内', device: 'Redmi Note 13', browser: 'Chrome Mobile', result: 'failed', remark: '登录密码错误 3 次，已临时锁定 15 分钟' },
  { id: 508, userId: 1007, time: '2026-11-04 08:40:00', ip: '171.101.22.88', location: '泰国 · 曼谷', device: 'Samsung S24', browser: 'Chrome Mobile', result: 'success', remark: null },
  { id: 509, userId: 1010, time: '2026-11-04 09:02:00', ip: '49.36.180.12', location: '印度 · 班加罗尔', device: 'OnePlus 12', browser: 'Chrome Mobile', result: 'success', remark: null },
];

/** 管理员操作审计日志（演示数据，按 userId 过滤；新操作由页面本地追加） */
export const mockAuditLogs: MockAuditLog[] = [
  { id: 801, userId: 1001, operatorId: 2, operatorName: 'finance01（财务）', action: '资金调账', detail: '真实账户余额人工调账 +$39.37 USD，原因：活动奖励补发', time: '2026-10-20 15:40:00' },
  { id: 802, userId: 1001, operatorId: 1, operatorName: 'admin01（管理员）', action: '实名审核', detail: '身份认证审核通过（CCCD 079192051234）', time: '2026-10-12 10:05:00' },
  { id: 803, userId: 1001, operatorId: 3, operatorName: 'finance02（财务）', action: '出金打款', detail: '出金申请 W501（$314.96 USD）OCT 原路退回打款完成', time: '2026-10-25 11:20:00' },
  { id: 804, userId: 1001, operatorId: 1, operatorName: 'admin01（管理员）', action: '账户状态变更', detail: '账户从「已停用」恢复为「正常」（误判解除）', time: '2026-10-15 09:30:00' },
  { id: 805, userId: 1002, operatorId: 1, operatorName: 'admin01（管理员）', action: '收单入账', detail: '入金单 D601 收单回调自动入账成功（网关流水 APY88102）', time: '2026-10-14 14:10:00' },
  { id: 806, userId: 1004, operatorId: 1, operatorName: 'admin01（管理员）', action: '实名审核', detail: '身份认证审核拒绝：证件照片模糊，已通知重新提交', time: '2026-10-01 16:45:00' },
  { id: 807, userId: 1004, operatorId: 1, operatorName: 'admin01（管理员）', action: '账户状态变更', detail: '账户停用（风险监控命中：同设备多账户注册）', time: '2026-10-20 17:00:00' },
  { id: 808, userId: 1006, operatorId: 3, operatorName: 'finance02（财务）', action: '出金打款', detail: '出金申请 W502（$118.11 USD）OCT 原路退回打款完成', time: '2026-11-01 10:15:00' },
  { id: 809, userId: 1006, operatorId: 1, operatorName: 'admin01（管理员）', action: '重置登录密码', detail: '应用户申诉重置登录密码，已发送短信通知', time: '2026-10-30 13:05:00' },
];

/** 查询用户登录日志（接口就绪前回退演示数据） */
export async function fetchLoginLogsMock(userId: number): Promise<MockLoginLog[]> {
  await delay(200);
  return mockLoginLogs.filter((item) => item.userId === userId).sort((a, b) => b.time.localeCompare(a.time));
}

/** 查询用户操作审计日志（接口就绪前回退演示数据） */
export async function fetchAuditLogsMock(userId: number): Promise<MockAuditLog[]> {
  await delay(200);
  return mockAuditLogs.filter((item) => item.userId === userId).sort((a, b) => b.time.localeCompare(a.time));
}

/** 当前时间的后台展示格式（YYYY-MM-DD HH:mm:ss） */
const nowTimeString = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
};

/**
 * 本地追加一条操作审计日志（演示模式）。
 * 正式环境由后端在各写操作（状态变更/调账/审核等）时统一落库，前端无需调用。
 */
export function appendMockAuditLog(entry: {
  userId: number;
  action: string;
  detail: string;
  operatorId?: number;
  operatorName?: string;
}) {
  mockAuditLogs.unshift({
    id: Math.max(0, ...mockAuditLogs.map((item) => item.id)) + 1,
    userId: entry.userId,
    operatorId: entry.operatorId ?? 1,
    operatorName: entry.operatorName ?? 'admin01（管理员）',
    action: entry.action,
    detail: entry.detail,
    time: nowTimeString(),
  });
}

/** 查询用户邀请好友列表（演示数据，按 inviterId 过滤） */
export async function fetchInviteFriendsMock(inviterId: number): Promise<MockInviteFriend[]> {
  await delay(250);
  return mockInviteFriends.filter((item) => item.inviterId === inviterId);
}

/** 进行中演示订单的模块级缓存：保证交易监控 / 订单管理 / 用户详情取到同一份动态订单数据 */
let liveOrdersCache: MockOrder[] | null = null;

interface ManualSettleRecord {
  id: number;
  closePrice: number;
  remark: string;
  closeTime: string;
}

/** 人工结算记录的 sessionStorage 键：浏览器标签页内整页刷新后仍可回放，保证演示数据连续 */
const MANUAL_SETTLE_STORE_KEY = 'jpm_mock_manual_settles';

const loadManualSettleRecords = (): ManualSettleRecord[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(MANUAL_SETTLE_STORE_KEY);
    const list = raw ? (JSON.parse(raw) as ManualSettleRecord[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

const saveManualSettleRecord = (input: ManualSettleRecord) => {
  if (typeof window === 'undefined') return;
  try {
    const list = loadManualSettleRecords().filter((item) => item.id !== input.id);
    list.push(input);
    window.sessionStorage.setItem(MANUAL_SETTLE_STORE_KEY, JSON.stringify(list));
  } catch {
    // 演示数据持久化失败不影响主流程
  }
};

const applyManualSettle = (order: MockOrder, input: ManualSettleRecord): MockOrder => {
  let result: MockOrder['result'];
  if (input.closePrice === order.openPrice) result = 'draw';
  else if (order.tradeType === 'bull') result = input.closePrice > order.openPrice ? 'win' : 'loss';
  else result = input.closePrice < order.openPrice ? 'win' : 'loss';
  return {
    ...order,
    status: 'closed',
    result,
    closePrice: input.closePrice,
    profitLoss:
      result === 'win' ? Math.round((order.investmentAmount * order.profitRate) / 100) : result === 'loss' ? -order.investmentAmount : 0,
    bonusDeducted: result === 'loss' ? order.bonusPortion : 0,
    closeTime: input.closeTime,
    remark: input.remark || '人工结算',
    manualSettled: true,
  };
};

export async function fetchOrdersMock(): Promise<MockOrder[]> {
  await delay(250);
  if (!liveOrdersCache) {
    liveOrdersCache = makeLiveOrders();
    // 整页刷新后缓存重建，回放本标签页内的人工结算记录
    loadManualSettleRecords().forEach((record) => {
      const idx = liveOrdersCache!.findIndex((order) => order.id === record.id);
      if (idx >= 0) liveOrdersCache![idx] = applyManualSettle(liveOrdersCache![idx], record);
    });
  }
  return [...mockOrders, ...liveOrdersCache];
}

/**
 * 人工结算落库（演示）：将人工核定的结算价与备注写入共享演示数据，
 * 使交易监控的人工结算在订单管理 / 用户管理-交易订单列表同源可见。
 * 真实链路：POST /admin/orders/:id/manual-settle，由服务端落库并写入操作日志。
 */
export function persistManualSettle(input: ManualSettleRecord): MockOrder | null {
  saveManualSettleRecord(input);
  if (liveOrdersCache) {
    const idx = liveOrdersCache.findIndex((order) => order.id === input.id);
    if (idx >= 0) {
      liveOrdersCache[idx] = applyManualSettle(liveOrdersCache[idx], input);
      return liveOrdersCache[idx];
    }
  }
  const staticIdx = mockOrders.findIndex((order) => order.id === input.id);
  if (staticIdx >= 0) {
    mockOrders[staticIdx] = applyManualSettle(mockOrders[staticIdx], input);
    return mockOrders[staticIdx];
  }
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const fmtDateTime = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

/**
 * 动态生成「进行中」演示订单：openTime/closeTime 以当前时间为基准滚动，
 * 到期时间在未来 1~2 分钟内，配合订单管理页的结算监控（倒计时/行情联动/断链处理）演示。
 * 接口就绪后由服务端返回真实进行中订单，本函数可删除。
 */
function makeLiveOrders(): MockOrder[] {
  const now = Date.now();
  const live = (
    id: number,
    userId: number,
    accountType: 'real' | 'demo',
    stockCode: string,
    stockName: string,
    tradeType: 'bull' | 'bear',
    investmentAmount: number,
    openPrice: number,
    elapsedSec: number,
    totalSec: number,
    fundSource: OrderFundSource,
    realCashPortion: number,
    bonusPortion: number,
  ): MockOrder => ({
    id,
    userId,
    accountType,
    stockCode,
    stockName,
    tradeType,
    investmentAmount,
    profitRate: 92,
    openPrice,
    closePrice: null,
    profitLoss: 0,
    status: 'open',
    result: 'pending',
    fundSource,
    realCashPortion,
    bonusPortion,
    bonusDeducted: 0,
    priceStale: false,
    rebateAmount: 0,
    rebateStatus: 'unsettled',
    durationSeconds: totalSec,
    openTime: fmtDateTime(new Date(now - elapsedSec * 1000)),
    closeTime: fmtDateTime(new Date(now + (totalSec - elapsedSec) * 1000)),
    createdAt: fmtDateTime(new Date(now - elapsedSec * 1000)),
  });
  return [
    // US30 行情在演示数据中为断链状态（mockQuotes status=stale），用于演示「行情断链」处理
    live(9003, 1006, 'real', 'US30', '道琼斯指数', 'bull', 1500000, 42252.000000, 40, 90, 'real_cash', 1500000, 0),
    live(9001, 1001, 'real', 'XAU', '黄金', 'bull', 2000000, 2389.350000, 15, 60, 'real_cash', 2000000, 0),
    live(9002, 1003, 'real', 'BTC', 'Bitcoin', 'bear', 4000000, 71072.500000, 30, 120, 'mixed', 3000000, 1000000),
    live(9004, 1002, 'demo', 'BTC', 'Bitcoin', 'bull', 500, 71068.200000, 20, 60, 'real_cash', 500, 0),
    live(9005, 1005, 'demo', 'XAU', '黄金', 'bear', 200, 2389.900000, 50, 90, 'real_cash', 200, 0),
    // 批量生成 50 条进行中订单，覆盖多用户 / 多品种 / 双账户 / 不同到期节奏，便于验收结算监控与品种汇总
    ...Array.from({ length: 50 }, (_, i) => {
      const [code, name, basePrice] = (
        [
          ['XAU', '黄金', 2389.5],
          ['BTC', 'Bitcoin', 71070],
          ['US30', '道琼斯指数', 42250],
          ['AAPL', 'Apple', 178.35],
        ] as Array<[string, string, number]>
      )[i % 4];
      const accountType: 'real' | 'demo' = i % 10 < 7 ? 'real' : 'demo';
      const tradeType: 'bull' | 'bear' = i % 2 === 0 ? 'bull' : 'bear';
      const totalSec = [45, 60, 90, 120, 180][i % 5];
      const elapsedSec = Math.min((i % 4) * 15, totalSec - 10);
      const investment = accountType === 'real' ? [500000, 1000000, 1500000, 2000000, 3000000][i % 5] : [50, 100, 200, 500, 1000][i % 5];
      const mixed = accountType === 'real' && i % 5 === 0;
      const bonusPortion = mixed ? Math.round(investment / 4) : 0;
      const openPrice = Number((basePrice * (1 + ((i % 7) - 3) * 0.0001)).toFixed(6));
      return live(
        9101 + i,
        1001 + (i % 6),
        accountType,
        code,
        name,
        tradeType,
        investment,
        openPrice,
        elapsedSec,
        totalSec,
        mixed ? 'mixed' : 'real_cash',
        investment - bonusPortion,
        bonusPortion,
      );
    }).map((order, i) => ({ ...order, profitRate: i % 3 === 0 ? 92 : 85 })),
  ];
}
