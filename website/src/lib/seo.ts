import { routing } from '@/i18n/routing';

/**
 * 站点根地址：canonical / hreflang / robots / sitemap / OG 均基于它。
 * 上线前必须通过 NEXT_PUBLIC_SITE_URL 环境变量设置为真实域名，
 * 当前默认值为占位域名（www.example.com）。
 */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.example.com';

/**
 * 构造多语言 alternates（canonical + hreflang 全语言映射）。
 * @param locale 当前语言
 * @param path   页面路径（不含 locale 前缀，首页传 ''，内页如 '/trading'）
 */
export function buildAlternates(locale: string, path: string) {
  const languages: Record<string, string> = {};
  for (const l of routing.locales) {
    languages[l] = `${SITE_URL}/${l}${path}`;
  }
  // x-default 指向默认语言版本
  languages['x-default'] = `${SITE_URL}/${routing.defaultLocale}${path}`;
  return {
    canonical: `${SITE_URL}/${locale}${path}`,
    languages,
  };
}

/** 官网 locale → Open Graph locale 标识 */
const OG_LOCALE_MAP: Record<string, string> = {
  en: 'en_US',
  'zh-Hans': 'zh_CN',
  'zh-Hant': 'zh_TW',
  vi: 'vi_VN',
  th: 'th_TH',
  id: 'id_ID',
  ms: 'ms_MY',
  fil: 'en_US',
  ko: 'ko_KR',
  es: 'es_ES',
  ar: 'ar_AR',
  pt: 'pt_BR',
  tr: 'tr_TR',
  ru: 'ru_RU',
  hi: 'hi_IN',
  ja: 'ja_JP',
  bn: 'bn_BD',
  ur: 'ur_PK',
};

/** OG 分享图（1200×630，位于 public/og-image.jpg） */
export const OG_IMAGE_URL = `${SITE_URL}/og-image.jpg`;

/**
 * 构造页面级 Open Graph + Twitter Card 元数据（展开进 generateMetadata 返回值即可）。
 * 注意：Next 的 metadata 合并是浅合并，页面定义 openGraph 后会完全覆盖布局层的，
 * 因此每个需要分享卡的页面都应通过本函数生成完整的 OG 对象。
 */
export function buildOgMeta(
  locale: string,
  path: string,
  title: string,
  description: string,
  type: 'website' | 'article' = 'website',
  publishedTime?: string,
) {
  return {
    openGraph: {
      type,
      siteName: 'JPM Trading',
      locale: OG_LOCALE_MAP[locale] ?? locale,
      url: `${SITE_URL}/${locale}${path}`,
      title,
      description,
      images: [{ url: OG_IMAGE_URL, width: 1200, height: 630, alt: 'JPM Trading' }],
      ...(type === 'article' && publishedTime ? { publishedTime } : {}),
    },
    twitter: {
      card: 'summary_large_image' as const,
      title,
      description,
      images: [OG_IMAGE_URL],
    },
  };
}

/** 面包屑单项：name 为展示名（需已本地化），path 为页面路径（不含 locale 前缀，末级可为空） */
export interface BreadcrumbItem {
  name: string;
  path?: string;
}

/**
 * 构造 BreadcrumbList 结构化数据（schema.org），
 * 帮助搜索引擎在结果中展示站点层级导航（首页 > Markets > 品种）。
 */
export function buildBreadcrumb(locale: string, items: BreadcrumbItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      ...(item.path !== undefined
        ? { item: `${SITE_URL}/${locale}${item.path}` }
        : {}),
    })),
  };
}
