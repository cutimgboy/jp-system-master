import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buildAlternates, buildOgMeta } from '@/lib/seo';

/** 活动页 TDK：标题/描述取 activity hero 本地化文案 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'activity' });
  const title = t('hero.title');
  const description = t('hero.subtitle');
  return {
    title,
    description,
    alternates: buildAlternates(locale, '/activity'),
    ...buildOgMeta(locale, '/activity', title, description),
  };
}

import {
  Gift,
  Rocket,
  Users,
  Percent,
  CalendarCheck,
  Medal,
  Sparkles,
  Target,
  Wallet,
  Trophy,
  TrendingUp,
  ArrowRight,
  Check,
} from 'lucide-react';
import SectionHeader from '@/components/SectionHeader';
import Button from '@/components/Button';

// 五大活动卡片配色（与站点主色系一致，奖励统一用琥珀金强调）
const activityAccents = [
  {
    tagBg: 'bg-primary-blue/10 text-blue-800',
    iconBg: 'from-primary-blue/15 to-primary-blue/5',
    iconColor: 'text-primary-blue',
    hoverBorder: 'hover:border-primary-blue/40',
    glow: 'bg-primary-blue/10',
  },
  {
    tagBg: 'bg-purple-500/10 text-purple-500',
    iconBg: 'from-purple-500/15 to-purple-500/5',
    iconColor: 'text-purple-500',
    hoverBorder: 'hover:border-purple-500/40',
    glow: 'bg-purple-500/10',
  },
  {
    tagBg: 'bg-emerald-500/10 text-emerald-500',
    iconBg: 'from-emerald-500/15 to-emerald-500/5',
    iconColor: 'text-emerald-500',
    hoverBorder: 'hover:border-emerald-500/40',
    glow: 'bg-emerald-500/10',
  },
  {
    tagBg: 'bg-amber-500/10 text-amber-500',
    iconBg: 'from-amber-500/15 to-amber-500/5',
    iconColor: 'text-amber-500',
    hoverBorder: 'hover:border-amber-500/40',
    glow: 'bg-amber-500/10',
  },
  {
    tagBg: 'bg-rose-500/10 text-rose-500',
    iconBg: 'from-rose-500/15 to-rose-500/5',
    iconColor: 'text-rose-500',
    hoverBorder: 'hover:border-rose-500/40',
    glow: 'bg-rose-500/10',
  },
];

const activityIcons = [Rocket, Users, Percent, CalendarCheck, Medal];
const stepIcons = [Target, Wallet, Trophy];

export default async function ActivityPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations();

  const activities = t.raw('activity.activities.items') as {
    tag: string;
    title: string;
    desc: string;
    reward: string;
    how: string;
  }[];
  const benefits = t.raw('activity.benefits.items') as {
    title: string;
    desc: string;
  }[];
  const steps = t.raw('activity.steps.items') as {
    title: string;
    desc: string;
  }[];

  // 新手 & 进阶双通道（新手启航计划 / 交易进阶挑战）
  const growth = t.raw('activity.growth') as {
    tag: string;
    title: string;
    subtitle: string;
    beginner: { badge: string; title: string; desc: string; points: { title: string; desc: string }[] };
    advanced: { badge: string; title: string; desc: string; points: { title: string; desc: string }[] };
  };

  return (
    <>
      {/* ====== Hero ====== */}
      <section
        className="relative overflow-hidden px-4 py-14 md:py-20"
        style={{
          background:
            'radial-gradient(ellipse 50% 60% at 30% 20%, rgba(245, 158, 11, 0.18), transparent 55%),' +
            'radial-gradient(ellipse 60% 50% at 80% 80%, rgba(45, 127, 249, 0.20), transparent 55%),' +
            'radial-gradient(ellipse 40% 45% at 60% 40%, rgba(168, 85, 247, 0.12), transparent 55%),' +
            'linear-gradient(135deg, #0A1A35 0%, #0D1B2A 50%, #050B18 100%)',
        }}
      >
        {/* 网格底纹 */}
        <div
          className="absolute inset-0 opacity-[0.03] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px),' +
              'linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        <div className="relative max-w-7xl mx-auto text-center">
          {/* 活动标签 */}
          <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 mb-5">
            <Gift className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-medium text-amber-300">
              {t('activity.hero.tag')}
            </span>
          </div>

          <h1 className="text-3xl md:text-5xl font-bold text-white leading-tight">
            {t('activity.hero.title')}
          </h1>
          <p className="text-sm md:text-base text-white/70 mt-4 max-w-2xl mx-auto leading-relaxed">
            {t('activity.hero.subtitle')}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
            <Button variant="primary" size="lg" authAction>
              {t('activity.hero.cta')}
            </Button>
          </div>

          {/* 活动名称速览胶囊 */}
          <div className="flex flex-wrap items-center justify-center gap-2 mt-8">
            {activities.map((item, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs text-white/70"
              >
                {(() => {
                  const Icon = activityIcons[i % activityIcons.length];
                  return <Icon className="w-3.5 h-3.5 text-amber-400" />;
                })()}
                {item.title}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ====== Module 1: 五大活动总览 ====== */}
      <section className="bg-white py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader
            title={t('activity.activities.title')}
            align="center"
            variant="highlight"
          />
          <p className="text-center text-text-secondary text-sm md:text-base mt-3 max-w-2xl mx-auto">
            {t('activity.activities.subtitle')}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 mt-10">
            {activities.map((item, i) => {
              const accent = activityAccents[i % activityAccents.length];
              const Icon = activityIcons[i % activityIcons.length];
              return (
                <div
                  key={i}
                  className={`group relative overflow-hidden bg-white rounded-2xl border border-gray-100 p-6 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1 ${accent.hoverBorder}`}
                >
                  {/* 悬停角落光晕 */}
                  <div
                    className={`absolute -top-12 -right-12 w-32 h-32 rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 ${accent.glow}`}
                  />
                  <div className="relative">
                    {/* 类型标签 + 图标 */}
                    <div className="flex items-center justify-between mb-5">
                      <div
                        className={`w-12 h-12 rounded-xl bg-gradient-to-br flex items-center justify-center group-hover:scale-110 transition-transform duration-300 ${accent.iconBg}`}
                      >
                        <Icon className={`w-6 h-6 ${accent.iconColor}`} />
                      </div>
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-full ${accent.tagBg}`}
                      >
                        {item.tag}
                      </span>
                    </div>

                    <h3 className="text-lg font-semibold text-primary-dark mb-2">
                      {item.title}
                    </h3>
                    <p className="text-sm text-text-secondary leading-relaxed">
                      {item.desc}
                    </p>

                    {/* 奖励亮点 */}
                    <div className="mt-4 p-3 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/50">
                      <p className="text-[11px] font-medium text-amber-600 uppercase tracking-wider mb-0.5">
                        {t('activity.activities.rewardLabel')}
                      </p>
                      <p className="text-sm font-semibold text-amber-600">
                        {item.reward}
                      </p>
                    </div>

                    {/* 参与方式（一句话，不展开细则） */}
                    <div className="mt-3 flex items-start gap-1.5">
                      <ArrowRight className="w-3.5 h-3.5 text-text-secondary shrink-0 mt-0.5" />
                      <p className="text-xs text-text-secondary leading-relaxed">
                        <span className="font-medium text-gray-600">
                          {t('activity.activities.howLabel')}
                        </span>
                        {item.how}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* 更多活动占位卡片 */}
            <div className="group relative overflow-hidden rounded-2xl border-2 border-dashed border-gray-200 p-6 flex flex-col items-center justify-center text-center hover:border-primary-blue/40 transition-colors duration-300 min-h-[200px]">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-gray-100 to-gray-50 flex items-center justify-center mb-4 group-hover:rotate-12 transition-transform duration-300">
                <Sparkles className="w-6 h-6 text-gray-400" />
              </div>
              <h3 className="text-base font-semibold text-primary-dark">
                {t('activity.more.title')}
              </h3>
              <p className="text-sm text-text-secondary mt-1.5">
                {t('activity.more.desc')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ====== Module 2: 活动如何助你成长（结合交易时间） ====== */}
      <section className="bg-gray-50 py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader
            title={t('activity.benefits.title')}
            align="center"
            variant="highlight"
          />
          <p className="text-center text-text-secondary text-sm md:text-base mt-3 max-w-2xl mx-auto">
            {t('activity.benefits.subtitle')}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-10">
            {benefits.map((item, i) => {
              const icons = [TrendingUp, Wallet, Medal];
              const Icon = icons[i % icons.length];
              return (
                <div
                  key={i}
                  className="group relative overflow-hidden bg-white rounded-2xl border border-gray-100 p-7 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1 hover:border-primary-blue/20 text-center"
                >
                  <div className="relative mx-auto w-14 h-14 mb-5">
                    <div className="absolute inset-0 rounded-full bg-gradient-to-br from-amber-500/15 to-amber-500/5 group-hover:scale-110 transition-transform duration-300" />
                    <div className="relative w-14 h-14 rounded-full bg-white border-2 border-amber-500/20 flex items-center justify-center">
                      <Icon className="w-6 h-6 text-amber-500" />
                    </div>
                  </div>
                  <h3 className="text-base font-semibold text-primary-dark mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-text-secondary leading-relaxed">
                    {item.desc}
                  </p>
                  <span className="absolute top-4 right-5 text-4xl font-bold text-amber-500/5 group-hover:text-amber-500/10 transition-colors">
                    0{i + 1}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====== Module 2.5: 新手 & 进阶双通道（新手启航计划 / 交易进阶挑战） ====== */}
      <section className="bg-white py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <div className="text-center">
            <span className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-primary-blue/10 border border-primary-blue/20 text-xs font-medium text-blue-800">
              <Sparkles className="w-3.5 h-3.5" />
              {growth.tag}
            </span>
          </div>
          <div className="mt-4">
            <SectionHeader
              title={growth.title}
              align="center"
              variant="highlight"
            />
          </div>
          <p className="text-center text-text-secondary text-sm md:text-base mt-3 max-w-2xl mx-auto">
            {growth.subtitle}
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-10">
            {/* 新手启航计划（新手专属） */}
            <div className="group relative overflow-hidden rounded-2xl border border-primary-blue/10 bg-gradient-to-br from-primary-blue/[0.04] via-white to-white p-8 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1 hover:border-primary-blue/30">
              <div className="absolute -top-16 -right-16 w-48 h-48 bg-primary-blue/10 rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
              <div className="relative">
                <div className="flex items-center justify-between">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary-blue/15 to-primary-blue/5 flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                    <Rocket className="w-6 h-6 text-primary-blue" />
                  </div>
                  <span className="text-xs font-semibold px-3 py-1 rounded-full bg-primary-blue/10 text-blue-800">
                    {growth.beginner.badge}
                  </span>
                </div>
                <h3 className="text-xl font-bold text-primary-dark mt-5">
                  {growth.beginner.title}
                </h3>
                <p className="text-sm text-text-secondary leading-relaxed mt-2">
                  {growth.beginner.desc}
                </p>
                <div className="mt-6 space-y-4">
                  {growth.beginner.points.map((point, j) => (
                    <div key={j} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-primary-blue/10 flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="w-3 h-3 text-primary-blue" />
                      </span>
                      <div>
                        <p className="text-sm font-medium text-primary-dark">
                          {point.title}
                        </p>
                        <p className="text-xs text-text-secondary leading-relaxed mt-0.5">
                          {point.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 交易进阶挑战（进阶之选） */}
            <div className="group relative overflow-hidden rounded-2xl border border-purple-500/10 bg-gradient-to-br from-purple-500/[0.04] via-white to-white p-8 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1 hover:border-purple-500/30">
              <div className="absolute -top-16 -right-16 w-48 h-48 bg-purple-500/10 rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
              <div className="relative">
                <div className="flex items-center justify-between">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-500/15 to-purple-500/5 flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                    <Target className="w-6 h-6 text-purple-500" />
                  </div>
                  <span className="text-xs font-semibold px-3 py-1 rounded-full bg-purple-500/10 text-purple-500">
                    {growth.advanced.badge}
                  </span>
                </div>
                <h3 className="text-xl font-bold text-primary-dark mt-5">
                  {growth.advanced.title}
                </h3>
                <p className="text-sm text-text-secondary leading-relaxed mt-2">
                  {growth.advanced.desc}
                </p>
                <div className="mt-6 space-y-4">
                  {growth.advanced.points.map((point, j) => (
                    <div key={j} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-purple-500/10 flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="w-3 h-3 text-purple-500" />
                      </span>
                      <div>
                        <p className="text-sm font-medium text-primary-dark">
                          {point.title}
                        </p>
                        <p className="text-xs text-text-secondary leading-relaxed mt-0.5">
                          {point.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====== Module 3: 三步参与 ====== */}
      <section className="bg-gray-50 py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader
            title={t('activity.steps.title')}
            align="center"
            variant="highlight"
          />
          <p className="text-center text-text-secondary text-sm md:text-base mt-3 max-w-2xl mx-auto">
            {t('activity.steps.subtitle')}
          </p>

          <div className="relative grid grid-cols-1 md:grid-cols-3 gap-6 mt-12">
            {/* 连接线（桌面端） */}
            <div className="hidden md:block absolute top-12 left-1/6 right-1/6 h-px bg-gradient-to-r from-amber-500/10 via-amber-500/30 to-amber-500/10" />

            {steps.map((step, i) => {
              const Icon = stepIcons[i];
              return (
                <div
                  key={i}
                  className="relative group bg-white rounded-2xl border border-gray-100 p-8 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1.5 text-center"
                >
                  <div className="relative mx-auto w-16 h-16 mb-5">
                    <div className="absolute inset-0 rounded-full bg-gradient-to-br from-amber-500/15 to-amber-500/5 group-hover:scale-110 transition-transform duration-300" />
                    <div className="relative w-16 h-16 rounded-full bg-white border-2 border-amber-500/20 flex items-center justify-center">
                      <Icon className="w-7 h-7 text-amber-500" />
                    </div>
                    <div className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-gradient-to-br from-primary-blue to-primary-blue/70 text-white text-xs font-bold flex items-center justify-center shadow-md">
                      {i + 1}
                    </div>
                  </div>
                  <h3 className="text-lg font-semibold text-primary-dark mb-2">
                    {step.title}
                  </h3>
                  <p className="text-sm text-text-secondary leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="text-center mt-10">
            <Button variant="primary" size="lg" authAction>
              {t('activity.steps.cta')}
            </Button>
          </div>
        </div>
      </section>

      {/* ====== 底部提示 ====== */}
      <section className="bg-gray-50 py-10 px-4 border-t border-gray-100">
        <div className="max-w-3xl mx-auto text-center">
          <p className="text-xs text-gray-400 leading-relaxed">
            {t('activity.note')}
          </p>
        </div>
      </section>
    </>
  );
}
