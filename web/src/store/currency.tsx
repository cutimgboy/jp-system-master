import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiClient, extractData } from '../lib/api';
import { formatNumber } from '../lib/format';
import type { CountryConfig, ExchangeRate } from '../lib/types';
import { useAuth } from './auth';

const ZERO_DECIMAL = new Set(['VND', 'JPY', 'KRW', 'IDR', 'MMK', 'KHR', 'LAK', 'HUF', 'UGX', 'RWF', 'CLP', 'PYG']);
const SUFFIX_SYMBOL = new Set(['VND', 'JPY', 'KRW', 'IDR', 'MMK', 'KHR', 'LAK', 'HUF', 'UGX', 'RWF', 'CLP', 'PYG']);

export interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
  rate: number;
  decimals: number;
}

interface CurrencyContextValue {
  currencyCode: string;
  setCurrencyCode: (code: string) => void;
  options: CurrencyOption[];
  rate: number;
  /** USD 基准金额 → 当前展示币种字符串 */
  format: (usd: number | null | undefined, digits?: number) => string;
  symbol: string;
  /** 投资金额 +/- 步长（当前展示币种单位，按开户国家配置的本币步长换算；0 = 未配置/自动） */
  investmentStep: number;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

const FALLBACK: CurrencyOption = { code: 'USD', name: '美元', symbol: '$', rate: 1, decimals: 2 };

function storageKey(userId?: number | null) {
  return `jpm_web_currency_${userId ?? 'guest'}`;
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [countries, setCountries] = useState<CountryConfig[]>([]);
  const [currencyCode, setCurrencyCodeState] = useState<string>(
    () => localStorage.getItem(storageKey(user?.id)) || 'USD',
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [rateRes, countryRes] = await Promise.allSettled([
        apiClient.get('/api/exchange-rates'),
        apiClient.get('/api/config/countries'),
      ]);
      if (cancelled) return;
      if (rateRes.status === 'fulfilled') {
        const list = extractData<ExchangeRate[]>(rateRes.value);
        setRates(Array.isArray(list) ? list.filter((item) => item.enabled !== false && item.ratePerUsd > 0) : []);
      }
      if (countryRes.status === 'fulfilled') {
        const list = extractData<CountryConfig[]>(countryRes.value);
        setCountries(Array.isArray(list) ? list : []);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 用户开户国家配置：决定持仓页可切换币种与默认展示币种
  const activeCountry = useMemo(() => {
    if (!user?.country) return undefined;
    return countries.find(
      (item) => item.countryNameZh === user.country || item.countryCode === user.country,
    );
  }, [user?.country, countries]);

  // 可展示币种：后台「开户国家配置-货币配置（持仓页）」的 switchableCurrencies
  const allowedCodes = useMemo(() => {
    if (!activeCountry) return null;
    const configured = Array.isArray(activeCountry.switchableCurrencies)
      ? activeCountry.switchableCurrencies.filter(Boolean)
      : [];
    const merged = configured.length
      ? configured
      : [activeCountry.currencyCode, 'USD'].filter(Boolean);
    return Array.from(new Set(['USD', ...merged]));
  }, [activeCountry]);

  const options = useMemo<CurrencyOption[]>(() => {
    const rateByCode = new Map(rates.map((rate) => [rate.code, rate]));
    const codes = allowedCodes ?? rates.map((rate) => rate.code);
    const list: CurrencyOption[] = [FALLBACK];
    for (const code of codes) {
      if (code === 'USD') continue;
      if (list.some((item) => item.code === code)) continue;
      const rate = rateByCode.get(code);
      if (!rate) continue;
      const country = countries.find((item) => item.currencyCode === code);
      list.push({
        code: rate.code,
        name: rate.name || rate.code,
        symbol: rate.symbol || rate.code,
        rate: Number(rate.ratePerUsd) || 1,
        // USD 固定两位；本币按国家配置；其余默认两位
        decimals: ZERO_DECIMAL.has(rate.code) ? (country?.displayDecimals ?? 0) : 2,
      });
    }
    return list;
  }, [rates, countries, allowedCodes]);

  // 用户切换 / 首次登录：按开户国家默认展示币种（per-user 持久化）
  useEffect(() => {
    const saved = localStorage.getItem(storageKey(user?.id));
    if (saved && options.some((item) => item.code === saved)) {
      setCurrencyCodeState(saved);
      return;
    }
    const preferred = activeCountry?.defaultDisplayCurrency || activeCountry?.currencyCode || 'USD';
    const next = options.some((item) => item.code === preferred) ? preferred : 'USD';
    setCurrencyCodeState(next);
  }, [user?.id, activeCountry, options]);

  const setCurrencyCode = useCallback(
    (code: string) => {
      setCurrencyCodeState(code);
      localStorage.setItem(storageKey(user?.id), code);
    },
    [user?.id],
  );

  const active = options.find((item) => item.code === currencyCode) ?? FALLBACK;

  // 下单页投资金额步长：后台按本币配置，展示币种非本币时按汇率换算为展示币种单位
  const investmentStep = useMemo(() => {
    const stepLocal = Number(activeCountry?.investmentStep ?? 0);
    if (!(stepLocal > 0)) return 0;
    const localCode = activeCountry?.currencyCode;
    if (!localCode || localCode === active.code) return stepLocal;
    const localRate = Number(rates.find((rate) => rate.code === localCode)?.ratePerUsd);
    if (!(localRate > 0)) return 0;
    return Math.round(stepLocal * (active.rate / localRate) * 10000) / 10000;
  }, [activeCountry, active.code, active.rate, rates]);

  const format = useCallback(
    (usd: number | null | undefined, digits?: number) => {
      const num = Number(usd ?? 0);
      if (!Number.isFinite(num)) return '--';
      const decimals = digits ?? active.decimals;
      const value = formatNumber(num * active.rate, decimals);
      if (active.code === 'USD') return `$${value}`;
      if (active.code === 'USDT') return `₮${value}`;
      if (SUFFIX_SYMBOL.has(active.code)) return `${value} ${active.symbol}`;
      return `${active.symbol}${value}`;
    },
    [active],
  );

  const value = useMemo<CurrencyContextValue>(
    () => ({
      currencyCode: active.code,
      setCurrencyCode,
      options,
      rate: active.rate,
      format,
      symbol: active.symbol,
      investmentStep,
    }),
    [active, options, setCurrencyCode, format, investmentStep],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error('useCurrency must be used within CurrencyProvider');
  return context;
}
