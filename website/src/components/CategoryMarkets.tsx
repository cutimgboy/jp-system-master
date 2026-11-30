'use client';

import { useTranslations } from 'next-intl';
import { TrendingUp, TrendingDown } from 'lucide-react';
import SectionHeader from '@/components/SectionHeader';
import MarketInstrumentCard from '@/components/MarketInstrumentCard';
import TradeNowLink from '@/components/TradeNowLink';
import { useMarketInstruments } from '@/hooks/useMarketData';
import type { MarketCategory, MarketInstrument } from '@/data/markets';

interface CategoryMarketsProps {
  slug: MarketCategory;
  locale: string;
}

/**
 * 分类页统计条（hero 内）：品种总数 / 24h 涨跌家数。
 * 数据来自后台行情管理（品种信息 + 实时行情），初始为本地兜底数据。
 */
export function CategoryStats({ slug, locale }: CategoryMarketsProps) {
  const t = useTranslations('markets');
  const instruments = useMarketInstruments(slug, locale);

  // Total 24h gainers / losers count for the hero stats.
  const gainers = instruments.filter((i) => i.changePercent > 0).length;
  const losers = instruments.filter((i) => i.changePercent < 0).length;

  return (
    <div className="mt-10 grid grid-cols-2 md:grid-cols-4 gap-4">
      <div className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-4">
        <p className="text-xs text-white/50 uppercase tracking-wider">
          {t('category.stats.instruments')}
        </p>
        <p className="text-2xl font-bold text-white mt-1">
          {instruments.length}
        </p>
      </div>
      <div className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-4">
        <p className="text-xs text-white/50 uppercase tracking-wider">
          {t('category.stats.change24h')}
        </p>
        <p className="text-2xl font-bold text-green mt-1 flex items-center gap-1">
          <TrendingUp className="w-5 h-5" />
          {gainers}
        </p>
      </div>
      <div className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-4">
        <p className="text-xs text-white/50 uppercase tracking-wider">
          24h Losers
        </p>
        <p className="text-2xl font-bold text-red mt-1 flex items-center gap-1">
          <TrendingDown className="w-5 h-5" />
          {losers}
        </p>
      </div>
      <div className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-4 flex flex-col justify-between">
        <p className="text-xs text-white/50 uppercase tracking-wider">
          {t('category.stats.tradeNow')}
        </p>
        <TradeNowLink>{t('category.stats.tradeNow')}</TradeNowLink>
      </div>
    </div>
  );
}

/**
 * 分类页品种卡片网格（全宽白区）。
 * 品种列表、名称、价格、涨跌均来自后台行情管理，行情每 10 秒轮询刷新。
 */
export function CategoryGrid({ slug, locale }: CategoryMarketsProps) {
  const t = useTranslations('markets');
  const instruments = useMarketInstruments(slug, locale);

  return (
    <section className="bg-white py-16 px-4">
      <div className="max-w-7xl mx-auto">
        <SectionHeader title={t(`category.${slug}.title`)} align="center" />
        <p className="text-center text-text-secondary text-sm mt-2">
          {t(`category.${slug}.count`)}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 mt-10">
          {instruments.map((inst: MarketInstrument) => (
            <MarketInstrumentCard
              key={inst.code}
              name={inst.name}
              code={inst.code}
              logo={inst.logo}
              price={inst.price}
              changeAmount={inst.changeAmount}
              changePercent={inst.changePercent}
              sparkline={inst.sparkline}
              href={`/${locale}/markets/${slug}/${inst.code}`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
