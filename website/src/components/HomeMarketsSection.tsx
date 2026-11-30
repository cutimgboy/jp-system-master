'use client';

import { useMemo, useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import CategoryFilter from '@/components/CategoryFilter';
import MarketInstrumentCard from '@/components/MarketInstrumentCard';
import SectionHeader from '@/components/SectionHeader';
import { useAllMarketInstruments } from '@/hooks/useMarketData';
import type { MarketCategory, MarketInstrument } from '@/data/markets';

const sortOptions = ['mostTraded', 'topGainers', 'topLosers', 'mostVolatile'] as const;
type SortKey = (typeof sortOptions)[number];

/** 排序：最多交易（默认顺序取前 8）、涨幅/跌幅/波动最大 */
function sortInstruments(
  items: MarketInstrument[],
  sort: SortKey,
): MarketInstrument[] {
  switch (sort) {
    case 'topGainers':
      return [...items].sort((a, b) => b.changePercent - a.changePercent);
    case 'topLosers':
      return [...items].sort((a, b) => a.changePercent - b.changePercent);
    case 'mostVolatile':
      return [...items].sort(
        (a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent),
      );
    default:
      return items;
  }
}

/**
 * 首页"我们的市场"模块：品种与行情全部来自后台"行情管理"，
 * 卡片样式与市场分类页保持一致（整卡可点击进入品种详情页）。
 */
export default function HomeMarketsSection() {
  const t = useTranslations('home.ourMarkets');
  const locale = useLocale();
  const router = useRouter();
  const allInstruments = useAllMarketInstruments(locale);
  const [activeCategory, setActiveCategory] = useState<'all' | MarketCategory>('all');
  const [activeSort, setActiveSort] = useState<SortKey>('mostTraded');

  const categories = [
    { id: 'all', label: t('categories.all') },
    { id: 'forex', label: t('categories.forex') },
    { id: 'indices', label: t('categories.indices') },
    { id: 'commodities', label: t('categories.commodities') },
    { id: 'crypto', label: t('categories.crypto') },
    { id: 'stocks', label: t('categories.stocks') },
  ];

  const filteredMarkets = useMemo(() => {
    const byCategory =
      activeCategory === 'all'
        ? allInstruments
        : allInstruments.filter((m) => m.category === activeCategory);
    const sorted = sortInstruments(byCategory, activeSort);
    // 全部分类默认只展示 8 个，避免首页过长
    return activeCategory === 'all' ? sorted.slice(0, 8) : sorted;
  }, [allInstruments, activeCategory, activeSort]);

  return (
    <section className="bg-gray-50 py-16 px-4">
      <div className="max-w-7xl mx-auto">
        <SectionHeader title={t('title')} align="center" />

        <div className="mt-8">
          <CategoryFilter
            categories={categories}
            activeId={activeCategory}
            onChange={(id) => setActiveCategory(id as 'all' | MarketCategory)}
          />
        </div>

        <div className="flex items-center gap-2 mt-4">
          {sortOptions.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveSort(key)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-200 ${
                activeSort === key
                  ? 'bg-primary-blue/10 text-blue-800'
                  : 'bg-white text-text-secondary hover:bg-gray-100'
              }`}
            >
              {t(`sort.${key}`)}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          {filteredMarkets.map((market) => (
            <MarketInstrumentCard
              key={`${market.category}-${market.code}`}
              name={market.name}
              code={market.code}
              logo={market.logo}
              price={market.price}
              changeAmount={market.changeAmount}
              changePercent={market.changePercent}
              sparkline={market.sparkline}
              href={`/${locale}/markets/${market.category}/${market.code}`}
            />
          ))}
        </div>

        {activeCategory !== 'all' && (
          <div className="text-center mt-8">
            <button
              type="button"
              onClick={() => router.push(`/${locale}/markets/${activeCategory}`)}
              className="text-primary-blue font-medium hover:underline"
            >
              {t('browseAll')}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
