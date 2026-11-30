import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

// 静态 import 映射：显式列出全部语言文件，避免动态 import 在打包时
// 因文件系统快照遗漏新增语言（Turbopack 对模板字符串 import 的上下文模块
// 可能只包含构建时已存在的文件）。
import en from '../messages/en.json';
import zhHans from '../messages/zh-Hans.json';
import zhHant from '../messages/zh-Hant.json';
import vi from '../messages/vi.json';
import th from '../messages/th.json';
import id from '../messages/id.json';
import ms from '../messages/ms.json';
import fil from '../messages/fil.json';
import ko from '../messages/ko.json';
import es from '../messages/es.json';
import ar from '../messages/ar.json';
import pt from '../messages/pt.json';
import tr from '../messages/tr.json';
import ru from '../messages/ru.json';
import hi from '../messages/hi.json';
import ja from '../messages/ja.json';
import bn from '../messages/bn.json';
import ur from '../messages/ur.json';

const messagesByLocale: Record<(typeof routing.locales)[number], unknown> = {
  en,
  'zh-Hans': zhHans,
  'zh-Hant': zhHant,
  vi,
  th,
  id,
  ms,
  fil,
  ko,
  es,
  ar,
  pt,
  tr,
  ru,
  hi,
  ja,
  bn,
  ur,
};

export default getRequestConfig(async ({ requestLocale }) => {
  let locale = await requestLocale;

  if (!locale || !routing.locales.includes(locale as (typeof routing.locales)[number])) {
    locale = routing.defaultLocale;
  }

  return {
    locale,
    messages: messagesByLocale[locale as keyof typeof messagesByLocale] as Record<string, string>,
  };
});
