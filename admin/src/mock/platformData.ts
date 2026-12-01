/**
 * 平台扩展模块演示数据（订单管理回退 / 审核管理 / 前端数据配置 / 行情管理）
 *
 * 对应后台接口尚未开发，页面按「接口优先、失败回退演示数据」实现。
 * 口径对齐《ACTIVITY_RULES_DECISIONS.md》与前端 APP 已实现功能。
 */

/* ============ 订单管理演示数据（后端无库时回退） ============ */

export interface DemoOrder {
  id: number;
  userId: number;
  accountType: 'demo' | 'real';
  stockCode: string;
  stockName: string;
  tradeType: 'bull' | 'bear';
  investmentAmount: number;
  openPrice: number;
  closePrice?: number;
  profitLoss: number;
  status: 'open' | 'closed';
  result: 'pending' | 'win' | 'loss' | 'draw';
  createdAt: string;
  openTime: string;
  closeTime?: string;
  user?: { id: number; nickname: string | null; phone: string | null };
}

export const demoOrders: DemoOrder[] = [
  { id: 9001, userId: 1001, accountType: 'real', stockCode: 'XAUUSD', stockName: '黄金', tradeType: 'bull', investmentAmount: 100, openPrice: 2380.5, closePrice: 2392.3, profitLoss: 49.6, status: 'closed', result: 'win', createdAt: '2026-11-03 09:10:00', openTime: '2026-11-03 09:10:05', closeTime: '2026-11-03 10:05:00', user: { id: 1001, nickname: 'Nguyễn Văn A', phone: '+84901234567' } },
  { id: 9002, userId: 1001, accountType: 'real', stockCode: 'BTCUSD', stockName: '比特币', tradeType: 'bear', investmentAmount: 200, openPrice: 71200, closePrice: 70980, profitLoss: 61.8, status: 'closed', result: 'win', createdAt: '2026-11-03 08:02:00', openTime: '2026-11-03 08:02:10', closeTime: '2026-11-03 09:15:00', user: { id: 1001, nickname: 'Nguyễn Văn A', phone: '+84901234567' } },
  { id: 9003, userId: 1002, accountType: 'real', stockCode: 'US30', stockName: '道琼斯指数', tradeType: 'bull', investmentAmount: 150, openPrice: 42310, closePrice: 42180, profitLoss: -46.1, status: 'closed', result: 'loss', createdAt: '2026-11-02 21:30:00', openTime: '2026-11-02 21:30:05', closeTime: '2026-11-02 22:40:00', user: { id: 1002, nickname: 'Trần Thị B', phone: '+84905556677' } },
  { id: 9004, userId: 1004, accountType: 'real', stockCode: 'AAPL', stockName: '苹果', tradeType: 'bull', investmentAmount: 300, openPrice: 231.4, closePrice: 231.4, profitLoss: 0, status: 'closed', result: 'draw', createdAt: '2026-11-02 15:20:00', openTime: '2026-11-02 15:20:05', closeTime: '2026-11-02 16:20:00', user: { id: 1004, nickname: 'Phạm Minh D', phone: '+84906667788' } },
  { id: 9005, userId: 1004, accountType: 'demo', stockCode: 'EURUSD', stockName: '欧元/美元', tradeType: 'bear', investmentAmount: 50, openPrice: 1.0824, profitLoss: 0, status: 'open', result: 'pending', createdAt: '2026-11-03 10:00:00', openTime: '2026-11-03 10:00:05', user: { id: 1004, nickname: 'Phạm Minh D', phone: '+84906667788' } },
  { id: 9006, userId: 1005, accountType: 'demo', stockCode: 'XAUUSD', stockName: '黄金', tradeType: 'bull', investmentAmount: 100, openPrice: 2378.2, profitLoss: 0, status: 'open', result: 'pending', createdAt: '2026-11-03 10:12:00', openTime: '2026-11-03 10:12:05', user: { id: 1005, nickname: 'Hoàng Thảo E', phone: null } },
  { id: 9007, userId: 1006, accountType: 'real', stockCode: 'TSLA', stockName: '特斯拉', tradeType: 'bull', investmentAmount: 250, openPrice: 252.8, closePrice: 258.9, profitLoss: 60.4, status: 'closed', result: 'win', createdAt: '2026-11-01 22:05:00', openTime: '2026-11-01 22:05:10', closeTime: '2026-11-01 23:35:00', user: { id: 1006, nickname: 'Vũ Đạt F', phone: '+84905557788' } },
  { id: 9008, userId: 1002, accountType: 'demo', stockCode: 'US100', stockName: '纳斯达克指数', tradeType: 'bear', investmentAmount: 80, openPrice: 20450, closePrice: 20510, profitLoss: -23.4, status: 'closed', result: 'loss', createdAt: '2026-11-01 14:40:00', openTime: '2026-11-01 14:40:05', closeTime: '2026-11-01 15:40:00', user: { id: 1002, nickname: 'Trần Thị B', phone: '+84905556677' } },
];

export const demoOrderStats = {
  totalOrders: 8,
  openOrders: 2,
  winOrders: 3,
  lossOrders: 2,
  totalProfit: 171.8,
  totalLoss: 69.5,
};

/* ============ 审核管理 ============ */

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export const reviewStatusText: Record<ReviewStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝',
};

export const reviewStatusTone: Record<ReviewStatus, 'yellow' | 'green' | 'red'> = {
  pending: 'yellow',
  approved: 'green',
  rejected: 'red',
};

export interface IdentityReview {
  id: number;
  userId: number;
  nickname: string;
  realName: string;
  idType: string;
  idNumber: string;
  idFront: string;
  idBack: string;
  /** 证件照片 URL（查看材料时直接渲染，点击可放大） */
  frontUrl?: string;
  backUrl?: string;
  submittedTime: string;
  status: ReviewStatus;
  reason: string | null;
  reviewerId: number | null;
}

// 证件材料图（演示数据：通用空白模板证件照，按证件类型复用）
const ID_FRONT_URL = 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=national%20identity%20card%20front%20side%2C%20blank%20generic%20template%20document%20photo%2C%20flat%20lay%2C%20soft%20studio%20light&image_size=landscape_4_3';
const ID_BACK_URL = 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=national%20identity%20card%20back%20side%2C%20blank%20generic%20template%20document%20photo%2C%20flat%20lay%2C%20soft%20studio%20light&image_size=landscape_4_3';
const PASSPORT_FRONT_URL = 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=passport%20biography%20photo%20page%2C%20blank%20generic%20template%20document%20photo%2C%20flat%20lay%2C%20soft%20studio%20light&image_size=landscape_4_3';
const PASSPORT_BACK_URL = 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=passport%20blank%20last%20page%2C%20generic%20template%20document%20photo%2C%20flat%20lay%2C%20soft%20studio%20light&image_size=landscape_4_3';
const LICENSE_FRONT_URL = 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=driver%20license%20card%20front%20side%2C%20blank%20generic%20template%20document%20photo%2C%20flat%20lay%2C%20soft%20studio%20light&image_size=landscape_4_3';
const LICENSE_BACK_URL = 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=driver%20license%20card%20back%20side%2C%20blank%20generic%20template%20document%20photo%2C%20flat%20lay%2C%20soft%20studio%20light&image_size=landscape_4_3';

export const mockIdentityReviews: IdentityReview[] = [
  { id: 1301, userId: 1002, nickname: 'Trần Thị B', realName: 'Trần Thị B', idType: '护照', idNumber: 'C582****77', idFront: 'kyc/1002-passport-front.jpg', idBack: 'kyc/1002-passport-back.jpg', frontUrl: PASSPORT_FRONT_URL, backUrl: PASSPORT_BACK_URL, submittedTime: '2026-11-02 20:15:00', status: 'pending', reason: null, reviewerId: null },
  { id: 1302, userId: 1001, nickname: 'Nguyễn Văn A', realName: 'Nguyễn Văn A', idType: '身份证', idNumber: '0382****15', idFront: 'kyc/1001-id-front.jpg', idBack: 'kyc/1001-id-back.jpg', frontUrl: ID_FRONT_URL, backUrl: ID_BACK_URL, submittedTime: '2026-10-14 09:30:00', status: 'approved', reason: null, reviewerId: 1 },
  { id: 1303, userId: 1005, nickname: 'Hoàng Thảo E', realName: 'Hoàng Thảo E', idType: '身份证', idNumber: '0255****66', idFront: 'kyc/1005-id-front.jpg', idBack: 'kyc/1005-id-back.jpg', frontUrl: ID_FRONT_URL, backUrl: ID_BACK_URL, submittedTime: '2026-11-01 18:40:00', status: 'rejected', reason: '证件照片模糊，无法核对姓名', reviewerId: 2 },
  { id: 1304, userId: 1004, nickname: 'Phạm Minh D', realName: 'Phạm Minh D', idType: '驾照', idNumber: 'DL91****30', idFront: 'kyc/1004-license-front.jpg', idBack: 'kyc/1004-license-back.jpg', frontUrl: LICENSE_FRONT_URL, backUrl: LICENSE_BACK_URL, submittedTime: '2026-10-05 11:00:00', status: 'approved', reason: null, reviewerId: 1 },
];

export interface AddressReview {
  id: number;
  userId: number;
  nickname: string;
  country: string;
  city: string;
  address: string;
  proofType: string;
  proofFile: string;
  /** 证明文件图片 URL（查看材料时直接渲染，点击可放大） */
  proofUrl?: string;
  submittedTime: string;
  status: ReviewStatus;
  reason: string | null;
  reviewerId: number | null;
}

// 地址证明材料图（演示数据：按证明类型复用通用账单/合同照片）
const BANK_STATEMENT_URL = 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=bank%20account%20statement%20paper%20document%20photo%2C%20blank%20generic%20template%2C%20flat%20lay%2C%20soft%20studio%20light&image_size=landscape_4_3';
const UTILITY_BILL_URL = 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=utility%20bill%20paper%20invoice%20document%20photo%2C%20blank%20generic%20template%2C%20flat%20lay%2C%20soft%20studio%20light&image_size=landscape_4_3';
const LEASE_CONTRACT_URL = 'https://trae-api-cn.mchost.guru/api/ide/v1/tool_text_to_image?prompt=rental%20lease%20contract%20paper%20document%20photo%2C%20blank%20generic%20template%2C%20flat%20lay%2C%20soft%20studio%20light&image_size=landscape_4_3';

export const mockAddressReviews: AddressReview[] = [
  { id: 1401, userId: 1002, nickname: 'Trần Thị B', country: '越南', city: '河内市', address: 'Ba Đình 区 ABC 路 12 号', proofType: '银行账单', proofFile: 'kyc/1002-bank-statement.pdf', proofUrl: BANK_STATEMENT_URL, submittedTime: '2026-11-02 20:40:00', status: 'pending', reason: null, reviewerId: null },
  { id: 1402, userId: 1001, nickname: 'Nguyễn Văn A', country: '越南', city: '胡志明市', address: ' District 1 XYZ 街 88 号', proofType: '水电账单', proofFile: 'kyc/1001-utility.pdf', proofUrl: UTILITY_BILL_URL, submittedTime: '2026-10-14 10:00:00', status: 'approved', reason: null, reviewerId: 1 },
  { id: 1403, userId: 1005, nickname: 'Hoàng Thảo E', country: '越南', city: '岘港市', address: 'Hải Châu 区 QW 路 5 号', proofType: '租房合同', proofFile: 'kyc/1005-lease.pdf', proofUrl: LEASE_CONTRACT_URL, submittedTime: '2026-11-01 19:10:00', status: 'rejected', reason: '账单非近 3 个月内', reviewerId: 2 },
];

export interface WithdrawReview {
  id: number;
  userId: number;
  nickname: string;
  /** 出金单号：WD+yyyymmdd+8位随机 */
  orderNo: string | null;
  amount: number; // USD
  fee: number;
  actualAmount: number;
  /** 退回卡号（Visa 信用卡，脱敏，须与该用户入金卡一致） */
  cardNumber: string;
  /** 持卡人姓名 */
  cardHolder: string;
  /** 发卡行 */
  issuer: string;
  /** 收单机构（OCT 原卡退回通道） */
  acquirer: string;
  /** OCT 原卡退回交易流水号（打款后回填） */
  octTxnId: string | null;
  /** 原卡校验：退回卡与该用户入金使用的 Visa 卡一致 */
  cardMatch: boolean;
  appliedTime: string;
  status: ReviewStatus | 'secondary_pending' | 'frozen_fail'; // 二审待复核 / 出金失败解冻
  reason: string | null;
  reviewerId: number | null;
  note: string | null;
  /** 是否大额出金（超二级审批阈值）：一审通过后进入二审待复核 */
  requireSecondary?: boolean;
}

export const withdrawStatusText: Record<WithdrawReview['status'], string> = {
  pending: '申请中',
  approved: '汇款中',
  rejected: '已拒绝',
  secondary_pending: '待二审（审核中）',
  frozen_fail: '已拒绝（金额已解冻）',
};

export const withdrawStatusTone: Record<WithdrawReview['status'], 'yellow' | 'green' | 'red' | 'slate'> = {
  pending: 'yellow',
  approved: 'green',
  rejected: 'red',
  secondary_pending: 'yellow',
  frozen_fail: 'red',
};

// 出金当前仅支持 Visa 信用卡原卡退回（OCT）：退回卡须与该用户入金使用的 Visa 卡一致
export const mockWithdrawReviews: WithdrawReview[] = [
  { id: 1501, userId: 1001, nickname: 'Nguyễn Văn A', orderNo: 'WD20261103K7M4X9Q2', amount: 500, fee: 5, actualAmount: 495, cardNumber: '**** **** **** 4821', cardHolder: 'NGUYEN VAN A', issuer: 'Vietcombank', acquirer: 'Stripe', octTxnId: null, cardMatch: true, appliedTime: '2026-11-03 09:40:00', status: 'pending', reason: null, reviewerId: null, note: null },
  { id: 1502, userId: 1004, nickname: 'Phạm Minh D', orderNo: 'WD20261028H4R8T2W5', amount: 1000, fee: 10, actualAmount: 990, cardNumber: '**** **** **** 9902', cardHolder: 'PHAM MINH D', issuer: 'BIDV', acquirer: 'Adyen', octTxnId: null, cardMatch: true, appliedTime: '2026-10-28 14:20:00', status: 'approved', reason: null, reviewerId: 1, note: 'OCT 原卡退回待财务打款' },
  { id: 1503, userId: 1006, nickname: 'Vũ Đạt F', orderNo: 'WD20261020P6N2C8V4', amount: 100, fee: 1, actualAmount: 99, cardNumber: '**** **** **** 5510', cardHolder: 'VU DAT F', issuer: 'VietinBank', acquirer: 'Stripe', octTxnId: null, cardMatch: false, appliedTime: '2026-10-20 18:05:00', status: 'rejected', reason: '退回卡与入金卡不一致，且未通过身份审核，暂不可出金', reviewerId: 2, note: null },
  { id: 1504, userId: 1002, nickname: 'Trần Thị B', orderNo: 'WD20261012M3K7D5B9', amount: 300, fee: 3, actualAmount: 297, cardNumber: '**** **** **** 7733', cardHolder: 'TRAN THI B', issuer: 'Techcombank', acquirer: 'Stripe', octTxnId: 'OCT-20261013-000208', cardMatch: true, appliedTime: '2026-10-12 10:30:00', status: 'frozen_fail', reason: 'OCT 原卡退回失败（发卡行拒收），金额已解冻退回账户余额', reviewerId: 2, note: null },
];

/* ============ 前端数据配置 ============ */
/* 本周交易榜配置数据已迁移至 mock/leaderboards.ts（按周 × 三榜单组织，支持未来周预配置与表格导入） */

export interface DepositFeedItem {
  id: number;
  /** 展示时间（HH:mm，前端轮播文案开头的时间） */
  time: string;
  /** 匿名展示名，如 138****22、张** */
  maskedName: string;
  /** 国籍（前端按用户地区展示） */
  nationality: string;
  /** 金额币种代码（对应 depositFeedCurrencyOptions，文案按「符号 金额 代码」拼装） */
  currency: string;
  /** 入金金额（按配置币种计价） */
  amount: number;
  /** 已解锁奖励金额（同币种，演示口径通常为入金额度的 10 倍） */
  rewardAmount: number;
  /** 展示顺序（前端按此顺序循环轮播） */
  displayOrder: number;
  enabled: boolean;
  createdTime: string;
}

/** 轮播国籍选项：与后台「开户国家配置」supported 国家保持一致（存 ISO 3166-1 alpha-2 代码，语言中立；前端按代码映射国旗） */
export interface DepositFeedNationalityOption {
  value: string;
  label: string;
}

export const depositFeedNationalityOptions: DepositFeedNationalityOption[] = [
  { value: 'AE', label: '阿联酋' }, { value: 'AR', label: '阿根廷' }, { value: 'AU', label: '澳大利亚' },
  { value: 'BD', label: '孟加拉国' }, { value: 'BH', label: '巴林' }, { value: 'BN', label: '文莱' },
  { value: 'BR', label: '巴西' }, { value: 'BW', label: '博茨瓦纳' }, { value: 'CA', label: '加拿大' },
  { value: 'CH', label: '瑞士' }, { value: 'CL', label: '智利' }, { value: 'CN', label: '中国大陆' },
  { value: 'CO', label: '哥伦比亚' }, { value: 'CR', label: '哥斯达黎加' }, { value: 'CZ', label: '捷克' },
  { value: 'DE', label: '德国' }, { value: 'DK', label: '丹麦' }, { value: 'DO', label: '多米尼加' },
  { value: 'EC', label: '厄瓜多尔' }, { value: 'EG', label: '埃及' }, { value: 'ES', label: '西班牙' },
  { value: 'FR', label: '法国' }, { value: 'GB', label: '英国' }, { value: 'GH', label: '加纳' },
  { value: 'HK', label: '中国香港' }, { value: 'ID', label: '印度尼西亚' }, { value: 'IL', label: '以色列' },
  { value: 'IN', label: '印度' }, { value: 'IQ', label: '伊拉克' }, { value: 'IT', label: '意大利' },
  { value: 'JO', label: '约旦' }, { value: 'JP', label: '日本' }, { value: 'KE', label: '肯尼亚' },
  { value: 'KG', label: '吉尔吉斯斯坦' }, { value: 'KH', label: '柬埔寨' }, { value: 'KR', label: '韩国' },
  { value: 'KW', label: '科威特' }, { value: 'KZ', label: '哈萨克斯坦' }, { value: 'LA', label: '老挝' },
  { value: 'LK', label: '斯里兰卡' }, { value: 'MA', label: '摩洛哥' }, { value: 'MD', label: '摩尔多瓦' },
  { value: 'MG', label: '马达加斯加' }, { value: 'MM', label: '缅甸' }, { value: 'MN', label: '蒙古' },
  { value: 'MO', label: '中国澳门' }, { value: 'MX', label: '墨西哥' }, { value: 'MY', label: '马来西亚' },
  { value: 'MZ', label: '莫桑比克' }, { value: 'NA', label: '纳米比亚' }, { value: 'NG', label: '尼日利亚' },
  { value: 'NL', label: '荷兰' }, { value: 'NO', label: '挪威' }, { value: 'NP', label: '尼泊尔' },
  { value: 'NZ', label: '新西兰' }, { value: 'OM', label: '阿曼' }, { value: 'PE', label: '秘鲁' },
  { value: 'PH', label: '菲律宾' }, { value: 'PK', label: '巴基斯坦' }, { value: 'PL', label: '波兰' },
  { value: 'PY', label: '巴拉圭' }, { value: 'QA', label: '卡塔尔' }, { value: 'RO', label: '罗马尼亚' },
  { value: 'RW', label: '卢旺达' }, { value: 'SA', label: '沙特阿拉伯' }, { value: 'SE', label: '瑞典' },
  { value: 'SG', label: '新加坡' }, { value: 'SV', label: '萨尔瓦多' }, { value: 'TH', label: '泰国' },
  { value: 'TJ', label: '塔吉克斯坦' }, { value: 'TR', label: '土耳其' }, { value: 'TW', label: '中国台湾' },
  { value: 'TZ', label: '坦桑尼亚' }, { value: 'UG', label: '乌干达' }, { value: 'UY', label: '乌拉圭' },
  { value: 'UZ', label: '乌兹别克斯坦' }, { value: 'VN', label: '越南' }, { value: 'ZA', label: '南非' },
  { value: 'ZM', label: '赞比亚' }, { value: 'ZW', label: '津巴布韦' },
];

/** 轮播金额支持配置的币种（符号 + 代码，文案如 $5,000.00 USD / ₫120,000,000.00 VND） */
export interface DepositFeedCurrency {
  code: string;
  symbol: string;
}

export const depositFeedCurrencyOptions: DepositFeedCurrency[] = [
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
  { code: 'JPY', symbol: '¥' },
  { code: 'CNY', symbol: '¥' },
  { code: 'HKD', symbol: 'HK$' },
  { code: 'MOP', symbol: 'MOP$' },
  { code: 'TWD', symbol: 'NT$' },
  { code: 'KRW', symbol: '₩' },
  { code: 'SGD', symbol: 'S$' },
  { code: 'AUD', symbol: 'A$' },
  { code: 'CAD', symbol: 'C$' },
  { code: 'NZD', symbol: 'NZ$' },
  { code: 'CHF', symbol: 'Fr' },
  { code: 'THB', symbol: '฿' },
  { code: 'VND', symbol: '₫' },
  { code: 'IDR', symbol: 'Rp' },
  { code: 'MYR', symbol: 'RM' },
  { code: 'PHP', symbol: '₱' },
  { code: 'INR', symbol: '₹' },
  { code: 'PKR', symbol: '₨' },
  { code: 'BDT', symbol: '৳' },
  { code: 'LKR', symbol: 'Rs' },
  { code: 'NPR', symbol: 'Rs' },
  { code: 'KHR', symbol: '៛' },
  { code: 'LAK', symbol: '₭' },
  { code: 'MMK', symbol: 'K' },
  { code: 'BND', symbol: 'B$' },
  { code: 'KZT', symbol: '₸' },
  { code: 'UZS', symbol: "so'm" },
  { code: 'KGS', symbol: '⃀' },
  { code: 'TJS', symbol: 'SM' },
  { code: 'MNT', symbol: '₮' },
  { code: 'AED', symbol: 'د.إ' },
  { code: 'SAR', symbol: '﷼' },
  { code: 'QAR', symbol: 'ر.ق' },
  { code: 'KWD', symbol: 'د.ك' },
  { code: 'BHD', symbol: '.د.ب' },
  { code: 'OMR', symbol: 'ر.ع.' },
  { code: 'JOD', symbol: 'د.ا' },
  { code: 'ILS', symbol: '₪' },
  { code: 'IQD', symbol: 'ع.د' },
  { code: 'EGP', symbol: 'E£' },
  { code: 'MAD', symbol: 'DH' },
  { code: 'NGN', symbol: '₦' },
  { code: 'GHS', symbol: '₵' },
  { code: 'KES', symbol: 'KSh' },
  { code: 'TZS', symbol: 'TSh' },
  { code: 'UGX', symbol: 'USh' },
  { code: 'RWF', symbol: 'FRw' },
  { code: 'ZMW', symbol: 'ZK' },
  { code: 'BWP', symbol: 'P' },
  { code: 'NAD', symbol: 'N$' },
  { code: 'MZN', symbol: 'MT' },
  { code: 'MGA', symbol: 'Ar' },
  { code: 'ZAR', symbol: 'R' },
  { code: 'TRY', symbol: '₺' },
  { code: 'ARS', symbol: '$' },
  { code: 'CLP', symbol: '$' },
  { code: 'COP', symbol: '$' },
  { code: 'PEN', symbol: 'S/' },
  { code: 'BRL', symbol: 'R$' },
  { code: 'MXN', symbol: 'Mex$' },
  { code: 'PYG', symbol: '₲' },
  { code: 'UYU', symbol: '$U' },
  { code: 'DOP', symbol: 'RD$' },
  { code: 'CRC', symbol: '₡' },
  { code: 'PLN', symbol: 'zł' },
  { code: 'CZK', symbol: 'Kč' },
  { code: 'RON', symbol: 'lei' },
  { code: 'SEK', symbol: 'kr' },
  { code: 'NOK', symbol: 'kr' },
  { code: 'DKK', symbol: 'kr' },
  { code: 'MDL', symbol: 'L' },
];

export const mockDepositFeed: DepositFeedItem[] = [
  { id: 1, time: '14:32', maskedName: '138****22', nationality: 'VN', currency: 'USD', amount: 5000, rewardAmount: 50000, displayOrder: 1, enabled: true, createdTime: '2026-11-03 08:30:00' },
  { id: 2, time: '14:25', maskedName: 'L***', nationality: 'VN', currency: 'VND', amount: 120000000, rewardAmount: 1200000000, displayOrder: 2, enabled: true, createdTime: '2026-11-03 07:50:00' },
  { id: 3, time: '14:18', maskedName: '花***', nationality: 'CN', currency: 'USD', amount: 3000, rewardAmount: 30000, displayOrder: 3, enabled: true, createdTime: '2026-11-02 22:10:00' },
  { id: 4, time: '14:11', maskedName: 'Som***', nationality: 'TH', currency: 'USD', amount: 50000, rewardAmount: 500000, displayOrder: 4, enabled: true, createdTime: '2026-11-02 20:05:00' },
  { id: 5, time: '14:04', maskedName: 'Min***', nationality: 'ID', currency: 'USD', amount: 8000, rewardAmount: 80000, displayOrder: 5, enabled: true, createdTime: '2026-11-02 19:40:00' },
  { id: 6, time: '13:57', maskedName: '阿**', nationality: 'CN', currency: 'USD', amount: 20000, rewardAmount: 200000, displayOrder: 6, enabled: true, createdTime: '2026-11-02 18:22:00' },
  { id: 7, time: '13:50', maskedName: 'K***', nationality: 'PH', currency: 'USD', amount: 15000, rewardAmount: 150000, displayOrder: 7, enabled: true, createdTime: '2026-11-01 21:15:00' },
  { id: 8, time: '13:43', maskedName: 'T***', nationality: 'IN', currency: 'USD', amount: 35000, rewardAmount: 350000, displayOrder: 8, enabled: false, createdTime: '2026-11-01 20:30:00' },
];

/* ============ 行情管理 ============ */

/** 品种后台支持的多语言（编辑语种，与 APP 全量 18 语一致；菲律宾语以 fil 提交，后端映射 description_ph 存储列） */
export const instrumentLanguages = [
  'en', 'vi', 'th', 'ms', 'id', 'fil', 'es', 'pt', 'ar', 'tr', 'ru', 'hi', 'ko', 'ja', 'bn', 'ur', 'zh-CN', 'zh-TW',
] as const;
export type InstrumentLang = (typeof instrumentLanguages)[number];

export const instrumentLangText: Record<InstrumentLang, string> = {
  en: '英语',
  vi: '越南语',
  th: '泰语',
  ms: '马来语',
  id: '印尼语',
  fil: '菲律宾语',
  es: '西班牙语',
  pt: '葡萄牙语',
  ar: '阿拉伯语',
  tr: '土耳其语',
  ru: '俄语',
  hi: '印地语',
  ko: '韩语',
  ja: '日语',
  bn: '孟加拉语',
  ur: '乌尔都语',
  'zh-CN': '简体中文',
  'zh-TW': '繁体中文',
};

export type LangText = Record<InstrumentLang, string>;

/** 以 zh-CN / en 为回退，快速构造全语言文案 */
const fillLang = (partial: Partial<Record<InstrumentLang, string>>): LangText => {
  const fallback = partial['zh-CN'] ?? partial.en ?? '';
  return Object.fromEntries(
    instrumentLanguages.map((lang) => [lang, partial[lang] ?? fallback]),
  ) as LangText;
};

export interface FaqItem {
  id: number;
  q: LangText;
  a: LangText;
}

/** 交易时段：一天可休市；交易时支持上午、下午两段配置 */
export interface TradingSegment {
  enabled: boolean;
  start: string; // HH:MM，可写「次日05:00」表示跨日
  end: string;
}

export interface TradingDay {
  closed: boolean;
  morning: TradingSegment;
  afternoon: TradingSegment;
}

export type WeekKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export const weekKeys: WeekKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const weekText: Record<WeekKey, string> = {
  mon: '周一', tue: '周二', wed: '周三', thu: '周四', fri: '周五', sat: '周六', sun: '周日',
};

export type TradingHours = Record<WeekKey, TradingDay>;

const mkTdk = (partial: Partial<Record<InstrumentLang, { title: string; description: string; keywords: string }>>) => {
  const fallback = partial['zh-CN'] ?? partial.en ?? { title: '', description: '', keywords: '' };
  return Object.fromEntries(
    instrumentLanguages.map((lang) => [lang, partial[lang] ?? fallback]),
  ) as Record<InstrumentLang, { title: string; description: string; keywords: string }>;
};

const closedDay = (): TradingDay => ({
  closed: true,
  morning: { enabled: false, start: '00:00', end: '00:00' },
  afternoon: { enabled: false, start: '00:00', end: '00:00' },
});

const seg = (start: string, end: string): TradingSegment => ({ enabled: true, start, end });

const weekdayHours = (): TradingHours => ({
  mon: { closed: false, morning: seg('06:00', '12:00'), afternoon: seg('13:00', '次日05:00') },
  tue: { closed: false, morning: seg('06:00', '12:00'), afternoon: seg('13:00', '次日05:00') },
  wed: { closed: false, morning: seg('06:00', '12:00'), afternoon: seg('13:00', '次日05:00') },
  thu: { closed: false, morning: seg('06:00', '12:00'), afternoon: seg('13:00', '次日05:00') },
  fri: { closed: false, morning: seg('06:00', '12:00'), afternoon: seg('13:00', '次日05:00') },
  sat: closedDay(),
  sun: closedDay(),
});

const fullDayHours = (): TradingHours => ({
  mon: { closed: false, morning: seg('00:00', '12:00'), afternoon: seg('12:00', '24:00') },
  tue: { closed: false, morning: seg('00:00', '12:00'), afternoon: seg('12:00', '24:00') },
  wed: { closed: false, morning: seg('00:00', '12:00'), afternoon: seg('12:00', '24:00') },
  thu: { closed: false, morning: seg('00:00', '12:00'), afternoon: seg('12:00', '24:00') },
  fri: { closed: false, morning: seg('00:00', '12:00'), afternoon: seg('12:00', '24:00') },
  sat: { closed: false, morning: seg('00:00', '12:00'), afternoon: seg('12:00', '24:00') },
  sun: { closed: false, morning: seg('00:00', '12:00'), afternoon: seg('12:00', '24:00') },
});

const usStockHours = (): TradingHours => ({
  mon: { closed: false, morning: { enabled: false, start: '00:00', end: '00:00' }, afternoon: seg('21:30', '次日04:00') },
  tue: { closed: false, morning: { enabled: false, start: '00:00', end: '00:00' }, afternoon: seg('21:30', '次日04:00') },
  wed: { closed: false, morning: { enabled: false, start: '00:00', end: '00:00' }, afternoon: seg('21:30', '次日04:00') },
  thu: { closed: false, morning: { enabled: false, start: '00:00', end: '00:00' }, afternoon: seg('21:30', '次日04:00') },
  fri: { closed: false, morning: { enabled: false, start: '00:00', end: '00:00' }, afternoon: seg('21:30', '次日04:00') },
  sat: closedDay(),
  sun: closedDay(),
});

/** 交易时间摘要（列表展示用） */
export const tradingHoursSummary = (hours: TradingHours): string => {
  const segText = (s: TradingSegment) => (s.enabled ? `${s.start}-${s.end}` : '');
  const sig = (d: TradingDay) => {
    if (d.closed) return 'closed';
    const parts = [
      d.morning.enabled ? `上午${segText(d.morning)}` : '',
      d.afternoon.enabled ? `下午${segText(d.afternoon)}` : '',
    ].filter(Boolean);
    return parts.join(',') || 'closed';
  };
  const parts: string[] = [];
  let i = 0;
  while (i < weekKeys.length) {
    let j = i;
    while (j + 1 < weekKeys.length && sig(hours[weekKeys[j + 1]]) === sig(hours[weekKeys[i]])) j += 1;
    const label =
      i === j ? weekText[weekKeys[i]] : `${weekText[weekKeys[i]]}至${weekText[weekKeys[j]]}`;
    const d = hours[weekKeys[i]];
    parts.push(d.closed ? `${label} 休市` : `${label} ${sig(d)}`);
    i = j + 1;
  }
  return parts.join(' · ');
};

/** 品种休市状态（聚合自交易日历） */
export type InstrumentHolidayStatus = 'none' | 'ongoing' | 'upcoming';

export interface InstrumentInfo {
  id: number;
  symbol: string;
  category: 'commodity' | 'forex' | 'crypto' | 'index' | 'stock';
  logo: string;
  /** 品种图标（emoji，APP 市场列表展示） 目标接口：GET /admin/market/instruments */
  icon: string;
  /** 分类内展示排序，越小越靠前 目标接口：GET /admin/market/instruments */
  sortOrder: number;
  /** 是否可交易（聚合自品种交易配置，由 GET /admin/market/instruments 服务端联表返回） */
  tradingEnabled: boolean;
  /** 休市状态（聚合自交易日历，由 GET /admin/market/instruments 服务端联表返回：none=正常 / ongoing=休市中 / upcoming=即将休市） */
  holidayStatus: InstrumentHolidayStatus;
  names: LangText;
  tdk: Record<InstrumentLang, { title: string; description: string; keywords: string }>;
  info: LangText;
  faqs: FaqItem[];
  tradingHours: TradingHours;
  updatedAt: string;
}

export const instrumentCategoryText: Record<InstrumentInfo['category'], string> = {
  commodity: '商品',
  forex: '外汇',
  crypto: '加密货币',
  index: '指数',
  stock: '股票',
};

let faqSeed = 100;
const mkFaq = (q: Partial<Record<InstrumentLang, string>>, a: Partial<Record<InstrumentLang, string>>): FaqItem => ({
  id: (faqSeed += 1),
  q: fillLang(q),
  a: fillLang(a),
});

export const mockInstruments: InstrumentInfo[] = [
  {
    id: 1, symbol: 'XAUUSD', category: 'commodity', logo: '',
    icon: '🥇', sortOrder: 1, tradingEnabled: true, holidayStatus: 'none',
    names: fillLang({ 'zh-CN': '黄金', 'zh-TW': '黃金', vi: 'Vàng', en: 'Gold', th: 'ทองคำ', ms: 'Emas', id: 'Emas' }),
    tdk: mkTdk({
      'zh-CN': { title: '黄金交易 | JPM Trading', description: '参与全球黄金现货价差合约交易，5 美元即可起投', keywords: '黄金, XAUUSD, 现货黄金' },
      'zh-TW': { title: '黃金交易 | JPM Trading', description: '參與全球黃金現貨價差合約交易，5 美元即可起投', keywords: '黃金, XAUUSD, 現貨黃金' },
      en: { title: 'Gold Trading | JPM Trading', description: 'Trade spot gold CFDs from as low as 5 USD', keywords: 'gold, XAUUSD, spot gold' },
    }),
    info: fillLang({ 'zh-CN': '黄金/美元价差合约，跟随国际现货金价波动，结算货币 USD。', 'zh-TW': '黃金/美元價差合約，跟隨國際現貨金價波動，結算貨幣 USD。', en: 'Gold/USD CFD tracking international spot gold, settled in USD.' }),
    faqs: [
      mkFaq(
        { 'zh-CN': '黄金的交易时间是什么时候？', 'zh-TW': '黃金的交易時間是什麼時候？', en: 'When can I trade gold?' },
        { 'zh-CN': '工作日 06:00 - 次日05:00（GMT+7），每日 05:00-06:00 结算暂停', 'en': 'Weekdays 06:00 - next day 05:00 (GMT+7), settlement pause 05:00-06:00 daily' },
      ),
      mkFaq(
        { 'zh-CN': '最小交易金额是多少？', 'en': 'What is the minimum trade size?' },
        { 'zh-CN': '5 USD 起投，支持赠金混合出资', 'en': 'From 5 USD, bonus funds can be combined' },
      ),
    ],
    tradingHours: weekdayHours(),
    updatedAt: '2026-10-28 15:00:00',
  },
  {
    id: 2, symbol: 'BTCUSD', category: 'crypto', logo: '',
    // 11-20 行情源年度维护（交易日历 id 2001）尚未开始，展示「即将休市」
    icon: '₿', sortOrder: 1, tradingEnabled: true, holidayStatus: 'upcoming',
    names: fillLang({ 'zh-CN': '比特币', 'zh-TW': '比特幣', vi: 'Bitcoin', en: 'Bitcoin', th: 'บิตคอยน์' }),
    tdk: mkTdk({
      'zh-CN': { title: '比特币交易 | JPM Trading', description: '7×24 小时比特币涨跌交易，免钱包持有', keywords: '比特币, BTC, 加密货币' },
      'zh-TW': { title: '比特幣交易 | JPM Trading', description: '7×24 小時比特幣漲跌交易，免錢包持有', keywords: '比特幣, BTC, 加密貨幣' },
      en: { title: 'Bitcoin Trading | JPM Trading', description: '24/7 Bitcoin up/down trading, no wallet needed', keywords: 'bitcoin, BTC, crypto' },
    }),
    info: fillLang({ 'zh-CN': '比特币/美元价差合约，7×24 小时交易，周末正常报价。', 'en': 'BTC/USD CFD, 24/7 trading with weekend quotes.' }),
    faqs: [
      mkFaq(
        { 'zh-CN': '比特币周末可以交易吗？', 'en': 'Can I trade Bitcoin on weekends?' },
        { 'zh-CN': '可以，加密货币品种 7×24 小时不间断报价', 'en': 'Yes, crypto instruments quote 24/7' },
      ),
    ],
    tradingHours: fullDayHours(),
    updatedAt: '2026-10-20 11:20:00',
  },
  {
    id: 3, symbol: 'EURUSD', category: 'forex', logo: '',
    icon: '💱', sortOrder: 1, tradingEnabled: true, holidayStatus: 'none',
    names: fillLang({ 'zh-CN': '欧元/美元', 'zh-TW': '歐元/美元', vi: 'EUR/USD', en: 'EUR/USD' }),
    tdk: mkTdk({
      'zh-CN': { title: '欧元/美元交易 | JPM Trading', description: '全球流动性最高的外汇货币对', keywords: '欧元, 美元, 外汇' },
      en: { title: 'EUR/USD Trading | JPM Trading', description: 'The most liquid FX pair in the world', keywords: 'eur, usd, forex' },
    }),
    info: fillLang({ 'zh-CN': '欧元兑美元主流动货币对，点差低、流动性高。', 'en': 'Major EUR/USD pair with tight spreads and deep liquidity.' }),
    faqs: [
      mkFaq(
        { 'zh-CN': '外汇品种结算时间是？', 'en': 'When do FX positions settle?' },
        { 'zh-CN': '纽约收盘后结算，工作日 05:00-06:00（GMT+7）休市', 'en': 'Settled after NY close; weekdays 05:00-06:00 (GMT+7) closed' },
      ),
    ],
    tradingHours: weekdayHours(),
    updatedAt: '2026-10-15 09:10:00',
  },
  {
    id: 4, symbol: 'US30', category: 'index', logo: '',
    // 11-26~27 美国感恩节休市（交易日历 id 2002）尚未开始，展示「即将休市」
    icon: '📈', sortOrder: 1, tradingEnabled: true, holidayStatus: 'upcoming',
    names: fillLang({ 'zh-CN': '道琼斯指数', 'zh-TW': '道瓊斯指數', vi: 'Dow Jones', en: 'Dow Jones 30' }),
    tdk: mkTdk({
      'zh-CN': { title: '道琼斯指数交易 | JPM Trading', description: '美股三大指数涨跌交易', keywords: '道琼斯, US30, 指数' },
      en: { title: 'Dow Jones 30 Trading | JPM Trading', description: 'Trade US index CFDs up/down', keywords: 'dow, us30, index' },
    }),
    info: fillLang({ 'zh-CN': '道琼斯工业平均指数价差合约，跟随美股交易时段。', 'en': 'Dow Jones Industrial Average CFD following US session.' }),
    faqs: [
      mkFaq(
        { 'zh-CN': '指数品种几点开盘？', 'en': 'When does the index market open?' },
        { 'zh-CN': '跟随美股时段 21:30 - 次日04:00（GMT+7，冬令时顺延一小时）', 'en': 'Follows US session 21:30 - next day 04:00 (GMT+7)' },
      ),
    ],
    tradingHours: usStockHours(),
    updatedAt: '2026-10-12 17:30:00',
  },
  {
    id: 5, symbol: 'AAPL', category: 'stock', logo: '',
    // 交易配置已下架（见 mockTradingConfigs）+ 11-26~27 感恩节即将休市（交易日历 id 2002）
    icon: '🍎', sortOrder: 1, tradingEnabled: false, holidayStatus: 'upcoming',
    names: fillLang({ 'zh-CN': '苹果', 'zh-TW': '蘋果', vi: 'Apple', en: 'Apple Inc.' }),
    tdk: mkTdk({
      'zh-CN': { title: '苹果股票交易 | JPM Trading', description: '美股个股免佣金涨跌交易', keywords: '苹果, AAPL, 美股' },
      en: { title: 'Apple Stock Trading | JPM Trading', description: 'Commission-free US stock up/down trading', keywords: 'apple, aapl, us stock' },
    }),
    info: fillLang({ 'zh-CN': '苹果公司（NASDAQ: AAPL）价差合约。', 'en': 'Apple Inc. (NASDAQ: AAPL) CFD.' }),
    faqs: [
      mkFaq(
        { 'zh-CN': '个股会分红吗？', 'en': 'Do I receive dividends?' },
        { 'zh-CN': '价差合约不享受分红，除息日报价会相应调整', 'en': 'CFDs carry no dividends; quotes adjust on ex-dividend date' },
      ),
    ],
    tradingHours: usStockHours(),
    updatedAt: '2026-10-10 10:00:00',
  },
];

/** 赔率分档：按单笔投入金额区间差异化赔率 目标接口：GET /admin/market/trading-configs */
export interface PayoutTier {
  id: number;
  /** 金额下限（USD，含） */
  minAmount: number;
  /** 金额上限（USD，null 表示上不封顶） */
  maxAmount: number | null;
  /** 该档赔率（胜方收益率，如 0.85） */
  payoutRate: number;
  /** 备注（可选） */
  note?: string;
}

/** 风控参数（USD 限额） 目标接口：GET /admin/market/trading-configs */
export interface TradingRiskParams {
  /** 单用户单品种持仓敞口上限：超出后禁止该用户继续开仓 */
  userExposureLimit: number;
  /** 单用户单品种日亏损上限：触发后当日禁止开仓并推送提醒 */
  dailyLossLimit: number;
  /** 平台单品种净敞口上限：超限暂停开新仓 */
  platformNetExposureLimit: number;
}

export interface InstrumentTradingConfig {
  symbol: string;
  /** 品种名称（后端返回，来自品种信息管理 nameCn） */
  name?: string;
  /** 品种类型（后端返回，来自品种信息管理） */
  category?: InstrumentInfo['category'];
  /** 各币种默认投资金额（APP 下单页按账户币种取默认下单金额） */
  defaultInvestment?: Record<string, number>;
  enabled: boolean;
  payoutRate: number; // 基础赔率（胜方收益率，未命中赔率分档时使用）
  /** 赔率分档：按单笔投入金额区间差异化赔率，未命中任何分档时使用基础赔率 payoutRate */
  payoutTiers: PayoutTier[];
  /** 风控参数：单用户敞口 / 日亏损 / 平台净敞口上限（USD） */
  riskParams: TradingRiskParams;
  /** 变更生效方式：当前固定 immediate（立即生效）；已开仓订单按开仓时配置快照锁定结算 */
  effectiveMode: 'immediate' | 'scheduled';
  /** 最后变更时间 */
  updatedAt: string;
  /** 最后变更操作人 */
  updatedBy: string;
  durationOptions: number[]; // 可选到期时长（秒）：预设 15/30/60/180/300/600/900/1800（15秒~30分钟）
  minInvestment: number; // USD
  maxInvestment: number;
  defaultDurationSeconds: number; // 默认倒计时时长（秒，须在 durationOptions 内）
  priceDecimals: number; // 行情小数位
  /** 品种行情价格步长（触发价输入框 +/- 按钮步进；0 或缺省 = 按行情小数位自动推导） */
  priceStep?: number;
  quoteSource: string;
  staleAlert: boolean; // 报价失效告警
  quoteStaleSeconds: number; // 行情失效判定阈值（秒），超时前端显示断联提示
  orderCutoffSeconds: number; // 休市截单提前量（秒）：品种休市截止前 N 秒停止接收新订单（进行中订单照常结算）
  settlementPrice: 'last' | 'close'; // 结算价口径：最后更新价 / 收盘价
  allowBonus: boolean; // 允许赠金混合出资
  allowDemo: boolean; // 支持模拟账户交易
}

const cfg = (symbol: string, enabled: boolean, payoutRate: number, min: number, max: number, duration: number, expiry: number[], decimals: number, quoteSource: string, staleAlert: boolean, extra: Partial<InstrumentTradingConfig> = {}): InstrumentTradingConfig => ({
  symbol,
  enabled,
  payoutRate,
  // 以下四项为类型兜底默认值，各品种均在下方 mockTradingConfigs 中显式覆盖
  payoutTiers: [],
  riskParams: { userExposureLimit: 0, dailyLossLimit: 0, platformNetExposureLimit: 0 },
  effectiveMode: 'immediate',
  updatedAt: '',
  updatedBy: '',
  durationOptions: expiry,
  minInvestment: min,
  maxInvestment: max,
  defaultDurationSeconds: duration,
  priceDecimals: decimals,
  quoteSource,
  staleAlert,
  quoteStaleSeconds: 30,
  orderCutoffSeconds: 5,
  settlementPrice: 'last',
  allowBonus: true,
  allowDemo: true,
  ...extra,
});

/** 到期时长展示格式：<60 秒显示「X 秒」，≥60 秒显示「X 分钟」 */
export const formatDurationSeconds = (seconds: number): string =>
  seconds < 60 ? `${seconds} 秒` : `${seconds % 60 === 0 ? seconds / 60 : (seconds / 60).toFixed(1)} 分钟`;

/** 平台预设到期时长选项（秒）：15秒、30秒、1分钟、3分钟、5分钟、10分钟、15分钟、30分钟 */
export const PRESET_DURATION_SECONDS = [15, 30, 60, 180, 300, 600, 900, 1800];

export const mockTradingConfigs: InstrumentTradingConfig[] = [
  cfg('XAUUSD', true, 0.85, 5, 5000, 30, [15, 30, 60, 180, 300, 600, 900, 1800], 2, '主行情源 A', true, {
    payoutTiers: [
      { id: 1, minAmount: 5, maxAmount: 500, payoutRate: 0.85, note: '小额档' },
      { id: 2, minAmount: 500, maxAmount: 2000, payoutRate: 0.82, note: '中额档' },
      { id: 3, minAmount: 2000, maxAmount: null, payoutRate: 0.78, note: '大额档' },
    ],
    riskParams: { userExposureLimit: 10000, dailyLossLimit: 2000, platformNetExposureLimit: 500000 },
    effectiveMode: 'immediate',
    updatedAt: '2026-11-05 10:20:00',
    updatedBy: '王思颖',
  }),
  cfg('BTCUSD', true, 0.85, 5, 3000, 30, [15, 30, 60, 180, 300, 600, 900, 1800], 2, '主行情源 A', true, {
    payoutTiers: [
      { id: 1, minAmount: 5, maxAmount: 500, payoutRate: 0.85, note: '小额档' },
      { id: 2, minAmount: 500, maxAmount: 1500, payoutRate: 0.82, note: '中额档' },
      { id: 3, minAmount: 1500, maxAmount: null, payoutRate: 0.78, note: '大额档' },
    ],
    riskParams: { userExposureLimit: 8000, dailyLossLimit: 1500, platformNetExposureLimit: 300000 },
    effectiveMode: 'immediate',
    updatedAt: '2026-11-04 16:45:00',
    updatedBy: '李承泽',
    quoteStaleSeconds: 15,
  }),
  cfg('EURUSD', true, 0.82, 5, 5000, 30, [15, 30, 60, 180, 300, 600, 900, 1800], 4, '主行情源 A', true, {
    payoutTiers: [
      { id: 1, minAmount: 5, maxAmount: 1000, payoutRate: 0.82, note: '常规档' },
      { id: 2, minAmount: 1000, maxAmount: null, payoutRate: 0.78, note: '大额档' },
    ],
    riskParams: { userExposureLimit: 10000, dailyLossLimit: 2000, platformNetExposureLimit: 400000 },
    effectiveMode: 'immediate',
    updatedAt: '2026-11-03 09:30:00',
    updatedBy: '王思颖',
  }),
  cfg('US30', true, 0.80, 10, 2000, 30, [15, 30, 60, 180, 300, 600, 900, 1800], 1, '主行情源 B', false, {
    payoutTiers: [
      { id: 1, minAmount: 10, maxAmount: 500, payoutRate: 0.80, note: '小额档' },
      { id: 2, minAmount: 500, maxAmount: 1000, payoutRate: 0.77, note: '中额档' },
      { id: 3, minAmount: 1000, maxAmount: null, payoutRate: 0.74, note: '大额档' },
    ],
    riskParams: { userExposureLimit: 6000, dailyLossLimit: 1200, platformNetExposureLimit: 200000 },
    effectiveMode: 'immediate',
    updatedAt: '2026-11-02 14:10:00',
    updatedBy: '张伟',
    allowDemo: false,
  }),
  cfg('AAPL', false, 0.75, 10, 1000, 30, [15, 30, 60, 180, 300, 600, 900, 1800], 2, '主行情源 B', false, {
    payoutTiers: [
      { id: 1, minAmount: 10, maxAmount: 500, payoutRate: 0.75, note: '常规档' },
      { id: 2, minAmount: 500, maxAmount: null, payoutRate: 0.72, note: '大额档' },
    ],
    riskParams: { userExposureLimit: 4000, dailyLossLimit: 800, platformNetExposureLimit: 150000 },
    effectiveMode: 'immediate',
    updatedAt: '2026-11-01 11:00:00',
    updatedBy: '李承泽',
    allowBonus: false,
    orderCutoffSeconds: 10,
  }),
];

/* ============ 交易配置变更审计日志（演示数据） ============ */

/** 交易配置变更审计日志 目标接口：GET /admin/market/trading-configs/:symbol/audit */
export interface TradingConfigAuditLog {
  id: number;
  symbol: string;
  /** 变更字段（如 赔率 / 最大单笔金额 / 配置变更） */
  field: string;
  /** 原值摘要 */
  oldValue: string;
  /** 新值摘要 */
  newValue: string;
  /** 操作人 */
  operator: string;
  /** 变更时间 */
  time: string;
  /** 备注（生效方式等） */
  note: string;
}

/** 按品种组织的审计日志演示数据（页面 session 内新增的变更会合并展示） */
const tradingConfigAuditLogs: Record<string, TradingConfigAuditLog[]> = {
  XAUUSD: [
    { id: 1, symbol: 'XAUUSD', field: '赔率', oldValue: '83%', newValue: '85%', operator: '王思颖', time: '2026-11-05 10:20:00', note: '小额档赔率上调，立即生效' },
    { id: 2, symbol: 'XAUUSD', field: '最大单笔金额', oldValue: '4,000 USD', newValue: '5,000 USD', operator: '王思颖', time: '2026-11-05 10:20:00', note: '与赔率调整一并提交' },
    { id: 3, symbol: 'XAUUSD', field: '单用户持仓敞口上限', oldValue: '8,000 USD', newValue: '10,000 USD', operator: '李承泽', time: '2026-11-04 15:00:00', note: '风控限额放宽' },
  ],
  BTCUSD: [
    { id: 1, symbol: 'BTCUSD', field: '行情失效阈值', oldValue: '30 秒', newValue: '15 秒', operator: '李承泽', time: '2026-11-04 16:45:00', note: '加密货币报价频率更高，缩短断联判定' },
    { id: 2, symbol: 'BTCUSD', field: '赔率', oldValue: '84%', newValue: '85%', operator: '王思颖', time: '2026-11-03 11:00:00', note: '基础赔率回调' },
  ],
  EURUSD: [
    { id: 1, symbol: 'EURUSD', field: '默认倒计时时长', oldValue: '60 分钟', newValue: '30 分钟', operator: '王思颖', time: '2026-11-03 09:30:00', note: '短周期订单占比提升' },
    { id: 2, symbol: 'EURUSD', field: '赔率', oldValue: '80%', newValue: '82%', operator: '王思颖', time: '2026-11-02 10:00:00', note: '外观测后上调基础赔率' },
  ],
  US30: [
    { id: 1, symbol: 'US30', field: '最小单笔金额', oldValue: '5 USD', newValue: '10 USD', operator: '张伟', time: '2026-11-02 14:10:00', note: '指数品种起投门槛上调' },
    { id: 2, symbol: 'US30', field: '模拟交易', oldValue: '开启', newValue: '关闭', operator: '张伟', time: '2026-11-02 14:10:00', note: '指数品种暂停模拟账户支持' },
  ],
  AAPL: [
    { id: 1, symbol: 'AAPL', field: '交易状态', oldValue: '可交易', newValue: '已下架', operator: '李承泽', time: '2026-11-01 11:00:00', note: '个股流动性不足，暂时下架' },
    { id: 2, symbol: 'AAPL', field: '赠金混合出资', oldValue: '开启', newValue: '关闭', operator: '李承泽', time: '2026-11-01 11:00:00', note: '下架前同步关闭赠金出资' },
  ],
};

/**
 * 拉取品种交易配置变更审计日志（演示：250ms 延迟回包）。
 * 目标接口：GET /admin/market/trading-configs/:symbol/audit
 */
export const fetchTradingConfigAuditMock = (symbol: string): Promise<TradingConfigAuditLog[]> =>
  new Promise((resolve) => {
    setTimeout(() => resolve(tradingConfigAuditLogs[symbol] ?? []), 250);
  });

export interface QuoteSnapshot {
  symbol: string;
  name: string;
  tradeStatus: 'trading' | 'closed';
  bid: number;
  ask: number;
  dayChangePct: number;
  source: string;
  updatedTime: string;
  /** 上一笔报价时间 */
  prevUpdatedTime: string;
  /** 最新两笔报价之间的时间间隔（毫秒） */
  intervalMs: number;
  status: 'live' | 'stale';
  /** 当前报价延迟（毫秒）：正常品种 50-300；延迟品种 1200-2500；断链品种无延迟读数固定为 0 目标接口：GET /admin/market/quotes */
  latencyMs: number;
  /** 报价链路状态：normal=正常 / delayed=延迟（超过失效阈值但未断链）/ broken=断链 目标接口：GET /admin/market/quotes */
  delayStatus: 'normal' | 'delayed' | 'broken';
}

export const mockQuotes: QuoteSnapshot[] = [
  { symbol: 'XAUUSD', name: '黄金', tradeStatus: 'trading', bid: 2389.20, ask: 2389.85, dayChangePct: 0.52, source: '主行情源 A', updatedTime: '2026-11-03 10:25:00', prevUpdatedTime: '2026-11-03 10:24:57', intervalMs: 2800, status: 'live', latencyMs: 120, delayStatus: 'normal' },
  { symbol: 'BTCUSD', name: '比特币', tradeStatus: 'trading', bid: 71060, ask: 71085, dayChangePct: -1.32, source: '主行情源 A', updatedTime: '2026-11-03 10:25:00', prevUpdatedTime: '2026-11-03 10:24:59', intervalMs: 1200, status: 'live', latencyMs: 85, delayStatus: 'normal' },
  { symbol: 'EURUSD', name: '欧元/美元', tradeStatus: 'trading', bid: 1.0831, ask: 1.0834, dayChangePct: 0.12, source: '主行情源 A', updatedTime: '2026-11-03 10:25:00', prevUpdatedTime: '2026-11-03 10:24:58', intervalMs: 1600, status: 'live', latencyMs: 150, delayStatus: 'normal' },
  { symbol: 'US30', name: '道琼斯指数', tradeStatus: 'trading', bid: 42250, ask: 42258, dayChangePct: 0.31, source: '主行情源 B', updatedTime: '2026-11-03 04:00:00', prevUpdatedTime: '2026-11-03 03:59:57', intervalMs: 3100, status: 'stale', latencyMs: 1850, delayStatus: 'delayed' },
  { symbol: 'AAPL', name: '苹果', tradeStatus: 'closed', bid: 230.45, ask: 230.52, dayChangePct: -0.18, source: '主行情源 B', updatedTime: '2026-11-03 04:00:00', prevUpdatedTime: '2026-11-03 03:59:58', intervalMs: 2200, status: 'stale', latencyMs: 0, delayStatus: 'broken' },
];

/* ============ 订单报价追溯（演示数据） ============ */

/** 订单开仓 / 结算时刻的报价快照追溯 目标接口：GET /admin/market/quotes/order-trace/:orderId */
export interface QuoteOrderTrace {
  /** 订单号 */
  orderNo: string;
  /** 品种代码 */
  symbol: string;
  /** 交易方向：bull=涨 / bear=跌 */
  direction: 'bull' | 'bear';
  /** 开仓时间 */
  openTime: string;
  /** 开仓时刻买价 */
  openBid: number;
  /** 开仓时刻卖价 */
  openAsk: number;
  /** 开仓时刻报价源 */
  openSource: string;
  /** 结算时间 */
  settleTime: string;
  /** 结算时刻买价 */
  settleBid: number;
  /** 结算时刻卖价 */
  settleAsk: number;
  /** 结算时刻报价源 */
  settleSource: string;
  /** 报价链路延迟说明 */
  latencyNote: string;
}

// 预置可追溯订单：T7012 / T7002，其他订单号无快照返回 null
const quoteOrderTraces: QuoteOrderTrace[] = [
  {
    orderNo: 'T7012', symbol: 'XAUUSD', direction: 'bull',
    openTime: '2026-11-04 08:45:12', openBid: 2651.20, openAsk: 2651.85, openSource: '主行情源 A',
    settleTime: '2026-11-04 09:45:12', settleBid: 2657.35, settleAsk: 2658.00, settleSource: '主行情源 A',
    latencyNote: '开仓与结算时刻报价延迟分别为 95ms / 130ms，链路正常，快照完整可追溯',
  },
  {
    orderNo: 'T7002', symbol: 'EURUSD', direction: 'bear',
    openTime: '2026-11-04 14:22:31', openBid: 1.0824, openAsk: 1.0827, openSource: '主行情源 A',
    settleTime: '2026-11-04 14:52:31', settleBid: 1.0831, settleAsk: 1.0834, settleSource: '主行情源 B',
    latencyNote: '开仓时刻行情源切换造成约 1.6 秒延迟（未超过失效阈值），结算时刻链路正常',
  },
];

/**
 * 按订单号追溯开仓 / 结算时刻的报价快照（演示：250ms 延迟回包，未命中返回 null）。
 * 目标接口：GET /admin/market/quotes/order-trace/:orderId
 */
export const fetchQuoteOrderTraceMock = (orderId: string): Promise<QuoteOrderTrace | null> =>
  new Promise((resolve) => {
    const normalized = orderId.trim().toUpperCase();
    setTimeout(() => resolve(quoteOrderTraces.find((item) => item.orderNo === normalized) ?? null), 250);
  });

/* ============ 交易日历（品种假期休市配置） ============ */

/** 演示基准「今天」，与 mockQuotes 日期保持一致 */
export const CALENDAR_DEMO_TODAY = '2026-11-03';

export interface MarketHoliday {
  id: number;
  /** 假期名称 */
  name: string;
  /** 生效范围：all=全部品种，symbol=指定品种（可多选） */
  scope: 'all' | 'symbol';
  /** scope === 'symbol' 时的生效品种列表 */
  symbols: string[];
  /** 休市开始日期（YYYY-MM-DD，含当天） */
  dateStart: string;
  /** 休市结束日期（YYYY-MM-DD，含当天）；临时休市恢复前为 null */
  dateEnd: string | null;
  /** 休市类型：scheduled=预先配置的常规假期；emergency=临时休市（突发事件，立即生效） 目标接口：GET /admin/market/holidays */
  type: 'scheduled' | 'emergency';
  /** 记录状态：active=进行中（未结束）；ended=已结束/已恢复 目标接口：GET /admin/market/holidays */
  status: 'active' | 'ended';
  remark: string;
}

/**
 * 目标接口：GET/POST/PUT/DELETE /admin/market/holidays
 */
export const mockMarketHolidays: MarketHoliday[] = [
  { id: 2001, name: '行情源年度维护', scope: 'symbol', symbols: ['BTCUSD'], dateStart: '2026-11-20', dateEnd: '2026-11-20', type: 'scheduled', status: 'active', remark: '主行情源年度停机维护，加密货币全场休市一日' },
  { id: 2002, name: '美国感恩节休市', scope: 'symbol', symbols: ['US30', 'AAPL'], dateStart: '2026-11-26', dateEnd: '2026-11-27', type: 'scheduled', status: 'active', remark: '感恩节及次日美股相关品种休市，不可开仓' },
  { id: 2003, name: '圣诞节休市', scope: 'all', symbols: [], dateStart: '2026-12-24', dateEnd: '2026-12-26', type: 'scheduled', status: 'active', remark: '全球主要市场休市，全部品种停止开仓' },
  { id: 2004, name: '元旦休市', scope: 'all', symbols: [], dateStart: '2027-01-01', dateEnd: '2027-01-01', type: 'scheduled', status: 'active', remark: '新年首个交易日顺延至 1 月 4 日' },
  { id: 2005, name: '美国劳动节休市', scope: 'symbol', symbols: ['AAPL'], dateStart: '2026-09-07', dateEnd: '2026-09-07', type: 'scheduled', status: 'ended', remark: '美股劳动节休市，历史配置' },
  { id: 2006, name: '行情源故障临时休市', scope: 'symbol', symbols: ['BTCUSD'], dateStart: '2026-11-05', dateEnd: null, type: 'emergency', status: 'active', remark: 'BTCUSD 主行情源突发故障、报价中断，临时休市直至链路恢复后手动恢复交易' },
];

/** 假期状态：以演示基准日判定；临时休市立即生效，active 期间视为进行中 */
export const holidayStatus = (item: MarketHoliday, today = CALENDAR_DEMO_TODAY): 'upcoming' | 'ongoing' | 'ended' => {
  if (item.type === 'emergency') return item.status === 'active' ? 'ongoing' : 'ended';
  if (today < item.dateStart) return 'upcoming';
  if (item.dateEnd === null || today <= item.dateEnd) return 'ongoing';
  return 'ended';
};

export const holidayStatusText: Record<ReturnType<typeof holidayStatus>, string> = {
  upcoming: '未开始',
  ongoing: '进行中',
  ended: '已结束',
};

/** 休市天数；临时休市未恢复（dateEnd 为 null）时返回 null */
export const holidayDays = (item: MarketHoliday): number | null => {
  if (item.dateEnd === null) return null;
  const start = new Date(item.dateStart).getTime();
  const end = new Date(item.dateEnd).getTime();
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
};

/* ============ 品种行情查看器（今日实时报价 tick） ============ */

export interface QuoteTick {
  /** 报价时间（今日，HH:mm:ss） */
  time: string;
  bid: number;
  ask: number;
  /** 与上一笔报价之间的时间间隔（毫秒），首笔为 0 */
  gapMs: number;
  /** 截至该笔报价的今日累计买方向委托量（APP 看涨占比同口径） */
  bidVolume1?: number;
  /** 截至该笔报价的今日累计卖方向委托量（APP 看跌占比同口径） */
  askVolume1?: number;
}

/** 确定性伪随机，保证演示数据每次渲染一致 */
const seededRandom = (seed: number) => {
  let s = seed % 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
};

/**
 * 生成某品种的报价 tick 序列（结束于 endTime，向前回溯 count 笔）。
 * 目标接口：GET /admin/market/quotes/:symbol/ticks?date=YYYY-MM-DD
 */
export const buildQuoteTicks = (symbol: string, endTime: string, count = 120): QuoteTick[] => {
  // 种子由品种代码 + 日期组成：同品种同日期数据确定可复现，不同日期互不相同
  const dateSeed = endTime.slice(0, 10).split('-').reduce((acc, part) => acc + Number(part || 0), 0);
  const seed = symbol.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) + dateSeed * 31;
  const rand = seededRandom(seed);
  const snapshot = mockQuotes.find((item) => item.symbol === symbol);
  const decimals = symbol === 'EURUSD' ? 4 : symbol === 'AAPL' ? 2 : symbol === 'XAUUSD' ? 2 : 2;
  const base = snapshot?.bid ?? 100;
  const scale = base > 1000 ? 0.0002 : base > 10 ? 0.0004 : 0.0008;

  const end = new Date(endTime.replace(' ', 'T'));
  const ticks: QuoteTick[] = [];
  let cursor = end.getTime();
  let bid = base;
  for (let i = 0; i < count; i += 1) {
    const gapMs = i === 0 ? 0 : Math.round(700 + rand() * 2800);
    cursor -= gapMs;
    bid = Number((bid * (1 + (rand() - 0.5) * 2 * scale)).toFixed(decimals + 2));
    const ask = Number((bid * 1.0002).toFixed(decimals + 2));
    const time = new Date(cursor);
    const pad = (n: number) => String(n).padStart(2, '0');
    ticks.unshift({
      time: `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`,
      bid: Number(bid.toFixed(decimals)),
      ask: Number(ask.toFixed(decimals)),
      gapMs,
    });
  }
  return ticks;
};

/**
 * 按日期生成某品种报价 tick 序列（支持近 7 日任意日期，确定性可复现）：
 * 演示基准日以当日快照最新报价时间为序列终点，其余日期以当天 16:00 为终点。
 * 目标接口：GET /admin/market/quotes/:symbol/ticks?date=YYYY-MM-DD
 */
export const buildQuoteTicksForDate = (symbol: string, date: string, count = 120): QuoteTick[] => {
  const endTime = date === CALENDAR_DEMO_TODAY
    ? mockQuotes.find((item) => item.symbol === symbol)?.updatedTime ?? `${date} 16:00:00`
    : `${date} 16:00:00`;
  return buildQuoteTicks(symbol, endTime, count);
};

/* ============ 品种行情查看器（逐笔成交记录 ticker） ============ */

export interface QuoteTrade {
  /** 成交序号 */
  id: number;
  /** 成交时间（HH:mm:ss） */
  time: string;
  /** 成交价（以该时刻 bid 为成交基准价） */
  price: number;
  /** 成交量（手/股，按品种口径） */
  lots: number;
  /** 成交方向：buy=主动买盘（吃卖价） / sell=主动卖盘（砸买价） */
  side: 'buy' | 'sell';
}

/**
 * 生成某品种指定日期的逐笔成交记录（ticker）：由报价 tick 序列派生，
 * 每笔报价按确定性伪随机决定是否成交及方向、手数，数据可复现。
 * 目标接口：GET /admin/market/quotes/:symbol/trades?date=YYYY-MM-DD
 */
export const buildQuoteTradesForDate = (symbol: string, date: string): QuoteTrade[] => {
  const ticks = buildQuoteTicksForDate(symbol, date);
  const seed = symbol.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
    + date.split('-').reduce((acc, part) => acc + Number(part || 0), 0) * 17;
  const rand = seededRandom(seed);
  const trades: QuoteTrade[] = [];
  ticks.forEach((tick) => {
    // 约一半的报价 tick 触发真实成交，避免与报价明细一一重复
    if (rand() < 0.5) return;
    trades.push({
      id: trades.length + 1,
      time: tick.time,
      price: tick.bid,
      lots: Math.max(1, Math.round(rand() * 45 + 5)),
      side: rand() < 0.5 ? 'buy' : 'sell',
    });
  });
  return trades;
};
