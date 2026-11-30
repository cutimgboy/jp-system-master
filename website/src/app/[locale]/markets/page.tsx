import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buildAlternates, buildOgMeta } from '@/lib/seo';

/** 行情页 TDK：标题取 markets hero；描述复用 about 的平台介绍文案（覆盖股票/指数/商品/外汇品类） */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const [tMarkets, tAbout] = await Promise.all([
    getTranslations({ locale, namespace: 'markets' }),
    getTranslations({ locale, namespace: 'about' }),
  ]);
  const title = tMarkets('hero.title');
  const description = tAbout('hero.description');
  return {
    title,
    description,
    alternates: buildAlternates(locale, '/markets'),
    ...buildOgMeta(locale, '/markets', title, description),
  };
}

import {
  Currency,
  BarChart2,
  Gem,
  TrendingUp,
  Bitcoin,
  Landmark,
  HelpCircle,
  Info,
  ShieldCheck,
  Clock,
  MousePointerClick,
  Headphones,
  Wrench,
  ChevronRight,
  Globe,
  Zap,
} from 'lucide-react';
import Breadcrumb from '@/components/Breadcrumb';
import Button from '@/components/Button';
import SectionHeader from '@/components/SectionHeader';
import FeatureCard from '@/components/FeatureCard';
import ReviewCarousel from '@/components/ReviewCarousel';
import MarketsTableSection from '@/components/MarketsTableSection';
import LeaderboardPreview from '@/components/LeaderboardPreview';

const categoryIcons = [Currency, BarChart2, Gem, TrendingUp, Bitcoin, Landmark];

const whyChooseUsIcons = [
  MousePointerClick,
  Clock,
  MousePointerClick,
  Headphones,
  ShieldCheck,
  Wrench,
  Globe,
  TrendingUp,
  Zap,
];

export default async function MarketsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations('markets');
  const tHome = await getTranslations('home');
  const tc = await getTranslations('common');

  const categories = t.raw('categories.items') as Array<{
    title: string;
    desc: string;
    link: string;
  }>;

  const exploreItems = t.raw('explore.items') as Array<{
    title: string;
    link: string;
  }>;

  const whyFeatures = tHome.raw('whyChooseUs.features') as Array<{
    title: string;
    desc: string;
  }>;

  const reviews = tHome.raw('reviews.items') as Array<{
    date: string;
    rating: number;
    country: string;
    flag: string;
    text: string;
    author: string;
  }>;

  return (
    <>
      <section className="bg-gradient-to-r from-primary-dark to-[#0D1B2A] py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <Breadcrumb
            items={[
              { label: tc('home'), href: '/' },
              { label: tc('viewMore') },
            ]}
          />
          <div className="flex flex-col lg:flex-row lg:items-end gap-10 mt-6">
            <div className="flex-1 min-w-0">
              <h1 className="text-3xl md:text-4xl font-bold text-white max-w-3xl">
                {t('hero.title')}
              </h1>
              <div className="flex flex-wrap gap-4 mt-8">
                <Button variant="primary" size="lg" authAction>
                  {t('hero.cta')}
                </Button>
                <Button variant="secondary" size="lg" authAction>
                  {t('hero.demoCta')}
                </Button>
              </div>
            </div>

            {/* 右侧：本周交易榜预览（后台"前端数据配置-本周交易榜配置"） */}
            <LeaderboardPreview />
          </div>
        </div>
      </section>

      <section className="bg-white py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('categories.title')} align="center" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-10">
            {categories.map((item, index) => {
              const Icon = categoryIcons[index];
              // Map the category card index to its subpage slug.
              // Order matches the i18n `markets.categories.items` array:
              // forex, indices, commodities, stocks, crypto, bonds.
              const categorySlugs = ['forex', 'indices', 'commodities', 'stocks', 'crypto', 'bonds'];
              const slug = categorySlugs[index];
              const hasSubpage = slug !== 'bonds';
              const href = hasSubpage ? `/${locale}/markets/${slug}` : '#';
              return (
                <a
                  key={index}
                  href={href}
                  className="group block bg-white rounded-card shadow-card p-6 transition-all duration-200 hover:shadow-hover hover:-translate-y-1 hover:border-primary-blue/20 border border-transparent"
                >
                  <div className="w-12 h-12 rounded-full bg-primary-blue/10 flex items-center justify-center mb-4 group-hover:bg-primary-blue/15 transition-colors">
                    <Icon className="w-6 h-6 text-primary-blue" />
                  </div>
                  <h3 className="text-lg font-semibold text-primary-dark mb-2">
                    {item.title}
                  </h3>
                  <p className="text-text-secondary text-sm leading-relaxed">
                    {item.desc}
                  </p>
                  <span className="inline-flex items-center gap-1 mt-4 text-sm font-medium text-primary-blue group-hover:gap-2 transition-all">
                    {item.link}
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      <MarketsTableSection />

      <section className="bg-white py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('explore.title')} align="center" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-10">
            {exploreItems.map((item, index) => {
              const Icon = index === 0 ? HelpCircle : Info;
              return (
                <div
                  key={index}
                  className="bg-gray-50 rounded-card p-8"
                >
                  <div className="w-12 h-12 rounded-full bg-primary-blue/10 flex items-center justify-center mb-4">
                    <Icon className="w-6 h-6 text-primary-blue" />
                  </div>
                  <h3 className="text-lg font-semibold text-primary-dark mb-3">
                    {item.title}
                  </h3>
                  <a
                    href="#"
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary-blue hover:underline"
                  >
                    {item.link}
                  </a>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-gray-50 py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={tHome('whyChooseUs.title')} align="center" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-10">
            {whyFeatures.map((feature, index) => {
              const Icon = whyChooseUsIcons[index];
              return (
                <FeatureCard
                  key={index}
                  icon={Icon}
                  title={feature.title}
                  description={feature.desc}
                />
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-white py-16 px-4">
        <SectionHeader title={tHome('reviews.title')} align="center" />
        <ReviewCarousel
          reviews={reviews}
          appStoreRatings={[
            { platform: 'App Store', rating: 4.8 },
            { platform: 'Google Play', rating: 4.7 },
            { platform: 'Trustpilot', rating: 4.6 },
            { platform: 'Forex Peace Army', rating: 4.5 },
          ]}
        />
      </section>
    </>
  );
}
