// 可切换币种列表（固定汇率，1 USD 兑换该币种的数量）
// 持仓页与交易页等共享；用户选择持久化在 localStorage key: positionsDisplayCurrency
import { tx } from '../i18n/text';

export const DISPLAY_CURRENCY_STORAGE_KEY = 'positionsDisplayCurrency';

export interface CurrencyOption {
  code: string;
  nameZh: string;
  nameEn: string;
  symbol: string;
  rate: number;
  decimals: number;
}

export const CURRENCIES: CurrencyOption[] = [
  { code: 'USD', nameZh: '美元', nameEn: 'US Dollar', symbol: '$', rate: 1, decimals: 2 },
  { code: 'USDT', nameZh: 'USDT（泰达币）', nameEn: 'Tether', symbol: '₮', rate: 1, decimals: 2 },
  { code: 'VND', nameZh: '越南盾', nameEn: 'Vietnamese Dong', symbol: '₫', rate: 25400, decimals: 0 },
  { code: 'THB', nameZh: '泰国铢', nameEn: 'Thai Baht', symbol: '฿', rate: 34.5, decimals: 2 },
  { code: 'MMK', nameZh: '缅甸元', nameEn: 'Myanmar Kyat', symbol: 'K', rate: 2100, decimals: 0 },
  { code: 'MYR', nameZh: '马来西亚林吉特', nameEn: 'Malaysian Ringgit', symbol: 'RM', rate: 4.7, decimals: 2 },
  { code: 'SGD', nameZh: '新加坡元', nameEn: 'Singapore Dollar', symbol: 'S$', rate: 1.35, decimals: 2 },
  { code: 'IDR', nameZh: '印度尼西亚盾', nameEn: 'Indonesian Rupiah', symbol: 'Rp', rate: 15800, decimals: 0 },
  { code: 'PHP', nameZh: '菲律宾比索', nameEn: 'Philippine Peso', symbol: '₱', rate: 58, decimals: 2 },
  { code: 'EUR', nameZh: '欧元', nameEn: 'Euro', symbol: '€', rate: 0.92, decimals: 2 },
  { code: 'GBP', nameZh: '英镑', nameEn: 'Pound Sterling', symbol: '£', rate: 0.79, decimals: 2 },
  { code: 'AUD', nameZh: '澳元', nameEn: 'Australian Dollar', symbol: 'A$', rate: 1.52, decimals: 2 }
];

// 兜底币种列表：汇率接口不可用时恢复为这份写死配置
const BASE_CURRENCIES: CurrencyOption[] = CURRENCIES.map(item => ({ ...item }));

// 后台汇率管理下发的汇率结构（1 USD 兑换该币种金额）
export interface AdminExchangeRate {
  code: string;
  name: string;
  symbol: string;
  ratePerUsd: number;
}

// ISO 4217 常见小数位口径：KWD/OMR/BHD 为 3 位小数；VND/IDR/JPY/KRW 等大面值货币为整数位；
// 其余币种默认 2 位；未知大面值币种（1 USD 兑换 >= 1000）仍按整数位降级
const CURRENCY_DECIMALS_BY_CODE: Record<string, number> = {
  KWD: 3,
  OMR: 3,
  BHD: 3,
  VND: 0,
  IDR: 0,
  JPY: 0,
  KRW: 0,
  CLP: 0,
  MMK: 0,
  KHR: 0,
  LAK: 0,
  COP: 0
};

function resolveDisplayDecimals(code: string, ratePerUsd: number): number {
  const mapped = CURRENCY_DECIMALS_BY_CODE[code];
  if (mapped !== undefined) {
    return mapped;
  }
  return ratePerUsd >= 1000 ? 0 : 2;
}

// 用后台汇率覆盖可切换币种列表：USD 固定基准 + 后台下发的币种（in-place 替换保持引用不变）
export function applyExchangeRates(rates: AdminExchangeRate[]) {
  const normalized = (Array.isArray(rates) ? rates : [])
    .filter(item => item && typeof item.code === 'string' && item.code.toUpperCase() !== 'USD' && Number(item.ratePerUsd) > 0)
    .map(item => ({
      code: item.code.toUpperCase(),
      nameZh: item.name || item.code,
      nameEn: item.name || item.code,
      symbol: item.symbol || item.code,
      rate: Number(item.ratePerUsd),
      decimals: resolveDisplayDecimals(item.code.toUpperCase(), Number(item.ratePerUsd))
    }));
  const merged: CurrencyOption[] = [
    { ...BASE_CURRENCIES[0] },
    ...normalized
  ];
  CURRENCIES.splice(0, CURRENCIES.length, ...merged);
  // 当前选中币种不在后台下发列表中时，回退 USD
  if (!merged.some(item => item.code === getCurrentDisplayCurrency().code)) {
    setDisplayCurrency('USD');
  }
}

// 汇率接口不可用时恢复兜底列表，并回退 USD 展示
export function restoreBaseCurrencies() {
  CURRENCIES.splice(0, CURRENCIES.length, ...BASE_CURRENCIES.map(item => ({ ...item })));
  setDisplayCurrency('USD');
}

// ===== 国家币种约束（来自「开户国家配置」；未应用配置时不限制，行为与原逻辑一致）=====

// 可切换币种白名单；null 表示不限制（配置未应用或后台未下发有效白名单）
let allowedCurrencyCodes: string[] | null = null;
// 国家默认展示币种（无持久化选择时使用）
let countryDefaultCurrency = 'USD';
export interface CountryCurrencyConfigInput {
  switchableCurrencies?: string[];
  defaultDisplayCurrency?: string;
  /** 国家本币法币代码（如 VND / THB / KWD）：displayDecimals 作用于该币种，而非默认展示币种 */
  currencyCode?: string;
  displayDecimals?: number | string;
}

// 应用开户国家的币种约束：可切换币种白名单 + 默认展示币种 + 默认币种小数位覆盖
export function applyCountryCurrencyConfig(config: CountryCurrencyConfigInput) {
  const switchable = Array.isArray(config.switchableCurrencies)
    ? config.switchableCurrencies.map(item => String(item).trim().toUpperCase()).filter(Boolean)
    : [];
  allowedCurrencyCodes = switchable.length > 0 ? switchable : null;
  const defaultCode = String(config.defaultDisplayCurrency || 'USD').trim().toUpperCase() || 'USD';
  countryDefaultCurrency = allowedCurrencyCodes && !allowedCurrencyCodes.includes(defaultCode)
    ? allowedCurrencyCodes[0]
    : defaultCode;
  // 法币小数位覆盖：displayDecimals 语义是「国家本币法币的小数位」，只作用于 currencyCode
  // （如越南 VND=0、科威特 KWD=3）；USD 固定 2 位小数、不随国家配置覆盖。
  // 此前误把 displayDecimals 应用到了默认展示币种 USD，导致越南 41.17 被显示成 41。
  const fiatCode = String(config.currencyCode || '').trim().toUpperCase();
  const decimals = Number(config.displayDecimals);
  const fiatDecimals = Number.isFinite(decimals) ? decimals : null;
  if (fiatDecimals != null && fiatCode) {
    const target = CURRENCIES.find(item => item.code === fiatCode);
    if (target) {
      target.decimals = fiatDecimals;
    }
  }
  // 当前持久化币种不在允许列表时，回退国家默认币种（仅在本模块读写点处理）
  if (allowedCurrencyCodes && !allowedCurrencyCodes.includes(getCurrentDisplayCurrency().code)) {
    setDisplayCurrency(countryDefaultCurrency);
  }
}

// 可切换币种列表：CURRENCIES 按国家白名单过滤（保持原顺序）；未应用配置时返回全量
export function getSelectableCurrencies(): CurrencyOption[] {
  if (!allowedCurrencyCodes) return CURRENCIES;
  return CURRENCIES.filter(item => allowedCurrencyCodes!.includes(item.code));
}

// 币种名称按语言本地化：i18n 以中文名为 key（含后台汇率下发的币种），
// 未配置译文的语言回退 key 本身（中文名）；与国家配置 countryNameFor 的回退策略一致
export function currencyNameFor(option: CurrencyOption): string {
  return tx(option.nameZh || option.code);
}

// 币种副名称：优先英文原名；后台汇率下发的币种只有中文名（nameZh === nameEn）时，
// 回退为按当前语言的本地化名称，保证弹窗副行不出现与界面语言不一致的文字
export function currencySecondaryNameFor(option: CurrencyOption): string {
  const en = option.nameEn || '';
  const hasLatinName = en && !/[\u4e00-\u9fff]/.test(en);
  return hasLatinName ? en : tx(option.nameZh || option.code);
}

// 国家默认展示币种代码
export function getCountryDefaultCurrency(): string {
  return countryDefaultCurrency;
}

// 读取当前展示币种（localStorage 持久化，默认 USD）
// 应用国家约束后：无持久化值时使用国家默认币种；持久化值不在允许列表时自动改写为默认币种
export function getCurrentDisplayCurrency(): CurrencyOption {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(DISPLAY_CURRENCY_STORAGE_KEY);
  } catch {
    stored = null;
  }
  const findOption = (code: string) => CURRENCIES.find(item => item.code === code);
  if (allowedCurrencyCodes) {
    if (!stored) {
      return findOption(countryDefaultCurrency) ?? CURRENCIES[0];
    }
    const code = stored.toUpperCase();
    if (!allowedCurrencyCodes.includes(code)) {
      // 非法持久化值：改写为国家默认币种并更新 localStorage
      setDisplayCurrency(countryDefaultCurrency);
      return findOption(countryDefaultCurrency) ?? CURRENCIES[0];
    }
    return findOption(code) ?? findOption(countryDefaultCurrency) ?? CURRENCIES[0];
  }
  return findOption(stored || 'USD') ?? CURRENCIES[0];
}

// 展示币种变更事件：同页签内切换币种后，所有已挂载的展示点实时同步
export const DISPLAY_CURRENCY_CHANGE_EVENT = 'displayCurrencyChange';

export function setDisplayCurrency(code: string) {
  try {
    localStorage.setItem(DISPLAY_CURRENCY_STORAGE_KEY, code);
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }
  window.dispatchEvent(new CustomEvent(DISPLAY_CURRENCY_CHANGE_EVENT));
}

// ===== 展示币种归属隔离 =====
// 背景：positionsDisplayCurrency 是 localStorage 全局 key，跨账号共享；
// 同设备上一个账号（如越南用户）选过 VND 后，新注册用户会继承该脏数据，
// 且若其国家解析回越南白名单（含 VND），保护逻辑不会改写，VND 会一直保留。
// 解法：记录展示币种的归属用户，登录/切换账号时非同一用户即清除持久化选择，
// 让新账号回到「国家默认展示币种」（后台 defaultDisplayCurrency，缺省 USD）。
const DISPLAY_CURRENCY_OWNER_KEY = 'positionsDisplayCurrencyOwner';

export function resetDisplayCurrencyForUser(userId: string | number | null | undefined) {
  try {
    const owner = localStorage.getItem(DISPLAY_CURRENCY_OWNER_KEY);
    const nextOwner = String(userId ?? '');
    // 同一账号（含未登录游客态 ''）保留其选择，避免每次刷新被误清
    if (owner === nextOwner) return;
    localStorage.removeItem(DISPLAY_CURRENCY_STORAGE_KEY);
    localStorage.setItem(DISPLAY_CURRENCY_OWNER_KEY, nextOwner);
    window.dispatchEvent(new CustomEvent(DISPLAY_CURRENCY_CHANGE_EVENT));
  } catch {
    /* 存储不可用时静默忽略 */
  }
}

// ===== 展示层换算 =====
// 后端 user_accounts / trade_orders / fund_flows 一律 USD 单币种记账（平台账户统一 USD）。
// 前端展示层按「当前展示币种」换算，rate 语义为 1 USD 兑该币种数量，USD 作中间基准；
// 本币参考行（≈ VND/THB 等）仅为换算展示，不再存在多币种账户概念。

// USD 记账金额 → 当前展示币种数值
export function accountToDisplayAmount(amount: number): number {
  return amount * getCurrentDisplayCurrency().rate;
}

// 当前展示币种数值 → USD 记账金额（保留 2 位小数，非负）
export function displayToUsdAmount(amount: number): number {
  return Math.max(0, Math.round(amount / getCurrentDisplayCurrency().rate * 100) / 100);
}
