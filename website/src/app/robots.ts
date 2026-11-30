import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

/** /robots.txt：允许全部搜索引擎（含 AI 爬虫）抓取，仅屏蔽站内搜索页 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/*/search'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
