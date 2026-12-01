import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { apiClient, extractData, extractMessage } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { formatDuration } from '../../lib/trade';
import { isCancelConfirmEnabled } from '../../lib/trade-prefs';
import { translate } from '../../i18n';
import { productDisplayName } from '../../i18n/localize';
import { useQuotes } from '../../hooks/useQuotes';
import { useI18n } from '../../store/language';
import type { ClosedOrder, OpenOrder } from '../../lib/types';

interface OrderDetail {
  id: number;
  orderNo?: string | null;
  stockCode: string;
  stockName?: string | null;
  tradeType: 'bull' | 'bear';
  status: 'pending' | 'trigger_pending' | 'open' | 'closed' | 'cancelled' | 'expired' | 'failed';
  result: 'win' | 'loss' | 'draw' | 'pending';
  investmentAmount: number;
  profitRate: number;
  openPrice?: number | null;
  closePrice?: number | null;
  profitLoss?: number | null;
  openTime?: string | null;
  closeTime?: string | null;
  expectedCloseTime?: string | null;
  durationSeconds?: number;
  orderType?: 'market' | 'limit' | 'time';
  triggerPrice?: number | null;
  triggerTime?: string | null;
  triggeredAt?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  failReason?: string | null;
}

interface OrderDrawerProps {
  order: OpenOrder | ClosedOrder;
  format: (usd: number) => string;
  onClose: () => void;
  /** 平仓 / 确认结果后刷新列表与余额 */
  onChanged: () => void;
  /** 再来一单：切回该品种继续交易 */
  onRetrade: (code: string) => void;
}

const STATUS_STEPS: Array<{ key: string; label: string }> = [
  { key: 'pending', label: '已下单' },
  { key: 'open', label: '交易中' },
  { key: 'closed', label: '已结算' },
];

function statusText(order: OrderDetail, lang: string): string {
  if (order.status === 'closed')
    return order.result === 'win'
      ? translate(lang, '盈利')
      : order.result === 'loss'
        ? translate(lang, '亏损')
        : translate(lang, '持平');
  if (order.status === 'open') return translate(lang, '交易中');
  if (order.status === 'trigger_pending') return translate(lang, '待触发');
  if (order.status === 'expired') return translate(lang, '已过期');
  if (order.status === 'failed') return translate(lang, '触发失败');
  if (order.status === 'cancelled') return translate(lang, '已取消');
  return translate(lang, '待开仓');
}

export function OrderDrawer({ order, format, onClose, onChanged, onRetrade }: OrderDrawerProps) {
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'close' | 'acknowledge' | 'cancel' | null>(null);
  const [error, setError] = useState('');
  const { t, language } = useI18n();
  const { byCode } = useQuotes();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    apiClient
      .get(`/trade/order/${order.id}`)
      .then((response) => {
        if (!cancelled) setDetail(extractData<OrderDetail>(response));
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
        if (!cancelled) setError(t('订单详情加载失败'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [order.id]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const data = detail ?? (order as unknown as OrderDetail);
  const isConditionalPending = String(data.status) === 'trigger_pending';
  const isClosed = String(data.status) === 'closed' || 'closeTime' in order;
  const pnl = Number(data.profitLoss ?? 0);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  const handleAction = async (action: 'close' | 'acknowledge') => {
    setBusy(action);
    setError('');
    try {
      await apiClient.post(`/trade/order/${order.id}/${action}`);
      onChanged();
      if (action === 'close') onClose();
      else onClose();
    } catch (err) {
      const payload = (err as { response?: { data?: unknown } })?.response?.data;
      setError(extractMessage(payload, action === 'close' ? t('平仓失败，请稍后重试') : t('确认失败，请稍后重试')));
    } finally {
      setBusy(null);
    }
  };

  /** 撤销待触发条件单：按「撤单确认」偏好决定是否弹二次确认 */
  const handleCancelConditional = () => {
    if (isCancelConfirmEnabled()) {
      setCancelConfirmOpen(true);
      return;
    }
    void doCancelConditional();
  };

  const doCancelConditional = async () => {
    setBusy('cancel');
    setError('');
    try {
      await apiClient.post(`/trade/order/${order.id}/cancel`);
      setCancelConfirmOpen(false);
      onChanged();
      onClose();
    } catch (err) {
      const payload = (err as { response?: { data?: unknown; status?: number } })?.response?.data;
      const status = (err as { response?: { status?: number } })?.response?.status;
      setCancelConfirmOpen(false);
      setError(
        status === 409
          ? t('订单状态已变化，请刷新后重试')
          : extractMessage(payload, t('撤单失败，请稍后重试')),
      );
    } finally {
      setBusy(null);
    }
  };

  const productName = productDisplayName(
    byCode.get(data.stockCode) ?? { code: data.stockCode, nameCn: data.stockName },
    language,
  );

  const orderTypeText =
    data.orderType === 'limit' ? t('限价') : data.orderType === 'time' ? t('时间') : t('市价');
  const triggerText =
    data.orderType === 'limit'
      ? `${data.tradeType === 'bull' ? '≥' : '≤'} ${Number(data.triggerPrice ?? 0).toFixed(4)}`
      : data.orderType === 'time' && data.triggerTime
        ? formatDateTime(data.triggerTime)
        : '—';
  const cancelReasonText =
    data.cancelReason === 'expired'
      ? t('已过期')
      : data.cancelReason === 'admin' || data.cancelReason === 'risk'
        ? t('后台撤单')
        : data.cancelReason === 'user'
          ? t('撤单')
          : '—';

  const rows: Array<[string, string]> = [
    [t('订单号'), data.orderNo || '--'],
    [t('交易品种'), `${data.stockCode} · ${productName}`],
    [t('交易方向'), data.tradeType === 'bull' ? t('看涨') : t('看跌')],
    [t('订单类型'), orderTypeText],
    [t('触发条件'), triggerText],
    [t('触发时间'), data.triggeredAt ? formatDateTime(data.triggeredAt) : '—'],
    [t('投资金额'), format(Number(data.investmentAmount ?? 0))],
    [t('持仓周期'), data.durationSeconds ? formatDuration(Number(data.durationSeconds), language) : '--'],
    [t('盈利率'), `${Number(data.profitRate ?? 0)}%`],
    [t('开仓价'), data.openPrice != null ? Number(data.openPrice).toFixed(4) : '--'],
    [t('平仓价'), data.closePrice != null ? Number(data.closePrice).toFixed(4) : '--'],
    [t('开仓时间'), data.openTime ? formatDateTime(data.openTime) : '--'],
    [t('预计到期'), data.expectedCloseTime ? formatDateTime(data.expectedCloseTime) : '--'],
    [t('平仓时间'), data.closeTime ? formatDateTime(data.closeTime) : '--'],
  ];
  if (data.cancelledAt) {
    rows.push([t('撤单/过期时间'), formatDateTime(data.cancelledAt)]);
    rows.push([t('撤单原因'), cancelReasonText]);
  }
  if (data.failReason) {
    rows.push([t('失败原因'), data.failReason]);
  }

  const currentStep = data.status === 'closed' ? 2 : data.status === 'open' ? 1 : 0;

  return (
    <div className="fixed inset-0 z-[85] flex justify-end bg-black/50" onMouseDown={onClose}>
      <div
        className="animate-fade-in flex h-full w-[420px] max-w-[92vw] flex-col border-s"
        style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-5 py-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <h2 className="text-[15px] font-semibold">{t('订单详情')}</h2>
            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              {data.stockCode} · {data.tradeType === 'bull' ? t('看涨') : t('看跌')}
            </p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost flex h-8 w-8 items-center justify-center" aria-label={t('关闭')}>
            <X size={15} />
          </button>
        </div>

        {loading && !detail ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 size={18} className="animate-spin" style={{ color: 'var(--text-tertiary)' }} />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4">
            <div
              className="rounded-xl px-4 py-3"
              style={{ background: 'var(--bg-panel-2)' }}
            >
              <div className="flex items-center justify-between">
                <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>{t('结算结果')}</span>
                <span
                  className="text-[13px] font-semibold"
                  style={{ color: isClosed ? (data.result === 'win' ? 'var(--up)' : data.result === 'loss' ? 'var(--down)' : 'var(--text-primary)') : 'var(--brand-to)' }}
                >
                  {statusText(data, language)}
                </span>
              </div>
              <div className="mt-1 text-[22px] font-semibold tabular" style={{ color: !isClosed ? 'var(--text-tertiary)' : pnl >= 0 ? 'var(--up)' : 'var(--down)' }}>
                {isClosed ? `${pnl >= 0 ? '+' : ''}${format(pnl)}` : '--'}
              </div>
            </div>

            <div className="mt-4 space-y-2 text-[12px]">
              {rows.map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-4">
                  <span style={{ color: 'var(--text-tertiary)' }}>{label}</span>
                  <span className="tabular max-w-[62%] truncate text-end" title={value}>{value}</span>
                </div>
              ))}
            </div>

            <div className="mt-5">
              <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{t('状态流转')}</p>
              <div className="mt-2 flex items-center gap-1.5">
                {STATUS_STEPS.map((step, index) => (
                  <div key={step.key} className="flex flex-1 items-center gap-1.5">
                    <span
                      className="h-1.5 flex-1 rounded-full"
                      style={{ background: index <= currentStep ? 'var(--brand-to)' : 'var(--bg-panel-2)' }}
                    />
                    <span className="shrink-0 text-[10px]" style={{ color: index <= currentStep ? 'var(--text-secondary)' : 'var(--text-tertiary)' }}>
                      {t(step.label)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {error ? (
              <p className="mt-3 text-[11px]" style={{ color: 'var(--down)' }}>{error}</p>
            ) : null}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 border-t px-5 py-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <button type="button" className="btn-ghost h-9 text-[12px]" onClick={() => onRetrade(data.stockCode)}>
            {t('再来一单')}
          </button>
          {isConditionalPending ? (
            <button
              type="button"
              className="flex h-9 items-center justify-center gap-1 rounded-lg border text-[12px] font-medium transition-colors"
              style={{ borderColor: 'var(--down)', color: 'var(--down)' }}
              disabled={busy !== null}
              onClick={handleCancelConditional}
            >
              {busy === 'cancel' ? <Loader2 size={13} className="animate-spin" /> : null}
              {t('撤单')}
            </button>
          ) : !isClosed ? (
            <button
              type="button"
              className="btn-primary flex h-9 items-center justify-center gap-1 text-[12px]"
              disabled={busy !== null}
              onClick={() => void handleAction('close')}
            >
              {busy === 'close' ? <Loader2 size={13} className="animate-spin" /> : null}
              {t('立即平仓')}
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary flex h-9 items-center justify-center gap-1 text-[12px]"
              disabled={busy !== null}
              onClick={() => void handleAction('acknowledge')}
            >
              {busy === 'acknowledge' ? <Loader2 size={13} className="animate-spin" /> : null}
              {t('确认结果')}
            </button>
          )}
        </div>

        {cancelConfirmOpen ? (
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4"
            onMouseDown={() => busy === null && setCancelConfirmOpen(false)}
          >
            <div
              className="animate-fade-in w-full max-w-[320px] rounded-2xl border p-5"
              style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <h3 className="text-[14px] font-semibold">{t('撤单确认')}</h3>
              <p className="mt-1.5 text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('确认撤销该条件单吗？')}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="btn-ghost h-9 text-[12px]"
                  disabled={busy !== null}
                  onClick={() => setCancelConfirmOpen(false)}
                >
                  {t('取消')}
                </button>
                <button
                  type="button"
                  className="flex h-9 items-center justify-center rounded-lg border text-[12px] font-medium"
                  style={{ borderColor: 'var(--down)', color: 'var(--down)' }}
                  disabled={busy !== null}
                  onClick={() => void doCancelConditional()}
                >
                  {busy === 'cancel' ? <Loader2 size={13} className="animate-spin" /> : null}
                  {t('确认撤单')}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
