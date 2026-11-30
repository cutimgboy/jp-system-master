/** APP 支持的语言列表（与 frontend/src/i18n/text.ts appLanguages 保持一致） */
export const APP_LANGUAGES = ['zh-CN', 'zh-TW', 'en', 'vi', 'th', 'ms', 'id', 'fil', 'es', 'pt', 'ar', 'tr', 'ru', 'hi', 'ko', 'ja', 'bn', 'ur'] as const;

export type AppLanguageCode = (typeof APP_LANGUAGES)[number];

export function isAppLanguage(language?: string | null): language is AppLanguageCode {
  return (APP_LANGUAGES as readonly string[]).includes(language || '');
}

/**
 * 归一化用户语言：合法值原样返回，非法/缺失值回退默认 'en'
 * （2026-11 起：非法语言不再回退 'vi'，避免俄语等新市场用户收到越南语推送；存量 vi 用户数据不受影响）
 */
export function normalizeUserLanguage(language?: string | null): AppLanguageCode {
  return isAppLanguage(language) ? language : 'en';
}
