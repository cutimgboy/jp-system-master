import apiClient, { extractData } from '../utils/api';
import { devWarnOnce } from '../utils/devLog';

// 品种交易配置：与后台管理系统-行情管理模块（品种交易管理/品种信息管理）约定的对接结构。
// 接口不可用时返回 null（调用方禁用下单并提示），不回退本地写死的赔率配置。

export interface PayoutTier {
  minAmount: number; // 该档起始金额（USD）
  rate: number; // 赔率（%），如 92 表示盈利可得本金的 92%
}

export interface TradingSessionGroup {
  days: number[]; // 0=周日 ... 6=周六（与 Date.getDay 一致）
  sessions: Array<[string, string]>; // 时段 ['HH:MM', 'HH:MM']，结束支持 '24:00'
}

export type TradingCloseReason = 'holiday' | 'session' | 'delisted';

export interface TradingConfig {
  code: string;
  symbol?: string;
  enabled: boolean; // 上下架状态
  payoutRate: number; // 基础赔率（%）
  payoutTiers?: PayoutTier[]; // 赔率分档
  expiryOptions: number[]; // 可选到期时长（秒）
  defaultDuration: number; // 默认到期时长（秒）
  minAmount: number; // 单笔最低投资金额（USD）
  maxAmount: number; // 单笔最高投资金额（USD），0 表示不限
  defaultInvestment?: Record<string, number>; // 各币种默认投资金额（键为币种代码，来自后台品种交易配置-默认金额）
  riskLimit: number; // 风控限额（USD），0 表示不限
  decimals: number; // 行情小数位
  /** 限价条件单有效期（小时，默认 24，最多 168）：用于限价下单提示「有效期至」 */
  limitExpireHours?: number;
  quoteSource?: string; // 报价源
  quoteStale?: boolean; // 行情是否延迟
  tradingOpen: boolean; // 是否处于可交易状态（时段 + 节假日综合判断）
  closeReason?: TradingCloseReason; // 不可交易原因
  tradingHours?: TradingSessionGroup[]; // 交易时段（按星期分组）
}

export interface Holiday {
  date: string; // YYYY-MM-DD
  name?: string;
  symbols: 'all' | string[]; // 影响的品种，'all' 表示全部
}

function parseHHMM(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return 0;
  }
  return hours * 60 + minutes;
}

// 判断当前时间是否在配置的交易时段内（时段按 GMT+8 北京时间配置，与后台管理口径一致；
// 任意时区的设备均按北京时间换算，避免用户本地时区导致开闭市判断漂移）
export function isWithinTradingHours(hours: TradingSessionGroup[] | undefined, now = new Date()): boolean {
  if (!hours || hours.length === 0) {
    return true;
  }
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const beijing = new Date(utcMs + 8 * 60 * 60000);
  const day = beijing.getDay();
  const minutes = beijing.getHours() * 60 + beijing.getMinutes();
  return hours.some(group =>
    Array.isArray(group.days) && group.days.includes(day) &&
    (group.sessions || []).some(([start, end]) => minutes >= parseHHMM(start) && minutes < parseHHMM(end))
  );
}

// 各币种默认投资金额兜底表（后台「品种交易配置-默认金额」未配置/接口未返回时使用）
export const FALLBACK_DEFAULT_INVESTMENT: Record<string, number> = {
  USD: 5,
  VND: 100000,
  IDR: 90000,
  THB: 150,
  PHP: 300,
  INR: 450,
};

// 品种默认投资金额（展示币种口径）：优先后台配置的币种键，缺失回落前端内置默认值；
// 并夹到品种 minAmount/maxAmount（USD）区间内
export function resolveDefaultInvestment(
  config: TradingConfig | null | undefined,
  currencyCode: string,
  currencyRate: number
): number {
  const configured = Number(config?.defaultInvestment?.[currencyCode]);
  const raw = Number.isFinite(configured) && configured > 0
    ? configured
    : FALLBACK_DEFAULT_INVESTMENT[currencyCode] ?? FALLBACK_DEFAULT_INVESTMENT.USD;
  const minUsd = Number.isFinite(config?.minAmount) ? Number(config?.minAmount) : 1;
  const maxUsd = Number(config?.maxAmount) > 0 ? Number(config?.maxAmount) : Number.POSITIVE_INFINITY;
  const clampedUsd = Math.min(maxUsd, Math.max(minUsd, raw / currencyRate));
  return Math.max(1, Math.round(clampedUsd * currencyRate));
}

// 按下单金额（USD）匹配赔率分档，未命中分档时回退基础赔率
export function resolvePayoutRate(config: TradingConfig | null | undefined, amountUsd: number): number {
  const base = typeof config?.payoutRate === 'number' ? config.payoutRate : 92;
  const tiers = config?.payoutTiers;
  if (!Array.isArray(tiers) || tiers.length === 0) {
    return base;
  }
  const matched = tiers
    .filter(tier => Number.isFinite(amountUsd) && amountUsd >= tier.minAmount)
    .sort((a, b) => b.minAmount - a.minAmount)[0];
  return matched?.rate ?? base;
}

// 判断品种当前时刻是否处于节假日休市
// 交易日历的日期由后台按北京时间（GMT+8）自然日配置；此处把每个休市日换算为真实时刻区间
// （北京 D 日 00:00–24:00 = UTC [D-1 16:00, D 16:00)），再用当前时刻判定，
// 等效于按用户本地时区换算展示，任何时区的设备判定结果一致
export function isSymbolOnHoliday(holidays: Holiday[], code: string, now = new Date()): boolean {
  const nowMs = now.getTime();
  return holidays.some(holiday => {
    if (!(holiday?.date && /^\d{4}-\d{2}-\d{2}$/.test(holiday.date))) return false;
    if (holiday.symbols !== 'all' && !(Array.isArray(holiday.symbols) && holiday.symbols.includes(code))) {
      return false;
    }
    // 北京时间 D 日 00:00 对应的 UTC 毫秒
    const startMs = Date.parse(`${holiday.date}T00:00:00Z`) - 8 * 3600 * 1000;
    return Number.isFinite(startMs) && nowMs >= startMs && nowMs < startMs + 24 * 3600 * 1000;
  });
}

function isValidTradingConfig(config: any): config is TradingConfig {
  return !!config && typeof config === 'object' &&
    typeof config.code === 'string' &&
    typeof config.payoutRate === 'number' &&
    Array.isArray(config.expiryOptions) && config.expiryOptions.length > 0 &&
    typeof config.tradingOpen === 'boolean';
}

// 获取品种交易配置：接口不可用或返回结构不符合约定时返回 null，
// 调用方据此禁用下单并提示「交易配置加载失败」，绝不使用本地写死赔率
export async function fetchTradingConfig(code: string): Promise<TradingConfig | null> {
  try {
    const response = await apiClient.get(`/api/products/${code}/trading-config`);
    const data = extractData<TradingConfig>(response);
    if (!isValidTradingConfig(data)) {
      throw new Error('trading-config 返回结构不符合约定');
    }
    return data;
  } catch (error) {
    devWarnOnce(`[tradingConfig] 品种 ${code} 交易配置接口不可用，禁用下单:`, error);
    return null;
  }
}

// 获取交易日历（节假日）：接口不可用时回退空列表（视为无节假日休市）
export async function fetchHolidays(): Promise<Holiday[]> {
  try {
    const response = await apiClient.get('/api/market/holidays');
    const data = extractData<Holiday[]>(response);
    if (!Array.isArray(data)) {
      return [];
    }
    return data.filter(holiday => holiday && typeof holiday.date === 'string');
  } catch (error) {
    devWarnOnce('[tradingConfig] 交易日历接口不可用，使用空节假日列表:', error);
    return [];
  }
}
