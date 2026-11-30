import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buildAlternates, buildOgMeta, SITE_URL } from '@/lib/seo';

/** 首页 TDK：标题/描述取首页 hero 本地化文案 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'home' });
  const title = t('hero.title');
  const description = t('hero.subtitle');
  return {
    title,
    description,
    alternates: buildAlternates(locale, ''),
    ...buildOgMeta(locale, '', title, description),
  };
}

import {
  TrendingUp,
  DollarSign,
  Clock,
  MousePointerClick,
  BadgePercent,
  ShieldCheck,
  Headphones,
  Globe,
  Zap,
  GraduationCap,
  BookOpen,
  MessageCircle,
  Wallet,
  Timer,
  Coins,
  UserPlus,
  Rocket,
  ArrowRight,
} from 'lucide-react';
import Button from '@/components/Button';
import FeatureCard from '@/components/FeatureCard';
import SectionHeader from '@/components/SectionHeader';
import StepCard from '@/components/StepCard';
import HomeMarketsSection from '@/components/HomeMarketsSection';
import MarketTicker from '@/components/MarketTicker';
import ReviewCarousel from '@/components/ReviewCarousel';
import GlobalTradersSection from '@/components/GlobalTradersSection';
import FallingLogos from '@/components/FallingLogos';

const whyChooseUsIcons = [
  TrendingUp,
  DollarSign,
  Clock,
  MousePointerClick,
  BadgePercent,
  ShieldCheck,
  Headphones,
  Globe,
  Zap,
];

const whyChooseUsHighlights = [
  '+92%',
  '$1',
  '30s',
  null,
  '0',
  null,
  '24/7',
  null,
  '0ms',
];

const forProsIcons = [TrendingUp, Timer, Headphones, Coins];

const forBeginnersIcons = [GraduationCap, BookOpen, MessageCircle, Wallet];

const threeStepsIcons = [UserPlus, Wallet, Rocket];

const appStoreRatings = [
  { platform: 'App Store', rating: 4.8 },
  { platform: 'Google Play', rating: 4.7 },
  { platform: 'Trustpilot', rating: 4.6 },
  { platform: 'Forex Peace Army', rating: 4.5 },
];

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // 静态渲染关键：18 语言首页在构建期预渲染（ƒ Dynamic → ○ Static）
  setRequestLocale(locale);
  const t = await getTranslations('home');

  const whyChooseUsFeatures = t.raw('whyChooseUs.features') as Array<{
    title: string;
    desc: string;
  }>;

  const reviews = t.raw('reviews.items') as Array<{
    date: string;
    rating: number;
    country: string;
    flag: string;
    text: string;
    author: string;
  }>;

  const forProsFeatures = t.raw('forPros.features') as Array<{
    title: string;
    desc: string;
    detail: string;
  }>;

  const forBeginnersFeatures = t.raw('forBeginners.features') as Array<{
    title: string;
    desc: string;
    detail: string;
  }>;

  const threeStepsSteps = t.raw('threeSteps.steps') as Array<{
    title: string;
    subtitle: string;
    desc: string;
  }>;

  const globalTradersStats = t.raw('globalTraders.stats') as Array<{
    value: string;
    label: string;
  }>;

  const globalTraders = t.raw('globalTraders.traders') as Array<{
    name: string;
    country: string;
    flag: string;
    pnl: string;
  }>;

  // Organization + WebSite 结构化数据：站点机构信息与站点标识（全站唯一入口在首页）
  const orgJsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'JPM Trading',
      url: SITE_URL,
      logo: `${SITE_URL}/images/logo.svg`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'JPM Trading',
      url: SITE_URL,
    },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
      />
      <MarketTicker />
      <section
        className="relative overflow-hidden px-4 pt-6 pb-12 md:pt-8 md:pb-14"
        style={{
          background:
            'radial-gradient(ellipse 80% 60% at 20% 20%, rgba(45, 127, 249, 0.18), transparent 60%),' +
            'radial-gradient(ellipse 60% 50% at 85% 80%, rgba(167, 139, 250, 0.15), transparent 55%),' +
            'radial-gradient(ellipse 50% 40% at 60% 50%, rgba(0, 200, 83, 0.06), transparent 50%),' +
            'linear-gradient(135deg, #0A1A35 0%, #0D1B2A 40%, #050B18 100%)',
        }}
      >
        {/* Premium gradient overlay accents */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute -top-20 -left-20 w-96 h-96 bg-blue-500/10 rounded-full blur-[120px]" />
          <div className="absolute top-1/3 -right-20 w-80 h-80 bg-purple-500/8 rounded-full blur-[100px]" />
          <div className="absolute -bottom-10 left-1/2 w-72 h-72 bg-cyan-400/6 rounded-full blur-[90px]" />
        </div>
        <div className="relative max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center">
          {/* Left: slogan */}
          <div className="text-center lg:text-left">
            <h1 className="text-4xl md:text-5xl font-bold text-white">
              {t('hero.title')}
            </h1>
            <p className="text-lg text-white/70 mt-4 max-w-2xl mx-auto lg:mx-0">
              {t('hero.subtitle')}
            </p>
            <div className="flex items-center justify-center lg:justify-start gap-4 mt-8">
              <Button variant="primary" size="lg" authAction>
                {t('hero.cta')}
              </Button>
              <Button variant="secondary" size="lg" authAction>
                {t('hero.demoCta')}
              </Button>
            </div>
          </div>

          {/* Right: Falling logos animation — transparent container, no title */}
          <FallingLogos />
        </div>
      </section>

      <section className="bg-white py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('whyChooseUs.title')} align="center" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-10">
            {whyChooseUsFeatures.map((feature, i) => (
              <FeatureCard
                key={i}
                icon={whyChooseUsIcons[i]}
                title={feature.title}
                description={feature.desc}
                highlight={whyChooseUsHighlights[i] || undefined}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="bg-gray-50 py-16 px-4">
        <SectionHeader title={t('reviews.title')} align="center" />
        <ReviewCarousel reviews={reviews} appStoreRatings={appStoreRatings} />
      </section>

      <section
        className="relative overflow-hidden py-16 px-4"
        style={{
          background:
            'radial-gradient(ellipse 60% 50% at 85% 20%, rgba(45, 127, 249, 0.18), transparent 60%),' +
            'radial-gradient(ellipse 50% 40% at 15% 80%, rgba(167, 139, 250, 0.12), transparent 55%),' +
            'linear-gradient(180deg, #0A1A35 0%, #0D1B2A 100%)',
        }}
      >
        {/* Subtle grid pattern */}
        <div
          className="absolute inset-0 opacity-[0.04] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px),' +
              'linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        <div className="relative max-w-7xl mx-auto">
          <SectionHeader title={t('forPros.title')} align="center" variant="highlight" />
          <p className="text-center text-white/65 text-sm md:text-base mt-3 max-w-2xl mx-auto">
            {t('forPros.subtitle')}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-10">
            {forProsFeatures.map((feature, i) => {
              const Icon = forProsIcons[i];
              return (
                <div
                  key={i}
                  className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-sm p-6 transition-all duration-300 hover:-translate-y-1.5 hover:bg-white/[0.06] hover:border-primary-blue/30"
                >
                  {/* Decorative glow */}
                  <div className="absolute -top-12 -right-12 w-32 h-32 bg-primary-blue/10 rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                  <div className="relative flex items-start gap-4">
                    <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-gradient-to-br from-primary-blue/15 to-primary-blue/5 flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                      <Icon className="w-6 h-6 text-primary-blue" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-bold text-primary-blue">
                          0{i + 1}
                        </span>
                        <h3 className="text-lg font-semibold text-white">
                          {feature.title}
                        </h3>
                      </div>
                      <p className="text-sm font-medium text-primary-blue mb-2">
                        {feature.desc}
                      </p>
                      <p className="text-sm text-white/60 leading-relaxed">
                        {feature.detail}
                      </p>
                      {/* Animated underline */}
                      <div className="mt-4 h-px bg-gradient-to-r from-transparent via-primary-blue/20 to-transparent">
                        <div className="h-full w-0 group-hover:w-full bg-gradient-to-r from-primary-blue/50 to-primary-blue transition-all duration-500" />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <HomeMarketsSection />

      <GlobalTradersSection
        title={t('globalTraders.title')}
        subtitle={t('globalTraders.subtitle')}
        stats={globalTradersStats}
        traders={globalTraders}
        ctaText={t('globalTraders.cta')}
      />

      <section className="bg-white py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('forBeginners.title')} align="center" />
          <p className="text-center text-text-secondary text-sm md:text-base mt-3 max-w-2xl mx-auto">
            {t('forBeginners.subtitle')}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-10">
            {forBeginnersFeatures.map((feature, i) => {
              const Icon = forBeginnersIcons[i];
              return (
                <div
                  key={i}
                  className="group relative overflow-hidden bg-white rounded-2xl border border-gray-100 p-6 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1 hover:border-primary-blue/20"
                >
                  {/* Decorative corner glow */}
                  <div className="absolute -top-12 -right-12 w-32 h-32 bg-primary-blue/10 rounded-full blur-3xl group-hover:bg-primary-blue/15 transition-colors" />
                  <div className="relative flex items-start gap-4">
                    <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-gradient-to-br from-primary-blue/15 to-primary-blue/5 flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                      <Icon className="w-6 h-6 text-primary-blue" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-bold text-primary-blue">
                          0{i + 1}
                        </span>
                        <h3 className="text-lg font-semibold text-primary-dark">
                          {feature.title}
                        </h3>
                      </div>
                      <p className="text-sm font-medium text-primary-blue mb-2">
                        {feature.desc}
                      </p>
                      <p className="text-sm text-text-secondary leading-relaxed">
                        {feature.detail}
                      </p>
                      {/* Animated underline */}
                      <div className="mt-4 h-px bg-gradient-to-r from-transparent via-primary-blue/10 to-transparent">
                        <div className="h-full w-0 group-hover:w-full bg-gradient-to-r from-primary-blue/40 to-primary-blue transition-all duration-500" />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {/* CTA 横幅：渐变底 + 双侧光晕 + 主/副文案 + 发光注册按钮 + 信任点 */}
          <div className="relative mt-10 overflow-hidden rounded-2xl border border-primary-blue/10 bg-gradient-to-r from-primary-blue/[0.06] via-primary-blue/[0.02] to-primary-blue/[0.06] px-6 py-10 text-center">
            <div className="absolute -top-20 -left-16 w-56 h-56 bg-primary-blue/10 rounded-full blur-3xl" />
            <div className="absolute -bottom-24 -right-16 w-56 h-56 bg-amber-400/10 rounded-full blur-3xl" />
            <div className="relative">
              <h3 className="text-2xl md:text-3xl font-bold text-primary-dark">
                {t('forBeginners.ctaTitle')}
              </h3>
              <p className="text-text-secondary text-sm md:text-base mt-3 max-w-xl mx-auto leading-relaxed">
                {t('forBeginners.ctaSubtitle')}
              </p>
              <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-4">
                <Button
                  variant="primary"
                  size="lg"
                  authAction
                  className="shadow-lg shadow-primary-blue/30 hover:shadow-xl hover:shadow-primary-blue/40"
                >
                  <span className="inline-flex items-center gap-2">
                    {t('forBeginners.cta')}
                    <ArrowRight className="w-5 h-5" />
                  </span>
                </Button>
                <span className="inline-flex items-center gap-1.5 text-sm text-text-secondary">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  {t('forBeginners.ctaNote')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        className="relative overflow-hidden py-20 px-4"
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(45, 127, 249, 0.12), transparent 60%),' +
            'linear-gradient(180deg, #0A1A35 0%, #0D1B2A 50%, #050B18 100%)',
        }}
      >
        <div className="relative max-w-7xl mx-auto">
          <SectionHeader title={t('threeSteps.title')} align="center" variant="highlight" />
          <p className="text-center text-white/60 text-base md:text-lg mt-3 max-w-2xl mx-auto">
            {t('threeSteps.subtitle')}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 mt-12">
            {threeStepsSteps.map((step, i) => {
              const Icon = threeStepsIcons[i];
              return (
                <StepCard
                  key={i}
                  step={i + 1}
                  title={step.title}
                  subtitle={step.subtitle}
                  description={step.desc}
                  icon={<Icon className="w-6 h-6" />}
                  isLast={i === threeStepsSteps.length - 1}
                />
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
