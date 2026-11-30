import { NextRequest, NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

const intlMiddleware = createMiddleware(routing);

// 浏览器 Accept-Language → 我们支持的 locale 的别名映射
const LOCALE_ALIASES: Record<string, string> = {
  // 简体中文变体 → zh-Hans
  'zh-CN': 'zh-Hans',
  'zh-SG': 'zh-Hans',
  'zh-Hans': 'zh-Hans',
  zh: 'zh-Hans',
  // 繁体中文变体 → zh-Hant
  'zh-TW': 'zh-Hant',
  'zh-HK': 'zh-Hant',
  'zh-MO': 'zh-Hant',
  'zh-Hant': 'zh-Hant',
  // 其他语言直接精确匹配（en, vi, th, id, ms, fil, ko, es, ar）
};

// next-intl 内置的 cookie 名，记录用户选择的语言
const LOCALE_COOKIE = 'NEXT_LOCALE';

function detectFromAcceptLanguage(accept: string | null): string | null {
  if (!accept) return null;
  // 解析 "zh-CN,zh;q=0.9,en;q=0.8" 格式
  const langs = accept
    .split(',')
    .map((l) => {
      const [tag, qPart] = l.trim().split(';q=');
      const q = qPart ? parseFloat(qPart) : 1;
      return { tag: tag.trim(), q };
    })
    .sort((a, b) => b.q - a.q);

  for (const { tag } of langs) {
    // 1) 别名映射
    if (LOCALE_ALIASES[tag]) return LOCALE_ALIASES[tag];
    // 2) 精确匹配
    if (routing.locales.includes(tag as never)) return tag;
    // 3) 前缀匹配（例如 "pt-BR" → "pt"）
    const prefix = tag.split('-')[0];
    if (routing.locales.includes(prefix as never)) return prefix;
  }
  return null;
}

// Next 16：middleware 文件约定已更名为 proxy（src/middleware.ts → src/proxy.ts）
export default function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // 仅在根路径首次访问（无 cookie）时执行浏览器语言自动检测
  if (pathname === '/') {
    const existingCookie = req.cookies.get(LOCALE_COOKIE)?.value;
    if (!existingCookie) {
      const detected = detectFromAcceptLanguage(
        req.headers.get('accept-language')
      );
      if (detected && detected !== routing.defaultLocale) {
        // 重定向到检测到的语言版本，next-intl middleware 会同时设置 cookie
        const url = req.nextUrl.clone();
        url.pathname = `/${detected}`;
        return NextResponse.redirect(url);
      }
      // 否则走 next-intl 默认逻辑（重定向到 defaultLocale）
    }
  }

  return intlMiddleware(req);
}

export const config = {
  // 放宽为所有页面路径：无语言前缀的路径（如 /learn/xxx）也交给 intlMiddleware，
  // 自动重定向到默认语言版本，避免直接 404；排除 API、_next、静态资源（含扩展名的路径）
  matcher: ['/', '/((?!api|backend|_next|_vercel|.*\\..*).*)'],
};
