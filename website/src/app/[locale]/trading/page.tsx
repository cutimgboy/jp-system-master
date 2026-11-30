import { basePath } from '@/lib/base-path';
import type { Metadata } from 'next';
import Image from 'next/image';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buildAlternates, buildOgMeta } from '@/lib/seo';

/** 交易页 TDK：标题取 hero，描述取账户优势本地化文案 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'trading' });
  const title = t('hero.title');
  const description = t('benefits.subtitle');
  return {
    title,
    description,
    alternates: buildAlternates(locale, '/trading'),
    ...buildOgMeta(locale, '/trading', title, description),
  };
}

import {
  Eye,
  MousePointerClick,
  Headphones,
  Zap,
  Timer,
  BarChart3,
  BookOpen,
  Wallet,
  UserPlus,
  Rocket,
  ArrowRight,
} from 'lucide-react';
import Link from 'next/link';
import Button from '@/components/Button';
import SectionHeader from '@/components/SectionHeader';
import FeatureCard from '@/components/FeatureCard';
import StepCard from '@/components/StepCard';
import TradingMarketsSection from '@/components/TradingMarketsSection';
import DemoTradingSection from '@/components/DemoTradingSection';
import RealAccountSection from '@/components/RealAccountSection';
import PlatformCard from '@/components/PlatformCard';
import BenefitsShowcase from '@/components/BenefitsShowcase';

const whyTradeIcons = [Eye, MousePointerClick, Headphones, Zap, Timer, BarChart3];

export default async function TradingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations('trading');
  const th = await getTranslations('home');

  const whyTradeFeatures = [
    { title: t('whyTrade.features.0.title'), description: t('whyTrade.features.0.desc'), detail: t('whyTrade.features.0.detail') },
    { title: t('whyTrade.features.1.title'), description: t('whyTrade.features.1.desc'), detail: t('whyTrade.features.1.detail') },
    { title: t('whyTrade.features.2.title'), description: t('whyTrade.features.2.desc'), detail: t('whyTrade.features.2.detail') },
    { title: t('whyTrade.features.3.title'), description: t('whyTrade.features.3.desc'), detail: t('whyTrade.features.3.detail') },
    { title: t('whyTrade.features.4.title'), description: t('whyTrade.features.4.desc'), detail: t('whyTrade.features.4.detail') },
    { title: t('whyTrade.features.5.title'), description: t('whyTrade.features.5.desc'), detail: t('whyTrade.features.5.detail') },
  ];

  const benefitsFeatures = [
    { title: t('benefits.features.0.title'), desc: t('benefits.features.0.desc') },
    { title: t('benefits.features.1.title'), desc: t('benefits.features.1.desc') },
    { title: t('benefits.features.2.title'), desc: t('benefits.features.2.desc') },
    { title: t('benefits.features.3.title'), desc: t('benefits.features.3.desc') },
    { title: t('benefits.features.4.title'), desc: t('benefits.features.4.desc') },
    { title: t('benefits.features.5.title'), desc: t('benefits.features.5.desc') },
  ];

  const benefitsStats = t.raw('benefits.stats') as {
    value: string;
    label: string;
  }[];

  const threeSteps = [
    { title: th('threeSteps.steps.0.title'), subtitle: th('threeSteps.steps.0.subtitle'), description: th('threeSteps.steps.0.desc') },
    { title: th('threeSteps.steps.1.title'), subtitle: th('threeSteps.steps.1.subtitle'), description: th('threeSteps.steps.1.desc') },
    { title: th('threeSteps.steps.2.title'), subtitle: th('threeSteps.steps.2.subtitle'), description: th('threeSteps.steps.2.desc') },
  ];
  const tradingStepIcons = [UserPlus, Wallet, Rocket];

  const demoFeatures = [0, 1, 2, 3].map((i) => ({
    title: t(`demo.features.${i}.title`),
    desc: t(`demo.features.${i}.desc`),
  }));

  const realAccountItems = [0, 1, 2, 3].map((i) => ({
    title: t(`realAccount.items.${i}.title`),
    desc: t(`realAccount.items.${i}.desc`),
  }));

  const readMoreItems = [
    {
      title: t('readMore.items.0.title'),
      desc: t('readMore.items.0.desc'),
      articleId: t('readMore.items.0.articleId'),
      link: t('readMore.items.0.link'),
    },
    {
      title: t('readMore.items.1.title'),
      desc: t('readMore.items.1.desc'),
      articleId: t('readMore.items.1.articleId'),
      link: t('readMore.items.1.link'),
    },
    {
      title: t('readMore.items.2.title'),
      desc: t('readMore.items.2.desc'),
      articleId: t('readMore.items.2.articleId'),
      link: t('readMore.items.2.link'),
    },
  ];

  return (
    <>
      <section
        className="relative overflow-hidden px-4 py-2 md:py-4"
        style={{
          background:
            'radial-gradient(ellipse 60% 50% at 20% 30%, rgba(45, 127, 249, 0.20), transparent 55%),' +
            'linear-gradient(90deg, #0A1A35 0%, #0D1B2A 30%, #050B18 50%, #000000 60%, #000000 100%)',
        }}
      >
        <div className="relative max-w-7xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
            <div className="max-w-3xl">
              <h1 className="text-3xl md:text-5xl font-bold text-white leading-tight">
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
            <div className="hidden lg:block relative">
              <div className="relative w-full aspect-square max-w-lg ml-auto">
                <Image
                  src={`${basePath}/images/trading-hero.jpg`}
                  alt={t('hero.title')}
                  width={1200}
                  height={1200}
                  priority
                  className="relative z-10 w-full h-full object-contain"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('whyTrade.title')} align="center" />
          <p className="text-center text-text-secondary text-sm md:text-base mt-3 max-w-2xl mx-auto">
            {t('whyTrade.subtitle')}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-10">
            {whyTradeFeatures.map((feature, index) => {
              const Icon = whyTradeIcons[index];
              return (
                <div
                  key={index}
                  className="group relative overflow-hidden bg-white rounded-2xl border border-gray-100 p-6 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1 hover:border-primary-blue/20"
                >
                  {/* Decorative corner glow */}
                  <div className="absolute -top-12 -right-12 w-32 h-32 bg-primary-blue/10 rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                  <div className="relative">
                    <div className="flex items-center justify-between mb-5">
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary-blue/15 to-primary-blue/5 flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                        <Icon className="w-6 h-6 text-primary-blue" />
                      </div>
                      <span className="text-4xl font-bold text-primary-blue/5 group-hover:text-primary-blue/10 transition-colors">
                        0{index + 1}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold text-primary-dark mb-1">
                      {feature.title}
                    </h3>
                    <p className="text-sm font-medium text-primary-blue mb-2">
                      {feature.description}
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
              );
            })}
          </div>
        </div>
      </section>

      <TradingMarketsSection />

      {/* 模拟交易：免费 50,000 USD 模拟资金 */}
      <DemoTradingSection
        badge={t('demo.badge')}
        title={t('demo.title')}
        subtitle={t('demo.subtitle')}
        features={demoFeatures}
        balanceLabel={t('demo.balanceLabel')}
        pnlLabel={t('demo.pnlLabel')}
        cta={t('demo.cta')}
      />

      {/* 真实账户交易：专属活动 + 陪伴任务 */}
      <RealAccountSection
        title={t('realAccount.title')}
        subtitle={t('realAccount.subtitle')}
        items={realAccountItems}
        cta={t('realAccount.cta')}
      />

      <section className="bg-white py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('platforms.title')} align="center" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-10">
            <PlatformCard
              type="web"
              title={t('platforms.web.title')}
              description={t('platforms.web.desc')}
              linkText={t('platforms.web.link')}
              comingSoonText={t('platforms.web.comingSoon')}
            />
            <PlatformCard
              type="mobile"
              title={t('platforms.mobile.title')}
              description={t('platforms.mobile.desc')}
              linkText={t('platforms.mobile.link')}
            />
          </div>
        </div>
      </section>

      {/* Benefits showcase — redesigned with dark gradient + glassmorphism */}
      <BenefitsShowcase
        title={t('benefits.title')}
        subtitle={t('benefits.subtitle')}
        features={benefitsFeatures}
        stats={benefitsStats}
      />

      <section
        className="relative overflow-hidden py-20 px-4"
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(45, 127, 249, 0.12), transparent 60%),' +
            'linear-gradient(180deg, #0D1B2A 0%, #050B18 100%)',
        }}
      >
        <div className="relative max-w-7xl mx-auto [&_h3]:text-white [&_p]:text-gray-300">
          <SectionHeader title={th('threeSteps.title')} align="center" variant="highlight" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 mt-12">
            {threeSteps.map((step, index) => {
              const Icon = tradingStepIcons[index];
              return (
                <StepCard
                  key={index}
                  step={index + 1}
                  title={step.title}
                  subtitle={step.subtitle}
                  description={step.description}
                  icon={<Icon className="w-6 h-6" />}
                  isLast={index === threeSteps.length - 1}
                />
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-white py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('readMore.title')} align="center" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-10">
            {readMoreItems.map((item, index) => (
              <Link
                key={index}
                href={`/${locale}/learn/${item.articleId}`}
                className="group block bg-white rounded-card shadow-card p-6 transition-all duration-200 hover:shadow-hover hover:-translate-y-1 hover:border-primary-blue/20 border border-transparent"
              >
                <div className="w-10 h-10 rounded-full bg-primary-blue/10 flex items-center justify-center mb-4 group-hover:bg-primary-blue/15 transition-colors">
                  <BookOpen className="w-5 h-5 text-primary-blue" />
                </div>
                <h3 className="text-base font-semibold text-primary-dark mb-2 leading-snug">
                  {item.title}
                </h3>
                <p className="text-xs text-text-secondary mb-4 leading-relaxed line-clamp-2">
                  {item.desc}
                </p>
                <span className="inline-flex items-center gap-1 text-sm font-medium text-primary-blue group-hover:gap-2 transition-all">
                  {item.link}
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
