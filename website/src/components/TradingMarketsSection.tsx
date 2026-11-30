'use client';

import { useMemo, useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import CategoryFilter from '@/components/CategoryFilter';
import MarketInstrumentCard from '@/components/MarketInstrumentCard';
import { useAllMarketInstruments } from '@/hooks/useMarketData';
import type { MarketCategory, MarketInstrument } from '@/data/markets';

const sortOptions = ['mostTraded', 'topGainers', 'topLosers', 'mostVolatile'] as const;
type SortKey = (typeof sortOptions)[number];

/** 每个分类下最多展示的品种数量，超过时显示"查看更多"引导到对应市场分类页 */
const MAX_VISIBLE = 20;

/** 排序：最多交易（默认顺序）、涨幅/跌幅/波动最大 */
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
 * 交易页"我们的市场"模块：品种与行情全部来自后台"行情管理"，
 * 展示后台已配置的全部可交易品种，卡片样式与市场分类页保持一致（整卡可点击进入品种详情页）。
 */
export default function TradingMarketsSection() {
  const t = useTranslations('home.ourMarkets');
  const locale = useLocale();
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
    return sortInstruments(byCategory, activeSort);
  }, [allInstruments, activeCategory, activeSort]);

  const visibleMarkets = filteredMarkets.slice(0, MAX_VISIBLE);
  const hasMore = filteredMarkets.length > MAX_VISIBLE;
  // 全部 → /markets；具体分类 → /markets/[category]
  const moreHref =
    activeCategory === 'all' ? `/${locale}/markets` : `/${locale}/markets/${activeCategory}`;

  return (
    <div className="bg-gray-50 py-16 px-4">
      <div className="max-w-7xl mx-auto">
        <CategoryFilter
          categories={categories}
          activeId={activeCategory}
          onChange={(id) => setActiveCategory(id as 'all' | MarketCategory)}
        />

        <div className="flex items-center gap-2 mt-4 mb-6 overflow-x-auto pb-2 scrollbar-hide">
          {sortOptions.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveSort(key)}
              className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-medium transition-colors duration-200 ${
                activeSort === key
                  ? 'bg-primary-dark text-white'
                  : 'bg-white text-text-secondary border border-gray-200 hover:border-primary-blue'
              }`}
            >
              {t(`sort.${key}`)}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {visibleMarkets.map((market) => (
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

        {hasMore && (
          <div className="mt-8 text-center">
            <Link
              href={moreHref}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-6 py-2.5 text-sm font-medium text-primary-blue border border-gray-200 hover:border-primary-blue hover:bg-primary-blue/5 transition-colors duration-200"
            >
              {t('viewMore')}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
