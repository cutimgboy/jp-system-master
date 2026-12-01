import { EmptyState, Skeleton, Tag } from '../../components/ui/Card';
import { ProductLogo } from '../../components/ui/ProductLogo';
import { formatDateTime } from '../../lib/format';
import { calcFloatingPnl } from '../../lib/market';
import { formatCountdown, type ProductDetail, type TradingConfig } from '../../lib/trade';
import { pickLocalizedMap } from '../../i18n/localize';
import { productDisplayDescription, productDisplayName, marketDisplayName, countryDisplayName } from '../../i18n/localize';
import { useI18n } from '../../store/language';
import type { ClosedOrder, ConditionalOrder, OpenOrder, Quote } from '../../lib/types';

export type BottomTab = 'positions' | 'history' | 'info';

const TYPE_LABEL: Record<string, string> = {
  forex: '外汇',
  index: '指数',
  commodity: '商品',
  crypto: '加密货币',
  stock: '股票',
};

const text = (value: unknown): string =>
  value === null || value === undefined || value === '' ? '--' : String(value);

/** 纯数字字符串按千分位 + 最多两位小数展示；含单位文案（如「万枚」）保持原样 */
const formatInfoNumber = (value: unknown): string => {
  const raw = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) return raw;
  return Number(raw).toLocaleString('en-US', { maximumFractionDigits: 2 });
};

interface PositionsPanelProps {
  tab: BottomTab;
  onTabChange: (tab: BottomTab) => void;
  openOrders: OpenOrder[];
  closedOrders: ClosedOrder[];
  /** 待触发条件单（限价/定时）：置顶分组展示，可撤单 */
  pendingOrders?: ConditionalOrder[];
  onCancelConditional?: (id: number) => void;
  loading: boolean;
  byCode: Map<string, Quote>;
  now: number;
  onOrderClick: (order: OpenOrder | ClosedOrder) => void;
  info: ProductDetail | null;
  infoLoading: boolean;
  config: TradingConfig | null;
  gate: { open: boolean; message: string };
  format: (usd: number) => string;
}

const ROW = 'grid items-center gap-2 grid-cols-[minmax(120px,1.5fr)_50px_82px_84px_84px_92px_74px_58px]';
/** 持仓中：待触发条件单与已触发持仓共用同一张表，末列为撤单操作位 */
const POSITION_ROW =
  'grid items-center gap-1.5 grid-cols-[minmax(100px,1.4fr)_40px_64px_80px_70px_72px_92px_70px_44px]';

/** 距触发/距过期时长：时:分；不足 1 分钟展示到秒（如 00:00:03），避免最后一分钟看不出变化 */
function formatTriggerDistance(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, targetMs - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (diff < 60_000) return `${pad(hours)}:${pad(minutes)}:${pad(totalSeconds % 60)}`;
  return `${pad(hours)}:${pad(minutes)}`;
}

export function PositionsPanel({
  tab,
  onTabChange,
  openOrders,
  closedOrders,
  pendingOrders = [],
  onCancelConditional,
  loading,
  byCode,
  now,
  onOrderClick,
  info,
  infoLoading,
  config,
  gate,
  format,
}: PositionsPanelProps) {
  const { t, language } = useI18n();

  const pad = (n: number) => String(n).padStart(2, '0');
  const typeLabelOf = (kind?: string) =>
    kind === 'limit' ? t('限价') : kind === 'time' ? t('时间') : t('市价');
  /** 触发条件：限价 ≥/≤ 价格；时间 HH:mm；市价 — */
  const triggerLabelOf = (order: {
    orderType?: string;
    tradeType: 'bull' | 'bear';
    triggerPrice?: number | null;
    triggerTime?: string | null;
  }): string => {
    if (order.orderType === 'limit') {
      const price = Number(order.triggerPrice ?? 0);
      return `${order.tradeType === 'bull' ? '≥' : '≤'} ${price.toFixed(4)}`;
    }
    if (order.orderType === 'time') {
      const date = order.triggerTime ? new Date(order.triggerTime) : null;
      if (!date || Number.isNaN(date.getTime())) return '--';
      return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    return '—';
  };
  /** 条件单状态文案（历史订单中的已撤单/已过期/触发失败） */
  const conditionalStatusOf = (status?: string): { label: string; tone: 'default' | 'up' | 'down' } | null => {
    if (status === 'cancelled') return { label: t('已撤单'), tone: 'default' };
    if (status === 'expired') return { label: t('已过期'), tone: 'default' };
    if (status === 'failed') return { label: t('触发失败'), tone: 'down' };
    return null;
  };
  const tabs: Array<{ key: BottomTab; label: string; count?: number }> = [
    { key: 'positions', label: t('持仓中'), count: openOrders.length + pendingOrders.length },
    { key: 'history', label: t('历史订单'), count: closedOrders.length },
    { key: 'info', label: t('品种信息') },
  ];

  // 仅展示后台品种数据中真实存在的字段；加密货币展示币种信息，股票展示股票信息
  const rawType = String(info?.type ?? '').toLowerCase();
  const isCrypto = rawType.includes('crypto') || rawType.includes('加密');
  const isStock = rawType.includes('stock') || rawType.includes('股');
  const typeLabel = isCrypto ? t('加密货币') : isStock ? t('股票') : t(TYPE_LABEL[rawType] ?? info?.type ?? '其他');

  const baseRows: Array<{ label: string; value: string }> = [];
  const extraRows: Array<{ label: string; value: string }> = [];
  if (info) {
    const name = info.nameCn || info.nameEn || info.nameVn;
    if (name) baseRows.push({ label: t('品种名称'), value: productDisplayName(info, language) });
    baseRows.push({ label: t('品种代码'), value: text(info.code) });
    baseRows.push({ label: t('品种类型'), value: typeLabel });
    if (info.currencyType) baseRows.push({ label: t('报价币种'), value: info.currencyType });

    if (isCrypto) {
      if (info.tradeCode) extraRows.push({ label: t('交易代码'), value: info.tradeCode });
      if (info.marketCapRank != null) extraRows.push({ label: t('市值排名'), value: `NO.${info.marketCapRank}` });
      if (info.marketCap) extraRows.push({ label: t('市值'), value: formatInfoNumber(info.marketCap) });
      if (info.fullyDilutedMarketCap)
        extraRows.push({ label: t('完全稀释市值'), value: formatInfoNumber(info.fullyDilutedMarketCap) });
      if (info.circulatingSupply) extraRows.push({ label: t('流通数量'), value: String(info.circulatingSupply) });
      if (info.maxSupply) extraRows.push({ label: t('最大供给量'), value: String(info.maxSupply) });
      if (info.totalSupply) extraRows.push({ label: t('总量'), value: String(info.totalSupply) });
      if (info.issueDate) extraRows.push({ label: t('发行日期'), value: info.issueDate });
      if (info.allTimeHigh) extraRows.push({ label: t('历史最高价'), value: formatInfoNumber(info.allTimeHigh) });
      if (info.allTimeLow) extraRows.push({ label: t('历史最低价'), value: formatInfoNumber(info.allTimeLow) });
    }
    if (isStock) {
      if (info.companyName) extraRows.push({ label: t('公司名称'), value: info.companyName });
      if (info.listingDate) extraRows.push({ label: t('上市日期'), value: info.listingDate });
      if (info.issuePrice) extraRows.push({ label: t('发行价格'), value: formatInfoNumber(info.issuePrice) });
      if (info.isinCode) extraRows.push({ label: t('ISIN代码'), value: info.isinCode });
      if (info.foundedYear) extraRows.push({ label: t('成立日期'), value: String(info.foundedYear) });
      if (info.ceo) extraRows.push({ label: t('CEO'), value: info.ceo });
      const marketName = marketDisplayName(info, language);
      if (marketName) extraRows.push({ label: t('所属市场'), value: marketName });
      if (info.employees) extraRows.push({ label: t('员工数量'), value: formatInfoNumber(info.employees) });
      const countryName = countryDisplayName(info, language);
      if (countryName) extraRows.push({ label: t('国家'), value: countryName });
      if (info.website) extraRows.push({ label: t('网址'), value: info.website });
    }
  }
  const hoursText = config?.tradingHoursText || info?.tradingHours || '';

  return (
    <div className="card flex h-full min-h-0 flex-col p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onTabChange(item.key)}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors"
              style={{
                background: tab === item.key ? 'var(--bg-panel-2)' : 'transparent',
                color: tab === item.key ? 'var(--text-primary)' : 'var(--text-tertiary)',
              }}
            >
              {item.label}
              {typeof item.count === 'number' ? (
                <span className="tabular text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                  {item.count}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto pe-0.5">
        {tab === 'positions' ? (
          loading && openOrders.length === 0 && pendingOrders.length === 0 ? (
            <Skeleton className="h-16 w-full" />
          ) : openOrders.length === 0 && pendingOrders.length === 0 ? (
            <EmptyState title={t('暂无持仓')} hint={t('下单后持仓会实时显示在这里')} />
          ) : (
            <>
              <div className={POSITION_ROW} style={{ color: 'var(--text-tertiary)' }}>
                {['品种', '方向', '金额', '开仓/触发价', '现价', '浮动盈亏', '到期/倒计时', '有效期至', '操作'].map(
                  (label, index) => (
                    <span key={label} className={`text-[10px] ${index > 1 ? 'text-end' : ''}`}>
                      {t(label)}
                    </span>
                  ),
                )}
              </div>
              {/* 待触发条件单：与已触发持仓同表展示，仅状态与倒计时口径不同 */}
              {pendingOrders.map((order) => {
                const quote = byCode.get(order.stockCode);
                const price = quote ? Number(quote.price) : null;
                const isTime = order.orderType === 'time';
                const triggerMs = order.triggerTime ? new Date(order.triggerTime).getTime() : NaN;
                const expireMs = order.expireAt ? new Date(order.expireAt).getTime() : NaN;
                const countdownText = isTime
                  ? Number.isFinite(triggerMs)
                    ? `${t('距触发')} ${formatTriggerDistance(triggerMs, now)}`
                    : '--'
                  : Number.isFinite(expireMs)
                    ? `${t('距过期')} ${formatTriggerDistance(expireMs, now)}`
                    : '--';
                const triggerText = isTime
                  ? Number.isFinite(triggerMs)
                    ? `${pad(new Date(triggerMs).getHours())}:${pad(new Date(triggerMs).getMinutes())}`
                    : '--'
                  : `${order.tradeType === 'bull' ? '≥' : '≤'} ${Number(order.triggerPrice ?? 0).toFixed(4)}`;
                return (
                  <div
                    key={`pending-${order.id}`}
                    className={`${POSITION_ROW} border-t py-1.5 text-[11px]`}
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="h-5 w-5 shrink-0 overflow-hidden rounded" style={{ background: 'var(--bg-panel-2)' }}>
                        <ProductLogo code={order.stockCode} name={order.stockName ?? order.stockCode} letterClassName="text-[8px]" />
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{order.stockCode}</span>
                        <span className="truncate text-[9px]" style={{ color: 'var(--brand-to)' }}>
                          {typeLabelOf(order.orderType)} · {t('待触发')}
                        </span>
                      </span>
                    </span>
                    <span>
                      <Tag tone={order.tradeType === 'bull' ? 'up' : 'down'}>
                        {order.tradeType === 'bull' ? t('看涨') : t('看跌')}
                      </Tag>
                    </span>
                    <span className="tabular text-end">{format(order.investmentAmount)}</span>
                    <span className="tabular text-end" style={{ color: 'var(--brand-to)' }}>
                      {triggerText}
                    </span>
                    <span className="tabular text-end" style={{ color: 'var(--text-primary)' }}>
                      {price === null ? '--' : price.toFixed(4)}
                    </span>
                    <span className="tabular text-end" style={{ color: 'var(--text-tertiary)' }}>
                      --
                    </span>
                    <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                      {countdownText}
                    </span>
                    <span className="tabular text-end" style={{ color: 'var(--text-tertiary)' }}>
                      {order.expireAt ? formatDateTime(order.expireAt) : '--'}
                    </span>
                    <span className="text-end">
                      {onCancelConditional ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            onCancelConditional(order.id);
                          }}
                          className="rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-colors"
                          style={{ borderColor: 'var(--down)', color: 'var(--down)' }}
                        >
                          {t('撤单')}
                        </button>
                      ) : null}
                    </span>
                  </div>
                );
              })}
              {openOrders.map((order) => {
                const quote = byCode.get(order.stockCode);
                const price = quote ? Number(quote.price) : null;
                const pnl = price !== null ? calcFloatingPnl(order, price) : null;
                return (
                  <div
                    key={order.id}
                    onClick={() => onOrderClick(order)}
                    className={`${POSITION_ROW} cursor-pointer border-t py-1.5 text-[11px] transition-colors hover:bg-[var(--bg-panel-2)]`}
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="h-5 w-5 shrink-0 overflow-hidden rounded" style={{ background: 'var(--bg-panel-2)' }}>
                        <ProductLogo code={order.stockCode} name={order.stockName ?? order.stockCode} letterClassName="text-[8px]" />
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{order.stockCode}</span>
                        <span className="truncate text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
                          {typeLabelOf(order.orderType)} · {t('交易中')}
                        </span>
                      </span>
                    </span>
                    <span>
                      <Tag tone={order.tradeType === 'bull' ? 'up' : 'down'}>{order.tradeType === 'bull' ? t('看涨') : t('看跌')}</Tag>
                    </span>
                    <span className="tabular text-end">{format(order.investmentAmount)}</span>
                    <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                      {Number(order.openPrice).toFixed(4)}
                    </span>
                    <span className="tabular text-end" style={{ color: 'var(--text-primary)' }}>
                      {price === null ? '--' : price.toFixed(4)}
                    </span>
                    <span
                      className="tabular text-end font-medium"
                      style={{ color: pnl === null ? 'var(--text-tertiary)' : pnl >= 0 ? 'var(--up)' : 'var(--down)' }}
                    >
                      {pnl === null ? '--' : `${pnl >= 0 ? '+' : ''}${format(pnl)}`}
                    </span>
                    <span className="tabular text-end" style={{ color: 'var(--text-tertiary)' }}>
                      {formatCountdown(order.expectedCloseTime, now)}
                    </span>
                    <span className="text-end" style={{ color: 'var(--text-tertiary)' }}>
                      —
                    </span>
                    <span className="text-end" style={{ color: 'var(--text-tertiary)' }}>
                      —
                    </span>
                  </div>
                );
              })}
            </>
          )
        ) : null}

        {tab === 'history' ? (
          loading && closedOrders.length === 0 ? (
            <Skeleton className="h-16 w-full" />
          ) : closedOrders.length === 0 ? (
            <EmptyState title={t('暂无历史订单')} hint={t('已结算订单会归档在这里')} />
          ) : (
            <>
              <div className={ROW} style={{ color: 'var(--text-tertiary)' }}>
                {['品种', '方向', '金额', '开仓价', '平仓价', '盈亏', '结算', '结果'].map((label, index) => (
                  <span key={label} className={`text-[10px] ${index > 1 ? 'text-end' : ''}`}>
                    {t(label)}
                  </span>
                ))}
              </div>
              {closedOrders.map((order) => {
                const condStatus = conditionalStatusOf(order.status);
                const showPnl = !condStatus;
                return (
                <div
                  key={order.id}
                  onClick={() => onOrderClick(order)}
                  className={`${ROW} cursor-pointer border-t py-1.5 text-[11px] transition-colors hover:bg-[var(--bg-panel-2)]`}
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="h-5 w-5 shrink-0 overflow-hidden rounded" style={{ background: 'var(--bg-panel-2)' }}>
                      <ProductLogo code={order.stockCode} name={order.stockName ?? order.stockCode} letterClassName="text-[8px]" />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{order.stockCode}</span>
                      <span className="truncate text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
                        {typeLabelOf(order.orderType)} · {triggerLabelOf(order)}
                      </span>
                    </span>
                  </span>
                  <span>
                    <Tag tone={order.tradeType === 'bull' ? 'up' : 'down'}>{order.tradeType === 'bull' ? t('看涨') : t('看跌')}</Tag>
                  </span>
                  <span className="tabular text-end">{format(order.investmentAmount)}</span>
                  <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                    {order.openPrice ? Number(order.openPrice).toFixed(4) : '--'}
                  </span>
                  <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                    {order.closePrice ? Number(order.closePrice).toFixed(4) : '--'}
                  </span>
                  <span
                    className="tabular text-end font-medium"
                    style={{
                      color: !showPnl
                        ? 'var(--text-tertiary)'
                        : Number(order.profitLoss) >= 0
                          ? 'var(--up)'
                          : 'var(--down)',
                    }}
                  >
                    {!showPnl ? '--' : `${Number(order.profitLoss) >= 0 ? '+' : ''}${format(order.profitLoss)}`}
                  </span>
                  <span className="tabular text-end" style={{ color: 'var(--text-tertiary)' }}>
                    {formatDateTime(order.closeTime)}
                  </span>
                  <span className="text-end">
                    {condStatus ? (
                      <Tag tone={condStatus.tone}>{condStatus.label}</Tag>
                    ) : (
                      <Tag tone={order.result === 'win' ? 'up' : order.result === 'loss' ? 'down' : 'default'}>
                        {order.result === 'win' ? t('盈利') : order.result === 'loss' ? t('亏损') : t('持平')}
                      </Tag>
                    )}
                  </span>
                </div>
                );
              })}
            </>
          )
        ) : null}

        {tab === 'info' ? (
          infoLoading && !info ? (
            <Skeleton className="h-20 w-full" />
          ) : !info ? (
            <EmptyState title={t('暂无品种信息')} hint={t('请稍后重试')} />
          ) : (
            <div className="space-y-3 pe-1">
              {/* 基础信息：仅使用后台品种数据中真实存在的字段 */}
              <div className="overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border-subtle)' }}>
                <div
                  className="flex items-center justify-between gap-2 px-3 py-2"
                  style={{ background: 'var(--bg-panel-2)' }}
                >
                  <span className="text-[11.5px] font-semibold">{t('基础信息')}</span>
                  <span
                    className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                    style={{
                      background: gate.open ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)',
                      color: gate.open ? 'var(--up)' : 'var(--down)',
                    }}
                    title={t(gate.message)}
                  >
                    {gate.open ? t('交易中') : t('休市')}
                  </span>
                </div>
                <div
                  className="grid grid-cols-2 gap-px sm:grid-cols-3"
                  style={{ background: 'var(--border-subtle)' }}
                >
                  {baseRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex min-w-0 flex-col gap-0.5 px-3 py-2"
                      style={{ background: 'var(--bg-panel)' }}
                    >
                      <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                        {row.label}
                      </span>
                      <span className="truncate text-[11.5px] font-medium" title={row.value}>
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 加密货币 / 股票的类型化信息 */}
              {extraRows.length > 0 ? (
                <div className="overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="px-3 py-2" style={{ background: 'var(--bg-panel-2)' }}>
                    <span className="text-[11.5px] font-semibold">{isCrypto ? t('币种信息') : t('公司信息')}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-px sm:grid-cols-2" style={{ background: 'var(--border-subtle)' }}>
                    {extraRows.map((row) => (
                      <div
                        key={row.label}
                        className="flex min-w-0 items-center justify-between gap-3 px-3 py-2"
                        style={{ background: 'var(--bg-panel)' }}
                      >
                        <span className="shrink-0 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                          {row.label}
                        </span>
                        <span className="truncate text-[11px] font-medium" title={row.value}>
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {hoursText ? (
                <div className="rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                  <p className="text-[11.5px] font-semibold">{t('交易时段')}</p>
                  <p className="mt-1 whitespace-pre-line text-[10.5px] leading-4" style={{ color: 'var(--text-secondary)' }}>
                    {hoursText}
                  </p>
                </div>
              ) : null}

              {(info.descriptionCn || info.descriptionTw || info.descriptionEn || info.descriptionVn) ? (
                <div>
                  <p className="text-[11.5px] font-semibold">{t('品种简介')}</p>
                  <p className="mt-1 text-[10.5px] leading-[1.7]" style={{ color: 'var(--text-secondary)' }}>
                    {productDisplayDescription(info, language)}
                  </p>
                </div>
              ) : null}

              {Array.isArray(info.faqs) && info.faqs.length > 0 ? (
                <div>
                  <p className="text-[11.5px] font-semibold">{t('常见问题')}</p>
                  <div className="mt-1.5 space-y-1.5">
                    {info.faqs.slice(0, 3).map((faq, index) => {
                      const question = pickLocalizedMap(faq.q, language);
                      const answer = pickLocalizedMap(faq.a, language);
                      if (!question) return null;
                      return (
                        <div
                          key={faq.id ?? index}
                          className="rounded-lg border-s-2 px-3 py-2"
                          style={{ background: 'var(--bg-panel-2)', borderColor: 'var(--brand-to)' }}
                        >
                          <p className="text-[11px] font-medium">{question}</p>
                          {answer ? (
                            <p className="mt-0.5 text-[10.5px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
                              {answer}
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
