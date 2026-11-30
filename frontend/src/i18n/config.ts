import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

const supportedLngs = ['zh-CN', 'zh-TW', 'en', 'vi', 'th', 'ms', 'id', 'fil', 'es', 'pt', 'ar', 'tr', 'ru', 'hi', 'ko', 'ja', 'bn', 'ur'];

/** RTL 语言集合：切换语言时同步 <html dir> */
const RTL_LANGS = new Set(['ar', 'ur']);

function applyDirection(language: string) {
  if (typeof document === 'undefined') return;
  document.documentElement.dir = RTL_LANGS.has(language) ? 'rtl' : 'ltr';
}

/** 语言码 → 语言包目录名（en-US/zh-CN/zh-TW 目录与其余语言码目录命名不一致） */
const LANGUAGE_RESOURCE_DIR: Record<string, string> = {
  'zh-CN': 'zh-CN',
  'zh-TW': 'zh-TW',
  'en': 'en-US',
  'vi': 'vi', 'th': 'th', 'ms': 'ms', 'id': 'id', 'fil': 'fil',
  'es': 'es', 'pt': 'pt', 'ar': 'ar', 'tr': 'tr', 'ru': 'ru',
  'hi': 'hi', 'ko': 'ko', 'ja': 'ja', 'bn': 'bn', 'ur': 'ur',
};

/** fallback 映射（与 init 配置一致）：缺词回退英文的语言单独处理，其余回退中文 */
function fallbackLanguagesFor(language: string): string[] {
  const EN_FALLBACK = ['ar', 'tr', 'ru', 'hi', 'ko', 'ja', 'bn', 'ur'];
  return EN_FALLBACK.includes(language) ? ['en'] : ['zh-CN'];
}

/** 浏览器/存储上报的语言（zh、en-US 等）归一化为支持语言 */
function resolveSupportedLanguage(detected: string): string {
  if (supportedLngs.includes(detected)) return detected;
  const prefix = detected.split('-')[0];
  return (
    supportedLngs.find((lng) => lng === prefix) ||
    supportedLngs.find((lng) => lng.split('-')[0] === prefix) ||
    'zh-CN'
  );
}

// —— 语言包按需加载（P0 性能优化）：
// 18 个 common.json 合计约 3MB，此前全部静态打进主 chunk（gzip 约 836KB）。
// 改为动态 import：启动只加载「当前语言 + 其 fallback」两个包，切语言时再按需加载目标包。
const loadedLanguages = new Set<string>();
const languageLoaders = new Map<string, Promise<void>>();

/** 确保某语言语言包已加载并注册到 i18n（模块级去重，重复调用共享同一加载 promise） */
export function ensureLanguageBundle(language: string): Promise<void> {
  const dir = LANGUAGE_RESOURCE_DIR[language];
  if (!dir || loadedLanguages.has(language)) return Promise.resolve();
  let loader = languageLoaders.get(language);
  if (!loader) {
    loader = import(`./resources/${dir}/common.json`)
      .then((mod) => {
        i18n.addResourceBundle(language, 'common', mod.default, true, true);
        loadedLanguages.add(language);
      })
      .finally(() => {
        languageLoaders.delete(language);
      });
    languageLoaders.set(language, loader);
  }
  return loader;
}

/** 应用启动初始化：首渲染前加载「当前语言 + fallback 语言包」，加载完成前阻塞 render（避免首屏闪 key 原文） */
export async function initI18n(): Promise<void> {
  if (typeof window === 'undefined') return;
  // i18next init 的语言解析是异步的（loadResources 回调后才设置 language），
  // 必须先等 init 完成，否则读到 undefined 会被误判为 zh-CN 并覆盖 querystring/缓存检测结果
  if (initReady) await initReady;
  const target = resolveSupportedLanguage(i18n.language || 'zh-CN');
  const toLoad = new Set([target, ...fallbackLanguagesFor(target)]);
  // 单语言包加载失败不阻塞启动（界面回退 key 原文可接受，优于白屏）
  await Promise.all([...toLoad].map((lng) => ensureLanguageBundle(lng).catch(() => {})));
  if (i18n.language !== target) {
    // 检测语言非支持列表原值（如 zh / en-US）：归一化并同步 detector 缓存
    await i18n.changeLanguage(target);
  }
}

let initReady: Promise<void> | null = null;

if (typeof window !== 'undefined') {
  initReady = i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      // 语言包改由 ensureLanguageBundle 动态注册（见 initI18n / changeAppLanguage）
      // 阿语/土耳其语/俄语/印地语/韩语/日语/孟加拉语/乌尔都语缺词回退英文（避免界面出现中文）；其余语言维持原有中文回退
      fallbackLng: { ar: ['en'], tr: ['en'], ru: ['en'], hi: ['en'], ko: ['en'], ja: ['en'], bn: ['en'], ur: ['en'], default: ['zh-CN'] },
      supportedLngs,
      defaultNS: 'common',
      ns: ['common'],
      keySeparator: false,
      nsSeparator: false,
      detection: {
        order: ['querystring', 'localStorage'],
        caches: ['localStorage'],
        lookupQuerystring: 'lng',
        lookupLocalStorage: 'i18nextLng',
      },
      nonExplicitSupportedLngs: false,
      interpolation: {
        escapeValue: false,
      },
      react: {
        useSuspense: false,
      },
    }).then(() => undefined);

  document.documentElement.lang = i18n.language;
  applyDirection(i18n.language);
  i18n.on('languageChanged', (language) => {
    document.documentElement.lang = language;
    applyDirection(language);
  });
} else {
  i18n
    .use(initReactI18next)
    .init({
      fallbackLng: 'zh-CN',
      supportedLngs,
      defaultNS: 'common',
      ns: ['common'],
      keySeparator: false,
      nsSeparator: false,
      interpolation: {
        escapeValue: false,
      },
      react: {
        useSuspense: false,
      },
    });
}

export default i18n;
