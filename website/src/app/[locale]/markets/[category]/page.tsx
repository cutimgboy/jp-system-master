import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { buildAlternates, buildBreadcrumb, buildOgMeta } from '@/lib/seo';
import Button from '@/components/Button';
import { CategoryStats, CategoryGrid } from '@/components/CategoryMarkets';
import { MARKET_CATEGORIES, getCategory, type MarketCategory } from '@/data/markets';

// Pre-render every category page at build time.
export function generateStaticParams() {
  return MARKET_CATEGORIES.map((c) => ({ category: c.slug }));
}

/** 分类页 TDK：标题/描述取 markets.category.{slug} 本地化文案 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; category: string }>;
}): Promise<Metadata> {
  const { locale, category } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: `markets.category.${category}` });
  const title = t('title');
  const description = t('subtitle');
  return {
    title,
    description,
    alternates: buildAlternates(locale, `/markets/${category}`),
    ...buildOgMeta(locale, `/markets/${category}`, title, description),
  };
}


// Human-friendly category slug validation.
const VALID_SLUGS = new Set(MARKET_CATEGORIES.map((c) => c.slug));

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ locale: string; category: string }>;
}) {
  const { locale, category } = await params;

  if (!VALID_SLUGS.has(category as MarketCategory)) {
    notFound();
  }

  const cat = getCategory(category)!;
  const t = await getTranslations('markets');
  const tNav = await getTranslations('nav');

  // BreadcrumbList 结构化数据：Home > Markets > 当前分类
  const breadcrumbJsonLd = buildBreadcrumb(locale, [
    { name: tNav('home'), path: '' },
    { name: tNav('markets'), path: '/markets' },
    { name: t(`category.${cat.slug}.title`) },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {/* Hero */}
      <section
        className="relative overflow-hidden px-4 py-12 md:py-16"
        style={{
          background:
            'radial-gradient(ellipse 80% 60% at 20% 20%, rgba(45, 127, 249, 0.18), transparent 60%),' +
            'radial-gradient(ellipse 60% 50% at 85% 80%, rgba(167, 139, 250, 0.15), transparent 55%),' +
            'linear-gradient(135deg, #0A1A35 0%, #0D1B2A 40%, #050B18 100%)',
        }}
      >
        <div className="relative max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
            <div>
              <h1 className="text-3xl md:text-4xl font-bold text-white">
                {t(`category.${cat.slug}.title`)}
              </h1>
              <p className="text-white/70 mt-2 max-w-2xl">
                {t(`category.${cat.slug}.subtitle`)}
              </p>
            </div>
            <div className="flex gap-3">
              <Button variant="primary" size="lg" authAction>
                {t('hero.cta')}
              </Button>
              <Button variant="secondary" size="lg" authAction>
                {t('hero.demoCta')}
              </Button>
            </div>
          </div>

          {/* Stats strip — data from backend (行情管理) */}
          <CategoryStats slug={category as MarketCategory} locale={locale} />
        </div>
      </section>

      {/* Instruments grid — data from backend (行情管理) */}
      <CategoryGrid slug={category as MarketCategory} locale={locale} />
    </>
  );
}
