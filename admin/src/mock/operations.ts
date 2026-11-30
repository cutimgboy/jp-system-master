/**
 * 运营管理模块演示数据（返佣 / 汇率 / 活动配置）
 *
 * 对应后台接口尚未开发，页面按「接口优先、失败回退演示数据」实现。
 * 数据结构与目标接口契约一致，规则口径对齐《ACTIVITY_RULES_DECISIONS.md》：
 * - 返佣 = 本周已平仓交易客损 × 15%，美国节假日日历，财务审核三态
 * - 汇率 = 12 显示币种固定汇率，6 位精度，定时任务更新，支持手动覆盖
 * - 活动 = 全部默认全开，用户/地区范围后台配置，不补发历史权益
 */

export interface RebateRecord {
  id: number;
  weekLabel: string; // 如 2026-W44
  periodStart: string; // 周一为起点（UTC）
  periodEnd: string;
  userId: number;
  userNickname: string;
  validOrderCount: number;
  customerLoss: number; // 客损合计（USD）
  rebateAmount: number; // 客损 × 15%（USD）
  status: 0 | 1 | 2 | 3 | 4; // 0 待审核（未审核计入待结算）1 已审核 2 已发放 3 已拒绝 4 已冲正（风控/差错回收，不计入发放统计）
  reviewerId: number | null;
  reviewTime: string | null;
  paidTime: string | null;
  /** 冲正信息（status 4） */
  reverseTime?: string | null;
  reverseReason?: string | null;
  /** 拒绝备注（status 3，审核人填写，通知用户并留痕） */
  rejectReason?: string | null;
  /** 邀请人专属邀请码（邀请关系串联展示，接口字段） */
  userInviteCode?: string | null;
}

export interface ExchangeRate {
  code: string;
  name: string;
  /** 币种符号（前端 APP 金额展示用，如 ₫ / ฿ / Rp） */
  symbol: string;
  ratePerUsd: number; // 1 USD 兑换该币种金额，6 位小数
  /** 上一次获取的汇率（用于计算两次获取之间的兑换比例变化） */
  prevRatePerUsd: number;
  source: 'scheduled' | 'manual';
  /** 数据源：定时任务抓取的汇率 API，或手动覆盖 */
  apiSource: string;
  /** 生效状态：active=正常生效；fallback=API 抓取失败，回退使用后台最后一次配置 */
  status: 'active' | 'fallback';
  updatedTime: string;
  /** 下次定时抓取时间 */
  nextUpdateTime: string;
  updater: string;
}

export interface ExchangeRateHistory {
  id: number;
  code: string;
  ratePerUsd: number;
  /** 与上一次获取相比的涨跌幅（%，正数=该币种相对 USD 贬值） */
  changePct: number;
  source: 'scheduled' | 'manual';
  /** 获取时间（定时任务每日 00:05 抓取，手动覆盖为操作时间） */
  fetchedTime: string;
  updater: string;
  /** 备注：定时任务标注数据源，手动覆盖标注原因（对账依据） */
  note: string;
}

export interface CampaignConfig {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
  scope: string;
  budgetNote: string;
  rules: string[];
}

export interface NewbieTaskConfig {
  id: string;
  category: 'account' | 'interaction' | 'demo' | 'deposit' | 'real';
  name: string;
  reward: number; // USD
}

export const rebateStatusText: Record<RebateRecord['status'], string> = {
  0: '待审核',
  1: '已审核',
  2: '已发放',
  3: '已拒绝',
  4: '已冲正',
};

/** 全局客损返佣比例（%，活动配置 Tab 可配置） */
export const DEFAULT_REBATE_RATE = 15;

/** 单独客损返佣比例覆盖（uid → %），未配置 = 使用全局比例 */
export const mockRebateRateOverrides: Record<number, number | null> = {
  1001: 18,
  1002: null,
  1004: null,
  1006: null,
  1007: null,
};

export const rebateStatusTone: Record<RebateRecord['status'], 'yellow' | 'blue' | 'green' | 'red' | 'slate'> = {
  0: 'yellow',
  1: 'blue',
  2: 'green',
  3: 'red',
  4: 'slate',
};

const rebate = (
  id: number,
  weekLabel: string,
  periodStart: string,
  userId: number,
  userNickname: string,
  validOrderCount: number,
  customerLoss: number,
  status: RebateRecord['status'],
  reviewerId: number | null = null,
  reviewTime: string | null = null,
  paidTime: string | null = null,
  /** 结算时适用的返佣比例（%），历史记录可不同于当前全局比例 */
  rate = DEFAULT_REBATE_RATE,
): RebateRecord => {
  const end = new Date(`${periodStart.slice(0, 10)}T00:00:00`);
  end.setDate(end.getDate() + 6);
  const p2 = (n: number) => String(n).padStart(2, '0');
  const periodEnd = `${end.getFullYear()}-${p2(end.getMonth() + 1)}-${p2(end.getDate())}`;
  return {
    id,
    weekLabel,
    periodStart,
    periodEnd: `${periodStart.slice(0, 10)} ~ ${periodEnd}`,
    userId,
    userNickname,
    validOrderCount,
    customerLoss,
    rebateAmount: Math.round(customerLoss * (rate / 100) * 100) / 100,
    status,
    reviewerId,
    reviewTime,
    paidTime,
  };
};

// 客损口径与订单勾稽：customerLoss = 该结算周内被邀请人已平仓亏损单的真实出资（USD 单币种记账口径），
// rebateAmount = customerLoss × 结算比例；订单明细见 mock/userManagement.ts 的 T7012 - T7022 / T7002 / T7008。
export const mockRebates: RebateRecord[] = [
  // W44（10/26 - 11/01）：1006 $385.83 + 2001 $787.40 + 2003 $59.06 = $1,232.29
  rebate(8101, '2026-W44', '2026-10-26', 1001, 'Nguyễn Văn A', 9, 1232.29, 0),
  // W44：被邀请人 1001 的 T7008 亏损单真实出资 $78.74
  rebate(8102, '2026-W44', '2026-10-26', 1002, 'Trần Thị B', 2, 78.74, 0),
  // W44：被邀请人 2002 的 T7017 亏损单 $1,574.80
  rebate(8103, '2026-W44', '2026-10-26', 1004, 'Phạm Minh D', 3, 1574.8, 0),
  // W43（10/19 - 10/25）：1006 $236.22 + 2001 $393.70 + 2003 $35.43 = $665.35
  rebate(8104, '2026-W43', '2026-10-19', 1001, 'Nguyễn Văn A', 5, 665.35, 1, 1, '2026-10-28 14:20:00'),
  // W43：被邀请人 2002 的 T7021 亏损单 $984.25
  rebate(8105, '2026-W43', '2026-10-19', 1004, 'Phạm Minh D', 2, 984.25, 2, 1, '2026-10-28 14:22:00', '2026-10-29 10:00:00'),
  // W43：被邀请人 1001 的 T7002 亏损单真实出资 $98.43
  rebate(8106, '2026-W43', '2026-10-19', 1002, 'Trần Thị B', 2, 98.43, 2, 2, '2026-10-21 11:05:00', '2026-10-22 09:30:00'),
  // W42（10/12 - 10/18）：被邀请人 2002 的 T7022 亏损单 $787.40（该单返佣审核未通过）
  rebate(8107, '2026-W42', '2026-10-12', 1004, 'Phạm Minh D', 1, 787.4, 3, 2, '2026-10-21 11:10:00'),
];

// 历史拒绝单的拒绝备注（留痕口径）
const rejectedRecord = mockRebates.find((record) => record.id === 8107);
if (rejectedRecord) rejectedRecord.rejectReason = '该周订单涉及同设备关联账号对敲交易，客损不予返佣';

export const mockExchangeRates: ExchangeRate[] = [
  { code: 'VND', name: '越南盾', symbol: '₫', ratePerUsd: 25400.000000, prevRatePerUsd: 25387.500000, source: 'scheduled', apiSource: 'exchangerate-api（每日 00:05 抓取）', status: 'active', updatedTime: '2026-11-03 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
  { code: 'PHP', name: '菲律宾比索', symbol: '₱', ratePerUsd: 58.425000, prevRatePerUsd: 58.312000, source: 'scheduled', apiSource: 'exchangerate-api（每日 00:05 抓取）', status: 'active', updatedTime: '2026-11-03 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
  { code: 'THB', name: '泰铢', symbol: '฿', ratePerUsd: 34.216000, prevRatePerUsd: 34.307500, source: 'scheduled', apiSource: 'exchangerate-api（每日 00:05 抓取）', status: 'active', updatedTime: '2026-11-03 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
  { code: 'IDR', name: '印尼盾', symbol: 'Rp', ratePerUsd: 15782.000000, prevRatePerUsd: 15765.000000, source: 'scheduled', apiSource: 'exchangerate-api（每日 00:05 抓取）', status: 'active', updatedTime: '2026-11-03 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
  { code: 'MYR', name: '马来西亚林吉特', symbol: 'RM', ratePerUsd: 4.478000, prevRatePerUsd: 4.469000, source: 'scheduled', apiSource: 'exchangerate-api（每日 00:05 抓取）', status: 'active', updatedTime: '2026-11-03 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
  { code: 'KRW', name: '韩元', symbol: '₩', ratePerUsd: 1387.500000, prevRatePerUsd: 1387.500000, source: 'scheduled', apiSource: 'exchangerate-api（抓取失败，回退后台配置）', status: 'fallback', updatedTime: '2026-11-02 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
  { code: 'JPY', name: '日元', symbol: '¥', ratePerUsd: 152.340000, prevRatePerUsd: 152.568000, source: 'scheduled', apiSource: 'exchangerate-api（每日 00:05 抓取）', status: 'active', updatedTime: '2026-11-03 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
  { code: 'TWD', name: '新台币', symbol: 'NT$', ratePerUsd: 32.185000, prevRatePerUsd: 32.156000, source: 'scheduled', apiSource: 'exchangerate-api（每日 00:05 抓取）', status: 'active', updatedTime: '2026-11-03 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
  { code: 'HKD', name: '港元', symbol: 'HK$', ratePerUsd: 7.812000, prevRatePerUsd: 7.818500, source: 'scheduled', apiSource: 'exchangerate-api（每日 00:05 抓取）', status: 'active', updatedTime: '2026-11-03 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
  { code: 'CNY', name: '人民币', symbol: '¥', ratePerUsd: 7.156000, prevRatePerUsd: 7.162000, source: 'manual', apiSource: '手动覆盖', status: 'active', updatedTime: '2026-11-01 15:42:00', nextUpdateTime: '2026-11-04 00:05:00', updater: 'admin' },
  { code: 'EUR', name: '欧元', symbol: '€', ratePerUsd: 0.924500, prevRatePerUsd: 0.923100, source: 'scheduled', apiSource: 'exchangerate-api（每日 00:05 抓取）', status: 'active', updatedTime: '2026-11-03 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
  { code: 'GBP', name: '英镑', symbol: '£', ratePerUsd: 0.789200, prevRatePerUsd: 0.788400, source: 'scheduled', apiSource: 'exchangerate-api（每日 00:05 抓取）', status: 'active', updatedTime: '2026-11-03 00:05:00', nextUpdateTime: '2026-11-04 00:05:00', updater: '定时任务' },
];

/**
 * 汇率获取历史（演示数据）：按币种生成近 14 天的每日 00:05 抓取记录，
 * 使用确定性伪随机波动（可重复复现），用于对账与趋势分析演示；
 * 手动覆盖的币种在覆盖时间点插入一条 manual 记录并标注原因。
 * 目标接口：GET /admin/exchange-rates/:code/history
 */
export async function fetchExchangeRateHistoryMock(code: string): Promise<ExchangeRateHistory[]> {
  await delay(250);
  const current = mockExchangeRates.find((rate) => rate.code === code);
  const base = current?.ratePerUsd ?? 1;
  const seed = code.charCodeAt(0) + code.charCodeAt(code.length - 1);
  const count = 14;
  // 从最旧一天到当天生成确定性波动序列，最后一条与当前汇率对齐
  const factors: number[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    factors.push(1 + 0.004 * Math.sin(i * 1.37 + seed) + 0.002 * Math.cos(i * 2.53 + seed));
  }
  const factor0 = factors[factors.length - 1];
  const rates = factors.map((factor) => base * (factor / factor0));

  const list: ExchangeRateHistory[] = [];
  const today = new Date('2026-11-03T00:05:00+08:00');
  for (let i = 0; i < count; i += 1) {
    const day = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
    const fetchedTime = `${day.toISOString().slice(0, 10)} 00:05:00`;
    const prev = i < count - 1 ? rates[count - 2 - i] : rates[0];
    list.push({
      id: i + 1,
      code,
      ratePerUsd: rates[count - 1 - i],
      changePct: ((rates[count - 1 - i] - prev) / prev) * 100,
      source: 'scheduled',
      fetchedTime,
      updater: '定时任务',
      note: 'exchangerate-api 定时抓取',
    });
  }
  // 手动覆盖币种：在最近一次定时抓取之后插入覆盖记录（对账留痕）
  if (current?.source === 'manual') {
    list.unshift({
      id: 0,
      code,
      ratePerUsd: current.ratePerUsd,
      changePct: ((current.ratePerUsd - current.prevRatePerUsd) / current.prevRatePerUsd) * 100,
      source: 'manual',
      fetchedTime: current.updatedTime,
      updater: current.updater,
      note: '手动覆盖：API 源异常，临时手动校正（审计留痕）',
    });
  }
  return list;
}

export const mockCampaigns: CampaignConfig[] = [
  {
    key: 'newbie',
    name: '新手启航计划',
    description: '开户/互动/模拟/入金/真实交易五大类任务，解锁 500 USD 增金',
    enabled: true,
    scope: '全部注册用户',
    budgetNote: '单用户累计上限 500 USD',
    rules: [
      '单笔入金仅可满足一个新手门槛，累计入金可满足多个',
      '达标后资格永久保留，后续胜率下降不影响已获取资格',
      '有效交易口径：计入平局、赠金出资、混合出资',
    ],
  },
  {
    key: 'invite',
    name: '邀请好友奖励',
    description: '逐级达成可叠加领取，L1=5 / L2=25 / L3=80 USD',
    enabled: true,
    scope: '全部注册用户（禁止自己邀请自己）',
    budgetNote: '3000 名邀请名额仅为营销限制，系统层面不做数量控制',
    rules: [
      '邀请归因以首次点击链接为准，归因有效期 10 年',
      '直接达到 L3 仅展示并发放最高档奖励，逐级达成可叠加领取',
      '奖励领取有效期为 1 年（非自然年）',
    ],
  },
  {
    key: 'checkin',
    name: '本月交易打卡挑战',
    description: '每月重置的累计打卡挑战：累计 7/14/25 天及全勤四档奖励（1/2/3/5 USD）',
    enabled: true,
    scope: '全部注册用户',
    budgetNote: '按打卡档位发放赠金',
    rules: [
      '按自然月开展，每月自动更新新一期挑战；上月未完成的进度过期重置',
      '奖励按本月累计打卡次数统计（含补签），累计达标即可领取，非连续签到',
      '补签仅限过去的日期，每天限 1 次；补签本身无奖励，仅计入累计次数',
      '上月已达标未领取的奖励随挑战结束过期作废',
    ],
  },
];

// 活动参与人员（新手启航）
export interface NewbieParticipant {
  userId: number;
  nickname: string;
  joinedTime: string;
  /** 30 天活动周期截止时间（新用户自注册起算 / 老用户自活动发布起算，无宽限期） */
  expireTime: string;
  tasksDone: number;
  tasksTotal: number;
  claimedReward: number; // 已领奖励 USD
  pendingReward: number; // 待领取奖励 USD（已达标未领取，到期失效）
  /** 真实账户总资产（USD，净值口径 = 可用余额 + 冻结余额），0 表示无资产 */
  totalAssetsUsd: number;
  /** 净入金（USD）= 累计入金 − 累计出金 */
  netDepositUsd: number;
  /** 累计客损（去除赠金，USD）= 累计入金 − 累计出金 − 当前可取金额，正值 = 平台客损，负值 = 用户真实资金净增长 */
  customerLossUsd: number;
  /** 用户当前资产状态：normal 正常 / frozen 冻结 / empty 无资产 */
  assetStatus: 'normal' | 'frozen' | 'empty';
  /** 最后交易时间（真实账户，null 表示未交易过） */
  lastTradeTime: string | null;
  /** 最后登录时间 */
  lastLoginTime: string;
  status: 'ongoing' | 'completed';
  lastActive: string;
}

export const newbieStatusText: Record<NewbieParticipant['status'], string> = {
  ongoing: '进行中',
  completed: '已完成',
};

export const newbieAssetStatusText: Record<NewbieParticipant['assetStatus'], string> = {
  normal: '正常',
  frozen: '冻结',
  empty: '无资产',
};

export const newbieAssetStatusTone: Record<NewbieParticipant['assetStatus'], 'green' | 'red' | 'slate'> = {
  normal: 'green',
  frozen: 'red',
  empty: 'slate',
};

export const mockNewbieParticipants: NewbieParticipant[] = [
  { userId: 1001, nickname: 'Nguyễn Văn A', joinedTime: '2026-10-12 10:05:00', expireTime: '2026-11-11 10:05:00', tasksDone: 24, tasksTotal: 37, claimedReward: 132, pendingReward: 12, totalAssetsUsd: 2450.8, netDepositUsd: 3000, customerLossUsd: 549.2, assetStatus: 'normal', lastTradeTime: '2026-11-03 21:40:00', lastLoginTime: '2026-11-04 08:45:00', status: 'ongoing', lastActive: '2026-11-03 08:50:00' },
  { userId: 1002, nickname: 'Trần Thị B', joinedTime: '2026-10-18 15:15:00', expireTime: '2026-11-17 15:15:00', tasksDone: 12, tasksTotal: 37, claimedReward: 38, pendingReward: 0, totalAssetsUsd: 680.0, netDepositUsd: 800, customerLossUsd: 120, assetStatus: 'normal', lastTradeTime: '2026-11-02 20:12:00', lastLoginTime: '2026-11-03 09:00:00', status: 'ongoing', lastActive: '2026-11-02 21:20:00' },
  { userId: 1003, nickname: 'Lê Hoa C', joinedTime: '2026-10-22 11:40:00', expireTime: '2026-11-21 11:40:00', tasksDone: 6, tasksTotal: 37, claimedReward: 4, pendingReward: 1, totalAssetsUsd: 0, netDepositUsd: 0, customerLossUsd: 0, assetStatus: 'empty', lastTradeTime: null, lastLoginTime: '2026-11-01 19:28:00', status: 'ongoing', lastActive: '2026-11-01 19:30:00' },
  { userId: 1004, nickname: 'Phạm Minh D', joinedTime: '2026-10-01 09:35:00', expireTime: '2026-10-31 09:35:00', tasksDone: 37, tasksTotal: 37, claimedReward: 500, pendingReward: 0, totalAssetsUsd: 15230.45, netDepositUsd: 12000, customerLossUsd: -3230.45, assetStatus: 'normal', lastTradeTime: '2026-10-30 17:55:00', lastLoginTime: '2026-10-31 09:10:00', status: 'completed', lastActive: '2026-10-30 18:00:00' },
  { userId: 1006, nickname: 'Vũ Đạt F', joinedTime: '2026-10-08 09:05:00', expireTime: '2026-11-07 09:05:00', tasksDone: 18, tasksTotal: 37, claimedReward: 76, pendingReward: 10, totalAssetsUsd: 0, netDepositUsd: 500, customerLossUsd: 500, assetStatus: 'frozen', lastTradeTime: '2026-11-01 22:00:00', lastLoginTime: '2026-11-03 09:12:00', status: 'ongoing', lastActive: '2026-11-03 09:15:00' },
];

// 活动参与人员（邀请好友）
export interface InviteParticipant {
  userId: number;
  nickname: string;
  /** 邀请人专属邀请码（接口字段，演示数据暂无） */
  inviteCode?: string | null;
  joinedTime: string;
  invitedCount: number;
  validCount: number; // 归因有效期内
  depositFriends: number; // 入金用户（邀请）
  maxLevel: number;
  claimedReward: number; // 已领取奖励 USD
  claimableReward: number; // 待领取奖励 USD（已达成且在领取有效期内，须手动领取）
  customerLoss: number; // 好友客损合计 USD
  rebateAmount: number; // 好友贡献返佣 USD（展示归属「返佣管理」）
  rebateStatus: 'unsettled' | 'pending_review' | 'paid';
}

export const mockInviteParticipants: InviteParticipant[] = [
  { userId: 1001, nickname: 'Nguyễn Văn A', joinedTime: '2026-09-10 08:00:00', invitedCount: 3, validCount: 3, depositFriends: 3, maxLevel: 3, claimedReward: 110, claimableReward: 0, customerLoss: 2600.5, rebateAmount: 390.08, rebateStatus: 'pending_review' },
  { userId: 1002, nickname: 'Trần Thị B', joinedTime: '2026-09-20 12:30:00', invitedCount: 1, validCount: 1, depositFriends: 1, maxLevel: 3, claimedReward: 80, claimableReward: 0, customerLoss: 7275.5, rebateAmount: 1091.33, rebateStatus: 'paid' },
  { userId: 1004, nickname: 'Phạm Minh D', joinedTime: '2026-08-01 10:00:00', invitedCount: 1, validCount: 0, depositFriends: 0, maxLevel: 1, claimedReward: 5, claimableReward: 0, customerLoss: 120.0, rebateAmount: 18.0, rebateStatus: 'unsettled' },
  { userId: 1006, nickname: 'Vũ Đạt F', joinedTime: '2026-10-09 09:00:00', invitedCount: 0, validCount: 0, depositFriends: 0, maxLevel: 0, claimedReward: 0, claimableReward: 0, customerLoss: 0, rebateAmount: 0, rebateStatus: 'unsettled' },
  { userId: 1007, nickname: 'Somchai J', joinedTime: '2026-10-14 16:20:00', invitedCount: 2, validCount: 2, depositFriends: 1, maxLevel: 1, claimedReward: 5, claimableReward: 5, customerLoss: 86.0, rebateAmount: 12.9, rebateStatus: 'unsettled' },
];

// 活动参与人员（本月交易打卡挑战：按自然月重置，奖励按累计打卡次数统计，含补签）
export interface CheckinParticipant {
  userId: number;
  nickname: string;
  joinedTime: string;
  /** 当前挑战月份 'YYYY-MM' */
  monthKey: string;
  /** 本月签到次数（含补签，累计口径） */
  monthCount: number;
  /** 本月补签次数（每天限 1 次，补签无奖励） */
  makeUpCount: number;
  /** 本月已领取奖励 USD */
  monthClaimedReward: number;
  /** 本月待领取奖励 USD（已达标未领取，挑战结束过期作废） */
  monthPendingReward: number;
  /** 累计获得奖励 USD（含历史月份） */
  totalReward: number;
  /** 最近签到打卡时间 */
  lastCheckin: string;
}

export const mockCheckinParticipants: CheckinParticipant[] = [
  { userId: 1001, nickname: 'Nguyễn Văn A', joinedTime: '2026-10-13 08:00:00', monthKey: '2026-11', monthCount: 4, makeUpCount: 0, monthClaimedReward: 0, monthPendingReward: 0, totalReward: 11.0, lastCheckin: '2026-11-04 08:02:00' },
  { userId: 1002, nickname: 'Trần Thị B', joinedTime: '2026-10-19 09:30:00', monthKey: '2026-11', monthCount: 4, makeUpCount: 0, monthClaimedReward: 0, monthPendingReward: 0, totalReward: 5.0, lastCheckin: '2026-11-04 09:10:00' },
  { userId: 1004, nickname: 'Phạm Minh D', joinedTime: '2026-10-02 10:15:00', monthKey: '2026-11', monthCount: 0, makeUpCount: 0, monthClaimedReward: 0, monthPendingReward: 0, totalReward: 2.0, lastCheckin: '2026-10-31 20:44:00' },
  { userId: 1006, nickname: 'Vũ Đạt F', joinedTime: '2026-10-09 12:00:00', monthKey: '2026-11', monthCount: 3, makeUpCount: 1, monthClaimedReward: 0, monthPendingReward: 0, totalReward: 3.0, lastCheckin: '2026-11-02 22:05:00' },
];

// 活动奖励明细（三类活动通用）
export interface CampaignRewardRecord {
  id: number;
  campaign: 'newbie' | 'invite' | 'checkin';
  userId: number;
  nickname: string;
  source: string; // 任务名称 / 邀请档位 / 签到类型
  /** 任务分类（新手启航任务的所属分类；其他活动为 null） */
  taskCategory?: NewbieTaskConfig['category'] | null;
  /** 任务名称（为空时回退展示 source） */
  taskName?: string | null;
  /** 达成该档位的好友（邀请活动，其余活动为 null） */
  friendId?: number | null;
  friendNickname?: string | null;
  /** 打卡签到月份（本月交易打卡挑战，'YYYY-MM'；其余活动为 null） */
  month?: string | null;
  /** 好友资产快照（邀请活动，口径同用户详情-交易奖励，USD） */
  friendNetDepositUsd?: number | null;
  friendTotalDepositUsd?: number | null;
  friendTotalWithdrawalUsd?: number | null;
  friendTotalProfitLossUsd?: number | null;
  friendCustomerLossUsd?: number | null;
  amount: number; // USD
  status: 'unclaimed' | 'claimed' | 'issued'; // 待领取 / 用户已领取 / 系统已发放（签到等活动奖励入金形式）
  time: string;
  note: string | null;
}

export const rewardRecordStatusText: Record<CampaignRewardRecord['status'], string> = {
  unclaimed: '待领取',
  claimed: '已领取',
  issued: '已发放',
};

export const mockRewardRecords: CampaignRewardRecord[] = [
  { id: 1201, campaign: 'newbie', userId: 1004, nickname: 'Phạm Minh D', source: '单笔入金1000USD', taskCategory: 'deposit', taskName: '单笔入金1000USD', amount: 100, status: 'claimed', time: '2026-10-20 10:12:00', note: null },
  { id: 1202, campaign: 'newbie', userId: 1004, nickname: 'Phạm Minh D', source: '近20笔交易胜率≥70%', taskCategory: 'real', taskName: '近20笔交易胜率≥70%', amount: 50, status: 'claimed', time: '2026-10-24 19:40:00', note: null },
  { id: 1203, campaign: 'newbie', userId: 1001, nickname: 'Nguyễn Văn A', source: '累计入金5000USD', taskCategory: 'deposit', taskName: '累计入金5000USD', amount: 50, status: 'claimed', time: '2026-11-01 12:30:00', note: null },
  { id: 1204, campaign: 'newbie', userId: 1006, nickname: 'Vũ Đạt F', source: '真实交易首次加密货币≥5USD', taskCategory: 'real', taskName: '真实交易首次加密货币≥5USD', amount: 5, status: 'claimed', time: '2026-10-29 21:05:00', note: null },
  { id: 1213, campaign: 'newbie', userId: 1001, nickname: 'Nguyễn Văn A', source: '完成地址验证', taskCategory: 'account', taskName: '完成地址验证', amount: 3, status: 'claimed', time: '2026-10-14 09:20:00', note: null },
  { id: 1214, campaign: 'newbie', userId: 1002, nickname: 'Trần Thị B', source: '模拟交易盈利20笔', taskCategory: 'demo', taskName: '模拟交易盈利20笔', amount: 5, status: 'claimed', time: '2026-10-26 15:45:00', note: null },
  { id: 1215, campaign: 'newbie', userId: 1006, nickname: 'Vũ Đạt F', source: '真实交易累计盈利≥10笔', taskCategory: 'real', taskName: '真实交易累计盈利≥10笔', amount: 30, status: 'claimed', time: '2026-11-02 11:30:00', note: null },
  { id: 1216, campaign: 'newbie', userId: 1001, nickname: 'Nguyễn Văn A', source: '真实交易首次加密货币≥5USD', taskCategory: 'real', taskName: '真实交易首次加密货币≥5USD', amount: 5, status: 'unclaimed', time: '2026-11-03 10:20:00', note: '已达成，等待用户手动领取' },
  { id: 1217, campaign: 'newbie', userId: 1003, nickname: 'Lê Hoa C', source: '完成地址验证', taskCategory: 'account', taskName: '完成地址验证', amount: 3, status: 'unclaimed', time: '2026-11-02 18:45:00', note: '已达成，等待用户手动领取' },
  { id: 1205, campaign: 'invite', userId: 1001, nickname: 'Nguyễn Văn A', source: '邀请档位 L2', taskCategory: null, taskName: '邀请档位 L2', friendId: 1006, friendNickname: 'Vũ Đạt F', friendNetDepositUsd: 320, friendTotalDepositUsd: 400, friendTotalWithdrawalUsd: 80, friendTotalProfitLossUsd: -60, friendCustomerLossUsd: 45, amount: 25, status: 'claimed', time: '2026-10-15 14:20:00', note: '好友 Vũ Đạt F 达成' },
  { id: 1206, campaign: 'invite', userId: 1001, nickname: 'Nguyễn Văn A', source: '邀请档位 L3', taskCategory: null, taskName: '邀请档位 L3', friendId: 1007, friendNickname: 'Somchai J', friendNetDepositUsd: 1200, friendTotalDepositUsd: 1500, friendTotalWithdrawalUsd: 300, friendTotalProfitLossUsd: -150, friendCustomerLossUsd: 120, amount: 80, status: 'claimed', time: '2026-09-20 11:00:00', note: '直接达成，仅发放最高档' },
  { id: 1207, campaign: 'invite', userId: 1002, nickname: 'Trần Thị B', source: '邀请档位 L3', taskCategory: null, taskName: '邀请档位 L3', friendId: 1001, friendNickname: 'Nguyễn Văn A', friendNetDepositUsd: 3000, friendTotalDepositUsd: 3600, friendTotalWithdrawalUsd: 600, friendTotalProfitLossUsd: -280, friendCustomerLossUsd: 210, amount: 80, status: 'claimed', time: '2026-10-30 09:15:00', note: '好友 Nguyễn Văn A 达成' },
  { id: 1208, campaign: 'invite', userId: 1004, nickname: 'Phạm Minh D', source: '邀请档位 L1', taskCategory: null, taskName: '邀请档位 L1', friendId: 1009, friendNickname: 'Maria S', friendNetDepositUsd: 90, friendTotalDepositUsd: 100, friendTotalWithdrawalUsd: 10, friendTotalProfitLossUsd: -12, friendCustomerLossUsd: 9, amount: 5, status: 'claimed', time: '2026-08-10 16:40:00', note: null },
  { id: 1209, campaign: 'checkin', userId: 1001, nickname: 'Nguyễn Văn A', source: '累计签到7天（2026-10）', taskCategory: null, taskName: '累计签到7天', month: '2026-10', amount: 1.0, status: 'issued', time: '2026-10-20 08:05:00', note: null },
  { id: 1210, campaign: 'checkin', userId: 1001, nickname: 'Nguyễn Văn A', source: '累计签到14天（2026-10）', taskCategory: null, taskName: '累计签到14天', month: '2026-10', amount: 2.0, status: 'issued', time: '2026-10-25 08:10:00', note: null },
  { id: 1211, campaign: 'checkin', userId: 1001, nickname: 'Nguyễn Văn A', source: '累计签到25天（2026-10）', taskCategory: null, taskName: '累计签到25天', month: '2026-10', amount: 3.0, status: 'issued', time: '2026-10-30 08:00:00', note: null },
  { id: 1212, campaign: 'checkin', userId: 1001, nickname: 'Nguyễn Văn A', source: '本月全部打卡（2026-10）', taskCategory: null, taskName: '本月全部打卡', month: '2026-10', amount: 5.0, status: 'issued', time: '2026-11-01 00:05:00', note: '10月满勤全勤奖' },
  { id: 1218, campaign: 'checkin', userId: 1002, nickname: 'Trần Thị B', source: '累计签到14天（2026-10）', taskCategory: null, taskName: '累计签到14天', month: '2026-10', amount: 2.0, status: 'issued', time: '2026-10-27 09:15:00', note: null },
  { id: 1219, campaign: 'checkin', userId: 1002, nickname: 'Trần Thị B', source: '累计签到25天（2026-10）', taskCategory: null, taskName: '累计签到25天', month: '2026-10', amount: 3.0, status: 'issued', time: '2026-10-31 09:00:00', note: null },
  { id: 1220, campaign: 'checkin', userId: 1004, nickname: 'Phạm Minh D', source: '累计签到14天（2026-10）', taskCategory: null, taskName: '累计签到14天', month: '2026-10', amount: 2.0, status: 'issued', time: '2026-10-19 20:50:00', note: null },
  { id: 1221, campaign: 'checkin', userId: 1004, nickname: 'Phạm Minh D', source: '累计签到25天（2026-10）', taskCategory: null, taskName: '累计签到25天', month: '2026-10', amount: 3.0, status: 'unclaimed', time: '2026-10-31 20:45:00', note: '10月挑战结束未领取，已过期作废' },
  { id: 1222, campaign: 'checkin', userId: 1006, nickname: 'Vũ Đạt F', source: '累计签到7天（2026-10）', taskCategory: null, taskName: '累计签到7天', month: '2026-10', amount: 1.0, status: 'issued', time: '2026-10-24 22:10:00', note: null },
  { id: 1223, campaign: 'checkin', userId: 1006, nickname: 'Vũ Đạt F', source: '累计签到14天（2026-10）', taskCategory: null, taskName: '累计签到14天', month: '2026-10', amount: 2.0, status: 'issued', time: '2026-10-28 22:00:00', note: null },
];

export const mockNewbieTasks: NewbieTaskConfig[] = [
  { id: 'account-profile', category: 'account', name: '完善个人信息', reward: 1.0 },
  { id: 'account-finance', category: 'account', name: '完善财务信息', reward: 1.0 },
  { id: 'account-risk', category: 'account', name: '完善风险评估', reward: 1.0 },
  { id: 'account-identity', category: 'account', name: '完成身份验证', reward: 2.0 },
  { id: 'account-address', category: 'account', name: '完成地址验证', reward: 3.0 },
  { id: 'interact-install', category: 'interaction', name: '添加桌面APP', reward: 1.0 },
  { id: 'interact-share', category: 'interaction', name: '对外分享APP', reward: 1.0 },
  { id: 'interact-invite', category: 'interaction', name: '对外邀请好友', reward: 5.0 },
  { id: 'interact-first-profit', category: 'interaction', name: '对外晒盈利订单', reward: 2.0 },
  { id: 'demo-count-1', category: 'demo', name: '模拟交易1笔', reward: 1.0 },
  { id: 'demo-count-10', category: 'demo', name: '模拟交易10笔', reward: 1.0 },
  { id: 'demo-count-50', category: 'demo', name: '模拟交易50笔', reward: 1.0 },
  { id: 'demo-profit-20', category: 'demo', name: '模拟交易盈利20笔', reward: 5.0 },
  { id: 'demo-first-gold', category: 'demo', name: '模拟交易第一笔黄金', reward: 1.0 },
  { id: 'demo-first-index', category: 'demo', name: '模拟交易第一笔指数', reward: 1.0 },
  { id: 'demo-first-stock', category: 'demo', name: '模拟交易第一笔股票', reward: 1.0 },
  { id: 'demo-first-forex', category: 'demo', name: '模拟交易第一笔外汇', reward: 1.0 },
  { id: 'demo-first-crypto', category: 'demo', name: '模拟交易第一笔加密货币', reward: 1.0 },
  { id: 'deposit-bank', category: 'deposit', name: '添加银行账户', reward: 5.0 },
  { id: 'deposit-first-50', category: 'deposit', name: '单笔入金50USD', reward: 10.0 },
  { id: 'deposit-first-100', category: 'deposit', name: '单笔入金100USD', reward: 20.0 },
  { id: 'deposit-first-500', category: 'deposit', name: '单笔入金500USD', reward: 55.0 },
  { id: 'deposit-first-1000', category: 'deposit', name: '单笔入金1000USD', reward: 100.0 },
  { id: 'deposit-total-200', category: 'deposit', name: '累计入金200USD', reward: 30.0 },
  { id: 'deposit-total-5000', category: 'deposit', name: '累计入金5000USD', reward: 50.0 },
  { id: 'real-first-forex', category: 'real', name: '真实交易首次外汇≥5USD', reward: 5.0 },
  { id: 'real-first-index', category: 'real', name: '真实交易首次指数≥5USD', reward: 5.0 },
  { id: 'real-first-commodity', category: 'real', name: '真实交易首次商品≥5USD', reward: 5.0 },
  { id: 'real-first-crypto', category: 'real', name: '真实交易首次加密货币≥5USD', reward: 5.0 },
  { id: 'real-first-stock', category: 'real', name: '真实交易首次股票≥5USD', reward: 5.0 },
  { id: 'real-profit-50', category: 'real', name: '真实交易单笔盈利50USD', reward: 5.0 },
  { id: 'real-profit-100', category: 'real', name: '真实交易单笔盈利100USD', reward: 10.0 },
  { id: 'real-profit-500', category: 'real', name: '真实交易单笔盈利500USD', reward: 50.0 },
  { id: 'real-total-win-10', category: 'real', name: '真实交易累计盈利≥10笔', reward: 30.0 },
  { id: 'real-total-win-50', category: 'real', name: '真实交易累计盈利≥50笔', reward: 20.0 },
  { id: 'real-winrate-50', category: 'real', name: '近20笔交易胜率≥50%', reward: 10.0 },
  { id: 'real-winrate-70', category: 'real', name: '近20笔交易胜率≥70%', reward: 50.0 },
];

export const newbieCategoryText: Record<NewbieTaskConfig['category'], string> = {
  account: '开户任务',
  interaction: '互动任务',
  demo: '模拟交易',
  deposit: '入金任务',
  real: '真实交易',
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// 返佣周结算单共享存储（页面会话级）：交易返佣奖励页与审核管理-交易返佣审核同源
let rebateStore: RebateRecord[] | null = null;

export async function fetchRebatesMock(): Promise<RebateRecord[]> {
  await delay(250);
  if (!rebateStore) rebateStore = mockRebates.map((record) => ({ ...record }));
  return rebateStore.map((record) => ({ ...record }));
}

/** 周结算单审核流转：approve 通过审核 / reject 拒绝 / paid 确认发放 / reverse 冲正（仅已发放单可冲正，需冲正原因） */
export function reviewRebate(id: number, action: 'approve' | 'reject' | 'paid' | 'reverse', reason?: string): RebateRecord | null {
  if (!rebateStore) return null;
  const idx = rebateStore.findIndex((record) => record.id === id);
  if (idx < 0) return null;
  const record = rebateStore[idx];
  const now = '2026-11-04 10:00:00';
  if (action === 'approve' && record.status === 0) rebateStore[idx] = { ...record, status: 1, reviewerId: 1, reviewTime: now };
  else if (action === 'reject' && record.status === 0) rebateStore[idx] = { ...record, status: 3, reviewerId: 1, reviewTime: now, rejectReason: reason?.trim() || '审核未通过' };
  else if (action === 'paid' && record.status === 1) rebateStore[idx] = { ...record, status: 2, paidTime: now };
  else if (action === 'reverse' && record.status === 2 && reason && reason.trim()) {
    rebateStore[idx] = { ...record, status: 4, reverseTime: now, reverseReason: reason.trim() };
  } else return null;
  return { ...rebateStore[idx] };
}

// ── 活动运行时配置（生命周期 / 参与范围 / 审计留痕）——四个活动通用，页面会话级共享 ──

export type CampaignKey = 'newbie' | 'invite' | 'checkin' | 'rebate';

export const campaignKeyText: Record<CampaignKey, string> = {
  newbie: '新手启航计划',
  invite: '邀请好友奖励',
  checkin: '本月交易打卡挑战',
  rebate: '交易返佣奖励',
};

export interface CampaignAuditLog {
  id: number;
  time: string;
  operator: string;
  action: string;
  /** 变更明细（字段：变更前 → 变更后） */
  detail: string;
}

export interface CampaignRuntimeConfig {
  key: CampaignKey;
  /** 定时上线时间 */
  startTime: string;
  /** 定时下线时间 */
  endTime: string;
  /** 运营手动暂停（暂停期间用户端展示"活动暂未开放"） */
  paused: boolean;
  scope: {
    countries: string[]; // 可参与的国家/地区（ISO 码）
    audience: 'all' | 'new' | 'existing'; // 全部 / 仅新注册 / 仅老用户
    channels: string[]; // 注册渠道
    excludeUids: number[]; // 排除名单（黑名单 UID）
  };
  auditLogs: CampaignAuditLog[];
}

/** 演示环境"当前时间"，与全局 mock 基准一致 */
export const CAMPAIGN_MOCK_NOW = '2026-11-04 12:00:00';

/** 生命周期状态：暂停优先于时间窗判断 */
export const campaignLifecycleStatus = (cfg: CampaignRuntimeConfig): { text: string; tone: 'green' | 'yellow' | 'red' | 'slate' } => {
  if (cfg.paused) return { text: '已暂停', tone: 'yellow' };
  if (CAMPAIGN_MOCK_NOW < cfg.startTime) return { text: '未开始', tone: 'slate' };
  if (CAMPAIGN_MOCK_NOW > cfg.endTime) return { text: '已结束', tone: 'red' };
  return { text: '进行中', tone: 'green' };
};

let campaignRuntimeStore: Record<CampaignKey, CampaignRuntimeConfig> | null = null;
let auditSeq = 500;

const buildCampaignRuntimes = (): Record<CampaignKey, CampaignRuntimeConfig> => ({
  newbie: {
    key: 'newbie',
    startTime: '2026-10-01 00:00:00',
    endTime: '2026-12-31 23:59:59',
    paused: false,
    scope: { countries: ['VN', 'TH', 'ID', 'PH', 'IN'], audience: 'all', channels: ['phone', 'email', 'google', 'facebook'], excludeUids: [] },
    auditLogs: [
      { id: 501, time: '2026-10-01 09:00:00', operator: 'admin', action: '活动上线', detail: '新手启航计划正式发布，参与范围：全部注册用户' },
      { id: 502, time: '2026-10-20 15:30:00', operator: 'admin', action: '任务调整', detail: '任务"单笔入金1000USD"奖励：90 → 100 USD' },
    ],
  },
  invite: {
    key: 'invite',
    startTime: '2026-08-01 00:00:00',
    endTime: '2027-07-31 23:59:59',
    paused: false,
    scope: { countries: ['VN', 'TH'], audience: 'all', channels: ['phone', 'email', 'google', 'facebook'], excludeUids: [] },
    auditLogs: [{ id: 503, time: '2026-08-01 09:00:00', operator: 'admin', action: '活动上线', detail: '邀请好友奖励正式发布，归因有效期 10 年' }],
  },
  checkin: {
    key: 'checkin',
    startTime: '2026-11-01 00:00:00',
    endTime: '2026-11-30 23:59:59',
    paused: false,
    scope: { countries: ['VN', 'TH', 'ID', 'PH', 'IN'], audience: 'all', channels: ['phone', 'email', 'google', 'facebook'], excludeUids: [] },
    auditLogs: [{ id: 504, time: '2026-11-01 00:00:00', operator: '系统', action: '月度自动开启', detail: '2026 年 11 月期打卡挑战自动开启；10 月期未领取奖励已过期作废' }],
  },
  rebate: {
    key: 'rebate',
    startTime: '2026-10-12 00:00:00',
    endTime: '2027-10-11 23:59:59',
    paused: false,
    scope: { countries: ['VN', 'TH'], audience: 'all', channels: ['phone', 'email', 'google', 'facebook'], excludeUids: [] },
    auditLogs: [
      { id: 505, time: '2026-10-12 09:00:00', operator: 'admin', action: '活动上线', detail: '交易返佣奖励正式发布，全局客损返佣比例 15%' },
      { id: 506, time: '2026-11-03 10:15:00', operator: 'admin', action: '比例调整', detail: '用户 1001（Nguyễn Văn A）单独比例：15 → 18%' },
    ],
  },
});

export async function fetchCampaignRuntimeMock(key: CampaignKey): Promise<CampaignRuntimeConfig> {
  await delay(200);
  if (!campaignRuntimeStore) campaignRuntimeStore = buildCampaignRuntimes();
  return JSON.parse(JSON.stringify(campaignRuntimeStore[key])) as CampaignRuntimeConfig;
}

/** 更新运行时配置：changes 为"字段：变更前 → 变更后"描述数组，逐条写入审计日志 */
export function updateCampaignRuntimeMock(
  key: CampaignKey,
  patch: Partial<Pick<CampaignRuntimeConfig, 'startTime' | 'endTime' | 'scope'>>,
  changes: string[],
): CampaignRuntimeConfig | null {
  if (!campaignRuntimeStore) campaignRuntimeStore = buildCampaignRuntimes();
  const cfg = campaignRuntimeStore[key];
  campaignRuntimeStore[key] = { ...cfg, ...patch, auditLogs: [...cfg.auditLogs] };
  for (const detail of changes) {
    auditSeq += 1;
    campaignRuntimeStore[key].auditLogs.unshift({ id: auditSeq, time: CAMPAIGN_MOCK_NOW, operator: 'admin', action: '活动配置更新', detail });
  }
  return JSON.parse(JSON.stringify(campaignRuntimeStore[key])) as CampaignRuntimeConfig;
}

export function toggleCampaignPauseMock(key: CampaignKey): CampaignRuntimeConfig | null {
  if (!campaignRuntimeStore) campaignRuntimeStore = buildCampaignRuntimes();
  const cfg = campaignRuntimeStore[key];
  const paused = !cfg.paused;
  campaignRuntimeStore[key] = { ...cfg, paused, auditLogs: [...cfg.auditLogs] };
  auditSeq += 1;
  campaignRuntimeStore[key].auditLogs.unshift({
    id: auditSeq,
    time: CAMPAIGN_MOCK_NOW,
    operator: 'admin',
    action: paused ? '暂停活动' : '恢复活动',
    detail: paused ? '手动暂停：用户端展示"活动暂未开放"，达标奖励停止领取' : '手动恢复：用户端重新开放参与与领取',
  });
  return JSON.parse(JSON.stringify(campaignRuntimeStore[key])) as CampaignRuntimeConfig;
}

// ── 邀请关系风控（自邀/关联账号识别）——邀请好友奖励「邀请风控」Tab 与交易返佣审核联动 ──

export interface InviteRiskChain {
  inviterId: number;
  inviterNickname: string;
  suspiciousFriends: number; // 可疑被邀请人数
  totalFriends: number; // 被邀请总数
  sameDeviceCount: number; // 同设备指纹关联
  sameIpCount: number; // 同 IP 关联
  duplicatedIdCount: number; // KYC 证件号重复
  riskLevel: 'high' | 'mid';
  evidence: string;
  detectedTime: string;
}

export const mockInviteRiskChains: InviteRiskChain[] = [
  {
    inviterId: 1002,
    inviterNickname: 'Trần Thị B',
    suspiciousFriends: 2,
    totalFriends: 3,
    sameDeviceCount: 2,
    sameIpCount: 3,
    duplicatedIdCount: 1,
    riskLevel: 'high',
    evidence: '2 名被邀请人同设备指纹注册，3 名同 IP 段，1 名 KYC 证件号与邀请人重复',
    detectedTime: '2026-11-03 14:20:00',
  },
  {
    inviterId: 1006,
    inviterNickname: 'Vũ Đạt F',
    suspiciousFriends: 1,
    totalFriends: 2,
    sameDeviceCount: 1,
    sameIpCount: 1,
    duplicatedIdCount: 0,
    riskLevel: 'mid',
    evidence: '1 名被邀请人与邀请人同设备注册，待进一步观察交易行为',
    detectedTime: '2026-11-02 09:10:00',
  },
  {
    inviterId: 1007,
    inviterNickname: 'Somchai J',
    suspiciousFriends: 3,
    totalFriends: 4,
    sameDeviceCount: 3,
    sameIpCount: 4,
    duplicatedIdCount: 2,
    riskLevel: 'high',
    evidence: '4 名被邀请人集中在同 IP 段注册，2 名证件号互重，入金后无真实交易仅完成新手任务',
    detectedTime: '2026-10-28 11:35:00',
  },
];

let frozenInviterIds: number[] = [1007];

export async function fetchInviteRiskMock(): Promise<{ chains: InviteRiskChain[]; frozenIds: number[] }> {
  await delay(200);
  return { chains: mockInviteRiskChains.map((chain) => ({ ...chain })), frozenIds: [...frozenInviterIds] };
}

/** 冻结/解冻邀请人：冻结期间其返佣单禁止审核通过与发放 */
export function toggleInviterFreezeMock(inviterId: number, frozen: boolean): number[] {
  frozenInviterIds = frozen ? [...new Set([...frozenInviterIds, inviterId])] : frozenInviterIds.filter((id) => id !== inviterId);
  return [...frozenInviterIds];
}

export async function fetchExchangeRatesMock(): Promise<ExchangeRate[]> {
  await delay(250);
  return mockExchangeRates;
}

export async function fetchCampaignsMock(): Promise<{ campaigns: CampaignConfig[]; tasks: NewbieTaskConfig[] }> {
  await delay(250);
  return { campaigns: mockCampaigns, tasks: mockNewbieTasks };
}
