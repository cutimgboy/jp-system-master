import { getCurrentLanguage, translate } from '../i18n';
import { pickLocalized } from '../i18n/localize';
import type { MarketHoliday, OpenOrder, Quote } from './types';

export const PRODUCT_TYPE_LABEL: Record<string, string> = {
  外汇: '外汇',
  指数: '指数',
  商品: '贵金属/商品',
  股票: '股票',
  Crypto: '加密货币',
};

export function productTypeLabel(type: string, lang = getCurrentLanguage()): string {
  const key = PRODUCT_TYPE_LABEL[type] ?? type ?? '其他';
  return translate(lang, key);
}

/** 品种定位：按当前语言取后台多语言名称，缺失回退代码 */
export function productTitle(quote?: Quote | null, lang = getCurrentLanguage()): string {
  if (!quote) return '--';
  return pickLocalized({ cn: quote.nameCn, en: quote.name, vi: quote.nameVn }, lang) || quote.code;
}

/** 浮动盈亏：与 APP 持仓页口径一致，仅用服务端真实报价计算 */
export function calcFloatingPnl(order: OpenOrder, price: number): number | null {
  const openPrice = Number(order.openPrice);
  const investment = Number(order.investmentAmount);
  if (!price || !openPrice || !Number.isFinite(price) || !Number.isFinite(openPrice)) return null;
  if (price === openPrice) return 0;
  const move = ((price - openPrice) / openPrice) * (order.tradeType === 'bull' ? 1 : -1);
  const progress = Math.min(1, Math.abs(move) / 0.0025);
  return (move > 0 ? 1 : -1) * investment * (move > 0 ? 0.92 : 1) * progress;
}

export function calcOpenOrdersPnl(orders: OpenOrder[], priceMap: Map<string, number>): {
  total: number;
  ready: boolean;
} {
  let total = 0;
  let ready = true;
  for (const order of orders) {
    const price = priceMap.get(order.stockCode);
    const pnl = price ? calcFloatingPnl(order, price) : null;
    if (pnl === null) {
      ready = false;
      continue;
    }
    total += pnl;
  }
  return { total, ready };
}

/** 今日休市品种集合（按用户本地日期命中节假日配置） */
export function getHolidaySymbols(holidays: MarketHoliday[] | null | undefined, dateKey: string): Set<string> {
  const set = new Set<string>();
  (holidays ?? []).forEach((holiday) => {
    if (holiday.date === dateKey) {
      (holiday.symbols ?? []).forEach((symbol) => set.add(symbol));
    }
  });
  return set;
}

/** 热门交易：后台配置优先，未配置时按涨跌幅绝对值取前 8（与 APP 兜底口径一致） */
export function resolveHotProducts(quotes: Quote[], hotCodes: string[]): Quote[] {
  const byCode = new Map(quotes.map((quote) => [quote.code, quote]));
  if (hotCodes.length > 0) {
    const matched = hotCodes.map((code) => byCode.get(code)).filter((item): item is Quote => Boolean(item));
    if (matched.length > 0) return matched.slice(0, 8);
  }
  return [...quotes]
    .sort((a, b) => Math.abs(Number(b.changePercent) || 0) - Math.abs(Number(a.changePercent) || 0))
    .slice(0, 8);
}

export interface IndexGeo {
  code: string;
  country: string;
  short: string;
  lat: number;
  lng: number;
  /** 标签像素偏移，避免东亚/欧洲密集区重叠 */
  dx?: number;
  dy?: number;
  /** 右侧列表排序权重 */
  priority: number;
}

/** 世界指数地图：前端静态地理映射（与文档一致，无坐标的指数只在右侧列表展示） */
export const INDEX_GEO: IndexGeo[] = [
  { code: 'US30', country: '美国', short: '道琼斯', lat: 41, lng: -100, priority: 1 },
  { code: 'NAS100', country: '美国', short: '纳斯达克', lat: 35.5, lng: -119, dx: -6, dy: 8, priority: 2 },
  { code: 'US500', country: '美国', short: '标普500', lat: 31.5, lng: -86, dx: 10, dy: 16, priority: 3 },
  { code: 'UK100', country: '英国', short: '富时100', lat: 54, lng: -2.5, dx: -26, dy: -16, priority: 4 },
  { code: 'GER30', country: '德国', short: 'DAX', lat: 51, lng: 10, dx: 26, dy: -10, priority: 5 },
  { code: 'FRA40', country: '法国', short: 'CAC40', lat: 46.5, lng: 2.5, dx: -22, dy: 20, priority: 6 },
  { code: 'HK50', country: '中国香港', short: '恒生', lat: 22.3, lng: 114.2, dx: -30, dy: 24, priority: 7 },
  { code: 'CHA50', country: '中国', short: 'A50', lat: 35, lng: 103, dx: -6, dy: -14, priority: 8 },
  { code: 'TWRIC', country: '中国台湾', short: '台湾50', lat: 23.7, lng: 121, dx: 40, dy: 30, priority: 9 },
  { code: 'NI225', country: '日本', short: '日经225', lat: 36.5, lng: 138.5, dx: 52, dy: -6, priority: 10 },
  { code: 'KOSPI', country: '韩国', short: 'KOSPI', lat: 37.5, lng: 127.8, dx: 34, dy: -26, priority: 11 },
  { code: 'AUS200', country: '澳大利亚', short: 'ASX 200', lat: -25, lng: 134, priority: 12 },
  { code: 'SG20', country: '新加坡', short: 'SG20', lat: 1.3, lng: 103.8, dx: -30, dy: 14, priority: 13 },
  { code: 'VIX', country: '美国', short: 'VIX', lat: 38, lng: -110, dx: -36, dy: -20, priority: 14 },
];

export const INDEX_GEO_BY_CODE = new Map(INDEX_GEO.map((item) => [item.code, item]));

/** 亚洲/欧洲地区名称（用于地图坐标点区域判断） */
export const MARKET_REGION_LABEL: Record<string, string> = {
  外汇: '全球',
  指数: '全球',
  商品: '全球',
  股票: '美股',
  Crypto: '加密',
};
