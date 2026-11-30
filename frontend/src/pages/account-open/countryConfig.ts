import { apiClient, extractData, isSuccessResponse } from '../../utils/api';
import { COUNTRIES, type Country } from './countries';

/** 后台「开户国家配置」记录（GET /api/config/countries） */
export interface CountryConfig {
  countryCode: string;
  countryNameZh: string;
  countryNameEn: string;
  currencyCode: string;
  /** 国际电话区号（后台配置下发，如 +84） */
  dialCode: string;
  supported: number; // 1 支持 / 0 暂不支持
  defaultDisplayCurrency: string;
  switchableCurrencies: string[];
  displayDecimals: number;
  minDepositUsd: number;
  minWithdrawUsd: number;
  requireNationalityMatch: number; // 1 国籍需与现居国一致
  displayOrder: number;
}

/** 单国家详情缓存（key 大写 ISO 码），选国家校验与提交前校验共用 */
const detailCache = new Map<string, CountryConfig>();

function baseOf(code: string): Country | undefined {
  return COUNTRIES.find((country) => country.code === code.toUpperCase());
}

/** 配置记录 → 前端 Country 对象（区号/国旗/越南语名以本地静态表兜底） */
export function configToCountry(config: CountryConfig): Country {
  const base = baseOf(config.countryCode);
  return {
    code: config.countryCode.toUpperCase(),
    zh: config.countryNameZh || base?.zh || config.countryNameEn,
    vi: base?.vi ?? config.countryNameEn,
    en: config.countryNameEn || base?.en || config.countryCode,
    dial: config.dialCode?.trim() || base?.dial || '',
    flag: base?.flag ?? '🌐',
  };
}

/** 支持开户的国家列表（按 displayOrder 排序；接口异常返回 null，由调用方回退静态全量列表） */
export async function fetchSupportedCountries(): Promise<Country[] | null> {
  try {
    const response = await apiClient.get('/api/config/countries');
    const list = isSuccessResponse(response)
      ? extractData<CountryConfig[]>(response)
      : null;
    if (!list?.length) return null;
    return list.map(configToCountry);
  } catch {
    return null;
  }
}

/** 单国家配置（含未开放国家，用于「暂不支持」与国籍一致性校验） */
export async function fetchCountryConfig(code: string): Promise<CountryConfig | null> {
  const key = code.toUpperCase();
  const cached = detailCache.get(key);
  if (cached) return cached;
  try {
    const response = await apiClient.get(`/api/config/countries/${key}`);
    if (!isSuccessResponse(response)) return null;
    const detail = extractData<CountryConfig>(response);
    if (detail) detailCache.set(key, detail);
    return detail;
  } catch {
    return null;
  }
}

/** 清空国家配置缓存（配置可能在后台被修改，必要时调用） */
export function clearCountryConfigCache(): void {
  detailCache.clear();
}
