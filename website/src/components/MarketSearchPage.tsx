'use client';

import { basePath } from '@/lib/base-path';
import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Search, X, Trash2, Clock, Flame } from 'lucide-react';
import { useAllMarketInstruments } from '@/hooks/useMarketData';
import type { MarketInstrument } from '@/data/markets';

const HISTORY_KEY = 'jpmWebsiteSearchHistory';
const HISTORY_LIMIT = 8;

/** 与 MarketInstrumentCard 一致的价格展示规则 */
function formatPrice(price: number): string {
  let decimals = 2;
  if (price >= 1) decimals = 2;
  else if (price >= 0.01) decimals = 4;
  else decimals = 6;
  return price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** 品种圆形 logo：后台/本地图片优先，无图时用首字母兜底 */
function InstrumentLogo({ instrument }: { instrument: MarketInstrument }) {
  if (instrument.logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={instrument.logo}
        alt={instrument.name}
        className="w-10 h-10 rounded-full object-contain bg-gray-50 border border-gray-100 shrink-0"
      />
    );
  }
  return (
    <div className="w-10 h-10 rounded-full bg-primary-blue/10 flex items-center justify-center shrink-0">
      <span className="text-sm font-bold text-primary-blue">
        {instrument.name.slice(0, 1).toUpperCase()}
      </span>
    </div>
  );
}

/** 搜索结果 / 热门榜单共用的一行品种数据 */
function InstrumentRow({
  instrument,
  rank,
  onSelect,
}: {
  instrument: MarketInstrument;
  rank?: number;
  onSelect: (instrument: MarketInstrument) => void;
}) {
  const isUp = instrument.changePercent >= 0;
  return (
    <button
      type="button"
      onClick={() => onSelect(instrument)}
      className="w-full flex items-center gap-3 py-3.5 px-1 text-left border-b border-gray-100 last:border-none hover:bg-primary-blue/[0.03] transition-colors duration-150"
    >
      {rank !== undefined && (
        <span
          className={`w-6 shrink-0 text-center text-sm font-bold tabular-nums ${
            rank < 3 ? 'text-amber-500' : 'text-text-secondary'
          }`}
        >
          {String(rank + 1).padStart(2, '0')}
        </span>
      )}
      <InstrumentLogo instrument={instrument} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-primary-dark truncate">{instrument.name}</p>
        <p className="text-xs text-text-secondary truncate">{instrument.code}</p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-sm font-semibold text-primary-dark tabular-nums">
          {formatPrice(instrument.price)}
        </p>
        <span
          className={`inline-block mt-0.5 text-xs font-medium px-1.5 py-0.5 rounded tabular-nums ${
            isUp ? 'text-green bg-green/10' : 'text-red-500 bg-red-500/10'
          }`}
        >
          {isUp ? '+' : ''}
          {instrument.changePercent.toFixed(2)}%
        </span>
      </div>
    </button>
  );
}

/**
 * 搜索页主组件（对齐 APP 端搜索功能）：
 * - 空关键词：搜索历史（localStorage）+ 热门交易榜（后台「热门交易配置」接口，未配置时按涨跌幅兜底）
 * - 有关键词：按品种代码/多语言名称实时过滤，点击跳转品种详情
 */
export default function MarketSearchPage() {
  const t = useTranslations('search');
  const locale = useLocale();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [hotCodes, setHotCodes] = useState<string[] | null>(null);
  const [history, setHistory] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, HISTORY_LIMIT) : [];
    } catch {
      return [];
    }
  });

  const instruments = useAllMarketInstruments(locale);

  // 后台「热门交易配置」的品种与顺序（无配置/接口失败时回退按涨跌幅排序）
  useEffect(() => {
    let cancelled = false;
    fetch(`${basePath}/backend/products/hot-trades`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled) return;
        const data = json?.data;
        if (Array.isArray(data) && data.length > 0) {
          setHotCodes(data.map((item: { code: string }) => item.code));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const persistHistory = (next: string[]) => {
    setHistory(next);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // 受限浏览器环境下 localStorage 不可用时静默降级
    }
  };

  const handleSelect = (instrument: MarketInstrument) => {
    persistHistory(
      [instrument.code, ...history.filter((code) => code !== instrument.code)].slice(
        0,
        HISTORY_LIMIT,
      ),
    );
    router.push(`/${locale}/markets/${instrument.category}/${instrument.code}`);
  };

  const keyword = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!keyword) return [];
    return instruments.filter(
      (item) =>
        item.code.toLowerCase().includes(keyword) || item.name.toLowerCase().includes(keyword),
    );
  }, [keyword, instruments]);

  // 热门交易榜：优先使用后台配置的品种与顺序；未配置时按涨跌幅绝对值取前 8
  const hotProducts = useMemo(() => {
    if (hotCodes && hotCodes.length > 0) {
      const byCode = new Map(instruments.map((item) => [item.code, item]));
      const matched = hotCodes
        .map((code) => byCode.get(code))
        .filter((item): item is MarketInstrument => Boolean(item));
      if (matched.length > 0) return matched.slice(0, 8);
    }
    return [...instruments]
      .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
      .slice(0, 8);
  }, [instruments, hotCodes]);

  const historyInstruments = useMemo(() => {
    const byCode = new Map(instruments.map((item) => [item.code, item]));
    return history
      .map((code) => byCode.get(code))
      .filter((item): item is MarketInstrument => Boolean(item));
  }, [history, instruments]);

  return (
    <div className="bg-gray-50 min-h-[60vh]">
      {/* 搜索栏 */}
      <div className="bg-white border-b border-gray-100">
        <div className="max-w-3xl mx-auto px-4 py-6">
          <div className="flex items-center gap-3 h-12 rounded-full bg-gray-50 border border-gray-200 px-4 focus-within:border-primary-blue/50 transition-colors duration-200">
            <Search className="w-5 h-5 text-text-secondary shrink-0" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('placeholder')}
              className="flex-1 min-w-0 bg-transparent outline-none text-sm text-primary-dark placeholder:text-text-secondary"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="p-1 -m-1 text-text-secondary hover:text-primary-dark transition-colors"
                aria-label={t('clear')}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 py-8">
        {keyword ? (
          /* ====== 搜索结果 ====== */
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card px-4 py-1">
            {results.map((item) => (
              <InstrumentRow key={`${item.category}-${item.code}`} instrument={item} onSelect={handleSelect} />
            ))}
            {results.length === 0 && (
              <div className="py-14 text-center">
                <Search className="w-8 h-8 text-gray-300 mx-auto mb-3" />
                <p className="text-sm text-text-secondary">{t('noResults')}</p>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* ====== 搜索历史 ====== */}
            {historyInstruments.length > 0 && (
              <div className="mb-8">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="flex items-center gap-1.5 text-base font-semibold text-primary-dark">
                    <Clock className="w-4 h-4 text-text-secondary" />
                    {t('history')}
                  </h2>
                  <button
                    type="button"
                    onClick={() => persistHistory([])}
                    className="p-1.5 -m-1.5 text-text-secondary hover:text-primary-dark transition-colors"
                    aria-label={t('clear')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {historyInstruments.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => handleSelect(item)}
                      className="h-9 px-4 rounded-full bg-white border border-gray-200 text-sm text-primary-dark hover:border-primary-blue hover:text-primary-blue transition-colors duration-150"
                    >
                      {item.code}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ====== 热门交易榜 ====== */}
            <div>
              <h2 className="flex items-center gap-1.5 text-base font-semibold text-primary-dark mb-3">
                <Flame className="w-4 h-4 text-amber-500" />
                {t('hotTitle')}
              </h2>
              <div className="bg-white rounded-2xl border border-gray-100 shadow-card px-4 py-1">
                {hotProducts.map((item, i) => (
                  <InstrumentRow
                    key={`${item.category}-${item.code}`}
                    instrument={item}
                    rank={i}
                    onSelect={handleSelect}
                  />
                ))}
                {hotProducts.length === 0 && (
                  <div className="py-14 text-center">
                    <p className="text-sm text-text-secondary">{t('noQuotes')}</p>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
