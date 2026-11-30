import i18n, { ensureLanguageBundle } from './config';

export const LANGUAGE_STORAGE_KEY = 'i18nextLng';

/** 语言来源标记：'auto'=按 IP 自动设置过，'user'=用户手动选择过（用于首次访问自动语言只生效一次） */
export const LANGUAGE_SOURCE_KEY = 'appLanguageSource';

export type AppLanguage = 'zh-CN' | 'zh-TW' | 'en' | 'vi' | 'th' | 'ms' | 'id' | 'fil' | 'es' | 'pt' | 'ar' | 'tr' | 'ru' | 'hi' | 'ko' | 'ja' | 'bn' | 'ur';

/** APP 支持的全部语言（切换语言页顺序） */
export const appLanguages: Array<{ code: AppLanguage; name: string; nativeName: string }> = [
  { code: 'zh-CN', name: '简体中文', nativeName: '简体中文' },
  { code: 'zh-TW', name: '繁體中文', nativeName: '繁體中文' },
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'vi', name: 'Tiếng Việt', nativeName: 'Tiếng Việt' },
  { code: 'th', name: 'ไทย', nativeName: 'ไทย' },
  { code: 'ms', name: 'Bahasa Melayu', nativeName: 'Bahasa Melayu' },
  { code: 'id', name: 'Bahasa Indonesia', nativeName: 'Bahasa Indonesia' },
  { code: 'fil', name: 'Filipino', nativeName: 'Filipino' },
  { code: 'es', name: 'Español', nativeName: 'Español' },
  { code: 'pt', name: 'Português', nativeName: 'Português' },
  { code: 'ar', name: 'العربية', nativeName: 'العربية' },
  { code: 'tr', name: 'Türkçe', nativeName: 'Türkçe' },
  { code: 'ru', name: 'Русский', nativeName: 'Русский' },
  { code: 'hi', name: 'हिन्दी', nativeName: 'हिन्दी' },
  { code: 'ko', name: '한국어', nativeName: '한국어' },
  { code: 'ja', name: '日本語', nativeName: '日本語' },
  { code: 'bn', name: 'বাংলা', nativeName: 'বাংলা' },
  { code: 'ur', name: 'اردو', nativeName: 'اردو' },
];

/** RTL 语言集合（阿拉伯语、乌尔都语等） */
const RTL_LANGUAGES = new Set<AppLanguage>(['ar', 'ur']);

/** 当前语言是否为 RTL（驱动 document.dir 与 framer-motion 方向系数） */
export function isRtlLanguage(language?: string | null): boolean {
  return RTL_LANGUAGES.has(normalizeLanguage(language || getCurrentLanguage()));
}

/** 阿拉伯-印度数字（٠-٩ / ۰-۹）归一化为 Western digits（用户输入兜底） */
export function normalizeArabicDigits(input: string): string {
  return (input || '')
    .replace(/[\u0660-\u0669]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/[\u06f0-\u06f9]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x06f0 + 48));
}

const APP_LANGUAGE_SET = new Set<string>(appLanguages.map((item) => item.code));

/** 语言代码 → BCP47 区域格式（日期/数字本地化用；ar 固定 latn 数字，避免 Eastern Arabic-Indic） */
const LANGUAGE_LOCALES: Record<AppLanguage, string> = {
  'zh-CN': 'zh-CN',
  'zh-TW': 'zh-TW',
  'en': 'en-US',
  'vi': 'vi-VN',
  'th': 'th-TH',
  'ms': 'ms-MY',
  'id': 'id-ID',
  'fil': 'fil-PH',
  'es': 'es-ES',
  'pt': 'pt-PT',
  'ar': 'ar-u-nu-latn',
  'tr': 'tr-TR',
  'ru': 'ru-RU',
  'hi': 'hi-IN',
  'ko': 'ko-KR',
  'ja': 'ja-JP',
  'bn': 'bn-BD',
  'ur': 'ur-PK',
};

/** 任意语言标识（含浏览器语言、后端历史值）归一化为 APP 支持语言 */
export function normalizeLanguage(language?: string | null): AppLanguage {
  const value = (language || '').toLowerCase();
  if (!value) return 'zh-CN';
  if (value.startsWith('zh')) {
    return /tw|hk|mo|hant/.test(value) ? 'zh-TW' : 'zh-CN';
  }
  if (value.startsWith('vi')) return 'vi';
  if (value.startsWith('th')) return 'th';
  if (value.startsWith('ms')) return 'ms';
  if (value.startsWith('id') || value.startsWith('in')) return 'id';
  if (value.startsWith('fil') || value.startsWith('ph') || value.startsWith('tl')) return 'fil';
  if (value.startsWith('ar')) return 'ar';
  if (value.startsWith('es')) return 'es';
  if (value.startsWith('pt')) return 'pt';
  if (value.startsWith('tr')) return 'tr';
  if (value.startsWith('ru') || value.startsWith('be') || value.startsWith('kk') || value.startsWith('uk')) return 'ru';
  if (value.startsWith('hi')) return 'hi';
  if (value.startsWith('ko')) return 'ko';
  if (value.startsWith('ja')) return 'ja';
  if (value.startsWith('bn')) return 'bn';
  if (value.startsWith('ur')) return 'ur';
  if (value.startsWith('en')) return 'en';
  return 'zh-CN';
}

export function isAppLanguage(language?: string | null): language is AppLanguage {
  return APP_LANGUAGE_SET.has(language || '');
}

/** 国家/地区 ISO 3166-1 alpha-2 码 → APP 语言（按 IP 所在国家自动选语言用） */
const COUNTRY_LANGUAGE_MAP: Record<string, AppLanguage> = {
  // 中文
  CN: 'zh-CN', SG: 'zh-CN',
  TW: 'zh-TW', HK: 'zh-TW', MO: 'zh-TW',
  // 东南亚
  VN: 'vi', TH: 'th', ID: 'id', PH: 'fil',
  MY: 'ms', BN: 'ms',
  // 中东/阿拉伯语市场（MENA）
  SA: 'ar', AE: 'ar', KW: 'ar', QA: 'ar', BH: 'ar', OM: 'ar',
  JO: 'ar', LB: 'ar', SY: 'ar', IQ: 'ar', YE: 'ar', EG: 'ar', PS: 'ar',
  LY: 'ar', TN: 'ar', DZ: 'ar', MA: 'ar', MR: 'ar', SD: 'ar', DJ: 'ar', KM: 'ar', SO: 'ar', TD: 'ar', ER: 'ar', IL: 'ar',
  // 西班牙语
  ES: 'es', MX: 'es', AR: 'es', BO: 'es', CL: 'es', CO: 'es', CR: 'es', CU: 'es', DO: 'es', EC: 'es',
  SV: 'es', GT: 'es', HN: 'es', NI: 'es', PA: 'es', PY: 'es', PE: 'es', PR: 'es', UY: 'es', VE: 'es', GQ: 'es',
  // 葡萄牙语
  PT: 'pt', BR: 'pt', AO: 'pt', MZ: 'pt', CV: 'pt', GW: 'pt', ST: 'pt', TL: 'pt',
  // 土耳其语
  TR: 'tr',
  // 俄语（俄罗斯及独联体俄语通行区）
  RU: 'ru', BY: 'ru', KZ: 'ru', KG: 'ru', UZ: 'ru', TJ: 'ru', TM: 'ru',
  AM: 'ru', AZ: 'ru', GE: 'ru', MD: 'ru', UA: 'ru',
  // 印地语（印度；不丹/斐济印地语人群一并归入）
  IN: 'hi', BT: 'hi', FJ: 'hi',
  // 韩语
  KR: 'ko',
  // 日语
  JP: 'ja',
  // 孟加拉语（孟加拉国）
  BD: 'bn',
  // 乌尔都语（巴基斯坦）
  PK: 'ur',
};

/** 显示层大小写转换：土耳其语必须走 tr 规则（i↔İ、I↔ı）。
 *  仅用于「用户看得见」的文本；标识符（语言码/国家码/币种码/订单号/枚举）一律用默认
 *  toUpperCase/toLowerCase——'id'.toLocaleUpperCase('tr') === 'İD'，会破坏所有语言匹配。 */
export function toDisplayUpperCase(text: string): string {
  try { return String(text).toLocaleUpperCase(getLocale()); } catch { return String(text).toUpperCase(); }
}

export function toDisplayLowerCase(text: string): string {
  try { return String(text).toLocaleLowerCase(getLocale()); } catch { return String(text).toLowerCase(); }
}

/** 不区分大小写比较的规范化折叠：按 tr 规则降小写（'İ' → 'i' 单码点），
 *  再去掉组合点 U+0307（英文规则 'İ'.toLowerCase() 会产生 i+U+0307 两码点），最后 NFKC 归一。
 *  适用：用户输入与存量数据（可能含 Türkiye/İstanbul 等）的等值匹配、搜索。
 *  禁止用于标识符转换（仅比较用，转换结果不可回写）。 */
export function foldCaseForCompare(text: string): string {
  return String(text).toLocaleLowerCase('tr').replace(/\u0307/g, '').normalize('NFKC');
}

/** 国家/地区码 → APP 支持语言；未匹配返回 null（调用方按英文兜底） */
export function languageForCountry(countryCode?: string | null): AppLanguage | null {
  const code = (countryCode || '').trim().toUpperCase();
  return COUNTRY_LANGUAGE_MAP[code] ?? null;
}

export function getCurrentLanguage(): AppLanguage {
  return normalizeLanguage(i18n.language || localStorage.getItem(LANGUAGE_STORAGE_KEY));
}

export function getLocale(): string {
  return LANGUAGE_LOCALES[getCurrentLanguage()];
}

export function tx(key: string, options?: Record<string, unknown>) {
  return i18n.t(key, { defaultValue: key, ...options });
}

export async function changeAppLanguage(language: AppLanguage, opts?: { auto?: boolean }) {
  const normalized = normalizeLanguage(language);
  // 语言包懒加载：切换前先按需加载目标语言包，避免界面闪 key 原文
  await ensureLanguageBundle(normalized);
  localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
  // 记录语言来源：自动检测（splash 按 IP）只生效一次；用户手动切换后不再自动覆盖
  localStorage.setItem(LANGUAGE_SOURCE_KEY, opts?.auto ? 'auto' : 'user');
  await i18n.changeLanguage(normalized);
  document.documentElement.lang = normalized;
  // RTL：阿拉伯语等语言切换 <html dir>（全局布局方向开关，见方案 §0）
  document.documentElement.dir = isRtlLanguage(normalized) ? 'rtl' : 'ltr';
  // 已登录用户：切换语言同步账号语言（后台用户详情「语言」字段联动）；动态引入避免与 api 模块循环依赖
  if (localStorage.getItem('token')) {
    void import('../utils/api')
      .then(({ apiClient }) => apiClient.patch('/user/language', { language: normalized }))
      .catch(() => {
        // 同步失败（后端不可用）不影响本地语言切换
      });
  }
}

/**
 * 登录成功后账号语言与本地语言的一致化（修复：登录后语言「自己变了」）：
 * 根因——账号语言 users.language 仅首次注册写入，而登录/OAuth 回调无条件用它覆盖本地；
 * 用户未登录状态下手动切换的语言（登录页弹层）无法同步后端，下次登录即被旧账号语言打回。
 * 策略：本地来源为用户手动选择（appLanguageSource='user'）时以本地为准；
 * 否则（IP 自动检测/无标记）应用账号语言，保留后台「语言」字段联动。
 * 本地偏好与账号语言不一致时，回写本地语言到账号（登录态已建立，触发 PATCH /user/language）。
 */
export async function reconcileAccountLanguage(accountLanguage?: string): Promise<void> {
  const normalized = normalizeLanguage(accountLanguage || '');
  if (!normalized) return;
  if (localStorage.getItem(LANGUAGE_SOURCE_KEY) !== 'user') {
    await changeAppLanguage(normalized, { auto: true });
    return;
  }
  const current = getCurrentLanguage();
  if (current !== normalized) {
    // 以本地为准，并回写账号语言保持后台字段与 H5 联动
    await changeAppLanguage(current);
  }
}
