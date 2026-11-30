import { getCurrentLanguage } from '../../i18n/text';
import { productFallbackMap } from './productFallback';

export interface ProductInfo {
  code?: string;
  tradeCode?: string;
  name?: string;
  nameCn?: string;
  nameEn?: string;
  nameVn?: string;
  type?: string;
  currencyType?: string;
  marginCurrency?: string;
  decimalPlaces?: number;
  bidSpread?: number;
  askSpread?: number;
  spread?: number;
  contractSize?: number;
  minPriceChange?: number;
  fixedLeverage?: number;
  liquidationRange?: number;
  forcedLiquidationRatio?: number;
  tradingHours?: string;
  companyName?: string;
  listingDate?: string;
  issuePrice?: number | string;
  isinCode?: string;
  foundedYear?: number | string;
  ceo?: string;
  market?: string;
  marketCn?: string;
  marketEn?: string;
  employees?: number | string;
  fiscalYearEnd?: number | string;
  address?: string;
  city?: string;
  provinceCn?: string;
  provinceEn?: string;
  countryCn?: string;
  countryEn?: string;
  countryVn?: string;
  zipCode?: string | number;
  phone?: string;
  website?: string;
  marketCapRank?: number;
  marketCap?: string;
  fullyDilutedMarketCap?: string;
  circulatingSupply?: string;
  maxSupply?: string;
  totalSupply?: string;
  issueDate?: string;
  allTimeHigh?: string | number;
  allTimeLow?: string | number;
  descriptionCn?: string;
  descriptionVn?: string;
  descriptionTw?: string;
  descriptionEn?: string;
  descriptionTh?: string;
  descriptionMy?: string;
  descriptionMs?: string;
  descriptionId?: string;
  descriptionPh?: string;
  descriptionEs?: string;
  descriptionPt?: string;
  descriptionHi?: string;
  descriptionKo?: string;
  descriptionJa?: string;
  descriptionBn?: string;
  descriptionUr?: string;
  descriptionAr?: string;
  descriptionTr?: string;
  descriptionRu?: string;
  price?: number;
  change?: number;
  changePercent?: number;
}

type ProductInfoMap = Record<string, ProductInfo>;

const fallbackByCode = productFallbackMap as ProductInfoMap;

function normalizeProductCode(code: string) {
  return code.trim().split('.')[0].toUpperCase();
}

function hasValue(value: unknown) {
  return value !== undefined && value !== null && value !== '';
}

export function getFallbackProductInfo(stockCode: string): ProductInfo | null {
  return fallbackByCode[normalizeProductCode(stockCode)] || null;
}

export function mergeProductInfo(stockCode: string, apiInfo?: ProductInfo | null): ProductInfo | null {
  const fallback = getFallbackProductInfo(stockCode);
  if (!fallback && !apiInfo) {
    return null;
  }
  const merged: ProductInfo = {
    ...(fallback || {}),
    ...(apiInfo || {}),
  };
  if (!hasValue(merged.tradeCode)) {
    merged.tradeCode = apiInfo?.tradeCode || fallback?.tradeCode || stockCode;
  }
  if (!hasValue(merged.market) && hasValue(merged.marketCn)) {
    merged.market = merged.marketCn;
  }
  return merged;
}

export function getLocalizedProductName(productInfo: ProductInfo | null | undefined, fallbackCode: string) {
  if (!productInfo) {
    return fallbackCode;
  }
  const fallbackName = productInfo.nameEn || productInfo.name;
  const currentLanguage = getCurrentLanguage();
  if (currentLanguage === 'zh-CN' || currentLanguage === 'zh-TW') {
    return productInfo.nameCn || fallbackName || productInfo.nameVn || fallbackCode;
  }
  if (currentLanguage === 'vi') {
    return productInfo.nameVn || fallbackName || productInfo.nameCn || fallbackCode;
  }
  return productInfo.nameEn || productInfo.name || productInfo.nameCn || fallbackCode;
}

/** APP 语言 → 品种简介字段（与后端 products.description_* 列对应；缺译回退英语，再回退中文） */
const DESCRIPTION_FIELD_BY_LANG: Record<string, Array<keyof ProductInfo>> = {
  'zh-CN': ['descriptionCn'],
  'zh-TW': ['descriptionTw', 'descriptionCn'],
  en: ['descriptionEn'],
  vi: ['descriptionVn', 'descriptionEn'],
  th: ['descriptionTh', 'descriptionEn'],
  ms: ['descriptionMs', 'descriptionEn'],
  id: ['descriptionId', 'descriptionEn'],
  fil: ['descriptionPh', 'descriptionEn'],
  es: ['descriptionEs', 'descriptionEn'],
  pt: ['descriptionPt', 'descriptionEn'],
  hi: ['descriptionHi', 'descriptionEn'],
  ko: ['descriptionKo', 'descriptionEn'],
  ja: ['descriptionJa', 'descriptionEn'],
  bn: ['descriptionBn', 'descriptionEn'],
  ur: ['descriptionUr', 'descriptionEn'],
  ar: ['descriptionAr', 'descriptionEn'],
  tr: ['descriptionTr', 'descriptionEn'],
  ru: ['descriptionRu', 'descriptionEn'],
};

export function getLocalizedDescription(productInfo: ProductInfo | null | undefined) {
  if (!productInfo) {
    return '';
  }
  const language = getCurrentLanguage();
  const fields = DESCRIPTION_FIELD_BY_LANG[language] || ['descriptionEn'];
  for (const field of fields) {
    const value = productInfo[field];
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  }
  // 终底兜底：非中文语言优先英文（默认语言）再回退中文，避免乌尔都语等语言泄漏中文简介；
  // 中文语言仍优先中文
  if (language === 'zh-CN' || language === 'zh-TW') {
    return productInfo.descriptionCn || productInfo.descriptionVn || productInfo.descriptionEn || '';
  }
  return productInfo.descriptionEn || productInfo.descriptionVn || productInfo.descriptionCn || '';
}

export function getLocalizedMarket(productInfo: ProductInfo | null | undefined) {
  if (!productInfo) {
    return '';
  }
  if (getCurrentLanguage() === 'vi') {
    return productInfo.marketEn || productInfo.market || productInfo.marketCn || '';
  }
  return productInfo.marketCn || productInfo.market || productInfo.marketEn || '';
}

export function getLocalizedCountry(productInfo: ProductInfo | null | undefined) {
  if (!productInfo) {
    return '';
  }
  if (getCurrentLanguage() === 'vi') {
    return productInfo.countryVn || productInfo.countryEn || productInfo.countryCn || '';
  }
  return productInfo.countryCn || productInfo.countryEn || productInfo.countryVn || '';
}
