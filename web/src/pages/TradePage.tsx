import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Info, Loader2, Maximize2, Minimize2, Settings2, X } from 'lucide-react';
import { ChangeText } from '../components/ui/Card';
import { ChartTypeIcon } from '../components/ui/ChartTypeIcon';
import { Confetti } from '../components/ui/Confetti';
import { TradeColorPicker } from '../components/ui/TradeColorPicker';
import { useQuotes, applyRealtimeTick } from '../hooks/useQuotes';
import { apiClient, extractData, extractMessage } from '../lib/api';
import { invalidateQuery } from '../lib/query';
import {
  isCancelConfirmEnabled,
  isOrderConfirmEnabled,
  setCancelConfirmEnabled,
  setOrderConfirmEnabled,
  subscribeCancelConfirm,
} from '../lib/trade-prefs';
import {
  availableDurations,
  formatCountdown,
  KLINE_PAGE_SIZE,
  RANGE_OPTIONS,
  RANGE_PLAN,
  rangeBarCount,
  resolveTradingGate,
  type ChartRange,
  type Holiday,
  type KlineBar,
  type ProductDetail,
  type TradingConfig,
} from '../lib/trade';
import type { AccountRecord, AccountType, ClosedOrder, ConditionalOrder, OpenOrder } from '../lib/types';
import { useAccount } from '../store/account';
import { useCurrency } from '../store/currency';
import { useI18n } from '../store/language';
import { productDisplayName } from '../i18n/localize';
import { CandleChart } from './trade/CandleChart';
import { OrderDrawer } from './trade/OrderDrawer';
import { OrderPanel, type ConditionalOrderInput } from './trade/OrderPanel';
import { PositionsPanel, type BottomTab } from './trade/PositionsPanel';
import { SymbolPicker } from './trade/SymbolPicker';

/** 实时视图：K 线周期与条数（二元期权不展示成交量，实时沿用 1 分钟粒度） */
const RT_INTERVAL = '1s';
const RT_BAR_LIMIT = 150;

const CHART_PREFS_KEY = 'jpm_web_trade_chart_prefs';

/** 「重新交易」后忽略更早结算结果的时间点（持久化，避免切换页面后再次弹出结算态） */
const OUTCOME_DISMISSED_KEY = 'jpm_web_trade_outcome_dismissed_at';

function loadOutcomeDismissedAt(): number | null {
  try {
    const value = Number(localStorage.getItem(OUTCOME_DISMISSED_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

interface ChartPrefs {
  type: 'candle' | 'line' | 'area';
  ma: number[];
  grid: boolean;
  crosshair: boolean;
  log: boolean;
  range: ChartRange;
}

const DEFAULT_PREFS: ChartPrefs = { type: 'candle', ma: [], grid: true, crosshair: true, log: false, range: 'rt' };

function loadPrefs(): ChartPrefs {
  try {
    const raw = localStorage.getItem(CHART_PREFS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

/** 图表左侧的多空情绪竖条：买卖委托占比 + 委托量提示 */
function SentimentRail({
  data,
  format,
}: {
  data: { buyRatio: number; sellRatio: number; buyVolume?: number; sellVolume?: number } | null;
  format: (usd: number) => string;
}) {
  const hasData = Boolean(data);
  const { t } = useI18n();
  const buy = Math.max(0, Math.min(100, Number(data?.buyRatio ?? 0)));
  const sell = Math.max(0, Math.min(100, Number(data?.sellRatio ?? 0)));
  // 按可用高度动态计算菱形数量，让柱体铺满整个高度
  const railRef = useRef<HTMLDivElement>(null);
  const [railHeight, setRailHeight] = useState(0);
  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const update = () => setRailHeight(el.clientHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const cells = railHeight > 0 ? Math.max(6, Math.ceil(railHeight / 9)) : 10;
  /** 相邻菱形的偏移量，使整条柱体精确铺满可用高度 */
  const cellOffset = railHeight > 0 && cells > 1 ? (railHeight - 9) / (cells - 1) - 9 : -1.5;
  const buyCells = hasData ? Math.round((buy / 100) * cells) : 0;
  /** 占比明显占优时点亮对应方向 */
  const buyDominant = hasData && buy >= 58;
  const sellDominant = hasData && sell >= 58;
  return (
    <div
      className="flex w-[66px] shrink-0 flex-col items-center rounded-xl border px-1.5 py-2.5"
      style={{ background: 'var(--bg-panel-2)', borderColor: 'var(--border-subtle)' }}
      title={
        data?.buyVolume !== undefined && data?.sellVolume !== undefined
          ? t('今日买方向委托 {buy} · 卖方向委托 {sell}', { buy: format(data.buyVolume), sell: format(data.sellVolume) })
          : undefined
      }
    >
      <div className="mt-1 text-center">
        <span className="block text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
          {t('看涨')}
        </span>
        <span
          className="tabular block text-[13px] font-semibold"
          style={{
            color: 'var(--up)',
            textShadow: buyDominant ? '0 0 10px color-mix(in srgb, var(--up) 60%, transparent)' : undefined,
          }}
        >
          {hasData ? `${buy.toFixed(1)}%` : '--'}
        </span>
      </div>
      {/* 菱形堆叠柱：上半绿色（多头），下半暗红色（空头），靠分界处更亮 */}
      <div
        ref={railRef}
        className="my-2 flex min-h-0 w-full flex-1 flex-col items-center justify-center"
        style={{ minHeight: 56 }}
      >
        {Array.from({ length: cells }).map((_, index) => {
          const isBuy = index < buyCells;
          const sideTotal = isBuy ? buyCells : cells - buyCells;
          const sideIndex = isBuy ? index + 1 : cells - index;
          const strength = sideTotal > 0 ? sideIndex / sideTotal : 0;
          const dominant = isBuy ? buyDominant : sellDominant;
          const opacity = !hasData ? 0.16 : Math.min(1, 0.45 + strength * 0.55 + (dominant ? 0.15 : 0));
          const background = !hasData
            ? 'rgba(148,163,184,0.6)'
            : isBuy
              ? 'linear-gradient(135deg, color-mix(in srgb, var(--up) 62%, #fff) 0%, var(--up) 55%, color-mix(in srgb, var(--up) 55%, #000) 100%)'
              : 'linear-gradient(135deg, color-mix(in srgb, var(--down) 62%, #fff) 0%, var(--down) 55%, color-mix(in srgb, var(--down) 55%, #000) 100%)';
          return (
            <span
              key={index}
              className="h-[9px] w-[9px] shrink-0 rotate-45 rounded-[1.5px] transition-opacity duration-300"
              style={{
                background,
                opacity,
                marginTop: index === 0 ? 0 : cellOffset,
                boxShadow: dominant
                  ? `0 0 7px color-mix(in srgb, ${isBuy ? 'var(--up)' : 'var(--down)'} 70%, transparent)`
                  : undefined,
              }}
            />
          );
        })}
      </div>
      <div className="text-center">
        <span
          className="tabular block text-[13px] font-semibold"
          style={{
            color: 'var(--down)',
            textShadow: sellDominant ? '0 0 10px color-mix(in srgb, var(--down) 55%, transparent)' : undefined,
          }}
        >
          {hasData ? `${sell.toFixed(1)}%` : '--'}
        </span>
        <span className="block text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
          {t('看跌')}
        </span>
      </div>
    </div>
  );
}

export default function TradePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { quotes, byCode, status: quotesStatus } = useQuotes();
  const { accountType, setAccountType } = useAccount();
  const { currencyCode, rate, format, investmentStep } = useCurrency();
  const { t, language } = useI18n();

  const [symbol, setSymbol] = useState(() => (searchParams.get('symbol') || '').toUpperCase());
  const [bars, setBars] = useState<KlineBar[]>([]);
  const [barsLoading, setBarsLoading] = useState(true);
  const [config, setConfig] = useState<TradingConfig | null>(null);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [openOrders, setOpenOrders] = useState<OpenOrder[]>([]);
  const [closedOrders, setClosedOrders] = useState<ClosedOrder[]>([]);
  const [conditionalOrders, setConditionalOrders] = useState<ConditionalOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [info, setInfo] = useState<ProductDetail | null>(null);
  const [infoLoading, setInfoLoading] = useState(false);
  const [duration, setDuration] = useState(60);
  const [sentiment, setSentiment] = useState<{
    buyRatio: number;
    sellRatio: number;
    buyVolume?: number;
    sellVolume?: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const [tab, setTab] = useState<BottomTab>('positions');
  const [now, setNow] = useState(() => Date.now());
  const [fullscreen, setFullscreen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [prefs, setPrefs] = useState<ChartPrefs>(loadPrefs);
  const [orderConfirm, setOrderConfirm] = useState(isOrderConfirmEnabled);
  const [cancelConfirm, setCancelConfirm] = useState(isCancelConfirmEnabled);
  /** 待撤单确认的条件单（撤单确认开启时弹窗） */
  const [cancelTarget, setCancelTarget] = useState<ConditionalOrder | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [panelHeight, setPanelHeight] = useState(() => (typeof window !== 'undefined' && window.innerHeight < 860 ? 220 : 280));
  const [drawerOrder, setDrawerOrder] = useState<OpenOrder | ClosedOrder | null>(null);
  const [settlement, setSettlement] = useState<ClosedOrder | null>(null);
  // 开仓成功撒花（单次）；key 变化用于重复触发
  const [openCelebration, setOpenCelebration] = useState(0);
  // 已点击「重新交易」的结算结果，不再在图表/下单面板展示
  /** 「重新交易」后忽略此时刻及更早的结算结果，避免切换账户/刷新订单时又弹回结算态 */
  const [outcomeDismissedAt, setOutcomeDismissedAt] = useState<number | null>(loadOutcomeDismissedAt);
  const [ackBusy, setAckBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [hotCodes, setHotCodes] = useState<string[]>([]);
  const pageRef = useRef<HTMLDivElement>(null);
  /** 当前品种的最新值，用于丢弃切换品种后返回的旧请求结果 */
  const symbolRef = useRef(symbol);
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const shownSettlementsRef = useRef<Set<number>>(new Set());
  // 品种级缓存：切换回来时先用缓存渲染，再后台刷新，避免「加载中」闪烁与重复等待
  const configCacheRef = useRef<Map<string, TradingConfig>>(new Map());
  const barsCacheRef = useRef<Map<string, KlineBar[]>>(new Map());
  // 用户手动选择到期时长后，不再被后台默认时长覆盖（同 APP userPickedTimeRef）
  const durationTouchedRef = useRef(false);

  const quote = symbol ? byCode.get(symbol) ?? null : null;
  symbolRef.current = symbol;
  const priceDecimals = Number(config?.decimals ?? 2);
  const gate = useMemo(() => resolveTradingGate(config, holidays, symbol, new Date(now)), [config, holidays, symbol, now]);
  // 品种交易状态徽标：交易中 / 休市 / 暂停交易 / 加载中
  const tradingStatus = !config
    ? { label: t('加载中'), color: 'var(--text-tertiary)', bg: 'rgba(148,163,184,0.12)', hint: t('交易配置加载中…') }
    : gate.open
      ? { label: t('交易中'), color: 'var(--up)', bg: 'rgba(34,197,94,0.12)', hint: t('当前可正常交易') }
      : gate.message.includes('暂停') || gate.message.includes('下架')
        ? { label: t('暂停交易'), color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', hint: t(gate.message) }
        : { label: t('休市'), color: 'var(--down)', bg: 'rgba(239,68,68,0.12)', hint: t(gate.message) };

  // 默认品种：URL 参数优先，否则黄金 / 首个品种
  useEffect(() => {
    if (symbol || quotes.length === 0) return;
    const fallback = quotes.find((item) => item.code === 'XAUUSD')?.code ?? quotes[0].code;
    setSymbol(fallback);
  }, [quotes, symbol]);

  // 外部跳转 /trade?symbol=XXX 时同步；内部切换品种后由下方 effect 回写 URL，
  // 用 ref 记录已同步的 URL 品种，避免「URL 旧值」把刚切换的品种又切回去
  const urlSymbolRef = useRef(symbol);
  useEffect(() => {
    const next = (searchParams.get('symbol') || '').toUpperCase();
    if (!next || next === urlSymbolRef.current) return;
    urlSymbolRef.current = next;
    setSymbol(next);
  }, [searchParams]);

  useEffect(() => {
    if (!symbol) return;
    const urlSymbol = (searchParams.get('symbol') || '').toUpperCase();
    // URL 已指向其他品种，说明外部跳转（如消息推送）刚发生：
    // 此时本轮的 symbol 还是旧值，若回写会把 URL 覆盖回旧品种，造成两个品种来回切换
    if (urlSymbol && urlSymbol !== symbol) return;
    urlSymbolRef.current = symbol;
    if (urlSymbol === symbol) return;
    setSearchParams({ symbol }, { replace: true });
  }, [symbol, searchParams, setSearchParams]);

  useEffect(() => {
    localStorage.setItem(CHART_PREFS_KEY, JSON.stringify(prefs));
  }, [prefs]);

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const handler = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    apiClient
      .get('/api/products/hot-trades')
      .then((response) => {
        const list = extractData<Array<{ code?: string }>>(response);
        setHotCodes(Array.isArray(list) ? list.map((item) => item.code).filter((code): code is string => Boolean(code)) : []);
      })
      .catch(() => setHotCodes([]));
    apiClient
      .get('/api/market/holidays')
      .then((response) => {
        const list = extractData<Holiday[]>(response);
        setHolidays(Array.isArray(list) ? list : []);
      })
      .catch(() => setHolidays([]));
  }, []);

  // 品种交易配置
  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    const cached = configCacheRef.current.get(symbol);
    if (cached) setConfig(cached);
    else setConfig(null);
    apiClient
      .get(`/api/products/${symbol}/trading-config`)
      .then((response) => {
        if (cancelled) return;
        const next = extractData<TradingConfig>(response);
        if (next) configCacheRef.current.set(symbol, next);
        setConfig(next);
      })
      .catch(() => {
        if (!cancelled && !cached) setConfig(null);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  // 到期时长来自后台配置：未手动选择时优先后台 defaultDuration，否则取第一档（同 APP）
  useEffect(() => {
    if (!config) return;
    const list = availableDurations(config);
    const preferred = list.includes(config.defaultDuration) ? config.defaultDuration : list[0];
    setDuration((prev) => (durationTouchedRef.current && list.includes(prev) ? prev : preferred));
  }, [config]);

  // 品种详情（底部「品种信息」）
  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    setInfoLoading(true);
    setInfo(null);
    apiClient
      .get(`/api/products/${symbol}`)
      .then((response) => {
        if (!cancelled) setInfo(extractData<ProductDetail>(response));
      })
      .catch(() => {
        if (!cancelled) setInfo(null);
      })
      .finally(() => {
        if (!cancelled) setInfoLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  // 情绪比例
  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    setSentiment(null);
    apiClient
      .get(`/api/quote/sentiment/${symbol}`)
      .then((response) => {
        if (cancelled) return;
        const data = extractData<{ buyRatio?: number; sellRatio?: number; buyVolume?: number; sellVolume?: number }>(response);
        const buy = Number(data?.buyRatio);
        const sell = Number(data?.sellRatio);
        if (Number.isFinite(buy) && Number.isFinite(sell)) {
          setSentiment({
            buyRatio: buy,
            sellRatio: sell,
            buyVolume: Number.isFinite(Number(data?.buyVolume)) ? Number(data?.buyVolume) : undefined,
            sellVolume: Number.isFinite(Number(data?.sellVolume)) ? Number(data?.sellVolume) : undefined,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setSentiment(null);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  const loadBars = useCallback(
    async (silent = false) => {
      if (!symbol) return;
      const target = symbol;
      const cacheKey = `${target}|${prefs.range}`;
      if (!silent) setBarsLoading(true);
      try {
        if (prefs.range === 'rt') {
          const response = await apiClient.get(`/api/quote/kline/${symbol}`, {
            params: { interval: RT_INTERVAL, limit: RT_BAR_LIMIT },
          });
          if (symbolRef.current !== target) return;
          const data = extractData<{ data?: KlineBar[] } | KlineBar[]>(response);
          const list = Array.isArray(data) ? data : data?.data ?? [];
          const sorted = [...list].sort((a, b) => a.time - b.time);
          barsCacheRef.current.set(cacheKey, sorted);
          setBars(sorted);
        } else {
          // 历史维度：按 end_time 向前分页，拼出覆盖整个时间范围的 K 线
          const plan = RANGE_PLAN[prefs.range];
          const needed = rangeBarCount(prefs.range);
          let collected: KlineBar[] = [];
          let endTime: number | undefined;
          for (let page = 0; page < 6 && collected.length < needed; page += 1) {
            const limit = Math.min(KLINE_PAGE_SIZE, needed - collected.length);
            const response = await apiClient.get(`/api/quote/kline/${symbol}`, {
              params: { interval: plan.interval, limit, ...(endTime ? { end_time: endTime } : {}) },
            });
            const data = extractData<{ data?: KlineBar[] } | KlineBar[]>(response);
            const list = (Array.isArray(data) ? data : data?.data ?? []).slice().sort((a, b) => a.time - b.time);
            if (symbolRef.current !== target) return;
            if (list.length === 0) break;
            collected = [...list, ...collected];
            endTime = list[0].time;
            if (list.length < limit) break;
          }
          const seen = new Set<number>();
          if (symbolRef.current !== target) return;
          const merged = collected
            .filter((bar) => {
              if (seen.has(bar.time)) return false;
              seen.add(bar.time);
              return true;
            })
            .sort((a, b) => a.time - b.time);
          barsCacheRef.current.set(cacheKey, merged);
          setBars(merged);
        }
      } catch {
        if (!silent) setBars([]);
      } finally {
        if (!silent) setBarsLoading(false);
      }
    },
    [symbol, prefs.range],
  );

  useEffect(() => {
    const cached = symbol ? barsCacheRef.current.get(`${symbol}|${prefs.range}`) : undefined;
    if (cached && cached.length > 0) {
      // 命中缓存：立即渲染旧数据并在后台静默刷新，切换品种不再出现骨架屏闪烁
      setBars(cached);
      setBarsLoading(false);
      void loadBars(true);
    } else {
      // 首次进入该品种/周期：清空旧数据，避免旧 K 线短暂残留造成闪烁
      setBars([]);
      void loadBars();
    }
    // 实时视图已有 SSE 秒级推送，轮询只做兜底（30s）；历史视图数据变化慢，60s
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadBars(true);
    }, prefs.range === 'rt' ? 30000 : 60000);
    return () => window.clearInterval(timer);
  }, [loadBars, prefs.range, symbol]);

  // 实时行情：SSE 秒级推送，驱动 K 线最后一根与顶部报价实时跳动
  useEffect(() => {
    if (!symbol || prefs.range !== 'rt') return;
    const source = new EventSource(`/api/quote/stream/${encodeURIComponent(symbol)}`);
    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        const tick = payload?.data ?? payload;
        if (!tick || tick.type !== 'tick') return;
        const price = Number(tick.price);
        const tickTime = Number(tick.time);
        if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(tickTime)) return;
        // 秒级归并 tick：同一秒内更新最后一根，跨秒追加新 K 线，X 轴按 1 秒推进
        const barTime = tickTime;
        setBars((prev) => {
          if (prev.length === 0) return prev;
          const last = prev[prev.length - 1];
          if (barTime > last.time) {
            const nextBar: KlineBar = {
              time: barTime,
              open: last.close,
              high: Math.max(last.close, price),
              low: Math.min(last.close, price),
              close: price,
              volume: Number(tick.volume) || 0,
            };
            return [...prev.slice(Math.max(0, prev.length - (RT_BAR_LIMIT - 1))), nextBar];
          }
          if (barTime < last.time) return prev;
          return [
            ...prev.slice(0, -1),
            {
              ...last,
              high: Math.max(last.high, price),
              low: Math.min(last.low, price),
              close: price,
              volume: (Number(last.volume) || 0) + (Number(tick.volume) || 0),
            },
          ];
        });
        applyRealtimeTick(symbol, price);
      } catch {
        // 忽略心跳等非 tick 数据
      }
    };
    return () => source.close();
  }, [symbol, prefs.range]);

  const loadAccounts = useCallback(async () => {
    try {
      const response = await apiClient.get('/account/list');
      const list = extractData<AccountRecord[]>(response);
      setAccounts(Array.isArray(list) ? list : []);
    } catch {
      setAccounts([]);
    }
  }, []);

  const loadOrders = useCallback(
    async (silent = false) => {
      if (!silent) setOrdersLoading(true);
      const [openRes, pageRes, condRes] = await Promise.allSettled([
        apiClient.get('/trade/orders/open', { params: { accountType } }),
        apiClient.get('/trade/orders/page', { params: { accountType, page: 1, limit: 30 } }),
        apiClient.get('/trade/conditional-orders', { params: { accountType } }),
      ]);
      if (openRes.status === 'fulfilled') {
        const list = extractData<OpenOrder[]>(openRes.value);
        setOpenOrders(Array.isArray(list) ? list : []);
      }
      if (pageRes.status === 'fulfilled') {
        const page = extractData<{ items?: ClosedOrder[]; list?: ClosedOrder[] }>(pageRes.value);
        // 分页接口不过滤状态：历史订单保留已结算/已撤单/已过期/触发失败，排除持仓中与待触发
        const list = (page?.items ?? page?.list ?? []).filter(
          (item) => item.status !== 'open' && item.status !== 'trigger_pending',
        );
        setClosedOrders(list);
      }
      if (condRes.status === 'fulfilled') {
        const list = extractData<ConditionalOrder[]>(condRes.value);
        setConditionalOrders(Array.isArray(list) ? list : []);
      }
      setOrdersLoading(false);
    },
    [accountType],
  );

  useEffect(() => {
    void loadOrders();
    void loadAccounts();
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadOrders(true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [loadOrders, loadAccounts]);

  // 设置页切换确认偏好后，交易页即时同步（下单 / 撤单两个偏好相互独立）
  useEffect(() => subscribeCancelConfirm(setCancelConfirm), []);

  // 结算结果提示：最近 30 分钟内结算且未确认的订单，首次出现时弹窗（对齐 APP 结算确认）
  useEffect(() => {
    if (settlement) return;
    const cutoff = Date.now() - 30 * 60 * 1000;
    const candidate = closedOrders.find((order) => {
      if (order.result === 'pending' || order.resultAcknowledgedAt) return false;
      if (!order.closeTime) return false;
      const closeMs = new Date(order.closeTime).getTime();
      if (!Number.isFinite(closeMs) || closeMs < cutoff) return false;
      if (outcomeDismissedAt && closeMs <= outcomeDismissedAt) return false;
      return !shownSettlementsRef.current.has(order.id);
    });
    if (candidate) {
      shownSettlementsRef.current.add(candidate.id);
      setSettlement(candidate);
    }
  }, [closedOrders, settlement, outcomeDismissedAt]);

  // 键盘快捷键：↑/↓ 切换品种、1-5 切换周期、Esc 关闭设置弹层（输入框聚焦时失效）
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      // Esc 始终可关闭设置抽屉（即使焦点在输入控件上）
      if (event.key === 'Escape') {
        setSettingsOpen(false);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && quotes.length > 0) {
        event.preventDefault();
        const index = quotes.findIndex((item) => item.code === symbol);
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const next = (index + step + quotes.length) % quotes.length;
        setSymbol(quotes[next].code);
        return;
      }
      // 1-5 对应时间范围：实时 / 近1周 / 近1月 / 近3月 / 近1年
      const rangeIndex = Number(event.key) - 1;
      if (Number.isInteger(rangeIndex) && rangeIndex >= 0 && rangeIndex < RANGE_OPTIONS.length) {
        setPrefs((prev) => ({ ...prev, range: RANGE_OPTIONS[rangeIndex].key }));
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [quotes, symbol]);

  // 底部面板拖拽调整高度（200–480px）
  useEffect(() => {
    const move = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const next = drag.startHeight - (event.clientY - drag.startY);
      setPanelHeight(Math.min(480, Math.max(64, next)));
    };
    const up = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, []);

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = { startY: event.clientY, startHeight: panelHeight };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const acknowledgeSettlement = async () => {
    if (!settlement) return;
    setAckBusy(true);
    try {
      await apiClient.post(`/trade/order/${settlement.id}/acknowledge`);
      setSettlement(null);
      await Promise.all([loadOrders(true), loadAccounts()]);
    } catch (error) {
      const data = (error as { response?: { data?: unknown } })?.response?.data;
      setToast(extractMessage(data, t('确认失败，请稍后重试')));
    } finally {
      setAckBusy(false);
    }
  };

  const handleSubmit = async (
    direction: 'bull' | 'bear',
    amountUsd: number,
    durationSeconds: number,
    conditional?: ConditionalOrderInput,
  ) => {
    if (!quote) return false;
    const account = accounts.find((item) => item.accountType === accountType);
    if (!account) {
      setToast(t('当前账户未开通，请先开户后再交易'));
      return false;
    }
    setSubmitting(true);
    try {
      await apiClient.post('/trade/order', {
        stockCode: quote.code,
        stockName: quote.nameCn || quote.name || quote.code,
        tradeType: direction,
        investmentAmount: amountUsd,
        durationSeconds,
        accountId: account.id,
        // 下单端口标记：后台订单列表按「交易平台」区分 APP 端 / Web 端
        platform: 'web',
        // 条件单由服务端在触发瞬间写入 K 线时间锚点，市价单沿用客户端下单时刻
        entryChartTime: conditional ? undefined : bars.length ? bars[bars.length - 1].time : undefined,
        ...(conditional
          ? {
              orderType: conditional.orderType,
              triggerPrice: conditional.orderType === 'limit' ? conditional.triggerPrice : undefined,
              triggerTime:
                conditional.orderType === 'time' && conditional.triggerTimeMs
                  ? new Date(conditional.triggerTimeMs).toISOString()
                  : undefined,
            }
          : {}),
      });
      // 下单后资产/持仓已变化，失效共享缓存，首页与顶栏重新取数
      invalidateQuery('asset-detail:');
      invalidateQuery('trade-stats:');
      invalidateQuery('open-orders:');
      invalidateQuery('closed-orders:');
      if (conditional) {
        // 条件单不会立即开仓：明确提示并切到持仓页顶部的「待触发条件单」分组，避免误以为下单失败
        setToast(
          conditional.orderType === 'limit'
            ? t('限价单已创建，价格达到触发价后自动开仓')
            : t('时间单已创建，到达触发时刻后自动开仓'),
        );
        setTab('positions');
      } else {
        setOpenCelebration(Date.now());
      }
      setResetToken((prev) => prev + 1);
      await Promise.all([loadOrders(true), loadAccounts()]);
      return true;
    } catch (error) {
      const data = (error as { response?: { data?: unknown } })?.response?.data;
      setToast(extractMessage(data, t('下单失败，请稍后重试')));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  /** 实际调用撤单接口 */
  const cancelConditional = async (order: ConditionalOrder) => {
    setCancelling(true);
    try {
      await apiClient.post(`/trade/order/${order.id}/cancel`);
      setToast(t('条件单已撤销'));
      setCancelTarget(null);
      await Promise.all([loadOrders(true), loadAccounts()]);
    } catch (error) {
      const payload = (error as { response?: { data?: unknown; status?: number } })?.response?.data;
      const status = (error as { response?: { status?: number } })?.response?.status;
      setToast(
        status === 409
          ? t('订单状态已变化，请刷新后重试')
          : extractMessage(payload, t('撤单失败，请稍后重试')),
      );
      setCancelTarget(null);
      await loadOrders(true);
    } finally {
      setCancelling(false);
    }
  };

  /** 点击撤单：撤单确认开启时弹二次确认，关闭时直接撤单 */
  const requestCancelConditional = (id: number) => {
    const order = conditionalOrders.find((item) => item.id === id);
    if (!order) return;
    if (cancelConfirm) {
      setCancelTarget(order);
      return;
    }
    void cancelConditional(order);
  };

  const toggleFullscreen = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await pageRef.current?.requestFullscreen?.();
  };

  const lastBar = bars.length > 0 ? bars[bars.length - 1] : null;
  const changePercent = Number(quote?.changePercent ?? 0);

  // 下单联动：当前品种持仓 → 图表开仓标识 + 倒计时；开仓时强制切回实时范围
  const activeOrder = useMemo(
    () => openOrders.find((order) => order.stockCode === symbol) ?? null,
    [openOrders, symbol],
  );
  useEffect(() => {
    if (!activeOrder) return;
    setPrefs((prev) => (prev.range === 'rt' ? prev : { ...prev, range: 'rt' }));
  }, [activeOrder]);

  // 最近 10 分钟内结算的订单 → 在图表上展示盈亏结果
  const recentOutcome = useMemo(() => {
    const candidate = closedOrders.find((order) => {
      if (order.stockCode !== symbol || order.result === 'pending') return false;
      const closeMs = new Date(order.closeTime).getTime();
      return Number.isFinite(closeMs) && now - closeMs <= 10 * 60 * 1000;
    });
    return candidate ?? null;
  }, [closedOrders, symbol, now]);

  const tradeMarker = activeOrder
    ? {
        entryPrice: Number(activeOrder.openPrice),
        entryTime: Math.floor(new Date(activeOrder.openTime).getTime() / 1000),
        tradeType: activeOrder.tradeType,
      }
    : null;
  const tradeCountdown = activeOrder ? formatCountdown(activeOrder.expectedCloseTime, now) : null;
  const tradeCountdownSeconds = activeOrder
    ? Math.max(0, Math.ceil((new Date(activeOrder.expectedCloseTime).getTime() - now) / 1000))
    : 0;
  // 未被「重新交易」关闭的近期结算结果，用于图表与下单面板联动展示
  const panelOutcome =
    !activeOrder &&
    recentOutcome &&
    !(outcomeDismissedAt && new Date(recentOutcome.closeTime).getTime() <= outcomeDismissedAt)
      ? recentOutcome
      : null;
  const tradeOutcome = panelOutcome
    ? {
        label: `${Number(panelOutcome.profitLoss) >= 0 ? '+' : ''}${format(panelOutcome.profitLoss)}`,
        tone: Number(panelOutcome.profitLoss) >= 0 ? ('up' as const) : ('down' as const),
        time: Math.floor(new Date(panelOutcome.closeTime).getTime() / 1000),
        price: Number(panelOutcome.closePrice),
      }
    : null;

  return (
    <div
      ref={pageRef}
      className="flex h-[calc(100vh-96px)] min-h-[620px] flex-col gap-3 p-1"
      style={{ background: 'var(--bg-base)' }}
    >
      {/* 顶部品种条 */}
      <div className="card flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        <div className="flex items-center gap-3">
          <SymbolPicker
            quotes={quotes}
            selected={symbol}
            hotCodes={hotCodes}
            onSelect={(code) => {
              setSymbol(code);
              setTab('positions');
            }}
          />
          <span className="tabular text-[15px] font-semibold">
            {quote ? Number(quote.price).toFixed(priceDecimals) : '--'}
          </span>
          <ChangeText value={changePercent} className="text-[11.5px]" />
          <span
            className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium"
            style={{ background: tradingStatus.bg, color: tradingStatus.color }}
            title={tradingStatus.hint}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'currentColor' }} />
            {tradingStatus.label}
          </span>
          <button
            type="button"
            onClick={() => setTab('info')}
            className="btn-ghost flex h-6 w-6 items-center justify-center"
            aria-label={t('品种信息')}
            title={t('查看品种信息')}
          >
            <Info size={13} />
          </button>
        </div>
        <div className="hidden items-center gap-3 text-[10.5px] sm:flex" style={{ color: 'var(--text-tertiary)' }}>
          <span>
            {t('最高价')} <span className="tabular">{quote ? Number(quote.high).toFixed(priceDecimals) : '--'}</span>
          </span>
          <span>
            {t('最低价')} <span className="tabular">{quote ? Number(quote.low).toFixed(priceDecimals) : '--'}</span>
          </span>
          <span>
            {t('开盘')} <span className="tabular">{quote ? Number(quote.open).toFixed(priceDecimals) : '--'}</span>
          </span>
        </div>

        {settingsOpen ? (
              <div className="fixed inset-0 z-[70]" onMouseDown={() => setSettingsOpen(false)}>
                <div
                  className="absolute inset-0"
                  style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(2px)' }}
                />
                <aside
                  className="animate-fade-in absolute end-0 top-0 flex h-full w-[360px] max-w-[92vw] flex-col border-s"
                  style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  <div
                    className="flex items-center gap-3 border-b px-5 py-4"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        background: 'linear-gradient(135deg, rgba(108,72,245,0.28), rgba(139,92,246,0.12))',
                        color: 'var(--brand-to)',
                        boxShadow: 'inset 0 0 0 1px rgba(139,92,246,0.28)',
                      }}
                    >
                      <Settings2 size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[15px] font-semibold">{t('图表设置')}</h2>
                      <p className="mt-0.5 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                        {t('改动即时生效，自动保存在本机')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      className="btn-ghost flex h-8 w-8 shrink-0 items-center justify-center"
                      aria-label={t('关闭图表设置')}
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
                    <section>
                      <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-[3px] rounded-full"
                            style={{ background: 'linear-gradient(180deg, var(--brand-from), var(--brand-to))' }}
                          />
                          <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>{t('涨跌颜色')}</span>
                        </div>
                        <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>{t('同步图表与盈亏颜色')}</span>
                      </div>
                      <TradeColorPicker />
                    </section>

                    <section>
                      <div className="mb-2 flex items-center gap-2">
                        <span
                          className="h-3 w-[3px] rounded-full"
                          style={{ background: 'linear-gradient(180deg, var(--brand-from), var(--brand-to))' }}
                        />
                        <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>{t('图表类型')}</span>
                      </div>
                      <div
                        className="flex gap-1 rounded-xl border p-1"
                        style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
                      >
                        {([
                          ['candle', '蜡烛'],
                          ['line', '折线'],
                          ['area', '面积'],
                        ] as const).map(([value, label]) => {
                          const active = prefs.type === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              onClick={() => setPrefs((prev) => ({ ...prev, type: value }))}
                              className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-medium transition-all"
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
                    </section>

                    <section>
                      <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-[3px] rounded-full"
                            style={{ background: 'linear-gradient(180deg, var(--brand-from), var(--brand-to))' }}
                          />
                          <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>{t('均线')}</span>
                        </div>
                        <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                          {prefs.ma.length > 0 ? t('已启用 {n} 条', { n: prefs.ma.length }) : t('未启用')}
                        </span>
                      </div>
                      <div
                        className="flex gap-1 rounded-xl border p-1"
                        style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
                      >
                        {[
                          { period: 5, color: '#f59e0b' },
                          { period: 10, color: '#60a5fa' },
                          { period: 20, color: '#a78bfa' },
                        ].map(({ period, color }) => {
                          const active = prefs.ma.includes(period);
                          return (
                            <button
                              key={period}
                              type="button"
                              onClick={() =>
                                setPrefs((prev) => ({
                                  ...prev,
                                  ma: active
                                    ? prev.ma.filter((item) => item !== period)
                                    : [...prev.ma, period].sort((a, b) => a - b),
                                }))
                              }
                              className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-medium transition-all"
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
                              <span
                                className="h-1.5 w-1.5 rounded-full transition-opacity"
                                style={{ background: color, opacity: active ? 1 : 0.35 }}
                              />
                              MA{period}
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    <section>
                      <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-[3px] rounded-full"
                            style={{ background: 'linear-gradient(180deg, var(--brand-from), var(--brand-to))' }}
                          />
                          <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>{t('显示项')}</span>
                        </div>
                        <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>{t('点击开关即时生效')}</span>
                      </div>
                      <div
                        className="divide-y overflow-hidden rounded-xl border"
                        style={{ background: 'var(--bg-panel-2)', borderColor: 'var(--border-subtle)' }}
                      >
                        {([
                          ['网格线', '显示价格与时间参考网格', 'grid'],
                          ['十字光标', '悬停查看对应 K 线 OHLC', 'crosshair'],
                          ['对数坐标', '按比例压缩大幅价格区间', 'log'],
                        ] as const).map(([label, hint, key]) => (
                          <label
                            key={key}
                            className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-[var(--bg-panel)]"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            <span className="min-w-0">
                              <span className="block text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                                {t(label)}
                              </span>
                              <span className="mt-0.5 block truncate text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                                {t(hint)}
                              </span>
                            </span>
                            <input
                              type="checkbox"
                              className="sr-only"
                              checked={prefs[key]}
                              onChange={(event) =>
                                setPrefs((prev) => ({ ...prev, [key]: event.target.checked }))
                              }
                            />
                            <span
                              className="relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full transition-all duration-200"
                              style={{
                                background: prefs[key]
                                  ? 'linear-gradient(90deg, var(--brand-from), var(--brand-to))'
                                  : 'var(--bg-base)',
                                boxShadow: prefs[key]
                                  ? '0 0 0 1px rgba(139,92,246,0.35)'
                                  : 'inset 0 0 0 1px var(--border-strong)',
                              }}
                            >
                              <span
                                className="absolute h-3 w-3 rounded-full bg-white shadow-sm transition-all duration-200"
                                style={{ left: prefs[key] ? 17 : 3, top: 3 }}
                              />
                            </span>
                          </label>
                        ))}
                      </div>
                    </section>

                    <section>
                      <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-[3px] rounded-full"
                            style={{ background: 'linear-gradient(180deg, var(--brand-from), var(--brand-to))' }}
                          />
                          <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>{t('交易设置')}</span>
                        </div>
                        <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>{t('同步设置页')}</span>
                      </div>
                      <div
                        className="overflow-hidden rounded-xl border"
                        style={{ background: 'var(--bg-panel-2)', borderColor: 'var(--border-subtle)' }}
                      >
                        <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                          <span className="min-w-0">
                            <span className="block text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                              {t('下单确认')}
                            </span>
                            <span className="mt-0.5 block truncate text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                              {t('选择一键开仓后，点击看涨/看跌将直接下单')}
                            </span>
                          </span>
                          <div className="flex shrink-0 rounded-lg p-0.5" style={{ background: 'var(--bg-base)' }}>
                            {[
                              { value: true, label: t('每次确认') },
                              { value: false, label: t('一键开仓') },
                            ].map((option) => (
                              <button
                                key={option.label}
                                type="button"
                                onClick={() => {
                                  setOrderConfirm(option.value);
                                  setOrderConfirmEnabled(option.value);
                                }}
                                className="rounded-md px-2 py-1 text-[10.5px] transition-colors"
                                style={
                                  orderConfirm === option.value
                                    ? {
                                        background: 'linear-gradient(135deg, rgba(108,72,245,0.32), rgba(139,92,246,0.14))',
                                        color: 'var(--text-primary)',
                                        boxShadow: 'inset 0 0 0 1px rgba(139,92,246,0.4)',
                                      }
                                    : { color: 'var(--text-tertiary)' }
                                }
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div
                          className="flex items-center justify-between gap-3 border-t px-3 py-2.5"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <span className="min-w-0">
                            <span className="block text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                              {t('撤单确认')}
                            </span>
                            <span className="mt-0.5 block truncate text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                              {t('选择一键撤单后，撤销条件单将不再弹出确认窗口')}
                            </span>
                          </span>
                          <div className="flex shrink-0 rounded-lg p-0.5" style={{ background: 'var(--bg-base)' }}>
                            {[
                              { value: true, label: t('每次确认') },
                              { value: false, label: t('一键撤单') },
                            ].map((option) => (
                              <button
                                key={option.label}
                                type="button"
                                onClick={() => {
                                  setCancelConfirm(option.value);
                                  setCancelConfirmEnabled(option.value);
                                }}
                                className="rounded-md px-2 py-1 text-[10.5px] transition-colors"
                                style={
                                  cancelConfirm === option.value
                                    ? {
                                        background: 'linear-gradient(135deg, rgba(108,72,245,0.32), rgba(139,92,246,0.14))',
                                        color: 'var(--text-primary)',
                                        boxShadow: 'inset 0 0 0 1px rgba(139,92,246,0.4)',
                                      }
                                    : { color: 'var(--text-tertiary)' }
                                }
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </section>
                  </div>
                </aside>
              </div>
            ) : null}
      </div>

      {/* 图表 + 下单 */}
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="card flex min-w-0 flex-1 flex-col p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex min-w-0 items-center gap-2 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              <span className="whitespace-nowrap text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                {quote ? productDisplayName(quote, language) : symbol}
              </span>
              <span className="whitespace-nowrap">{symbol}</span>
              <span>·</span>
              <span className="whitespace-nowrap" style={{ color: 'var(--brand-to)' }}>
                {t(RANGE_OPTIONS.find((option) => option.key === prefs.range)?.label ?? '')}
              </span>
              {lastBar ? (
                <span className="tabular hidden whitespace-nowrap xl:inline">
                  {t('开')} {lastBar.open.toFixed(priceDecimals)} {t('高')} {lastBar.high.toFixed(priceDecimals)} {t('低')}{' '}
                  {lastBar.low.toFixed(priceDecimals)} {t('收')} {lastBar.close.toFixed(priceDecimals)}
                </span>
              ) : null}
            </div>
          </div>
          <div className="mt-1 flex min-h-0 flex-1 gap-2">
            <SentimentRail data={sentiment} format={format} />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              {quotesStatus === 'error' ? (
                <div
                  className="mb-1 rounded-md px-2 py-1 text-[10px]"
                  style={{ background: 'rgba(239,68,68,0.12)', color: 'var(--down)' }}
                >
                  {t('行情连接中断，正在重连…')}
                </div>
              ) : null}
              <div className="min-h-0 flex-1">
                <CandleChart
                  data={bars}
                  loading={barsLoading}
                  chartType={prefs.type}
                  showGrid={prefs.grid}
                  showCrosshair={prefs.crosshair}
                  logScale={prefs.log}
                  maPeriods={prefs.ma}
                  decimals={priceDecimals}
                  trade={tradeMarker}
                  countdown={tradeCountdown}
                  outcome={tradeOutcome}
                  conditionalOrders={conditionalOrders.filter((order) => order.stockCode === symbol)}
                  onCancelConditional={requestCancelConditional}
                  futureRatio={prefs.range === 'rt' ? 0.25 : 0}
                  zoomable
                />
              </div>
            </div>
          </div>
          {/* 图表下方工具栏：时间范围切换（同 APP）与图表设置 */}
          <div
            className="mt-2 flex items-center justify-between gap-2 border-t px-1 pt-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-1">
              {RANGE_OPTIONS.map((item) => {
                const active = prefs.range === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setPrefs((prev) => ({ ...prev, range: item.key }))}
                    className="min-w-0 flex-1 rounded-full px-2 py-1 text-center text-[11px] font-medium transition-colors"
                    style={{
                      background: active
                        ? 'linear-gradient(135deg, var(--brand-from), var(--brand-to))'
                        : 'var(--bg-panel-2)',
                      color: active ? '#fff' : 'var(--text-tertiary)',
                      boxShadow: active ? '0 2px 8px rgba(108,72,245,0.35)' : 'none',
                    }}
                  >
                    <span className="block truncate">{t(item.label)}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                className="btn-ghost flex h-7 w-7 items-center justify-center"
                aria-label={t('图表设置')}
                title={t('图表设置')}
              >
                <Settings2 size={14} />
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="btn-ghost flex h-7 w-7 items-center justify-center"
                aria-label={t('全屏')}
                title={t('全屏')}
              >
                {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
            </div>
          </div>
        </div>

        <div className="w-[318px] shrink-0">
          <OrderPanel
            pendingOrders={conditionalOrders.filter((order) => order.stockCode === symbol)}
            onCancelConditional={requestCancelConditional}
            quote={quote}
            config={config}
            gate={gate}
            accounts={accounts}
            accountType={accountType}
            onAccountTypeChange={(type: AccountType) => setAccountType(type)}
            duration={duration}
            onDurationChange={(seconds) => {
              durationTouchedRef.current = true;
              setDuration(seconds);
            }}
            currencyCode={currencyCode}
            ratePerUsd={rate}
            amountStep={investmentStep}
            displayDecimals={2}
            format={format}
            submitting={submitting}
            resetToken={resetToken}
            activeOrder={activeOrder}
            countdown={tradeCountdownSeconds}
            completedOrder={panelOutcome}
            onResetTrade={() => {
              const dismissedAt = Date.now();
              setOutcomeDismissedAt(dismissedAt);
              try {
                localStorage.setItem(OUTCOME_DISMISSED_KEY, String(dismissedAt));
              } catch {
                // 隐私模式下写入失败时仅本次会话生效
              }
              // 重置下单表单（恢复默认投资额并清空确认态），避免按钮因金额为空而不可点击
              setResetToken((prev) => prev + 1);
            }}
            onSubmit={handleSubmit}
          />
        </div>
      </div>

      {/* 持仓 / 历史 / 品种信息（可拖拽调整高度 64–480px） */}
      <div className="relative shrink-0" style={{ height: panelHeight }}>
        <div
          onPointerDown={startResize}
          className="absolute -top-2 left-0 right-0 z-10 flex h-4 cursor-row-resize items-center justify-center"
          title={t('拖拽调整面板高度')}
        >
          <span className="h-1 w-10 rounded-full" style={{ background: 'var(--border-strong)' }} />
        </div>
        <PositionsPanel
          tab={tab}
          onTabChange={setTab}
          openOrders={openOrders}
          closedOrders={closedOrders}
          pendingOrders={conditionalOrders}
          onCancelConditional={requestCancelConditional}
          loading={ordersLoading}
          byCode={byCode}
          now={now}
          onOrderClick={(order) => setDrawerOrder(order)}
          info={info}
          infoLoading={infoLoading}
          config={config}
          gate={gate}
          format={format}
        />
      </div>

      {drawerOrder ? (
        <OrderDrawer
          order={drawerOrder}
          format={format}
          onClose={() => setDrawerOrder(null)}
          onChanged={() => {
            void loadOrders(true);
            void loadAccounts();
          }}
          onRetrade={(code) => {
            setDrawerOrder(null);
            setSymbol(code);
            setTab('positions');
          }}
        />
      ) : null}

      {/* 开仓成功：单次撒花 */}
      {openCelebration ? (
        <Confetti key={openCelebration} variant="open" onComplete={() => setOpenCelebration(0)} />
      ) : null}

      {/* 撤单二次确认（受「撤单确认」偏好控制） */}
      {cancelTarget ? (
        <div
          className="fixed inset-0 z-[86] flex items-center justify-center bg-black/60 p-4"
          onMouseDown={() => !cancelling && setCancelTarget(null)}
        >
          <div
            className="animate-fade-in w-full max-w-[340px] rounded-2xl border p-5"
            style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h3 className="text-[14px] font-semibold">{t('撤单确认')}</h3>
            <p className="mt-1.5 text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
              {t('确认撤销该条件单吗？')}
            </p>
            <div className="mt-3 space-y-1.5 text-[12px]">
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--text-tertiary)' }}>{t('交易品种')}</span>
                <span className="font-medium">{cancelTarget.stockCode}</span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--text-tertiary)' }}>{t('交易方向')}</span>
                <span className="font-medium">
                  {cancelTarget.tradeType === 'bull' ? t('看涨') : t('看跌')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--text-tertiary)' }}>{t('触发条件')}</span>
                <span className="tabular font-medium">
                  {cancelTarget.orderType === 'limit'
                    ? `${cancelTarget.tradeType === 'bull' ? '≥' : '≤'} ${Number(cancelTarget.triggerPrice ?? 0).toFixed(priceDecimals)}`
                    : cancelTarget.triggerTime
                      ? (() => {
                          const date = new Date(cancelTarget.triggerTime);
                          return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
                        })()
                      : '--'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--text-tertiary)' }}>{t('投资金额')}</span>
                <span className="tabular font-medium">{format(cancelTarget.investmentAmount)}</span>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn-ghost h-9 text-[12px]"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
              >
                {t('取消')}
              </button>
              <button
                type="button"
                className="flex h-9 items-center justify-center gap-1 rounded-lg border text-[12px] font-medium"
                style={{ borderColor: 'var(--down)', color: 'var(--down)' }}
                disabled={cancelling}
                onClick={() => void cancelConditional(cancelTarget)}
              >
                {cancelling ? <Loader2 size={13} className="animate-spin" /> : null}
                {t('确认撤单')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {settlement ? (
        <div className="fixed inset-0 z-[82] flex items-center justify-center bg-black/60 p-4">
          {/* 结算盈利：弹窗展示期间循环撒花，关闭即停止 */}
          {settlement.result === 'win' || Number(settlement.profitLoss) > 0 ? (
            <Confetti variant="win" loop />
          ) : null}
          <div
            className="animate-fade-in relative w-full max-w-[360px] rounded-2xl border px-5 pb-5 pt-7 text-center"
            style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
          >
            <button
              type="button"
              onClick={() => setSettlement(null)}
              aria-label={t('关闭')}
              className="absolute end-3 top-3 flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-tertiary)' }}
            >
              <X size={15} />
            </button>
            <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              {settlement.stockCode} · {settlement.tradeType === 'bull' ? t('看涨') : t('看跌')} · {format(settlement.investmentAmount)}
            </p>
            <p
              className="mt-1.5 text-[16px] font-semibold"
              style={{
                color:
                  settlement.result === 'win'
                    ? 'var(--up)'
                    : settlement.result === 'loss'
                      ? 'var(--down)'
                      : 'var(--text-primary)',
              }}
            >
              {settlement.result === 'win' ? t('交易盈利') : settlement.result === 'loss' ? t('交易亏损') : t('交易持平')}
            </p>
            <p
              className="mt-2 text-[30px] font-semibold leading-none tabular"
              style={{ color: Number(settlement.profitLoss) >= 0 ? 'var(--up)' : 'var(--down)' }}
            >
              {Number(settlement.profitLoss) >= 0 ? '+' : ''}
              {format(settlement.profitLoss)}
            </p>
            <p
              className="mt-4 rounded-xl px-3 py-2 text-[10.5px]"
              style={{ background: 'var(--bg-hover)', color: 'var(--text-tertiary)' }}
            >
              {t('开仓')} {settlement.openPrice ? Number(settlement.openPrice).toFixed(4) : '--'} · {t('平仓')}{' '}
              {settlement.closePrice ? Number(settlement.closePrice).toFixed(4) : '--'}
            </p>
            <button
              type="button"
              className="btn-primary mt-4 flex h-10 w-full items-center justify-center gap-1 text-[12.5px]"
              disabled={ackBusy}
              onClick={() => void acknowledgeSettlement()}
            >
              {ackBusy ? <Loader2 size={13} className="animate-spin" /> : null}
              {t('确认结果')}
            </button>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div
          className="animate-fade-in fixed bottom-6 left-1/2 z-[90] -translate-x-1/2 rounded-xl border px-4 py-2 text-[12px]"
          style={{
            background: 'var(--bg-panel)',
            borderColor: 'rgba(239,68,68,0.4)',
            color: 'var(--down)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
