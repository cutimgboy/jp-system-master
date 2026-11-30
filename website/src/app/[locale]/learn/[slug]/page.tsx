import { getTranslations } from 'next-intl/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Clock } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getLearnData } from '@/services/learn';
import { buildAlternates, buildBreadcrumb, buildOgMeta, SITE_URL } from '@/lib/seo';

interface PageProps {
  params: Promise<{ locale: string; slug: string }>;
}

/** 官网详情页 URL：/{locale}/learn/{slug}（slug 由后台「学习中心」配置） */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const { articles } = await getLearnData(locale);
  const article = articles.find((item) => item.slug === slug);
  if (!article) {
    return { title: 'JPM Trading' };
  }
  // 布局层 title.template 会自动追加 "| JPM Trading" 后缀，这里只给文章标题
  const title = article.seoTitle || article.title;
  const description = article.seoDescription || article.desc;
  const keywords = article.seoKeywords
    ? article.seoKeywords.split(',').map((keyword) => keyword.trim()).filter(Boolean)
    : undefined;
  return {
    title,
    description,
    keywords,
    alternates: buildAlternates(locale, `/learn/${slug}`),
    ...buildOgMeta(locale, `/learn/${slug}`, title, description, 'article', article.publishedTime ?? undefined),
  };
}

/**
 * 官网 /learn/{slug} 学习文章详情页（SEO 引流核心页）：
 * 内容来自后台「前端数据配置-学习中心」（公开接口 ISR 300s，接口失败回退内置 i18n），
 * 正文按双换行分段渲染；同分类文章作为相关推荐（内链利于 SEO）。
 */
export default async function LearnArticlePage({ params }: PageProps) {
  const { locale, slug } = await params;
  const t = await getTranslations('learn');
  const tNav = await getTranslations('nav');
  const { categories, articles } = await getLearnData(locale);
  const article = articles.find((item) => item.slug === slug);
  if (!article) {
    notFound();
  }

  const category = categories.find((item) => item.categoryKey === article.categoryKey);
  const relatedArticles = articles
    .filter((item) => item.categoryKey === article.categoryKey && item.slug !== article.slug)
    .slice(0, 3);

  // Article 结构化数据：帮助搜索/AI 引擎理解文章元信息（标题/简介/发布时间/作者机构）
  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.desc,
    ...(article.publishedTime ? { datePublished: article.publishedTime } : {}),
    author: { '@type': 'Organization', name: 'JPM Trading', url: SITE_URL },
    publisher: { '@type': 'Organization', name: 'JPM Trading', url: SITE_URL },
    mainEntityOfPage: `${SITE_URL}/${locale}/learn/${article.slug}`,
  };

  // BreadcrumbList 结构化数据：Home > 学习中心 > 文章标题
  const breadcrumbJsonLd = buildBreadcrumb(locale, [
    { name: tNav('home'), path: '' },
    { name: t('title'), path: '/learn' },
    { name: article.title },
  ]);

  return (
    <div className="bg-slate-50 pb-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {/* 返回列表 */}
      <div className="mx-auto max-w-3xl px-4 pt-8">
        <Link
          href={`/${locale}/learn`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:text-emerald-800"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('backToList')}
        </Link>
      </div>

      {/* 文章主体 */}
      <article className="mx-auto mt-6 max-w-3xl rounded-2xl bg-white p-8 shadow-md sm:p-10">
        <span className="w-fit rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          {category?.emoji} {category?.label ?? article.categoryKey}
        </span>
        <h1 className="mt-4 text-3xl font-bold text-slate-900">{article.title}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-400">
          {article.readTime && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {article.readTime}
            </span>
          )}
          {article.publishedTime && (
            <span>{article.publishedTime.slice(0, 10)}</span>
          )}
        </div>
        <p className="mt-6 text-base leading-relaxed text-slate-600">{article.desc}</p>

        {/* 正文：后台配置内容按双换行分段渲染 */}
        <div className="mt-6 space-y-5">
          {article.content.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => (
            <p key={index} className="text-base leading-relaxed text-slate-600">
              {paragraph}
            </p>
          ))}
        </div>
      </article>

      {/* 相关推荐（同分类内链） */}
      {relatedArticles.length > 0 && (
        <section className="mx-auto mt-10 max-w-3xl px-4">
          <h2 className="text-xl font-bold text-slate-900">{t('relatedTitle')}</h2>
          <p className="mt-1 text-sm text-slate-500">{t('relatedArticleSubtitle')}</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {relatedArticles.map((related) => (
              <Link
                key={related.slug}
                href={`/${locale}/learn/${related.slug}`}
                className="group flex flex-col rounded-xl bg-white p-5 shadow-md transition hover:shadow-lg"
              >
                <span className="w-fit rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                  {category?.emoji} {category?.label ?? related.categoryKey}
                </span>
                <h3 className="mt-3 flex-1 font-semibold text-slate-900 group-hover:text-emerald-700">
                  {related.title}
                </h3>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  {t('readMore')}
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
