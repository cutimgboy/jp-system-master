import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import { LearnListClient } from './LearnListClient';
import { getLearnData } from '@/services/learn';
import { buildAlternates, buildOgMeta } from '@/lib/seo';

interface PageProps {
  params: Promise<{ locale: string }>;
}

/**
 * 官网 /learn 学习列表页（SEO 引流核心页）：
 * 内容来自后台「前端数据配置-学习中心」（公开接口 ISR 300s，接口失败回退内置 i18n）。
 * metadata：TDK（描述按当前 locale 渲染）+ canonical/hreflang + OG。
 */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('learn');
  const { categories, articles } = await getLearnData(locale);
  const categoryLabels = categories.map((category) => category.label).filter(Boolean);
  // 布局层 title.template 会自动追加 "| JPM Trading" 后缀，这里只给页面主题词
  const title = t('title');
  const description = t('metaDescription');
  const keywords = [...categoryLabels.map((label) => `${label} binary options`), 'JPM Trading', 'learn trading'];
  return {
    title,
    description,
    keywords,
    alternates: buildAlternates(locale, '/learn'),
    ...buildOgMeta(locale, '/learn', `${title} | JPM Trading`, description),
  };
}

export default async function LearnPage({ params }: PageProps) {
  const { locale } = await params;
  const { categories, articles } = await getLearnData(locale);
  return <LearnListClient categories={categories} articles={articles} />;
}
