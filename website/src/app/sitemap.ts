import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/lib/seo';
import { MARKET_CATEGORIES } from '@/data/markets';
import { getLearnData } from '@/services/learn';

/**
 * /sitemap.xml：全站 18 语言 URL 清单。
 * - 静态页：首页 / trading / about / activity / markets / markets/leaderboard
 * - 行情分类页：forex / indices / commodities / crypto / stocks
 * - 学习中心：列表页 + 后台启用中的文章详情页（slug 各语言一致）
 * 品种详情页（/markets/[category]/[code]）由后台动态启停，不进 sitemap，
 * 通过分类页内链被发现，避免 sitemap 出现后台已下架的软 404。
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPaths = ['', '/trading', '/about', '/activity', '/markets', '/markets/leaderboard', '/terms', '/privacy', '/aml-kyc'];
  const categorySlugs = MARKET_CATEGORIES.map((cat) => `/markets/${cat.slug}`);

  const entries: MetadataRoute.Sitemap = [];
  for (const locale of routing.locales) {
    for (const path of staticPaths) {
      entries.push({
        url: `${SITE_URL}/${locale}${path}`,
        changeFrequency: 'weekly',
        priority: path === '' ? 1 : 0.8,
      });
    }
    for (const path of categorySlugs) {
      entries.push({
        url: `${SITE_URL}/${locale}${path}`,
        changeFrequency: 'daily',
        priority: 0.7,
      });
    }
  }

  // 学习中心文章（slug 由后台配置，全语言共用；取英文数据即可拿到全部 slug）
  try {
    const { articles } = await getLearnData('en');
    for (const locale of routing.locales) {
      for (const article of articles) {
        entries.push({
          url: `${SITE_URL}/${locale}/learn/${article.slug}`,
          changeFrequency: 'monthly',
          priority: 0.6,
        });
      }
    }
  } catch {
    // 学习数据源不可用时跳过文章 URL，静态页/分类页不受影响
  }

  return entries;
}
