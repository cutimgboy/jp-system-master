/**
 * 国家名称归一化：user_account_open.country/nationality 历史上混存 ISO 3166-1 alpha-2 码
 * （如 'VN'）、英文名与中文名（如 '越南'）。统一归一化为中文名，与 APP 开户页
 * （frontend/src/pages/account-open/countries.ts）的 zh 字段口径一致。
 */

/** ISO 2 位码 / 英文名 → 中文名（与 APP 开户页国家列表同源） */
export const COUNTRY_CODE_TO_ZH: Record<string, string> = {
  AL: '阿尔巴尼亚', Albania: '阿尔巴尼亚',
  DZ: '阿尔及利亚', Algeria: '阿尔及利亚',
  AR: '阿根廷', Argentina: '阿根廷',
  AE: '阿拉伯联合酋长国', 'United Arab Emirates': '阿拉伯联合酋长国',
  AW: '阿鲁巴', Aruba: '阿鲁巴',
  OM: '阿曼', Oman: '阿曼',
  AZ: '阿塞拜疆', Azerbaijan: '阿塞拜疆',
  AC: '阿森松岛', 'Ascension Island': '阿森松岛',
  IE: '爱尔兰', Ireland: '爱尔兰',
  EG: '埃及', Egypt: '埃及',
  ET: '埃塞俄比亚', Ethiopia: '埃塞俄比亚',
  AT: '奥地利', Austria: '奥地利',
  AU: '澳大利亚', Australia: '澳大利亚',
  PK: '巴基斯坦', Pakistan: '巴基斯坦',
  BR: '巴西', Brazil: '巴西',
  BD: '孟加拉国', Bangladesh: '孟加拉国',
  BG: '保加利亚', Bulgaria: '保加利亚',
  BE: '比利时', Belgium: '比利时',
  PL: '波兰', 'Poland': '波兰',
  BO: '玻利维亚', Bolivia: '玻利维亚',
  DK: '丹麦', Denmark: '丹麦',
  DE: '德国', Germany: '德国',
  RU: '俄罗斯', Russia: '俄罗斯',
  EC: '厄瓜多尔', Ecuador: '厄瓜多尔',
  FR: '法国', France: '法国',
  PH: '菲律宾', Philippines: '菲律宾',
  FI: '芬兰', Finland: '芬兰',
  CO: '哥伦比亚', Colombia: '哥伦比亚',
  GH: '加纳', Ghana: '加纳',
  CA: '加拿大', Canada: '加拿大',
  KH: '柬埔寨', Cambodia: '柬埔寨',
  CZ: '捷克', Czechia: '捷克',
  ZW: '津巴布韦', Zimbabwe: '津巴布韦',
  CM: '喀麦隆', Cameroon: '喀麦隆',
  KE: '肯尼亚', Kenya: '肯尼亚',
  HR: '克罗地亚', Croatia: '克罗地亚',
  KW: '科威特', Kuwait: '科威特',
  LA: '老挝', Laos: '老挝',
  RO: '罗马尼亚', Romania: '罗马尼亚',
  US: '美国', 'United States': '美国',
  PE: '秘鲁', Peru: '秘鲁',
  MV: '马尔代夫', Maldives: '马尔代夫',
  MY: '马来西亚', Malaysia: '马来西亚',
  MN: '蒙古', Mongolia: '蒙古',
  MA: '摩洛哥', Morocco: '摩洛哥',
  MX: '墨西哥', Mexico: '墨西哥',
  ZA: '南非', 'South Africa': '南非',
  NP: '尼泊尔', Nepal: '尼泊尔',
  NG: '尼日利亚', Nigeria: '尼日利亚',
  NO: '挪威', Norway: '挪威',
  PT: '葡萄牙', Portugal: '葡萄牙',
  JP: '日本', Japan: '日本',
  SE: '瑞典', Sweden: '瑞典',
  CH: '瑞士', Switzerland: '瑞士',
  SA: '沙特阿拉伯', 'Saudi Arabia': '沙特阿拉伯',
  LK: '斯里兰卡', 'Sri Lanka': '斯里兰卡',
  SK: '斯洛伐克', Slovakia: '斯洛伐克',
  TH: '泰国', Thailand: '泰国',
  TZ: '坦桑尼亚', Tanzania: '坦桑尼亚',
  TR: '土耳其', Turkey: '土耳其',
  TN: '突尼斯', Tunisia: '突尼斯',
  UY: '乌拉圭', Uruguay: '乌拉圭',
  UA: '乌克兰', Ukraine: '乌克兰',
  ES: '西班牙', Spain: '西班牙',
  GR: '希腊', Greece: '希腊',
  SG: '新加坡', Singapore: '新加坡',
  NZ: '新西兰', 'New Zealand': '新西兰',
  HU: '匈牙利', Hungary: '匈牙利',
  SY: '叙利亚', Syria: '叙利亚',
  IL: '以色列', Israel: '以色列',
  IQ: '伊拉克', Iraq: '伊拉克',
  IR: '伊朗', Iran: '伊朗',
  IN: '印度', India: '印度',
  ID: '印度尼西亚', Indonesia: '印度尼西亚',
  GB: '英国', 'United Kingdom': '英国',
  JO: '约旦', Jordan: '约旦',
  VN: '越南', Vietnam: '越南',
  CL: '智利', Chile: '智利',
  CN: '中国', China: '中国',
  HK: '中国香港', 'Hong Kong': '中国香港',
  MO: '中国澳门', Macao: '中国澳门',
  TW: '中国台湾', Taiwan: '中国台湾',
  KR: '韩国', 'South Korea': '韩国',
  NL: '荷兰', Netherlands: '荷兰',
  QA: '卡塔尔', Qatar: '卡塔尔',
  KZ: '哈萨克斯坦', Kazakhstan: '哈萨克斯坦',
};

/**
 * 归一化国家/国籍名称为中文：
 * - ISO 2 位码（如 'VN'）或英文名（如 'Vietnam'）→ 中文名（'越南'）
 * - 已是中文（或未知值）原样返回；空值返回 null
 */
export function normalizeCountryZh(value?: string | null): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/[\u4e00-\u9fa5]/.test(trimmed)) return trimmed;
  const hit = COUNTRY_CODE_TO_ZH[trimmed] ?? COUNTRY_CODE_TO_ZH[trimmed.toUpperCase()] ?? null;
  return hit ?? trimmed;
}
