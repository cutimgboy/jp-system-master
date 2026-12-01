import { Fragment, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  CandlestickChart,
  LayoutGrid,
  List,
  Search,
} from 'lucide-react';
import { Card, ChangeText, EmptyState, Skeleton } from '../components/ui/Card';
import { ChartTypeIcon } from '../components/ui/ChartTypeIcon';
import { ProductLogo } from '../components/ui/ProductLogo';
import { CandleChart } from './trade/CandleChart';
import { useQuotes } from '../hooks/useQuotes';
import { sentimentOf, useMarketSentiment } from '../hooks/useMarketSentiment';
import { useMiniKlines } from '../hooks/useMiniKlines';
import { apiClient, extractData } from '../lib/api';
import { formatPrice } from '../lib/format';
import { productDisplayName } from '../i18n/localize';
import { useI18n } from '../store/language';
import type { Quote } from '../lib/types';

type CategoryKey = 'all' | 'trading' | 'index' | 'stock' | 'commodity' | 'crypto' | 'forex';

interface CategoryTab {
  key: CategoryKey;
  label: string;
  /** 对应后台 product.type；全部 / 交易中为 undefined */
  match?: string;
}

const CATEGORY_TABS: CategoryTab[] = [
  { key: 'all', label: '全部' },
  { key: 'trading', label: '交易中' },
  { key: 'index', label: '指数', match: '指数' },
  { key: 'stock', label: '股票', match: '股票' },
  { key: 'commodity', label: '商品', match: '商品' },
  { key: 'crypto', label: '数字货币', match: 'Crypto' },
  { key: 'forex', label: '外汇', match: '外汇' },
];

type ViewMode = 'list' | 'card' | 'chart';

const VIEW_OPTIONS: Array<{ key: ViewMode; label: string; icon: typeof List }> = [
  { key: 'list', label: '列表', icon: List },
  { key: 'card', label: '卡片', icon: LayoutGrid },
  { key: 'chart', label: '图表', icon: CandlestickChart },
];

type ChartInterval = '1s' | '1m' | '5m' | '15m' | '1h' | '1d';

const CHART_INTERVALS: Array<{ key: ChartInterval; label: string }> = [
  { key: '1s', label: '分时' },
  { key: '1m', label: '1分' },
  { key: '5m', label: '5分' },
  { key: '15m', label: '15分' },
  { key: '1h', label: '1时' },
  { key: '1d', label: '1日' },
];

const PAGE_SIZE = 40;
/** K 线卡片网格每屏渲染数量，避免一次性发起过多 K 线请求 */
const CHART_PAGE_SIZE = 12;

/** 列表列：品种 + 6 个价格列 + 走势（可选）+ 情绪指数 */
type ColumnKey = 'product' | 'price' | 'change' | 'open' | 'prevClose' | 'high' | 'low' | 'series' | 'sentiment';

const COLUMN_KEYS: ColumnKey[] = ['product', 'price', 'change', 'open', 'prevClose', 'high', 'low', 'series', 'sentiment'];

/** 各列默认宽度（px），情绪指数给足宽度以看清多空对比 */
const DEFAULT_COLUMN_WIDTHS: Record<ColumnKey, number> = {
  product: 180,
  price: 78,
  change: 90,
  open: 78,
  prevClose: 78,
  high: 78,
  low: 78,
  series: 74,
  sentiment: 210,
};

/** 各列最小宽度（px）：手动拖拽时不得小于该值 */
const COLUMN_MIN: Record<ColumnKey, number> = {
  product: 140,
  price: 60,
  change: 70,
  open: 60,
  prevClose: 60,
  high: 60,
  low: 60,
  series: 54,
  sentiment: 150,
};

const COLUMN_WIDTHS_KEY = 'jpm_web_markets_col_widths';

/** 表头列宽拖拽手柄 */
function ColResizer({ onResize }: { onResize: (event: ReactPointerEvent<HTMLSpanElement>) => void }) {
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      onPointerDown={onResize}
      className="absolute -right-1 top-0 z-10 flex h-full w-2 cursor-col-resize touch-none select-none items-center justify-center"
    >
      <span className="h-3.5 w-[2px] rounded-full opacity-45 transition-opacity hover:opacity-100" style={{ background: 'var(--border-strong)' }} />
    </span>
  );
}

function Sparkline({
  data,
  tone,
  width = 72,
  height = 24,
  className = '',
}: {
  data: number[];
  tone: string;
  width?: number;
  height?: number;
  className?: string;
}) {
  const values = data.filter((value) => Number.isFinite(value));
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - 2 - ((value - min) / span) * (height - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
    >
      <polyline
        points={points}
        fill="none"
        stroke={tone}
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * 情绪指数：看涨/看跌占比条（绿=多、红=空），口径与交易页「市场情绪」一致。
 * 整行「多 xx% —— 空 xx%」占满容器宽度，条形随容器自适应。
 */
function SentimentBar({ ratio, dense = false }: { ratio: number | null; dense?: boolean }) {
  const { t } = useI18n();
  const hasData = ratio !== null;
  const buy = hasData ? Math.round(ratio) : 50;
  const sell = 100 - buy;
  return (
    <span className="flex w-full items-center gap-1.5">
      <span
        className="tabular whitespace-nowrap text-[10.5px] font-medium"
        style={{ color: hasData ? 'var(--up)' : 'var(--text-tertiary)' }}
      >
        {t('多')} {hasData ? `${buy}%` : '--'}
      </span>
      <span
        className={`flex ${dense ? 'h-1' : 'h-1.5'} min-w-0 flex-1 overflow-hidden rounded-full`}
        style={{ background: hasData ? 'var(--down)' : 'var(--border-strong)' }}
      >
        <span
          className="block h-full"
          style={{ width: `${buy}%`, background: hasData ? 'var(--up)' : 'transparent' }}
        />
      </span>
      <span
        className="tabular whitespace-nowrap text-[10.5px] font-medium"
        style={{ color: hasData ? 'var(--down)' : 'var(--text-tertiary)' }}
      >
        {t('空')} {hasData ? `${sell}%` : '--'}
      </span>
    </span>
  );
}

/** 根据价格量级估算小数位，供 K 线坐标轴展示 */
function priceDecimals(value: number | undefined): number {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || num <= 0) return 2;
  if (num >= 100) return 2;
  if (num >= 1) return 4;
  return 6;
}

/** 昨收（基准）价：最新价 - 涨跌额 */
function previousClose(quote: Quote): number | null {
  const price = Number(quote.price);
  const change = Number(quote.change);
  if (!Number.isFinite(price) || !Number.isFinite(change)) return null;
  return price - change;
}

/** 后台批量交易状态：tradingOpen 按 GMT+8 交易时段计算 */
interface TradingStatusItem {
  code: string;
  tradingOpen: boolean;
  closeReason?: string | null;
}

/** 交易日历条目：symbols 为 'all' 或品种代码数组 */
interface HolidayEntry {
  date: string;
  name?: string;
  symbols: 'all' | string[];
}

/** 北京时间（GMT+8）自然日，交易日历按该口径配置 */
function beijingDateKey(date = new Date()): string {
  const beijing = new Date(date.getTime() + (date.getTimezoneOffset() + 480) * 60000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${beijing.getFullYear()}-${pad(beijing.getMonth() + 1)}-${pad(beijing.getDate())}`;
}

export default function MarketsPage() {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const { quotes, status } = useQuotes();
  // 情绪指数 = 后端近 30 分钟成交方向的多空占比（与交易页市场情绪同口径）
  const { ratios: sentimentRatios } = useMarketSentiment();
  const [tabKey, setTabKey] = useState<CategoryKey>('all');
  const [search, setSearch] = useState('');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [expanded, setExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [tradableCodes, setTradableCodes] = useState<Set<string>>(new Set());
  const [tradingStatusLoaded, setTradingStatusLoaded] = useState(false);
  // 列表列宽：支持拖拽表头手动调整，持久化到本地
  const [colWidths, setColWidths] = useState<Record<ColumnKey, number>>(() => {
    try {
      const raw = localStorage.getItem(COLUMN_WIDTHS_KEY);
      const saved = raw ? (JSON.parse(raw) as Partial<Record<ColumnKey, number>>) : null;
      const merged = { ...DEFAULT_COLUMN_WIDTHS };
      if (saved) {
        COLUMN_KEYS.forEach((key) => {
          const value = Number(saved[key]);
          if (Number.isFinite(value) && value > 0) merged[key] = Math.max(COLUMN_MIN[key], Math.round(value));
        });
      }
      return merged;
    } catch {
      return DEFAULT_COLUMN_WIDTHS;
    }
  });
  const colDragRef = useRef<{ key: ColumnKey; startX: number; startWidth: number } | null>(null);

  // K 线卡片网格：全局周期与图表类型
  const [chartInterval, setChartInterval] = useState<ChartInterval>('15m');
  const [chartType, setChartType] = useState<'candle' | 'line' | 'area'>('candle');
  const [chartExpanded, setChartExpanded] = useState(false);

  const loading = status === 'connecting' && quotes.length === 0;

  // 当前时段可交易品种：交易时段（后台配置）+ 今日节假日休市共同判断
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [statusRes, holidayRes] = await Promise.allSettled([
        apiClient.get('/api/products/trading-status'),
        apiClient.get('/api/market/holidays'),
      ]);
      if (cancelled) return;

      const holidayCodes = new Set<string>();
      let allHoliday = false;
      if (holidayRes.status === 'fulfilled') {
        const list = extractData<HolidayEntry[]>(holidayRes.value);
        const today = beijingDateKey();
        (Array.isArray(list) ? list : []).forEach((holiday) => {
          if (holiday?.date !== today) return;
          if (holiday.symbols === 'all') {
            allHoliday = true;
          } else if (Array.isArray(holiday.symbols)) {
            holiday.symbols.forEach((code) => holidayCodes.add(String(code).toUpperCase()));
          }
        });
      }

      if (statusRes.status === 'fulfilled') {
        const list = extractData<TradingStatusItem[]>(statusRes.value);
        const open = (Array.isArray(list) ? list : [])
          .filter((item) => item.tradingOpen)
          .map((item) => String(item.code).toUpperCase());
        setTradableCodes(new Set(allHoliday ? [] : open.filter((code) => !holidayCodes.has(code))));
        setTradingStatusLoaded(true);
      }
    };
    void load();
    // 每分钟刷新，保证开盘/收盘与临时休市切换及时生效
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const tradableCount = useMemo(
    () => quotes.filter((quote) => tradableCodes.has(quote.code.toUpperCase())).length,
    [quotes, tradableCodes],
  );

  // 无数据时保留全部 Tab，避免首次加载只剩一个分类
  const visibleTabs = CATEGORY_TABS.filter(
    (tab) =>
      !tab.match || tab.key === 'trading' || quotes.length === 0 || quotes.some((quote) => quote.type === tab.match),
  );
  const activeTab = visibleTabs.some((tab) => tab.key === tabKey) ? tabKey : 'all';
  const activeMatch = CATEGORY_TABS.find((tab) => tab.key === activeTab)?.match;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = quotes.filter((quote) => {
      if (activeTab === 'trading') {
        // 交易状态尚未取到时不做过滤，避免误判为全部休市
        if (tradingStatusLoaded && !tradableCodes.has(quote.code.toUpperCase())) return false;
      } else if (activeMatch && quote.type !== activeMatch) {
        return false;
      }
      if (!query) return true;
      return [quote.code, quote.name, quote.nameCn, quote.nameVn]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
    const direction = sortDir === 'asc' ? 1 : -1;
    return list.sort((a, b) => direction * ((Number(a.changePercent) || 0) - (Number(b.changePercent) || 0)));
  }, [quotes, activeTab, activeMatch, tradableCodes, tradingStatusLoaded, search, sortDir]);

  const hasSeries = filtered.some((quote) => Array.isArray(quote.series) && quote.series.length > 1);

  // 当前展示列（走势列仅在存在走势数据时出现）与网格模板
  const listColumns = useMemo(
    () => COLUMN_KEYS.filter((key) => key !== 'series' || hasSeries),
    [hasSeries],
  );
  const gridTemplateColumns = useMemo(
    () =>
      listColumns
        .map((key) => (key === 'product' ? `minmax(${colWidths.product}px, 1fr)` : `${colWidths[key]}px`))
        .join(' '),
    [colWidths, listColumns],
  );
  // 列宽总和 + 列间距（gap-2）+ 左右内边距（px-3），小于该宽度时容器横向滚动
  const tableMinWidth = useMemo(
    () => listColumns.reduce((sum, key) => sum + colWidths[key], 0) + (listColumns.length - 1) * 8 + 24,
    [colWidths, listColumns],
  );

  // 拖拽表头分隔线调整列宽（仅桌面表格视图）
  const startResize = (key: ColumnKey) => (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.stopPropagation();
    colDragRef.current = { key, startX: event.clientX, startWidth: colWidths[key] };
    const onMove = (moveEvent: PointerEvent) => {
      const drag = colDragRef.current;
      if (!drag) return;
      const next = Math.max(COLUMN_MIN[drag.key], Math.round(drag.startWidth + moveEvent.clientX - drag.startX));
      setColWidths((prev) => (prev[drag.key] === next ? prev : { ...prev, [drag.key]: next }));
    };
    const onUp = () => {
      colDragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // 列宽变化后持久化，刷新/下次进入保持用户设置
  useEffect(() => {
    try {
      localStorage.setItem(COLUMN_WIDTHS_KEY, JSON.stringify(colWidths));
    } catch {
      // 隐私模式下写入失败时仅本次会话生效
    }
  }, [colWidths]);

  const visibleRows = useMemo(
    () => (expanded ? filtered : filtered.slice(0, PAGE_SIZE)),
    [expanded, filtered],
  );
  const visibleChartRows = useMemo(
    () => (chartExpanded ? filtered : filtered.slice(0, CHART_PAGE_SIZE)),
    [chartExpanded, filtered],
  );

  // 卡片视图：近 24 小时缩略走势（15 分钟 × 96 根）
  const sparkCodes = useMemo(
    () => (viewMode === 'card' ? visibleRows.map((quote) => quote.code) : []),
    [viewMode, visibleRows],
  );
  const { barsByCode: sparkBars } = useMiniKlines({
    codes: sparkCodes,
    interval: '15m',
    limit: 96,
    enabled: viewMode === 'card',
    refreshMs: 300000,
  });

  // 图表视图：每个品种一张 K 线卡片
  const klineLimit = chartInterval === '1s' ? 120 : 96;
  const chartCodes = useMemo(
    () => (viewMode === 'chart' ? visibleChartRows.map((quote) => quote.code) : []),
    [viewMode, visibleChartRows],
  );
  const { barsByCode: klineBars, loading: klineLoading } = useMiniKlines({
    codes: chartCodes,
    interval: chartInterval,
    limit: klineLimit,
    enabled: viewMode === 'chart',
    refreshMs: chartInterval === '1s' ? 15000 : 60000,
  });

  const openTrade = (quote: Quote) => navigate('/trade?symbol=' + encodeURIComponent(quote.code));

  return (
    <div className="mx-auto w-full max-w-[1560px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold tracking-tight">{t('行情中心')}</h1>
      </div>

      <Card className="p-5">
        <div
          className="flex flex-wrap items-center gap-2 border-b pb-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex w-fit max-w-full overflow-x-auto rounded-xl p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
            {visibleTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTabKey(tab.key)}
                className="flex items-center gap-1 whitespace-nowrap rounded-lg px-3 py-1 text-[11.5px] font-medium transition-colors"
                style={{
                  background: activeTab === tab.key ? 'var(--bg-panel)' : 'transparent',
                  color: activeTab === tab.key ? 'var(--text-primary)' : 'var(--text-tertiary)',
                }}
              >
                {t(tab.label)}
                {tab.key === 'trading' && tradingStatusLoaded && tradableCount > 0 ? (
                  <span
                    className="tabular rounded px-1 text-[9.5px] leading-4"
                    style={{
                      background: activeTab === tab.key ? 'color-mix(in srgb, var(--brand-to) 22%, transparent)' : 'var(--bg-panel)',
                      color: activeTab === tab.key ? 'var(--brand-to)' : 'var(--text-tertiary)',
                    }}
                  >
                    {tradableCount}
                  </span>
                ) : null}
              </button>
            ))}
          </div>

          <div className="ms-auto flex flex-wrap items-center gap-2">
            <div
              className="flex w-fit items-center rounded-xl p-0.5"
              style={{ background: 'var(--bg-panel-2)' }}
              role="group"
              aria-label={t('切换视图')}
            >
              {VIEW_OPTIONS.map((option) => {
                const Icon = option.icon;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => setViewMode(option.key)}
                    className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors"
                    style={{
                      background: viewMode === option.key ? 'var(--bg-panel)' : 'transparent',
                      color: viewMode === option.key ? 'var(--text-primary)' : 'var(--text-tertiary)',
                    }}
                    title={t(option.label)}
                    aria-pressed={viewMode === option.key}
                  >
                    <Icon size={13} />
                    <span className="hidden sm:inline">{t(option.label)}</span>
                  </button>
                );
              })}
            </div>

            <label
              className="flex h-8 w-full min-w-[180px] items-center gap-1.5 rounded-lg border px-2.5 sm:w-auto sm:max-w-[260px]"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
            >
              <Search size={13} style={{ color: 'var(--text-tertiary)' }} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('搜索品种名称或代码')}
                className="w-full bg-transparent text-[11.5px] outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </label>
          </div>
        </div>

        {loading ? (
          <div className="mt-4 space-y-2">
            {[0, 1, 2, 3, 4, 5].map((key) => (
              <Skeleton key={key} className="h-11 w-full" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              title={activeTab === 'trading' ? t('暂无交易中的品种') : t('暂无行情数据')}
              hint={activeTab === 'trading' ? t('当前时段暂无品种可交易') : t('行情恢复后将自动展示')}
            />
          </div>
        ) : viewMode === 'chart' ? (
          <>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
                {CHART_INTERVALS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setChartInterval(item.key)}
                    className="rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors"
                    style={{
                      background: chartInterval === item.key ? 'var(--bg-panel)' : 'transparent',
                      color: chartInterval === item.key ? 'var(--text-primary)' : 'var(--text-tertiary)',
                    }}
                  >
                    {t(item.label)}
                  </button>
                ))}
              </div>
              <div
                className="flex w-[186px] gap-1 rounded-xl border p-1"
                style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
              >
                {(
                  [
                    ['candle', '蜡烛'],
                    ['line', '折线'],
                    ['area', '面积'],
                  ] as const
                ).map(([value, label]) => {
                  const active = chartType === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setChartType(value)}
                      className="flex h-8 flex-1 items-center justify-center gap-1 rounded-lg text-[11.5px] font-medium transition-all"
                      style={
                        active
                          ? {
                              background: 'linear-gradient(135deg, rgba(108,72,245,0.32), rgba(139,92,246,0.14))',
                              color: 'var(--text-primary)',
                              boxShadow: 'inset 0 0 0 1px rgba(139,92,246,0.4)',
                            }
                          : { color: 'var(--text-tertiary)' }
                      }
                    >
                      <ChartTypeIcon type={value} />
                      {t(label)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {visibleChartRows.map((quote) => {
                const name = productDisplayName(quote, language);
                const bars = klineBars[quote.code] ?? [];
                return (
                  <div
                    key={quote.code}
                    role="button"
                    tabIndex={0}
                    onClick={() => openTrade(quote)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        openTrade(quote);
                      }
                    }}
                    className="panel-2 cursor-pointer p-3 transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="h-7 w-7 shrink-0 overflow-hidden rounded-lg" style={{ background: 'var(--bg-panel-2)' }}>
                          <ProductLogo code={quote.code} name={name} letterClassName="text-[9.5px]" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[12px] font-medium">{name}</span>
                          <span className="block text-[9.5px]" style={{ color: 'var(--text-tertiary)' }}>
                            {quote.code}
                          </span>
                        </span>
                      </div>
                      <div className="shrink-0 text-end">
                        <span className="tabular block text-[13px] font-semibold">{formatPrice(quote.price)}</span>
                        <ChangeText value={quote.changePercent} className="block text-[10.5px]" />
                      </div>
                    </div>

                    <div className="mt-1.5 h-[140px]">
                      <CandleChart
                        data={bars}
                        loading={bars.length === 0 && klineLoading}
                        chartType={chartType}
                        showGrid={false}
                        showCrosshair={false}
                        logScale={false}
                        maPeriods={[]}
                        decimals={priceDecimals(quote.price)}
                      />
                    </div>

                    <div className="mt-1">
                      <SentimentBar ratio={sentimentOf(sentimentRatios, quote.code)} dense />
                    </div>
                  </div>
                );
              })}
            </div>

            {filtered.length > CHART_PAGE_SIZE ? (
              <button
                type="button"
                onClick={() => setChartExpanded((prev) => !prev)}
                className="btn-ghost mt-3 flex h-8 w-full items-center justify-center gap-1.5 text-[11.5px]"
              >
                {chartExpanded ? t('收起') : `${t('显示全部')} (${filtered.length})`}
                {chartExpanded ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
              </button>
            ) : null}
          </>
        ) : viewMode === 'card' ? (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibleRows.map((quote) => {
                const name = productDisplayName(quote, language);
                const changePercent = Number(quote.changePercent) || 0;
                const tone = changePercent >= 0 ? 'var(--up)' : 'var(--down)';
                const series = sparkBars[quote.code]?.map((bar) => bar.close) ?? quote.series;
                return (
                  <div
                    key={quote.code}
                    role="button"
                    tabIndex={0}
                    onClick={() => openTrade(quote)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        openTrade(quote);
                      }
                    }}
                    className="panel-2 cursor-pointer p-3.5 transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="h-7 w-7 shrink-0 overflow-hidden rounded-lg" style={{ background: 'var(--bg-panel-2)' }}>
                          <ProductLogo code={quote.code} name={name} letterClassName="text-[9.5px]" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[12.5px] font-medium">{name}</span>
                          <span className="block text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                            {quote.code}
                          </span>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setViewMode('chart');
                        }}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-panel-2)]"
                        style={{ color: 'var(--text-tertiary)' }}
                        title={t('查看K线')}
                        aria-label={t('查看K线')}
                      >
                        <CandlestickChart size={13} />
                      </button>
                    </div>

                    <div className="mt-3 flex items-end justify-between gap-2">
                      <div>
                        <p className="tabular text-[16px] font-semibold">{formatPrice(quote.price)}</p>
                        <ChangeText value={quote.changePercent} className="text-[11px]" showArrow />
                      </div>
                      {Array.isArray(series) && series.length > 1 ? (
                        <Sparkline data={series} tone={tone} width={220} height={48} className="h-10 min-w-0 flex-1" />
                      ) : null}
                    </div>

                    <div
                      className="mt-2.5 border-t pt-2"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <SentimentBar ratio={sentimentOf(sentimentRatios, quote.code)} />
                    </div>
                  </div>
                );
              })}
            </div>

            {filtered.length > PAGE_SIZE ? (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="btn-ghost mt-3 flex h-8 w-full items-center justify-center gap-1.5 text-[11.5px]"
              >
                {expanded ? t('收起') : `${t('显示全部')} (${filtered.length})`}
                {expanded ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
              </button>
            ) : null}
          </>
        ) : (
          <>
            <div className="overflow-x-auto">
              <div
                className="mt-3 hidden items-center gap-2 px-3 pb-1.5 text-[10px] xl:grid"
                style={{ color: 'var(--text-tertiary)', gridTemplateColumns, minWidth: tableMinWidth }}
              >
                <span className="relative flex min-w-0 items-center">
                  {t('品种')}
                  <ColResizer onResize={startResize('product')} />
                </span>
                <span className="relative flex items-center justify-end">
                  {t('最新价')}
                  <ColResizer onResize={startResize('price')} />
                </span>
                <span className="relative flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                    className="flex items-center justify-end gap-1"
                    style={{ color: sortDir === 'desc' ? 'var(--text-secondary)' : 'var(--brand-to)' }}
                    aria-label={t('按涨跌幅排序')}
                  >
                    {t('涨跌幅')}
                    {sortDir === 'desc' ? <ArrowDown size={11} /> : <ArrowUp size={11} />}
                  </button>
                  <ColResizer onResize={startResize('change')} />
                </span>
                <span className="relative flex items-center justify-end">
                  {t('开盘价')}
                  <ColResizer onResize={startResize('open')} />
                </span>
                <span className="relative flex items-center justify-end">
                  {t('昨收价')}
                  <ColResizer onResize={startResize('prevClose')} />
                </span>
                <span className="relative flex items-center justify-end">
                  {t('最高价')}
                  <ColResizer onResize={startResize('high')} />
                </span>
                <span className="relative flex items-center justify-end">
                  {t('最低价')}
                  <ColResizer onResize={startResize('low')} />
                </span>
                {hasSeries ? (
                  <span className="relative flex items-center justify-end">
                    {t('走势')}
                    <ColResizer onResize={startResize('series')} />
                  </span>
                ) : null}
                <span className="relative flex items-center justify-end">{t('情绪指数')}</span>
              </div>

              <div className="mt-1">
              {visibleRows.map((quote) => {
                const name = productDisplayName(quote, language);
                const changePercent = Number(quote.changePercent) || 0;
                const tone = changePercent >= 0 ? 'var(--up)' : 'var(--down)';
                const prevClose = previousClose(quote);
                return (
                  <Fragment key={quote.code}>
                    <button
                      type="button"
                      onClick={() => openTrade(quote)}
                      className="hidden w-full items-center gap-2 border-t px-3 py-2 text-start text-[11.5px] transition-colors hover:bg-[var(--bg-hover)] xl:grid"
                      style={{ borderColor: 'var(--border-subtle)', gridTemplateColumns, minWidth: tableMinWidth }}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="h-6 w-6 shrink-0 overflow-hidden rounded-lg" style={{ background: 'var(--bg-panel-2)' }}>
                          <ProductLogo code={quote.code} name={name} letterClassName="text-[9px]" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{name}</span>
                          <span className="block text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                            {quote.code}
                          </span>
                        </span>
                      </span>
                      <span className="tabular text-end font-medium">{formatPrice(quote.price)}</span>
                      <span className="text-end">
                        <ChangeText value={quote.changePercent} className="text-[11.5px]" />
                      </span>
                      <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                        {formatPrice(quote.open)}
                      </span>
                      <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                        {prevClose === null ? '--' : formatPrice(prevClose)}
                      </span>
                      <span className="tabular text-end" style={{ color: 'var(--up)' }}>
                        {formatPrice(quote.high)}
                      </span>
                      <span className="tabular text-end" style={{ color: 'var(--down)' }}>
                        {formatPrice(quote.low)}
                      </span>
                      {hasSeries ? (
                        <span className="flex justify-end">
                          {Array.isArray(quote.series) && quote.series.length > 1 ? (
                            <Sparkline data={quote.series} tone={tone} />
                          ) : null}
                        </span>
                      ) : null}
                      <span className="flex justify-end">
                        <SentimentBar ratio={sentimentOf(sentimentRatios, quote.code)} dense />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openTrade(quote)}
                      className="flex w-full flex-col gap-1.5 border-t px-3 py-2.5 text-start transition-colors hover:bg-[var(--bg-hover)] xl:hidden"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span className="flex w-full items-center gap-3">
                        <span className="h-7 w-7 shrink-0 overflow-hidden rounded-lg" style={{ background: 'var(--bg-panel-2)' }}>
                          <ProductLogo code={quote.code} name={name} letterClassName="text-[10px]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-medium">{name}</span>
                          <span className="mt-0.5 block text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                            {quote.code}
                          </span>
                        </span>
                        <span className="text-end">
                          <span className="tabular block text-[12.5px] font-medium">{formatPrice(quote.price)}</span>
                          <ChangeText value={quote.changePercent} className="block text-[11px]" />
                        </span>
                      </span>
                      <span
                        className="grid grid-cols-4 gap-1 ps-10 text-[9.5px]"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <span>
                          {t('开盘价')}{' '}
                          <span className="tabular" style={{ color: 'var(--text-secondary)' }}>
                            {formatPrice(quote.open)}
                          </span>
                        </span>
                        <span>
                          {t('昨收价')}{' '}
                          <span className="tabular" style={{ color: 'var(--text-secondary)' }}>
                            {prevClose === null ? '--' : formatPrice(prevClose)}
                          </span>
                        </span>
                        <span>
                          {t('最高价')}{' '}
                          <span className="tabular" style={{ color: 'var(--up)' }}>
                            {formatPrice(quote.high)}
                          </span>
                        </span>
                        <span>
                          {t('最低价')}{' '}
                          <span className="tabular" style={{ color: 'var(--down)' }}>
                            {formatPrice(quote.low)}
                          </span>
                        </span>
                      </span>
                      <SentimentBar ratio={sentimentOf(sentimentRatios, quote.code)} />
                    </button>
                  </Fragment>
                );
              })}
            </div>
            </div>

            {filtered.length > PAGE_SIZE ? (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="btn-ghost mt-3 flex h-8 w-full items-center justify-center gap-1.5 text-[11.5px]"
              >
                {expanded ? t('收起') : `${t('显示全部')} (${filtered.length})`}
                {expanded ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
              </button>
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
}
