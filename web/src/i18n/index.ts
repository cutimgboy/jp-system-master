/**
 * Web 端国际化：以中文原文作为 key。
 * 词典按语言拆分为独立 chunk 按需加载，未加载时回退中文原文。
 */
type LanguageTable = Record<string, string>;

/** 已加载的词典缓存 */
const TABLES: Record<string, LanguageTable> = {};

/** 各语言的词典加载器（动态 import，构建时自动拆成独立 chunk） */
const LOADERS: Record<string, () => Promise<LanguageTable>> = {
  en: () => import('./locales/en').then((module) => module.en),
  vi: () => import('./locales/vi').then((module) => module.vi),
  'zh-Hant': () => import('./locales/zh-Hant').then((module) => module.zh_Hant),
  th: () => import('./locales/th').then((module) => module.th),
  ms: () => import('./locales/ms').then((module) => module.ms),
  id: () => import('./locales/id').then((module) => module.id),
  fil: () => import('./locales/fil').then((module) => module.fil),
  pt: () => import('./locales/pt').then((module) => module.pt),
  es: () => import('./locales/es').then((module) => module.es),
  ar: () => import('./locales/ar').then((module) => module.ar),
  tr: () => import('./locales/tr').then((module) => module.tr),
  ru: () => import('./locales/ru').then((module) => module.ru),
  hi: () => import('./locales/hi').then((module) => module.hi),
  ko: () => import('./locales/ko').then((module) => module.ko),
  bn: () => import('./locales/bn').then((module) => module.bn),
  ja: () => import('./locales/ja').then((module) => module.ja),
  ur: () => import('./locales/ur').then((module) => module.ur),
};

/** 进行中的加载任务，避免并发重复请求 */
const LOADING = new Map<string, Promise<void>>();

let currentLanguage = 'zh-Hans';

export function normalizeLanguage(code?: string | null): string {
  if (!code) return 'zh-Hans';
  const raw = String(code).trim();
  if (!raw) return 'zh-Hans';
  if (raw === 'zh' || raw === 'zh-CN' || raw === 'zh-Hans' || raw === 'zh_CN') return 'zh-Hans';
  if (raw === 'zh-TW' || raw === 'zh-HK' || raw === 'zh-Hant' || raw === 'zh_TW') return 'zh-Hant';
  if (raw.startsWith('en')) return 'en';
  if (raw.startsWith('vi')) return 'vi';
  if (raw.startsWith('th')) return 'th';
  if (raw.startsWith('ms')) return 'ms';
  if (raw.startsWith('id')) return 'id';
  if (raw.startsWith('fil') || raw.startsWith('tl')) return 'fil';
  if (raw.startsWith('es')) return 'es';
  if (raw.startsWith('pt')) return 'pt';
  if (raw.startsWith('ar')) return 'ar';
  if (raw.startsWith('tr')) return 'tr';
  if (raw.startsWith('ru')) return 'ru';
  if (raw.startsWith('hi')) return 'hi';
  if (raw.startsWith('ko')) return 'ko';
  if (raw.startsWith('ja')) return 'ja';
  if (raw.startsWith('bn')) return 'bn';
  if (raw.startsWith('ur')) return 'ur';
  return raw;
}

/** 阿拉伯语、乌尔都语为从右到左书写 */
export function isRtlLang(code?: string | null): boolean {
  const lang = normalizeLanguage(code);
  return lang === 'ar' || lang === 'ur';
}

export function setCurrentLanguage(code?: string | null): void {
  currentLanguage = normalizeLanguage(code);
}

export function getCurrentLanguage(): string {
  return currentLanguage;
}

/** 数字 / 日期格式化使用的 locale */
export function localeOf(lang = currentLanguage): string {
  const table: Record<string, string> = {
    en: 'en-US',
    vi: 'vi-VN',
    'zh-Hans': 'zh-CN',
    'zh-Hant': 'zh-TW',
    th: 'th-TH',
    ms: 'ms-MY',
    id: 'id-ID',
    fil: 'fil-PH',
    es: 'es-ES',
    pt: 'pt-BR',
    ar: 'ar-SA',
    tr: 'tr-TR',
    ru: 'ru-RU',
    hi: 'hi-IN',
    ko: 'ko-KR',
    ja: 'ja-JP',
    bn: 'bn-BD',
    ur: 'ur-PK',
  };
  return table[normalizeLanguage(lang)] ?? 'en-US';
}

/** 该语言的词典是否已就绪；中文以原文为 key，无需词典 */
export function hasLanguageTable(code?: string | null): boolean {
  return Boolean(TABLES[normalizeLanguage(code)]);
}

/**
 * 加载指定语言的词典：
 * 已加载或无对应词典时立即 resolve；重复调用共用同一个加载任务。
 * 加载失败时保留中文原文回退，并允许下次重试。
 */
export function loadLanguageTable(code?: string | null): Promise<void> {
  const normalized = normalizeLanguage(code);
  const loader = LOADERS[normalized];
  if (!loader || TABLES[normalized]) return Promise.resolve();

  let task = LOADING.get(normalized);
  if (!task) {
    task = loader()
      .then((table) => {
        TABLES[normalized] = table;
      })
      .catch(() => {
        LOADING.delete(normalized);
      });
    LOADING.set(normalized, task);
  }
  return task;
}

export function translate(lang: string, key: string, vars?: Record<string, string | number>): string {
  const normalized = normalizeLanguage(lang);
  const table = TABLES[normalized];
  let text = table?.[key] ?? key;
  if (vars) {
    text = text.replace(/\{(\w+)\}/g, (match, name: string) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
    );
  }
  return text;
}

/** 组件内可直接调用；语言切换时 Provider 会触发整棵子树重渲染 */
export function t(key: string, vars?: Record<string, string | number>): string {
  return translate(currentLanguage, key, vars);
}

export function isChinese(lang = currentLanguage): boolean {
  return normalizeLanguage(lang).startsWith('zh');
}
