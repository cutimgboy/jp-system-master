import { getCurrentLanguage, translate } from '../i18n';

/** 交易页共用类型与计算：口径与 APP 交易页 / 后台品种交易配置保持一致 */

export interface PayoutTier {
  minAmount: number;
  /** 盈利率（%），如 80 表示盈利可得本金的 80% */
  rate: number;
}

export interface TradingSessionGroup {
  days: number[];
  sessions: Array<[string, string]>;
}

export interface TradingConfig {
  code: string;
  symbol?: string;
  enabled: boolean;
  payoutRate: number;
  payoutTiers?: PayoutTier[];
  expiryOptions: number[];
  defaultDuration: number;
  minAmount: number;
  maxAmount: number;
  defaultInvestment?: Record<string, number>;
  riskLimit: number;
  decimals: number;
  /** 品种行情价格步长（限价触发价 +/- 按钮步长，0 = 按 decimals 自动推导） */
  priceStep?: number;
  quoteSource?: string;
  quoteStale?: boolean;
  tradingOpen: boolean;
  closeReason?: 'holiday' | 'session' | 'delisted';
  tradingHours?: TradingSessionGroup[];
  tradingHoursText?: string;
}

export interface KlineBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface Holiday {
  date: string;
  name?: string;
  symbols: 'all' | string[];
}

export interface ProductDetail {
  code?: string;
  tradeCode?: string;
  nameCn?: string;
  nameEn?: string;
  nameVn?: string;
  type?: string;
  currencyType?: string;
  marginCurrency?: string;
  decimalPlaces?: number | string;
  contractSize?: number | string;
  minPriceChange?: number | string;
  fixedLeverage?: number | string;
  spread?: number | string;
  bidSpread?: number | string;
  askSpread?: number | string;
  tradingHours?: string | null;
  companyName?: string | null;
  market?: string | null;
  marketCn?: string | null;
  marketEn?: string | null;
  website?: string | null;
  marketCapRank?: number | null;
  // 后台「品种信息管理-公司信息」字段
  listingDate?: string | null;
  issuePrice?: string | number | null;
  isinCode?: string | null;
  foundedYear?: string | number | null;
  ceo?: string | null;
  employees?: string | number | null;
  countryCn?: string | null;
  countryEn?: string | null;
  countryVn?: string | null;
  // 后台「品种信息管理-币种信息」字段
  marketCap?: string | number | null;
  fullyDilutedMarketCap?: string | number | null;
  circulatingSupply?: string | number | null;
  maxSupply?: string | number | null;
  totalSupply?: string | number | null;
  issueDate?: string | null;
  allTimeHigh?: string | number | null;
  allTimeLow?: string | number | null;
  description?: string | null;
  descriptionCn?: string | null;
  descriptionTw?: string | null;
  descriptionEn?: string | null;
  descriptionVn?: string | null;
  faqs?: Array<{ id?: number; q?: Record<string, string>; a?: Record<string, string> }>;
}

/** 多语言字段取简体中文优先，回退英文 / 首个非空值 */
export function localizedText(map: Record<string, string> | null | undefined): string {
  if (!map) return '';
  return map['zh-CN'] || map['zh-TW'] || map.en || Object.values(map).find(Boolean) || '';
}

/** 图表时间维度：与 APP TradingChart 的 HISTORY_CONFIG 同口径 */
export type ChartRange = 'rt' | 'w' | 'm' | '3m' | 'y';

export const RANGE_OPTIONS: Array<{ key: ChartRange; label: string }> = [
  { key: 'rt', label: '实时' },
  { key: 'w', label: '近1周' },
  { key: 'm', label: '近1月' },
  { key: '3m', label: '近3月' },
  { key: 'y', label: '近1年' },
];

/** 历史维度 → K 线周期与覆盖天数（实时维度沿用顶部周期按钮） */
export const RANGE_PLAN: Record<Exclude<ChartRange, 'rt'>, { interval: string; days: number; barSeconds: number }> = {
  w: { interval: '5m', days: 7, barSeconds: 300 },
  m: { interval: '15m', days: 30, barSeconds: 900 },
  '3m': { interval: '1h', days: 90, barSeconds: 3600 },
  y: { interval: '1d', days: 365, barSeconds: 86400 },
};

/** 后端单次 K 线最大条数与前端内存上限（与 APP 分页口径一致） */
export const KLINE_PAGE_SIZE = 1200;
export const KLINE_MAX_POINTS = 5000;

/** 历史维度需要的 K 线条数（按覆盖天数 / 单根秒数换算，封顶内存上限） */
export function rangeBarCount(range: Exclude<ChartRange, 'rt'>): number {
  const plan = RANGE_PLAN[range];
  return Math.min(KLINE_MAX_POINTS, Math.ceil((plan.days * 86400) / plan.barSeconds));
}

/** 后端下单时长防呆上限：24 小时（具体可选档位以后台品种配置 duration_options 为准） */
export const MIN_DURATION = 15;
export const MAX_DURATION = 86400;

export function availableDurations(config: TradingConfig | null): number[] {
  const list = (config?.expiryOptions ?? []).filter(
    (seconds) => Number.isFinite(seconds) && seconds >= MIN_DURATION && seconds <= MAX_DURATION,
  );
  const unique = Array.from(new Set(list)).sort((a, b) => a - b);
  return unique.length > 0 ? unique : [15, 30, 60, 180, 300, 600, 900, 1800];
}

export function formatDuration(seconds: number, lang = getCurrentLanguage()): string {
  if (seconds < 60) return translate(lang, '{n}秒', { n: seconds });
  if (seconds % 60 === 0) return translate(lang, '{n}分', { n: seconds / 60 });
  return translate(lang, '{m}分{n}秒', { m: Math.floor(seconds / 60), n: seconds % 60 });
}

/**
 * 各币种默认投资金额兜底表（约 5 USD 等值，与后台 DEFAULT_INVESTMENT_BY_CURRENCY 一致）；
 * 后台「品种交易配置-默认金额」未配置该币种时回退此表
 */
export const FALLBACK_DEFAULT_INVESTMENT: Record<string, number> = {
  USD: 5,
  AED: 18, ARS: 4000, AUD: 8, BDT: 600, BHD: 2, BND: 7, BRL: 30, CAD: 7, CHF: 4, CLP: 4800,
  CNY: 36, COP: 20000, CZK: 120, DKK: 35, EGP: 150, EUR: 5, GBP: 4, GHS: 75, HKD: 40, IDR: 90000,
  ILS: 18, INR: 450, JPY: 750, KES: 650, KHR: 20000, KWD: 2, LAK: 110000, LKR: 1500, MAD: 50,
  MMK: 10500, MOP: 40, MXN: 90, MYR: 22, NGN: 7500, NOK: 55, NPR: 700, NZD: 8, OMR: 2, PEN: 19,
  PHP: 300, PKR: 1400, PLN: 20, QAR: 18, RON: 23, SAR: 19, SEK: 55, SGD: 7, THB: 150, TRY: 175,
  TWD: 160, VND: 100000, ZAR: 90,
};

/**
 * 品种默认投资金额（展示币种口径，与 APP resolveDefaultInvestment 同口径）：
 * 优先后台配置的币种键，缺失回退内置默认表，并按 minAmount/maxAmount（USD）夹取区间
 */
export function resolveDefaultInvestment(
  config: TradingConfig | null | undefined,
  currencyCode: string,
  ratePerUsd: number,
): number {
  const rate = Number(ratePerUsd) > 0 ? Number(ratePerUsd) : 1;
  const configured = Number(config?.defaultInvestment?.[currencyCode]);
  const raw = Number.isFinite(configured) && configured > 0
    ? configured
    : FALLBACK_DEFAULT_INVESTMENT[currencyCode] ?? FALLBACK_DEFAULT_INVESTMENT.USD;
  const minUsd = Number.isFinite(config?.minAmount) ? Number(config?.minAmount) : 1;
  const maxUsd = Number(config?.maxAmount) > 0 ? Number(config?.maxAmount) : Number.POSITIVE_INFINITY;
  const clampedUsd = Math.min(maxUsd, Math.max(minUsd, raw / rate));
  return Math.max(1, Math.round(clampedUsd * rate));
}

/** 按下单金额（USD）匹配赔率分档；未命中回退基础赔率 */
export function resolvePayoutRate(config: TradingConfig | null, amountUsd: number): number {
  const base = Number(config?.payoutRate ?? 0);
  const tiers = config?.payoutTiers;
  if (!Array.isArray(tiers) || tiers.length === 0) return base;
  const matched = tiers
    .filter((tier) => Number.isFinite(amountUsd) && amountUsd >= Number(tier.minAmount))
    .sort((a, b) => Number(b.minAmount) - Number(a.minAmount))[0];
  return Number(matched?.rate ?? base);
}

function parseHHMM(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : 0;
}

/** 交易时段按北京时间（GMT+8）配置，任意时区设备换算一致 */
export function isWithinTradingHours(hours: TradingSessionGroup[] | undefined, now = new Date()): boolean {
  if (!hours || hours.length === 0) return true;
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const beijing = new Date(utcMs + 8 * 60 * 60000);
  const day = beijing.getDay();
  const minutes = beijing.getHours() * 60 + beijing.getMinutes();
  return hours.some(
    (group) =>
      Array.isArray(group.days) &&
      group.days.includes(day) &&
      (group.sessions || []).some(([start, end]) => minutes >= parseHHMM(start) && minutes < parseHHMM(end)),
  );
}

/** 节假日（按北京时间自然日）是否影响该品种 */
export function isSymbolOnHoliday(holidays: Holiday[], code: string, now = new Date()): boolean {
  const nowMs = now.getTime();
  return holidays.some((holiday) => {
    if (!holiday?.date || !/^\d{4}-\d{2}-\d{2}$/.test(holiday.date)) return false;
    if (holiday.symbols !== 'all' && !(Array.isArray(holiday.symbols) && holiday.symbols.includes(code))) {
      return false;
    }
    const startMs = Date.parse(`${holiday.date}T00:00:00Z`) - 8 * 3600 * 1000;
    return Number.isFinite(startMs) && nowMs >= startMs && nowMs < startMs + 24 * 3600 * 1000;
  });
}

/** 交易闸门：下架 / 休市（时段或节假日）；返回禁用原因 */
export function resolveTradingGate(
  config: TradingConfig | null,
  holidays: Holiday[],
  code: string,
  now = new Date(),
): { open: boolean; message: string } {
  if (!config) return { open: false, message: '交易配置加载中…' };
  if (!config.enabled) return { open: false, message: '该品种已暂停交易，请稍后再试' };
  if (config.closeReason === 'delisted') return { open: false, message: '该品种已下架，暂停交易' };
  if (isSymbolOnHoliday(holidays, code, now)) return { open: false, message: '今日为节假日休市，暂停交易' };
  const withinHours = config.tradingHours?.length ? isWithinTradingHours(config.tradingHours, now) : config.tradingOpen;
  if (!withinHours) return { open: false, message: '当前非交易时段，请在开市后进行交易' };
  return { open: true, message: '' };
}

/** 秒级倒计时文本 */
export function formatCountdown(target: string | number | null | undefined, now = Date.now()): string {
  if (!target) return '--';
  const end = typeof target === 'number' ? target : new Date(target).getTime();
  if (!Number.isFinite(end)) return '--';
  const remain = Math.max(0, Math.floor((end - now) / 1000));
  const minutes = Math.floor(remain / 60);
  const seconds = remain % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
