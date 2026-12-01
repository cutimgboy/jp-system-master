import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, ArrowUpRight } from 'lucide-react';
import { EmptyState } from '../../components/ui/Card';
import { ProductLogo } from '../../components/ui/ProductLogo';
import { apiClient, extractData } from '../../lib/api';
import { productTitle } from '../../lib/market';
import type { Quote, Sentiment } from '../../lib/types';
import { useI18n } from '../../store/language';

export function SentimentCard({ items }: { items: Quote[] }) {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const [data, setData] = useState<Record<string, Sentiment>>({});
  const [loading, setLoading] = useState(true);

  const targets = useMemo(() => items.slice(0, 5), [items]);
  const codesKey = targets.map((item) => item.code).join(',');

  useEffect(() => {
    if (!codesKey) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const fetchBatch = async () => {
      const results = await Promise.allSettled(
        targets.map((item) => apiClient.get(`/api/quote/sentiment/${item.code}`, { timeout: 40000 })),
      );
      const next: Record<string, Sentiment> = {};
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          const sentiment = extractData<Sentiment>(result.value);
          if (sentiment) next[targets[index].code] = sentiment;
        }
      });
      return next;
    };
    (async () => {
      // 首次查询后端需预热，失败时短暂重试一次，避免直接落到空态
      let next = await fetchBatch();
      if (cancelled) return;
      if (Object.keys(next).length < targets.length) {
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        if (cancelled) return;
        const retry = await fetchBatch();
        if (Object.keys(retry).length > Object.keys(next).length) next = retry;
      }
      setData(next);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codesKey]);

  return (
    <div className="card flex h-full flex-col p-5">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[15px] font-semibold">{t('市场情绪')}</h2>
          <span
            className="group relative flex h-4 w-4 cursor-help items-center justify-center rounded-full text-[9px]"
            style={{ background: 'var(--bg-panel-2)', color: 'var(--text-tertiary)' }}
            title={t('按最近成交方向统计的多空占比，样本不足时展示暂无数据')}
          >
            i
          </span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/markets')}
          className="flex items-center gap-1 text-[12px] transition-opacity hover:opacity-80"
          style={{ color: 'var(--text-tertiary)' }}
        >
          {t('更多品种')} <ArrowUpRight size={13} />
        </button>
      </header>

      {targets.length === 0 ? (
        <EmptyState title={t('暂无可分析品种')} hint={t('行情加载后自动更新情绪')} />
      ) : (
        <div className="mt-2 flex-1 space-y-0.5 overflow-y-auto">
          {targets.map((quote) => {
            const sentiment = data[quote.code];
            const hasData = Boolean(sentiment?.hasData);
            // 接口 buyRatio 为百分比数值（52.9 = 52.9%），兼容 0~1 小数口径
            const rawRatio = Number(sentiment?.buyRatio ?? 0);
            const buyRatio = rawRatio > 1 ? rawRatio : rawRatio * 100;
            const buy = hasData ? Math.round(Math.min(100, Math.max(0, buyRatio))) : 50;
            const sell = 100 - buy;
            return (
              <button
                key={quote.code}
                type="button"
                onClick={() => navigate(`/trade?symbol=${quote.code}`)}
                className="flex w-full items-center gap-3 rounded-xl px-1.5 py-2 text-start transition-colors hover:bg-[var(--bg-hover)]"
              >
                <span className="flex w-[140px] shrink-0 items-center gap-2">
                  <span className="h-5 w-5 shrink-0 overflow-hidden rounded-md">
                    <ProductLogo code={quote.code} name={productTitle(quote, language)} letterClassName="text-[8px]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-medium">{productTitle(quote, language)}</span>
                    <span className="block text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                      {quote.code}
                    </span>
                  </span>
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex h-2 overflow-hidden rounded-full" style={{ background: 'var(--bg-panel-2)' }}>
                    <span
                      className="h-full transition-[width] duration-500"
                      style={{ width: `${buy}%`, background: hasData ? 'var(--up)' : 'var(--border-strong)' }}
                    />
                    <span
                      className="h-full transition-[width] duration-500"
                      style={{ width: `${sell}%`, background: hasData ? 'var(--down)' : 'transparent' }}
                    />
                  </span>
                  <span className="mt-1 flex items-center justify-between text-[10px]">
                    <span style={{ color: hasData ? 'var(--up)' : 'var(--text-tertiary)' }}>
                      {t('多')} {hasData ? `${buy}%` : '--'}
                    </span>
                    {!hasData && !loading ? (
                      <span style={{ color: 'var(--text-tertiary)' }}>{t('暂无成交样本')}</span>
                    ) : null}
                    <span style={{ color: hasData ? 'var(--down)' : 'var(--text-tertiary)' }}>
                      {t('空')} {hasData ? `${sell}%` : '--'}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}

          {loading ? (
            <div className="flex items-center gap-1.5 px-1 pt-1 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
              <Activity size={11} className="animate-pulse" />
              {t('正在统计最新成交方向…')}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
