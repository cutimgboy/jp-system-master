import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buildAlternates, buildOgMeta } from '@/lib/seo';

/** 排行榜页 TDK：标题/描述取 markets.leaderboard.page 本地化文案 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'markets.leaderboard.page' });
  const title = t('title');
  const description = t('subtitle');
  return {
    title,
    description,
    alternates: buildAlternates(locale, '/markets/leaderboard'),
    ...buildOgMeta(locale, '/markets/leaderboard', title, description),
  };
}

import {
  Trophy,
  Globe,
  Crown,
  TrendingUp,
  UserPlus,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import Button from '@/components/Button';
import {
  LeaderboardBoard,
  LeaderboardDisclaimer,
} from '@/components/LeaderboardBoard';

// 价值与光环卡片：图标 + 悬停配色
const gloryIcons: LucideIcon[] = [Globe, Crown, Trophy, TrendingUp];
const gloryAccents = [
  {
    iconBg: 'from-primary-blue/15 to-primary-blue/5',
    iconColor: 'text-primary-blue',
    glow: 'bg-primary-blue/10',
    hoverBorder: 'hover:border-primary-blue/20',
  },
  {
    iconBg: 'from-amber-400/15 to-amber-500/5',
    iconColor: 'text-amber-500',
    glow: 'bg-amber-400/10',
    hoverBorder: 'hover:border-amber-400/30',
  },
  {
    iconBg: 'from-purple-400/15 to-purple-500/5',
    iconColor: 'text-purple-500',
    glow: 'bg-purple-400/10',
    hoverBorder: 'hover:border-purple-500/20',
  },
  {
    iconBg: 'from-emerald-400/15 to-emerald-500/5',
    iconColor: 'text-emerald-500',
    glow: 'bg-emerald-400/10',
    hoverBorder: 'hover:border-emerald-400/20',
  },
];

// 三步上榜：图标 + 编号徽章
const stepIcons: LucideIcon[] = [UserPlus, Zap, Crown];

export default async function LeaderboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('markets.leaderboard');

  const gloryItems = t.raw('glory.items') as { title: string; desc: string }[];
  const stepItems = t.raw('steps.items') as { title: string; desc: string }[];

  return (
    <>
      {/* Hero（活动页风格：径向光晕 + 网格底纹 + 居中排版，包装为全球每周交易竞技场） */}
      <section
        className="relative overflow-hidden px-4 py-14 md:py-20"
        style={{
          background:
            'radial-gradient(ellipse 50% 60% at 30% 20%, rgba(245, 158, 11, 0.18), transparent 55%),' +
            'radial-gradient(ellipse 60% 50% at 80% 80%, rgba(45, 127, 249, 0.20), transparent 55%),' +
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
          {/* 竞技场标签 */}
          <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 mb-5">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-medium text-amber-300">
              {t('heroTag')}
            </span>
          </div>

          <h1 className="text-3xl md:text-5xl font-bold text-white leading-tight">
            {t('page.title')}
          </h1>
          <p className="text-sm md:text-base text-white/70 mt-4 max-w-2xl mx-auto leading-relaxed">
            {t('page.subtitle')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
            <Button variant="primary" size="lg" authAction>
              {t('page.cta')}
            </Button>
            <Button variant="secondary" size="lg" authAction>
              {t('page.demoCta')}
            </Button>
          </div>
        </div>
      </section>

      {/* ====== Module 1: 价值与光环 ====== */}
      <section className="bg-white py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <div className="text-center">
            <h2 className="text-3xl font-bold text-primary-dark">
              {t('glory.title')}
            </h2>
            <p className="text-text-secondary text-sm md:text-base mt-3 max-w-2xl mx-auto">
              {t('glory.subtitle')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mt-10">
            {gloryItems.map((item, i) => {
              const Icon = gloryIcons[i % gloryIcons.length];
              const accent = gloryAccents[i % gloryAccents.length];
              return (
                <div
                  key={i}
                  className={`group relative overflow-hidden bg-white rounded-2xl border border-gray-100 p-6 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1 ${accent.hoverBorder}`}
                >
                  {/* 悬停角落光晕 */}
                  <div
                    className={`absolute -top-12 -right-12 w-32 h-32 ${accent.glow} rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500`}
                  />
                  <div className="relative">
                    <div
                      className={`w-12 h-12 rounded-xl bg-gradient-to-br ${accent.iconBg} flex items-center justify-center group-hover:scale-110 transition-transform duration-300`}
                    >
                      <Icon className={`w-6 h-6 ${accent.iconColor}`} />
                    </div>
                    <h3 className="text-lg font-semibold text-primary-dark mt-5 mb-2">
                      {item.title}
                    </h3>
                    <p className="text-sm text-text-secondary leading-relaxed">
                      {item.desc}
                    </p>
                    {/* 悬停下划线 */}
                    <div className="mt-4 h-px bg-gradient-to-r from-transparent via-gray-200 to-transparent">
                      <div className="h-full w-0 group-hover:w-full bg-gradient-to-r from-primary-blue/40 to-primary-blue transition-all duration-500" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====== Module 2: 三步上榜 ====== */}
      <section className="bg-gray-50 py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <div className="text-center">
            <h2 className="text-3xl font-bold text-primary-dark">
              {t('steps.title')}
            </h2>
            <p className="text-text-secondary text-sm md:text-base mt-3">
              {t('steps.subtitle')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-10">
            {stepItems.map((item, i) => {
              const Icon = stepIcons[i % stepIcons.length];
              return (
                <div
                  key={i}
                  className="group relative bg-white rounded-2xl border border-gray-100 p-7 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary-blue/15 to-primary-blue/5 flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                      <Icon className="w-6 h-6 text-primary-blue" />
                    </div>
                    <span className="w-9 h-9 rounded-full bg-primary-blue/10 text-blue-800 text-base font-bold flex items-center justify-center">
                      0{i + 1}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold text-primary-dark mt-5 mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-text-secondary leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====== 真实榜单（后台"前端数据配置-本周交易榜配置"） ====== */}
      <LeaderboardBoard />

      {/* ====== 终版 CTA：引导注册 ====== */}
      <section
        className="relative overflow-hidden px-4 py-16 md:py-20"
        style={{
          background:
            'radial-gradient(ellipse 50% 60% at 70% 30%, rgba(245, 158, 11, 0.16), transparent 55%),' +
            'linear-gradient(135deg, #0A1A35 0%, #0D1B2A 50%, #050B18 100%)',
        }}
      >
        <div className="relative max-w-3xl mx-auto text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 mb-6">
            <Crown className="w-7 h-7 text-amber-400" />
          </div>
          <h2 className="text-3xl md:text-4xl font-bold text-white">
            {t('finalCta.title')}
          </h2>
          <p className="text-sm md:text-base text-white/70 mt-4 max-w-xl mx-auto leading-relaxed">
            {t('finalCta.subtitle')}
          </p>
          <div className="mt-8">
            <Button variant="primary" size="lg" authAction>
              {t('finalCta.button')}
            </Button>
          </div>
        </div>
      </section>

      {/* ====== 免责与合规声明 ====== */}
      <LeaderboardDisclaimer />
    </>
  );
}
