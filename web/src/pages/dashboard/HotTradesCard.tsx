import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Flame } from 'lucide-react';
import { ChangeText, EmptyState, Skeleton } from '../../components/ui/Card';
import { ProductLogo } from '../../components/ui/ProductLogo';
import { formatPrice } from '../../lib/format';
import { productTitle, productTypeLabel } from '../../lib/market';
import type { Quote } from '../../lib/types';
import { useI18n } from '../../store/language';

export function HotTradesCard({ products, loading }: { products: Quote[]; loading: boolean }) {
  const navigate = useNavigate();
  const { t, language } = useI18n();

  return (
    <div className="card flex h-full flex-col p-5">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold">{t('热门交易')}</h2>
          <span
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px]"
            style={{ background: 'rgba(245,158,11,0.14)', color: '#f59e0b' }}
          >
            <Flame size={10} />
            {t('高热度')}
          </span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/markets')}
          className="flex items-center gap-1 text-[12px] transition-opacity hover:opacity-80"
          style={{ color: 'var(--text-tertiary)' }}
        >
          {t('全部行情')} <ArrowUpRight size={13} />
        </button>
      </header>

      {loading && products.length === 0 ? (
        <div className="mt-4 grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-[62px]" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <EmptyState title={t('暂无热门品种')} hint={t('行情恢复后将自动展示')} />
      ) : (
        <div className="mt-3 grid flex-1 grid-cols-1 content-start gap-2 sm:grid-cols-2">
          {products.slice(0, 8).map((quote) => {
            return (
              <button
                key={quote.code}
                type="button"
                onClick={() => navigate(`/trade?symbol=${quote.code}`)}
                className="group flex items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-all hover:border-[var(--border-strong)]"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
              >
                <span className="h-8 w-8 shrink-0 overflow-hidden rounded-lg">
                  <ProductLogo code={quote.code} name={productTitle(quote, language)} letterClassName="text-[11px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[12.5px] font-medium">{productTitle(quote, language)}</span>
                    <span className="shrink-0 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                      {quote.code}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                    {productTypeLabel(quote.type, language)}
                  </span>
                </span>
                <span className="text-end">
                  <span className="tabular block text-[12.5px] font-medium">{formatPrice(quote.price)}</span>
                  <ChangeText value={quote.changePercent} className="block text-[11px]" />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
