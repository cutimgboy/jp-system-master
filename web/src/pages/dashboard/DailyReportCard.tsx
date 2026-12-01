import { useMemo, useState } from 'react';
import { ChangeText } from '../../components/ui/Card';
import { ProductLogo } from '../../components/ui/ProductLogo';
import { formatPrice, todayKey } from '../../lib/format';
import { productTitle } from '../../lib/market';
import type { Quote } from '../../lib/types';
import { useI18n } from '../../store/language';

type MoversTab = 'up' | 'down';

/** 榜单展示数量 */
const TOP_COUNT = 10;

/**
 * 今日涨跌幅榜：涨幅从高到低 / 跌幅从高到低
 */
export function DailyReportCard({ quotes }: { quotes: Quote[] }) {
  const [tab, setTab] = useState<MoversTab>('up');
  const { t, language } = useI18n();

  const movers = useMemo(() => {
    const sorted = [...quotes].sort(
      (a, b) => Number(b.changePercent ?? 0) - Number(a.changePercent ?? 0),
    );
    const ranked = tab === 'up' ? sorted : sorted.reverse();
    return ranked.slice(0, TOP_COUNT);
  }, [quotes, tab]);

  return (
    <div className="card flex h-full flex-col p-5">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold">{t('今日涨跌幅')}</h2>
          <span className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
            {todayKey()}
          </span>
        </div>
        <div className="flex rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
          <button
            type="button"
            onClick={() => setTab('up')}
            className="rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors"
            style={{
              background: tab === 'up' ? 'color-mix(in srgb, var(--up) 14%, transparent)' : 'transparent',
              color: tab === 'up' ? 'var(--up)' : 'var(--text-tertiary)',
            }}
          >
            {t('今日涨幅')}
          </button>
          <button
            type="button"
            onClick={() => setTab('down')}
            className="rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors"
            style={{
              background: tab === 'down' ? 'color-mix(in srgb, var(--down) 14%, transparent)' : 'transparent',
              color: tab === 'down' ? 'var(--down)' : 'var(--text-tertiary)',
            }}
          >
            {t('今日跌幅')}
          </button>
        </div>
      </header>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto pe-1">
        {movers.length === 0 ? (
          <div className="flex h-full items-center justify-center text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            {t('行情加载中…')}
          </div>
        ) : (
          movers.map((quote, index) => (
            <div
              key={quote.code}
              className="flex items-center gap-2.5 rounded-lg px-2 py-[7px] transition-colors hover:bg-[var(--bg-panel-2)]"
            >
              <span
                className="tabular w-4 shrink-0 text-center text-[10.5px]"
                style={{ color: index < 3 ? 'var(--brand-to)' : 'var(--text-tertiary)' }}
              >
                {index + 1}
              </span>
              <span className="h-6 w-6 shrink-0 overflow-hidden rounded-md">
                <ProductLogo
                  code={quote.code}
                  name={productTitle(quote, language)}
                  letterClassName="text-[8px]"
                />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  {productTitle(quote, language)}
                </p>
                <p className="truncate text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                  {quote.code}
                </p>
              </div>
              <span className="tabular shrink-0 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                {formatPrice(quote.price)}
              </span>
              <ChangeText
                value={quote.changePercent}
                className="w-[64px] shrink-0 text-end text-[12px]"
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
