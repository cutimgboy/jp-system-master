import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['en', 'zh-Hans', 'zh-Hant', 'vi', 'th', 'id', 'ms', 'fil', 'ko', 'es', 'ar', 'pt', 'tr', 'ru', 'hi', 'ja', 'bn', 'ur'],
  defaultLocale: 'en',
  localePrefix: 'always',
});
