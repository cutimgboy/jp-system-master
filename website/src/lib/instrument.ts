/**
 * 品种数据共享模块（服务端/客户端通用，不依赖浏览器 API）：
 * 后台品种 DTO 类型 + 纯函数（多语言名称/描述/FAQ/TDK 选取、列表与详情字段合并）。
 * 原实现位于 src/hooks/useMarketData.ts（'use client'），服务端组件无法引用其导出函数，
 * 故抽到此模块，hook 侧仅保留浏览器数据获取逻辑并从这里 re-export。
 */

// 后台品种接口（经 next.config rewrites 同源代理到 JP-system 后台）：
// - GET /backend/products        品种目录：code / logo / 名称 / 类型 / 启停
// - GET /backend/products/quotes 实时行情：买卖价、涨跌、高低开收、成交量
export interface BackendProduct {
  code?: string;
  type?: string;
  logo?: string | null;
  icon?: string | null;
  nameEn?: string | null;
  nameCn?: string | null;
  nameVn?: string | null;
  isActive?: boolean;
  tradeCode?: string | null;
  // —— 详情页字段（品种信息管理） ——
  spread?: string | null;
  bidSpread?: string | null;
  askSpread?: string | null;
  contractSize?: string | null;
  minPriceChange?: string | null;
  fixedLeverage?: string | null;
  forcedLiquidationRatio?: string | null;
  marginCurrency?: string | null;
  decimalPlaces?: string | null;
  tradingHours?: string | null;
  descriptionCn?: string | null;
  descriptionEn?: string | null;
  descriptionTw?: string | null;
  descriptionVn?: string | null;
  descriptionTh?: string | null;
  descriptionMs?: string | null;
  descriptionId?: string | null;
  descriptionEs?: string | null;
  descriptionMy?: string | null;
  descriptionPh?: string | null;
  descriptionPt?: string | null;
  descriptionTr?: string | null;
  descriptionRu?: string | null;
  descriptionAr?: string | null;
  companyName?: string | null;
  market?: string | null;
  website?: string | null;
  marketCapRank?: string | null;
  // —— 公司信息（后台"品种信息管理-公司信息"，仅股票类，GET /api/products/:code 合并返回） ——
  listingDate?: string | null;
  issuePrice?: number | string | null;
  isinCode?: string | null;
  foundedYear?: number | string | null;
  ceo?: string | null;
  marketCn?: string | null;
  marketEn?: string | null;
  employees?: number | string | null;
  fiscalYearEnd?: string | null;
  countryCn?: string | null;
  countryEn?: string | null;
  // —— 币种信息（后台"品种信息管理-币种信息"，仅 Crypto 类） ——
  marketCap?: string | null;
  fullyDilutedMarketCap?: string | null;
  circulatingSupply?: string | null;
  maxSupply?: string | null;
  totalSupply?: string | null;
  issueDate?: string | null;
  allTimeHigh?: number | string | null;
  allTimeLow?: number | string | null;
  // —— 品种详情页 TDK / FAQ 配置（后台"品种信息管理-品种详情页"） ——
  tdk?: Record<
    string,
    { title: string; description: string; keywords: string }
  > | null;
  faqs?: Array<{
    id: number;
    q: Record<string, string>;
    a: Record<string, string>;
  }> | null;
}

export interface BackendQuote {
  code?: string;
  type?: string;
  name?: string;
  nameCn?: string | null;
  nameVn?: string | null;
  price?: number;
  bidPrice?: number;
  askPrice?: number;
  change?: number;
  changePercent?: number;
  high?: number;
  low?: number;
  open?: number;
  volume?: number;
}

/** 详情接口与列表接口字段合并：以列表字段为主，详情接口仅补充列表中没有的扩展字段 */
export function keepExtras(list: BackendProduct, detail: Partial<BackendProduct>) {
  const extras: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(detail)) {
    if (value == null || value === '') continue;
    const current = list[key as keyof BackendProduct];
    if (current == null || current === '') {
      extras[key] = value;
    }
  }
  return extras;
}

/** 按官网 locale 选取品种描述（后台多语言字段，缺省回退英文/中文） */
export function localizedDescription(
  product: BackendProduct,
  locale: string,
): string {
  const desc =
    locale.startsWith('zh-Hant')
      ? product.descriptionTw
      : locale.startsWith('zh')
        ? product.descriptionCn
        : locale.startsWith('vi')
          ? product.descriptionVn
          : locale.startsWith('th')
            ? product.descriptionTh
            : locale.startsWith('id')
              ? product.descriptionId
              : locale.startsWith('ms')
                ? product.descriptionMs
                : locale.startsWith('es')
                  ? product.descriptionEs
                  : locale.startsWith('pt')
                    ? product.descriptionPt
                    : locale.startsWith('tr')
                      ? product.descriptionTr
                      : locale.startsWith('ru')
                        ? product.descriptionRu
                        : locale.startsWith('ar')
                          ? product.descriptionAr
                          : locale.startsWith('fil')
                            ? product.descriptionPh
                            : product.descriptionEn;
  // 目标语言字段缺失时，优先英文兜底，再退中文
  return desc || product.descriptionEn || product.descriptionCn || '';
}

/** 按官网 locale 选取品种名（zh 系取中文名，其余取英文名） */
export function localizedInstrumentName(
  product: BackendProduct,
  locale: string,
): string {
  if (locale.startsWith('zh')) return product.nameCn || product.nameEn || '';
  return product.nameEn || product.nameCn || '';
}

// 官网 locale → 后台品种详情多语言 key（与后台品种信息管理 11 语言一致）
const LOCALE_TO_BACKEND_LANG: Record<string, string> = {
  'zh-Hans': 'zh-CN',
  'zh-Hant': 'zh-TW',
  fil: 'ph',
  ko: 'en',
  ar: 'en',
};

export function backendLangKey(locale: string): string {
  if (LOCALE_TO_BACKEND_LANG[locale]) return LOCALE_TO_BACKEND_LANG[locale];
  return locale;
}

/** 从多语言记录里按语言取值，逐级回退：目标语言 → 英文 → 简体中文 */
function pickLangText(record: Record<string, string>, locale: string): string {
  const lang = backendLangKey(locale);
  return (
    record?.[lang] || record?.['en'] || record?.['zh-CN'] || Object.values(record ?? {})[0] || ''
  );
}

/** 选取品种详情页 FAQ 列表（问题/答案按语言本地化，未配置时返回空数组） */
export function localizedFaqList(
  product: BackendProduct,
  locale: string,
): Array<{ id: number; question: string; answer: string }> {
  return (product.faqs ?? []).map((item) => ({
    id: item.id,
    question: pickLangText(item.q, locale),
    answer: pickLangText(item.a, locale),
  }));
}

/** 选取品种详情页 TDK 配置（未配置时返回 null，由页面用默认值兜底） */
export function localizedTdk(
  product: BackendProduct,
  locale: string,
): { title: string; description: string; keywords: string } | null {
  const entry = product.tdk?.[backendLangKey(locale)];
  if (!entry || (!entry.title && !entry.description && !entry.keywords)) return null;
  return entry;
}
