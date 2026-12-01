import { getCurrentLanguage } from './index';

export interface LocalizedText {
  cn?: string | null;
  tw?: string | null;
  en?: string | null;
  vi?: string | null;
}

/**
 * 后台多语言字段按当前语言取值：
 * - 简体 / 繁体中文优先中文，缺失回退其它语言
 * - 英文优先 nameEn / descriptionEn，缺失回退中文
 * - 越南语优先 nameVn / descriptionVn，缺失回退英文
 */
export function pickLocalized(source: LocalizedText | null | undefined, lang = getCurrentLanguage()): string {
  if (!source) return '';
  if (lang === 'zh-Hant') return source.tw || source.cn || source.en || source.vi || '';
  if (lang.startsWith('zh')) return source.cn || source.tw || source.en || source.vi || '';
  if (lang === 'vi') return source.vi || source.en || source.cn || source.tw || '';
  if (lang === 'en') return source.en || source.cn || source.vi || '';
  return source.en || source.cn || source.vi || '';
}

/** 后台多语言 map（如 FAQ 的 { 'zh-CN': ..., en: ..., vi: ... }） */
export function pickLocalizedMap(map: Record<string, string> | null | undefined, lang = getCurrentLanguage()): string {
  if (!map) return '';
  if (lang.startsWith('zh')) return map['zh-CN'] || map['zh-Hans'] || map['zh-TW'] || map['zh-Hant'] || map.en || map.vi || '';
  if (lang === 'vi') return map.vi || map.en || map['zh-CN'] || map['zh-TW'] || '';
  return map.en || map['zh-CN'] || map.vi || '';
}

/** 品种名称：行情快照（name/nameCn/nameVn）或品种详情（nameCn/nameEn/nameVn） */
export function productDisplayName(
  source: { code?: string; name?: string | null; nameCn?: string | null; nameEn?: string | null; nameVn?: string | null } | null | undefined,
  lang = getCurrentLanguage(),
): string {
  if (!source) return '--';
  return pickLocalized({ cn: source.nameCn, en: source.nameEn || source.name, vi: source.nameVn }, lang) || source.code || '--';
}

/** 品种简介：详情接口的 descriptionCn / descriptionTw / descriptionEn / descriptionVn */
export function productDisplayDescription(
  source: { descriptionCn?: string | null; descriptionTw?: string | null; descriptionEn?: string | null; descriptionVn?: string | null } | null | undefined,
  lang = getCurrentLanguage(),
): string {
  if (!source) return '';
  return pickLocalized(
    { cn: source.descriptionCn, tw: source.descriptionTw, en: source.descriptionEn, vi: source.descriptionVn },
    lang,
  );
}

/** 所属市场：marketCn / marketEn / market（market 为原始英文值） */
export function marketDisplayName(
  source: { market?: string | null; marketCn?: string | null; marketEn?: string | null } | null | undefined,
  lang = getCurrentLanguage(),
): string {
  if (!source) return '';
  return pickLocalized({ cn: source.marketCn, en: source.marketEn || source.market }, lang);
}

/** 国家 / 地区：countryCn / countryEn / countryVn */
export function countryDisplayName(
  source: { countryCn?: string | null; countryEn?: string | null; countryVn?: string | null } | null | undefined,
  lang = getCurrentLanguage(),
): string {
  if (!source) return '';
  return pickLocalized({ cn: source.countryCn, en: source.countryEn, vi: source.countryVn }, lang);
}
