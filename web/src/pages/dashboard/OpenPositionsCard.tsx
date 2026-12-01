import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Timer } from 'lucide-react';
import { EmptyState, Skeleton, Tag } from '../../components/ui/Card';
import { ProductLogo } from '../../components/ui/ProductLogo';
import { formatCountdown, formatPrice } from '../../lib/format';
import { calcFloatingPnl, productTitle } from '../../lib/market';
import type { OpenOrder, Quote } from '../../lib/types';
import { useCurrency } from '../../store/currency';
import { useI18n } from '../../store/language';

export function OpenPositionsCard({
  orders,
  byCode,
  loading,
}: {
  orders: OpenOrder[];
  byCode: Map<string, Quote>;
  loading: boolean;
}) {
  const navigate = useNavigate();
  const { format } = useCurrency();
  const { t, language } = useI18n();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="card flex h-full flex-col p-5">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold">{t('持仓中')}</h2>
          <span className="rounded-md px-1.5 py-0.5 text-[10px]" style={{ background: 'var(--bg-panel-2)', color: 'var(--text-secondary)' }}>
            {orders.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/funds')}
          className="flex items-center gap-1 text-[12px] transition-opacity hover:opacity-80"
          style={{ color: 'var(--text-tertiary)' }}
        >
          {t('全部')} <ArrowUpRight size={13} />
        </button>
      </header>

      {loading && orders.length === 0 ? (
        <div className="mt-3 space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : orders.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2">
          <EmptyState title={t('暂无持仓')} hint={t('市场机会随时出现，别错过')} />
          <button type="button" onClick={() => navigate('/trade')} className="btn-primary h-7 px-3 text-[11px]">
            {t('去交易')}
          </button>
        </div>
      ) : (
        <div className="mt-2 flex-1 space-y-1 overflow-y-auto">
          {orders.slice(0, 4).map((order) => {
            const quote = byCode.get(order.stockCode);
            const price = Number(quote?.price ?? 0);
            const pnl = calcFloatingPnl(order, price);
            const remain = (new Date(order.expectedCloseTime).getTime() - now) / 1000;
            return (
              <button
                key={order.id}
                type="button"
                onClick={() => navigate('/funds')}
                className="flex w-full items-center gap-2 rounded-xl px-1.5 py-2 text-start transition-colors hover:bg-[var(--bg-hover)]"
              >
                <span className="h-5 w-5 shrink-0 overflow-hidden rounded-md">
                  <ProductLogo code={order.stockCode} name={productTitle(quote, language)} letterClassName="text-[8px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[12px] font-medium">{productTitle(quote, language) === '--' ? order.stockCode : productTitle(quote, language)}</span>
                    <Tag tone={order.tradeType === 'bull' ? 'up' : 'down'}>
                      {order.tradeType === 'bull' ? t('看涨') : t('看跌')}
                    </Tag>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                    <span className="tabular">{t('投入 {amount}', { amount: format(order.investmentAmount) })}</span>
                    <span className="tabular">{t('开 {price}', { price: formatPrice(order.openPrice) })}</span>
                  </span>
                </span>
                <span className="text-end">
                  <span className="tabular block text-[12px] font-medium">{formatPrice(price)}</span>
                  <span
                    className="tabular block text-[10.5px] font-medium"
                    style={{ color: pnl === null ? 'var(--text-tertiary)' : pnl >= 0 ? 'var(--up)' : 'var(--down)' }}
                  >
                    {pnl === null ? '--' : `${pnl >= 0 ? '+' : ''}${format(pnl)}`}
                  </span>
                </span>
                <span className="flex w-[54px] shrink-0 items-center justify-end gap-1 text-[10px]" style={{ color: remain < 60 ? 'var(--down)' : 'var(--text-tertiary)' }}>
                  <Timer size={10} />
                  {remain > 0 ? formatCountdown(remain) : t('结算中')}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
