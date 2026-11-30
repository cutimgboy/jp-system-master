'use client';

import { useState, useMemo, useEffect } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import SectionHeader from '@/components/SectionHeader';
import SearchInput from '@/components/SearchInput';
import { useMarketTableRows, type MarketTableRow } from '@/hooks/useMarketData';

// 本地兜底数据：后台行情接口不可用时展示。
const fallbackMarkets: MarketTableRow[] = [
  { name: 'Gold', sell: 2345.67, buy: 2346.12, change: '+0.53%', positive: true },
  { name: 'BTC/USD', sell: 67234.5, buy: 67240.0, change: '-0.67%', positive: false },
  { name: 'EUR/USD', sell: 1.0876, buy: 1.0877, change: '+0.11%', positive: true },
  { name: 'US Tech 100', sell: 18456.7, buy: 18458.3, change: '-0.48%', positive: false },
  { name: 'Crude Oil', sell: 78.45, buy: 78.5, change: '+1.59%', positive: true },
  { name: 'S&P 500', sell: 5234.56, buy: 5235.12, change: '+0.45%', positive: true },
  { name: 'ETH/USD', sell: 3456.78, buy: 3458.9, change: '-0.99%', positive: false },
  { name: 'GBP/USD', sell: 1.2654, buy: 1.2655, change: '+0.18%', positive: true },
  { name: 'Silver', sell: 28.9, buy: 28.92, change: '-0.34%', positive: false },
  { name: 'NASDAQ', sell: 18456.7, buy: 18458.3, change: '+0.23%', positive: true },
  { name: 'USD/JPY', sell: 154.67, buy: 154.68, change: '-0.12%', positive: false },
  { name: 'Apple', sell: 189.45, buy: 189.5, change: '+0.89%', positive: true },
];

const ITEMS_PER_PAGE = 6;

type SortOption = 'default' | 'name' | 'change' | 'sell';

export default function MarketsTableSection() {
  const t = useTranslations('markets.allMarkets');
  const locale = useLocale();
  const rows = useMarketTableRows(locale, fallbackMarkets);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortOption>('default');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortOpen, setSortOpen] = useState(false);

  const filteredMarkets = useMemo(() => {
    let result = rows.filter((m) =>
      m.name.toLowerCase().includes(search.toLowerCase())
    );

    if (sort === 'name') {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    } else if (sort === 'change') {
      result = [...result].sort((a, b) => {
        const aVal = parseFloat(a.change);
        const bVal = parseFloat(b.change);
        return bVal - aVal;
      });
    } else if (sort === 'sell') {
      result = [...result].sort((a, b) => b.sell - a.sell);
    }

    return result;
  }, [rows, search, sort]);

  const totalPages = Math.max(1, Math.ceil(filteredMarkets.length / ITEMS_PER_PAGE));

  // 数据刷新（如后台行情轮询）导致页数减少时收敛当前页
  useEffect(() => {
    setCurrentPage((p) => Math.min(p, totalPages));
  }, [totalPages]);

  const pagedMarkets = filteredMarkets.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const sortLabels: Record<SortOption, string> = {
    default: 'Default',
    name: 'Name',
    change: 'Change',
    sell: 'Price',
  };

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1, 2, 3);
      if (currentPage > 4) pages.push('...');
      const start = Math.max(4, currentPage - 1);
      const end = Math.min(totalPages - 2, currentPage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (currentPage < totalPages - 3) pages.push('...');
      pages.push(totalPages - 1, totalPages);
    }
    return pages;
  };

  return (
    <section className="bg-gray-50 py-16 px-4">
      <div className="max-w-7xl mx-auto">
        <SectionHeader title={t('title')} align="center" />

        <div className="flex flex-col sm:flex-row gap-4 mt-6">
          <div className="flex-1">
            <SearchInput
              placeholder={t('search')}
              value={search}
              onChange={setSearch}
            />
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setSortOpen(!sortOpen)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-gray-300 bg-white text-sm text-primary-dark hover:border-primary-blue transition-colors"
            >
              {sortLabels[sort]}
              <ChevronDown className="w-4 h-4" />
            </button>
            {sortOpen && (
              <div className="absolute right-0 top-full mt-1 bg-white rounded-card shadow-hover z-10 py-1 min-w-[140px]">
                {(Object.keys(sortLabels) as SortOption[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      setSort(option);
                      setSortOpen(false);
                    }}
                    className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 transition-colors ${
                      sort === option
                        ? 'text-primary-blue font-medium'
                        : 'text-primary-dark'
                    }`}
                  >
                    {sortLabels[option]}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 bg-white rounded-card shadow-card overflow-hidden">
          <div className="grid grid-cols-4 gap-4 px-6 py-3 bg-gray-50 text-xs font-semibold text-text-secondary uppercase tracking-wider">
            <div>Name</div>
            <div className="text-right">{t('sell')}</div>
            <div className="text-right">{t('buy')}</div>
            <div className="text-right">{t('change')}</div>
          </div>

          {pagedMarkets.length === 0 ? (
            <div className="px-6 py-12 text-center text-text-secondary">
              No markets found
            </div>
          ) : (
            pagedMarkets.map((market) => (
              <div
                key={market.name}
                className="grid grid-cols-4 gap-4 px-6 py-4 border-t border-gray-100 hover:bg-gray-50 transition-colors items-center"
              >
                <div className="font-medium text-primary-dark">{market.name}</div>
                <div className="text-right text-sm text-text-primary">
                  {market.sell.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </div>
                <div className="text-right text-sm text-text-primary">
                  {market.buy.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <span
                    className={`text-sm font-medium ${
                      market.positive ? 'text-green' : 'text-red'
                    }`}
                  >
                    {market.change}
                  </span>
                  <div className="w-16 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        market.positive ? 'bg-green' : 'bg-red'
                      }`}
                      style={{
                        width: `${Math.min(
                          Math.abs(parseFloat(market.change)) * 50,
                          100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-center gap-1 mt-6">
          <button
            type="button"
            disabled={currentPage === 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-sm text-primary-dark hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {getPageNumbers().map((page, idx) =>
            typeof page === 'string' ? (
              <span key={`ellipsis-${idx}`} className="px-1 text-text-secondary">
                ...
              </span>
            ) : (
              <button
                key={page}
                type="button"
                onClick={() => setCurrentPage(page)}
                className={`inline-flex items-center justify-center w-9 h-9 rounded-lg text-sm transition-colors ${
                  currentPage === page
                    ? 'bg-primary-blue text-white font-medium'
                    : 'text-primary-dark hover:bg-gray-100'
                }`}
              >
                {page}
              </button>
            )
          )}

          <button
            type="button"
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-sm text-primary-dark hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
