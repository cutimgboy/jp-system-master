/**
 * 出入金渠道配置（演示数据）
 *
 * 对应后台接口尚未开发，页面按「接口优先、失败回退演示数据」实现。
 * 业务口径：
 * - 渠道按「国家/地区」维度配置：每个国家可配置各自的入金/出金渠道，用户侧按注册/实名地区匹配可用渠道；
 * - 出入金当前仅支持 Visa 信用卡——入金 = 信用卡收单扣款（3DS 验证）；出金 = OCT 原卡退回（原卡一致性校验强制开启）；
 * - 同一地区同一类型建议保留一主一备两条渠道，主渠道停用前需确认仍有可用渠道。
 */

export type ChannelType = 'deposit' | 'withdraw';

/** 国家/地区选项：渠道绑定地区，结算币种随地区确定 */
export interface RegionOption {
  code: string;
  name: string;
  currency: string;
}

export const REGIONS: RegionOption[] = [
  { code: 'VN', name: '越南', currency: 'VND' },
  { code: 'TH', name: '泰国', currency: 'THB' },
  { code: 'ID', name: '印度尼西亚', currency: 'IDR' },
  { code: 'PH', name: '菲律宾', currency: 'PHP' },
  { code: 'IN', name: '印度', currency: 'INR' },
];

export const regionOf = (code: string): RegionOption | undefined =>
  REGIONS.find((region) => region.code === code);

export const regionText = (code: string) => regionOf(code)?.name ?? code;

/** 出金固定手续费等场景的历史常量；入金渠道支持币种已改为固定 USD + 所选国家本币（不再使用此并集） */
export const SUPPORTED_CURRENCIES = ['VND', 'THB', 'IDR', 'PHP', 'INR'] as const;

export interface PaymentChannel {
  id: number;
  type: ChannelType;
  /** 渠道名称 */
  name: string;
  /** 国家/地区（渠道创建后绑定，不可修改） */
  region: string;
  /** 收单机构 */
  provider: string;
  /** 商户号（收单渠道分配，同类型内唯一） */
  merchantId: string;
  /** 卡组织（当前仅 VISA） */
  cardBrand: 'VISA';
  /** 手续费率（%，按交易金额） */
  feeRate: number;
  /** 固定手续费（USD/笔，出金 OCT 用） */
  feeFixedUsd: number | null;
  /** 单笔限额（USD） */
  perTxLimit: number;
  /** 日累计限额（USD） */
  dailyLimit: number;
  /** 支持币种（入金；默认含地区本地币种） */
  currencies: string[];
  /** 3DS 验证（入金，建议开启） */
  threeDs: boolean;
  /** 原卡退回校验（出金，强制开启不可关闭） */
  originalCardOnly: boolean;
  /** 平台收款银行（入金渠道展示给用户的打款账户，null 不展示） */
  systemBankName: string | null;
  /** 平台收款户名 */
  systemAccountName: string | null;
  /** 平台收款账号 */
  systemAccountNumber: string | null;
  enabled: boolean;
  updatedTime: string;
  updater: string;
}

export interface ChannelAuditLog {
  id: number;
  time: string;
  operator: string;
  action: 'create' | 'update' | 'enable' | 'disable';
  detail: string;
}

export const channelTypeText: Record<ChannelType, string> = {
  deposit: '入金',
  withdraw: '出金',
};

export const channelAuditActionText: Record<ChannelAuditLog['action'], string> = {
  create: '新增渠道',
  update: '修改配置',
  enable: '启用渠道',
  disable: '停用渠道',
};

/** 新增渠道入参（接口契约：POST /admin/payment-channels） */
export interface NewChannelPayload {
  type: ChannelType;
  name: string;
  region: string;
  provider: string;
  merchantId: string;
  feeRate: number;
  feeFixedUsd: number | null;
  perTxLimit: number;
  dailyLimit: number;
  currencies: string[];
  threeDs: boolean;
  enabled: boolean;
  /** 收单账户字段（可选）：入金渠道的平台收款账户信息（CFG-011） */
  systemBankName?: string | null;
  systemAccountName?: string | null;
  systemAccountNumber?: string | null;
}

const now = '2026-11-04 15:30:00';

export const mockPaymentChannels: PaymentChannel[] = [
  // ── 越南（主市场：一主一备） ──
  {
    id: 301,
    type: 'deposit',
    name: 'Visa 信用卡入金（越南·主通道）',
    region: 'VN',
    provider: 'Stripe',
    merchantId: 'acct_1JPMpay2026VN',
    cardBrand: 'VISA',
    feeRate: 2.9,
    feeFixedUsd: null,
    perTxLimit: 10000,
    dailyLimit: 50000,
    currencies: ['VND'],
    threeDs: true,
    originalCardOnly: false,
    systemBankName: 'Visa 收单',
    systemAccountName: 'J.P. Trading',
    systemAccountNumber: 'VISA-ACQUIRING',
    enabled: true,
    updatedTime: now,
    updater: 'admin',
  },
  {
    id: 302,
    type: 'deposit',
    name: 'Visa 信用卡入金（越南·备用）',
    region: 'VN',
    provider: 'Adyen',
    merchantId: 'JPM_VN_88217',
    cardBrand: 'VISA',
    feeRate: 3.2,
    feeFixedUsd: null,
    perTxLimit: 5000,
    dailyLimit: 20000,
    currencies: ['VND'],
    threeDs: true,
    originalCardOnly: false,
    systemBankName: 'Visa 收单',
    systemAccountName: 'J.P. Trading',
    systemAccountNumber: 'VISA-ACQUIRING',
    enabled: false,
    updatedTime: '2026-10-20 11:05:00',
    updater: 'admin',
  },
  {
    id: 303,
    type: 'withdraw',
    name: 'Visa 原卡退回 OCT（越南·主通道）',
    region: 'VN',
    provider: 'Stripe',
    merchantId: 'acct_1JPMpay2026VN',
    cardBrand: 'VISA',
    feeRate: 1.0,
    feeFixedUsd: 1.0,
    perTxLimit: 10000,
    dailyLimit: 30000,
    currencies: [],
    threeDs: false,
    originalCardOnly: true,
    systemBankName: null,
    systemAccountName: null,
    systemAccountNumber: null,
    enabled: true,
    updatedTime: now,
    updater: 'admin',
  },
  {
    id: 304,
    type: 'withdraw',
    name: 'Visa 原卡退回 OCT（越南·备用）',
    region: 'VN',
    provider: 'Adyen',
    merchantId: 'JPM_VN_88218',
    cardBrand: 'VISA',
    feeRate: 1.2,
    feeFixedUsd: 1.5,
    perTxLimit: 5000,
    dailyLimit: 15000,
    currencies: [],
    threeDs: false,
    originalCardOnly: true,
    systemBankName: null,
    systemAccountName: null,
    systemAccountNumber: null,
    enabled: false,
    updatedTime: '2026-10-20 11:10:00',
    updater: 'admin',
  },
  // ── 泰国 ──
  {
    id: 305,
    type: 'deposit',
    name: 'Visa 信用卡入金（泰国）',
    region: 'TH',
    provider: '2C2P',
    merchantId: 'JPM_TH_40162',
    cardBrand: 'VISA',
    feeRate: 3.0,
    feeFixedUsd: null,
    perTxLimit: 8000,
    dailyLimit: 40000,
    currencies: ['THB'],
    threeDs: true,
    originalCardOnly: false,
    systemBankName: 'Visa 收单',
    systemAccountName: 'J.P. Trading',
    systemAccountNumber: 'VISA-ACQUIRING',
    enabled: true,
    updatedTime: '2026-10-22 10:00:00',
    updater: 'ops02',
  },
  {
    id: 306,
    type: 'withdraw',
    name: 'Visa 原卡退回 OCT（泰国）',
    region: 'TH',
    provider: '2C2P',
    merchantId: 'JPM_TH_40162',
    cardBrand: 'VISA',
    feeRate: 1.1,
    feeFixedUsd: 1.0,
    perTxLimit: 8000,
    dailyLimit: 25000,
    currencies: [],
    threeDs: false,
    originalCardOnly: true,
    systemBankName: null,
    systemAccountName: null,
    systemAccountNumber: null,
    enabled: true,
    updatedTime: '2026-10-22 10:05:00',
    updater: 'ops02',
  },
  // ── 印度尼西亚 ──
  {
    id: 307,
    type: 'deposit',
    name: 'Visa 信用卡入金（印度尼西亚）',
    region: 'ID',
    provider: 'Checkout.com',
    merchantId: 'JPM_ID_77304',
    cardBrand: 'VISA',
    feeRate: 3.1,
    feeFixedUsd: null,
    perTxLimit: 8000,
    dailyLimit: 35000,
    currencies: ['IDR'],
    threeDs: true,
    originalCardOnly: false,
    systemBankName: 'Visa 收单',
    systemAccountName: 'J.P. Trading',
    systemAccountNumber: 'VISA-ACQUIRING',
    enabled: true,
    updatedTime: '2026-10-24 14:20:00',
    updater: 'admin',
  },
  {
    id: 308,
    type: 'withdraw',
    name: 'Visa 原卡退回 OCT（印度尼西亚）',
    region: 'ID',
    provider: 'Checkout.com',
    merchantId: 'JPM_ID_77304',
    cardBrand: 'VISA',
    feeRate: 1.1,
    feeFixedUsd: 1.0,
    perTxLimit: 8000,
    dailyLimit: 20000,
    currencies: [],
    threeDs: false,
    originalCardOnly: true,
    systemBankName: null,
    systemAccountName: null,
    systemAccountNumber: null,
    enabled: true,
    updatedTime: '2026-10-24 14:25:00',
    updater: 'admin',
  },
  // ── 菲律宾 ──
  {
    id: 309,
    type: 'deposit',
    name: 'Visa 信用卡入金（菲律宾）',
    region: 'PH',
    provider: 'Adyen',
    merchantId: 'JPM_PH_51928',
    cardBrand: 'VISA',
    feeRate: 3.3,
    feeFixedUsd: null,
    perTxLimit: 6000,
    dailyLimit: 30000,
    currencies: ['PHP'],
    threeDs: true,
    originalCardOnly: false,
    systemBankName: 'Visa 收单',
    systemAccountName: 'J.P. Trading',
    systemAccountNumber: 'VISA-ACQUIRING',
    enabled: true,
    updatedTime: '2026-10-26 09:15:00',
    updater: 'ops02',
  },
  {
    id: 310,
    type: 'withdraw',
    name: 'Visa 原卡退回 OCT（菲律宾）',
    region: 'PH',
    provider: 'Adyen',
    merchantId: 'JPM_PH_51928',
    cardBrand: 'VISA',
    feeRate: 1.2,
    feeFixedUsd: 1.0,
    perTxLimit: 6000,
    dailyLimit: 18000,
    currencies: [],
    threeDs: false,
    originalCardOnly: true,
    systemBankName: null,
    systemAccountName: null,
    systemAccountNumber: null,
    enabled: true,
    updatedTime: '2026-10-26 09:20:00',
    updater: 'ops02',
  },
  // ── 印度（入金已开通，出金渠道备用待启用） ──
  {
    id: 311,
    type: 'deposit',
    name: 'Visa 信用卡入金（印度）',
    region: 'IN',
    provider: 'Stripe',
    merchantId: 'JPM_IN_30615',
    cardBrand: 'VISA',
    feeRate: 3.0,
    feeFixedUsd: null,
    perTxLimit: 5000,
    dailyLimit: 25000,
    currencies: ['INR'],
    threeDs: true,
    originalCardOnly: false,
    systemBankName: 'Visa 收单',
    systemAccountName: 'J.P. Trading',
    systemAccountNumber: 'VISA-ACQUIRING',
    enabled: true,
    updatedTime: '2026-10-28 16:40:00',
    updater: 'admin',
  },
  {
    id: 312,
    type: 'withdraw',
    name: 'Visa 原卡退回 OCT（印度·备用）',
    region: 'IN',
    provider: 'Stripe',
    merchantId: 'JPM_IN_30615',
    cardBrand: 'VISA',
    feeRate: 1.2,
    feeFixedUsd: 1.0,
    perTxLimit: 5000,
    dailyLimit: 15000,
    currencies: [],
    threeDs: false,
    originalCardOnly: true,
    systemBankName: null,
    systemAccountName: null,
    systemAccountNumber: null,
    enabled: false,
    updatedTime: '2026-10-28 16:45:00',
    updater: 'admin',
  },
];

export const mockChannelAuditLogs: ChannelAuditLog[] = [
  { id: 1, time: now, operator: 'admin', action: 'update', detail: '渠道 301（Visa 信用卡入金·越南主通道）单笔限额：8,000 → 10,000 USD' },
  { id: 2, time: '2026-10-28 16:45:00', operator: 'admin', action: 'create', detail: '新增渠道 311/312（印度：Visa 信用卡入金 + OCT 原卡退回备用），结算币种 INR' },
  { id: 3, time: '2026-10-26 09:20:00', operator: 'ops02', action: 'create', detail: '新增渠道 309/310（菲律宾：Visa 信用卡入金 + OCT 原卡退回），收单机构 Adyen' },
  { id: 4, time: '2026-10-24 14:25:00', operator: 'admin', action: 'create', detail: '新增渠道 307/308（印度尼西亚：Visa 信用卡入金 + OCT 原卡退回），收单机构 Checkout.com' },
  { id: 5, time: '2026-10-22 10:05:00', operator: 'ops02', action: 'create', detail: '新增渠道 305/306（泰国：Visa 信用卡入金 + OCT 原卡退回），收单机构 2C2P' },
  { id: 6, time: '2026-10-20 11:05:00', operator: 'admin', action: 'disable', detail: '停用渠道 302（Visa 信用卡入金·越南备用）' },
  { id: 7, time: '2026-10-12 09:40:00', operator: 'ops02', action: 'update', detail: '渠道 303（Visa 原卡退回 OCT·越南主通道）手续费率：0.8% → 1.0%，固定手续费 0 → 1 USD' },
  { id: 8, time: '2026-09-28 16:22:00', operator: 'admin', action: 'enable', detail: '启用渠道 303（Visa 原卡退回 OCT·越南主通道），出金打款方式切换为 OCT 原卡退回' },
];

/** 页面会话级 store：整页刷新重置，SPA 内导航共享 */
let channelStore: PaymentChannel[] | null = null;
let auditStore: ChannelAuditLog[] | null = null;
let auditSeq = 9;
let channelSeq = 313;

const ensureStore = () => {
  if (!channelStore) channelStore = mockPaymentChannels.map((channel) => ({ ...channel }));
  if (!auditStore) auditStore = [...mockChannelAuditLogs];
  return { channels: channelStore, logs: auditStore };
};

export async function fetchPaymentChannelsMock(): Promise<{ channels: PaymentChannel[]; logs: ChannelAuditLog[] }> {
  await Promise.resolve();
  const { channels, logs } = ensureStore();
  return { channels: channels.map((channel) => ({ ...channel })), logs: logs.map((log) => ({ ...log })) };
}

export async function updateChannelMock(
  id: number,
  patch: Partial<Omit<PaymentChannel, 'id' | 'type' | 'region' | 'cardBrand' | 'originalCardOnly'>>,
  changes: string[],
): Promise<PaymentChannel | null> {
  await Promise.resolve();
  const { channels, logs } = ensureStore();
  const idx = channels.findIndex((channel) => channel.id === id);
  if (idx < 0) return null;
  channels[idx] = {
    ...channels[idx],
    ...patch,
    updatedTime: '2026-11-04 15:30:00',
    updater: 'admin',
  };
  logs.unshift({
    id: auditSeq++,
    time: '2026-11-04 15:30:00',
    operator: 'admin',
    action: 'update',
    detail: `渠道 ${id}（${channels[idx].name}）${changes.join('；')}`,
  });
  return { ...channels[idx] };
}

export async function toggleChannelMock(id: number): Promise<PaymentChannel | null> {
  await Promise.resolve();
  const { channels, logs } = ensureStore();
  const idx = channels.findIndex((channel) => channel.id === id);
  if (idx < 0) return null;
  const next = !channels[idx].enabled;
  channels[idx] = { ...channels[idx], enabled: next, updatedTime: '2026-11-04 15:30:00', updater: 'admin' };
  logs.unshift({
    id: auditSeq++,
    time: '2026-11-04 15:30:00',
    operator: 'admin',
    action: next ? 'enable' : 'disable',
    detail: `${next ? '启用' : '停用'}渠道 ${id}（${channels[idx].name}）`,
  });
  return { ...channels[idx] };
}

/** 新增渠道（接口契约：POST /admin/payment-channels）：id 自动分配并写新增留痕 */
export async function addChannelMock(payload: NewChannelPayload): Promise<PaymentChannel> {
  await Promise.resolve();
  const { channels, logs } = ensureStore();
  const channel: PaymentChannel = {
    id: channelSeq++,
    ...payload,
    // 收单账户三字段：新增时可选传入（CFG-011），未传按渠道类型缺省
    systemBankName: payload.systemBankName ?? null,
    systemAccountName: payload.systemAccountName ?? null,
    systemAccountNumber: payload.systemAccountNumber ?? null,
    cardBrand: 'VISA',
    originalCardOnly: payload.type === 'withdraw',
    updatedTime: '2026-11-04 15:30:00',
    updater: 'admin',
  };
  channels.push(channel);
  logs.unshift({
    id: auditSeq++,
    time: '2026-11-04 15:30:00',
    operator: 'admin',
    action: 'create',
    detail: `新增渠道 ${channel.id}（${channel.name}），国家/地区：${regionText(channel.region)}，类型：${channelTypeText[channel.type]}，收单机构：${channel.provider}，结算币种：${channel.currencies.join('/') || 'OCT 原卡退回'}`,
  });
  return { ...channel };
}
