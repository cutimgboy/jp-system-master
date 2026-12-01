import { useState, useEffect, useRef, useCallback } from 'react';
import { Share2, Settings2, ChevronRight } from 'lucide-react';
import { devWarnOnce } from '../../../utils/devLog';
import { KLineChart, type KLineData, type ChartType, type ConditionalMarker } from './KLineChart';
import { CandlePreview, TrendPreview, CheckBadge, resolvePreviewColors } from './ChartSettingsPreview';
import { API_BASE_URL, apiClient, extractData } from '../../../utils/api';
import { useTradeColors } from '../../../contexts/TradeColorContext';
import { getLocale, tx } from "../../../i18n/text";
import { formatPrice } from '../../../mock/marketData';

/** 图表时间维度：实时 | 近1周 | 近1月 | 近3月 | 近1年 */
export type ChartViewMode = 'rt' | 'w' | 'm' | '3m' | 'y';
const VIEW_MODES: Array<{ key: ChartViewMode; label: string }> = [
  { key: 'rt', label: '实时' },
  { key: 'w', label: '近1周' },
  { key: 'm', label: '近1月' },
  { key: '3m', label: '近3月' },
  { key: 'y', label: '近1年' },
];
/** 历史视图 → K 线周期 / 覆盖天数 / 单根秒数（分页时用于判定已到该 Tab 数据尽头） */
const HISTORY_CONFIG: Record<Exclude<ChartViewMode, 'rt'>, { interval: string; days: number; barSeconds: number }> = {
  w: { interval: '5m', days: 7, barSeconds: 300 },
  m: { interval: '15m', days: 30, barSeconds: 900 },
  '3m': { interval: '1h', days: 90, barSeconds: 3600 },
  y: { interval: '1d', days: 365, barSeconds: 86400 },
};
/** 实时视图左滑分页用：1s K 线 ≈ Tick 序列（后端仅保留当日 24h，回看窗口对齐） */
const RT_OLDER_CONFIG = { interval: '1s', days: 1 };
/** 单次分页条数（行情供应商 HTTP 单次最多 500 根） */
const PAGE_SIZE = 500;
/** 内存上限：超过后释放视野外远端（最右）数据节点，防止 OOM */
const MAX_HISTORY_POINTS = 5000;
interface TradingChartProps {
  countdown?: number; // 倒计时时间（秒）
  stockCode?: string; // 股票代码，默认为 AAPL.US
  productName?: string;
  onShare?: () => void;
  entryPrice?: number; // 买入价
  entryTime?: number; // 买入时间（秒）
  entryPointSequence?: number; // 买入点序号
  tradeType?: 'bull' | 'bear' | null; // 交易方向
  onPriceUpdate?: (price: number, time: number, sequence?: number) => void; // 价格更新回调
  onQuoteUpdate?: (quote: TradingQuoteSummary) => void; // 行情摘要更新回调
  onQuoteAvailableChange?: (available: boolean) => void; // 行情可用性回调：不可用期间禁用下单
  profitLoss?: number; // 交易收益
  showProfit?: boolean; // 是否显示收益
  paused?: boolean; // 休市/暂停交易：仅展示静态快照，不建立实时流
  /** 当前时间维度（受控：交易组件下单时强制切实时） */
  viewMode?: ChartViewMode;
  /** 当前图表类型（受控：实时视图不支持蜡烛图） */
  chartType?: ChartType;
  /** 待触发条件单标记：限价=触发价水平线，定时=触发时刻垂直线 */
  conditionalOrders?: ConditionalMarker[];
  onViewModeChange?: (mode: ChartViewMode) => void;
  onChartTypeChange?: (type: ChartType) => void;
}
export interface TradingQuoteSummary {
  price: number;
  change: number;
  changePercent: number;
  isUpTrend: boolean;
  time: number;
}

export function TradingChart({
  countdown,
  stockCode = 'AAPL.US',
  productName,
  onShare,
  entryPrice,
  entryTime,
  entryPointSequence,
  tradeType,
  onPriceUpdate,
  onQuoteUpdate,
  onQuoteAvailableChange,
  profitLoss,
  showProfit,
  paused,
  viewMode: viewModeProp = 'rt',
  chartType: chartTypeProp = 'area',
  conditionalOrders = [],
  onViewModeChange,
  onChartTypeChange
}: TradingChartProps) {
  const {
    getTrendTone,
    getProfitTone,
    getTradeTone,
    getToneBgClass,
    getToneColor,
    getToneTextClass,
    mode: tradeColorMode,
    setIsReversed: setTradeColorReversed
  } = useTradeColors();
  const [kLineData, setKLineData] = useState<KLineData[]>([]);
  const [currentPrice, setCurrentPrice] = useState(0);
  // 行情可用性：快照失败 / SSE 断线期间视为无有效行情（图表显示占位，交易侧禁用下单），恢复后自动置回
  const [quoteAvailable, setQuoteAvailable] = useState(false);
  // 买卖盘情绪（看涨/看跌比例条）：来自后端今日成交记录按买卖方向聚合的委托量占比；无数据时显示 --，不伪造 50/50
  const [sentiment, setSentiment] = useState<{ buyRatio: number | null; sellRatio: number | null; hasData: boolean }>({
    buyRatio: null,
    sellRatio: null,
    hasData: false,
  });
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const eventSourceRef = useRef<EventSource | null>(null);
  const pendingPointsRef = useRef<KLineData[]>([]);
  const flushTimerRef = useRef<number | null>(null);
  const latestPointRef = useRef<KLineData | null>(null);
  const kLineDataRef = useRef<KLineData[]>([]);
  const nextSequenceRef = useRef(0);
  const snapshotRetryRef = useRef<number | null>(null);
  // 行情可用性通知：仅状态翻转时回调，避免父组件频繁重渲染
  const quoteAvailableRef = useRef(false);
  const onQuoteAvailableChangeRef = useRef(onQuoteAvailableChange);
  onQuoteAvailableChangeRef.current = onQuoteAvailableChange;
  // 涨跌幅基准：始终取实时序列起点（历史分页前置数据不改变涨跌幅口径）
  const quoteBaseRef = useRef<KLineData | null>(null);
  const updateQuoteAvailable = (available: boolean) => {
    if (quoteAvailableRef.current === available) {
      return;
    }
    quoteAvailableRef.current = available;
    setQuoteAvailable(available);
    onQuoteAvailableChangeRef.current?.(available);
  };
  const withSequence = (point: KLineData): KLineData => {
    if (typeof point.sequence === 'number' && Number.isFinite(point.sequence)) {
      nextSequenceRef.current = Math.max(nextSequenceRef.current, point.sequence + 1);
      return point;
    }
    const sequence = nextSequenceRef.current;
    nextSequenceRef.current += 1;
    return {
      ...point,
      sequence
    };
  };
  const emitQuoteUpdate = (latestPoint: KLineData, _series: KLineData[]) => {
    const basePoint = quoteBaseRef.current ?? _series[0] ?? latestPoint;
    const change = latestPoint.price - basePoint.price;
    const changePercent = basePoint.price === 0 ? 0 : change / basePoint.price * 100;
    onPriceUpdate?.(latestPoint.price, latestPoint.time, latestPoint.sequence);
    onQuoteUpdate?.({
      price: latestPoint.price,
      change,
      changePercent,
      isUpTrend: change >= 0,
      time: latestPoint.time
    });
  };
  const flushPendingPoints = () => {
    const pending = pendingPointsRef.current;
    if (pending.length === 0) {
      return;
    }
    pendingPointsRef.current = [];
    const latestPoint = pending[pending.length - 1];
    latestPointRef.current = latestPoint;
    const updated = [...kLineDataRef.current, ...pending];
    // 实时序列保留 1 小时（3600 点）：30 分钟倒计时 + 缓冲的开仓点需完整保留，
    // 否则长周期倒计时后期开仓点被前端裁剪、开仓标识会消失
    const nextData = updated.length > 60 * 60 ? updated.slice(-60 * 60) : updated;
    kLineDataRef.current = nextData;
    setKLineData(nextData);
    setCurrentPrice(latestPoint.price);
    emitQuoteUpdate(latestPoint, nextData);
  };

  // SSE 连接实时数据（所有 Tab 下均保持连接：历史视图左滑时右侧最新价仍实时更新）
  useEffect(() => {
    // 只在浏览器环境中执行
    if (typeof window === 'undefined') {
      return;
    }
    let cancelled = false;

    // 切换股票时清空旧数据，并先按「行情不可用」处理直到快照成功
    setKLineData([]);
    setCurrentPrice(0);
    kLineDataRef.current = [];
    pendingPointsRef.current = [];
    latestPointRef.current = null;
    nextSequenceRef.current = 0;
    quoteBaseRef.current = null;
    historyCacheRef.current.clear();
    quoteAvailableRef.current = true; // 强制下方 update 产生一次 false 通知，重置父组件下单门禁
    updateQuoteAvailable(false);
    setConnectionStatus('connecting');

    const openStream = () => {
      const sseUrl = `${API_BASE_URL}/api/quote/stream/${stockCode}`;
      setConnectionStatus('connecting');
      const eventSource = new EventSource(sseUrl);
      eventSourceRef.current = eventSource;
      eventSource.onopen = () => {
        if (cancelled) return;
        setConnectionStatus('connected');
        // 流恢复 → 行情重新可用
        updateQuoteAvailable(true);
      };
      eventSource.onmessage = event => {
        try {
          const parsed = JSON.parse(event.data);
          // 处理 NestJS SSE 的双重嵌套格式
          const data = parsed.data || parsed;
          if (data.type === 'tick') {
            // 接收到新的 tick 数据
            const newDataPoint: KLineData = withSequence({
              time: data.time,
              price: data.price,
              volume: data.volume
            });
            const latestPoint = latestPointRef.current;
            if (latestPoint && newDataPoint.time < latestPoint.time) {
              return;
            }
            pendingPointsRef.current.push(newDataPoint);
            if (flushTimerRef.current === null) {
              flushTimerRef.current = window.setTimeout(() => {
                flushTimerRef.current = null;
                flushPendingPoints();
              }, 200);
            }
          }
        } catch (error) {
          devWarnOnce(tx("解析 SSE 数据失败:"), error, event.data);
        }
      };
      eventSource.onerror = error => {
        devWarnOnce(tx("SSE 连接错误:"), error);
        if (cancelled) return;
        setConnectionStatus('disconnected');
        // 断线期间价格可能停滞：按无有效行情处理（重连成功后自动恢复）
        updateQuoteAvailable(false);
        // 不主动 close：EventSource 会自动重连，恢复后 onopen 重新置回可用
      };
    };
    const loadSnapshot = async (): Promise<boolean> => {
      try {
        const response = await apiClient.get(`/api/quote/kline/${stockCode}`, {
          params: {
            interval: '1s',
            limit: 300
          }
        });
        const payload = extractData<{
          data?: KLineData[];
        } | KLineData[]>(response);
        const snapshot = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : [];
        if (cancelled) {
          return false;
        }
        if (snapshot.length === 0) {
          return false;
        }
        // 后端 K 线快照按时间降序返回（最新在前），而图表按升序（旧→新）消费；
        // 必须先排序成升序再分配序号，否则 sourceData 窗口切片错位、开仓点落在可见区外
        const ascending = [...snapshot].sort((a, b) => a.time - b.time);
        const sequencedSnapshot = ascending.map(withSequence);
        const latestPoint = sequencedSnapshot[sequencedSnapshot.length - 1];
        latestPointRef.current = latestPoint;
        quoteBaseRef.current = sequencedSnapshot[0];
        kLineDataRef.current = sequencedSnapshot;
        setKLineData(sequencedSnapshot);
        setCurrentPrice(latestPoint.price);
        emitQuoteUpdate(latestPoint, sequencedSnapshot);
        return true;
      } catch (error) {
        devWarnOnce(tx("加载K线快照失败:"), error);
        return false;
      }
    };
    const bootstrap = async () => {
      const hasSnapshot = await loadSnapshot();
      if (cancelled) {
        return;
      }
      if (!hasSnapshot) {
        // 快照失败：如实展示「行情暂不可用」占位并禁用下单，定期重试直到恢复（不切模拟行情）
        setConnectionStatus('disconnected');
        updateQuoteAvailable(false);
        snapshotRetryRef.current = window.setTimeout(() => {
          if (!cancelled) {
            void bootstrap();
          }
        }, 5000);
        return;
      }
      // 快照成功：休市品种仅展示静态快照（交易侧本就由休市门禁拦截）；
      // 非休市品种建立实时流，流可用才算行情可用
      if (paused) {
        setConnectionStatus('disconnected');
        updateQuoteAvailable(true);
        return;
      }
      openStream();
    };
    void bootstrap();

    // 轮询买卖盘情绪（看涨/看跌比例）：买一占比 = 买方向委托量 / (买方向 + 卖方向委托量)，今日成交记录聚合
    const loadSentiment = async () => {
      try {
        const response = await apiClient.get(`/api/quote/sentiment/${stockCode}`);
        const payload = extractData<{ buyRatio?: number; sellRatio?: number; hasData?: boolean }>(response);
        if (cancelled || !payload) return;
        if (payload.hasData) {
          setSentiment({
            buyRatio: Number(payload.buyRatio ?? 0),
            sellRatio: Number(payload.sellRatio ?? 0),
            hasData: true,
          });
        } else {
          // 后端明确无成交数据：显示 -- 占位，不伪造 50/50
          setSentiment({
            buyRatio: null,
            sellRatio: null,
            hasData: false,
          });
        }
      } catch (error) {
        devWarnOnce(tx("获取买卖盘情绪失败:"), error);
      }
    };
    void loadSentiment();
    const sentimentTimer = window.setInterval(loadSentiment, 3000);

    // 清理函数
    return () => {
      cancelled = true;
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
      window.clearInterval(sentimentTimer);
      if (snapshotRetryRef.current !== null) {
        window.clearTimeout(snapshotRetryRef.current);
        snapshotRetryRef.current = null;
      }
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingPointsRef.current = [];
    };
  }, [stockCode, paused]);
  const isUpTrend = kLineData.length > 1 && currentPrice >= kLineData[0].price;
  const trendTone = getTrendTone(isUpTrend);
  const bullTone = getTradeTone('bull');
  const bearTone = getTradeTone('bear');
  const hasQuote = quoteAvailable && kLineData.length > 0 && currentPrice > 0;
  const hasSentiment = sentiment.hasData && sentiment.buyRatio !== null && sentiment.sellRatio !== null;
  const firstPrice = kLineData[0]?.price ?? 0;

  // ==================== 图表视图（Tab / 图表类型 / 历史分页） ====================
  // 实时视图不支持蜡烛图：渲染兜底降级为面积图（状态层由父组件/设置面板负责纠正）
  const effectiveChartType: ChartType = viewModeProp === 'rt' && chartTypeProp === 'candle' ? 'area' : chartTypeProp;
  // 历史数据缓存（前端内存）：切换 Tab 再切回无需重新请求
  const historyCacheRef = useRef<Map<string, { data: KLineData[]; hasAll: boolean }>>(new Map());
  const [historyData, setHistoryData] = useState<KLineData[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [following, setFollowing] = useState(true);
  const [followSignal, setFollowSignal] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2000);
  }, []);
  useEffect(() => () => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
  }, []);
  const activeConfig = viewModeProp === 'rt' ? null : HISTORY_CONFIG[viewModeProp];
  const activeData = viewModeProp === 'rt' ? kLineData : (historyData ?? []);

  // 切换 Tab / 品种：优先读内存缓存，未命中拉取第一页（500 根）
  useEffect(() => {
    if (viewModeProp === 'rt') {
      setHistoryData(null);
      setHistoryLoading(false);
      return;
    }
    const cacheKey = `${stockCode}:${viewModeProp}`;
    const cached = historyCacheRef.current.get(cacheKey);
    if (cached) {
      setHistoryData(cached.data);
      setHistoryLoading(false);
      return;
    }
    let cancelled = false;
    setHistoryData(null);
    setHistoryLoading(true);
    const cfg = HISTORY_CONFIG[viewModeProp];
    (async () => {
      try {
        const response = await apiClient.get(`/api/quote/kline/${stockCode}`, {
          params: { interval: cfg.interval, limit: PAGE_SIZE }
        });
        const payload = extractData<{ data?: KLineData[]; hasMore?: boolean } | KLineData[]>(response);
        const rows = (Array.isArray(payload) ? payload : payload?.data ?? [])
          .map(row => ({
            time: Number(row.time),
            open: row.open != null ? Number(row.open) : undefined,
            high: row.high != null ? Number(row.high) : undefined,
            low: row.low != null ? Number(row.low) : undefined,
            close: row.close != null ? Number(row.close) : undefined,
            price: Number(row.price ?? row.close ?? 0),
            volume: row.volume != null ? Number(row.volume) : undefined,
          }))
          .filter(row => Number.isFinite(row.time) && row.price > 0)
          .sort((a, b) => a.time - b.time);
        if (cancelled) return;
        const rangeStartSec = Math.floor(Date.now() / 1000) - cfg.days * 86400;
        const hasAll = rows.length < PAGE_SIZE || rows[0]?.time <= rangeStartSec;
        historyCacheRef.current.set(cacheKey, { data: rows, hasAll });
        setHistoryData(rows);
      } catch (error) {
        devWarnOnce(tx("加载历史K线失败:"), error);
        if (!cancelled) showToast(tx("数据加载失败，请稍后重试"));
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [viewModeProp, stockCode, showToast]);

  // 左滑分页加载更早数据（实时 Tab 分页 1s Tick，历史 Tab 分页对应周期 K 线），防抖 200ms
  const loadingOlderRef = useRef(false);
  const lastOlderFetchAtRef = useRef(0);
  const loadOlder = useCallback(async () => {
    if (loadingOlderRef.current) return;
    const now = Date.now();
    if (now - lastOlderFetchAtRef.current < 200) return;
    lastOlderFetchAtRef.current = now;
    const cacheKey = `${stockCode}:${viewModeProp}`;
    const cached = historyCacheRef.current.get(cacheKey);
    if (!cached || cached.data.length === 0) return;
    if (cached.hasAll) {
      showToast(tx("已加载全部数据"));
      return;
    }
    loadingOlderRef.current = true;
    try {
      const cfg = viewModeProp === 'rt' ? RT_OLDER_CONFIG : HISTORY_CONFIG[viewModeProp];
      const endTime = cached.data[0].time;
      const response = await apiClient.get(`/api/quote/kline/${stockCode}`, {
        params: { interval: cfg.interval, limit: PAGE_SIZE, end_time: endTime }
      });
      const payload = extractData<{ data?: KLineData[]; hasMore?: boolean } | KLineData[]>(response);
      const rows = (Array.isArray(payload) ? payload : payload?.data ?? [])
        .map(row => ({
          time: Number(row.time),
          open: row.open != null ? Number(row.open) : undefined,
          high: row.high != null ? Number(row.high) : undefined,
          low: row.low != null ? Number(row.low) : undefined,
          close: row.close != null ? Number(row.close) : undefined,
          price: Number(row.price ?? row.close ?? 0),
          volume: row.volume != null ? Number(row.volume) : undefined,
        }))
        .filter(row => Number.isFinite(row.time) && row.price > 0 && row.time < endTime)
        .sort((a, b) => a.time - b.time);
      const rangeStartSec = Math.floor(Date.now() / 1000) - cfg.days * 86400;
      const hasAll = rows.length < PAGE_SIZE || payload && !Array.isArray(payload) && payload.hasMore === false || rows[0]?.time <= rangeStartSec;
      const existingTimes = new Set(cached.data.map(point => point.time));
      const older = rows.filter(row => !existingTimes.has(row.time));
      let merged = [...older, ...cached.data];
      // 内存上限：释放最右侧（视野外最新端）远端数据节点，防止 OOM
      if (merged.length > MAX_HISTORY_POINTS) {
        merged = merged.slice(merged.length - MAX_HISTORY_POINTS);
      }
      const nextCache = { data: merged, hasAll };
      historyCacheRef.current.set(cacheKey, nextCache);
      setHistoryData(merged);
      if (hasAll) showToast(tx("已加载全部数据"));
    } catch (error) {
      devWarnOnce(tx("加载历史K线失败:"), error);
      showToast(tx("数据加载失败，请稍后重试"));
    } finally {
      loadingOlderRef.current = false;
    }
  }, [stockCode, viewModeProp, showToast]);

  // 实时视图左滑分页：历史 Tick 前置进实时序列缓存（kLineData 由 SSE 流独立维护，
  // 这里把分页结果并入独立缓存，切回实时 Tab 时展示缓存 + 继续实时追加）
  // 简化实现：实时 Tab 的左滑分页数据并入 kLineDataRef 前端序列（保留 quoteBase 不变）
  const loadOlderRealtime = useCallback(async () => {
    if (loadingOlderRef.current) return;
    const now = Date.now();
    if (now - lastOlderFetchAtRef.current < 200) return;
    lastOlderFetchAtRef.current = now;
    const current = kLineDataRef.current;
    if (current.length === 0 || current.length >= 4000) {
      if (current.length >= 4000) showToast(tx("已加载全部数据"));
      return;
    }
    loadingOlderRef.current = true;
    try {
      const endTime = current[0].time;
      const response = await apiClient.get(`/api/quote/kline/${stockCode}`, {
        params: { interval: RT_OLDER_CONFIG.interval, limit: PAGE_SIZE, end_time: endTime }
      });
      const payload = extractData<{ data?: KLineData[]; hasMore?: boolean } | KLineData[]>(response);
      const rows = (Array.isArray(payload) ? payload : payload?.data ?? [])
        .map(row => ({ time: Number(row.time), price: Number(row.price ?? row.close ?? 0), volume: row.volume != null ? Number(row.volume) : undefined }))
        .filter(row => Number.isFinite(row.time) && row.price > 0 && row.time < endTime)
        .sort((a, b) => a.time - b.time);
      const rangeStartSec = Math.floor(Date.now() / 1000) - RT_OLDER_CONFIG.days * 86400;
      const hasAll = rows.length < PAGE_SIZE || rows[0]?.time <= rangeStartSec;
      if (rows.length > 0) {
        const older = rows.map(withSequence);
        const merged = [...older, ...kLineDataRef.current];
        kLineDataRef.current = merged;
        setKLineData(merged);
        // 涨跌幅基准保持不变（quoteBaseRef 不更新），展示口径稳定
      }
      if (hasAll) showToast(tx("已加载全部数据"));
    } catch (error) {
      devWarnOnce(tx("加载历史K线失败:"), error);
      showToast(tx("数据加载失败，请稍后重试"));
    } finally {
      loadingOlderRef.current = false;
    }
  }, [stockCode, showToast]);
  const handleNeedOlder = useCallback(() => {
    if (viewModeProp === 'rt') {
      void loadOlderRealtime();
    } else {
      void loadOlder();
    }
  }, [viewModeProp, loadOlder, loadOlderRealtime]);

  // Tab 切换：切回实时时若蜡烛图 → 自动降级面积图（实时视图仅支持折线/面积图）
  const handleViewModeChange = (mode: ChartViewMode) => {
    if (mode === viewModeProp) return;
    onViewModeChange?.(mode);
    if (mode === 'rt' && chartTypeProp === 'candle') {
      onChartTypeChange?.('area');
    }
  };
  // 设置面板：图表类型单选（实时视图下蜡烛图置灰，点击提示）
  const handleChartTypeSelect = (type: ChartType) => {
    if (viewModeProp === 'rt' && type === 'candle') {
      showToast(tx("实时视图仅支持折线/面积图"));
      return;
    }
    onChartTypeChange?.(type);
    setShowSettings(false);
  };
  // 金融图表保持 LTR（行业惯例：阿语 App 图表不镜像，见方案 §1.3）
  return <div dir="ltr" className="relative bg-[#09090b] h-[62vh] min-h-[440px] pb-4">
      {/* Overlaid Trading Pair Title and Price Info */}
      <div className="absolute top-0 start-0 end-0 z-10 px-4 pt-4 pb-2">
        <div className="flex items-start justify-between mb-3">
          <div>
            <div className="flex items-center gap-2">
              <div className="max-w-[190px] truncate text-[20px] font-bold tracking-tight text-white">
                {productName || stockCode}
              </div>
              {/* 品种名称右侧分享入口（方案 v2.0 场景 1） */}
              {onShare && <button onClick={onShare} aria-label={tx("分享")} className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/5 text-[#8a8a93] transition-colors hover:bg-white/10 hover:text-white active:scale-95">
                  <Share2 size={14} />
                </button>}
            </div>
            <div className="text-[#8a8a93] text-[12px] mt-1 flex items-center gap-2">
              <span className={`w-1.5 h-1.5 rounded-full ${paused ? 'bg-[#8a8a93]' : connectionStatus === 'connected' ? 'bg-[#10b981] animate-pulse' : connectionStatus === 'connecting' ? 'bg-yellow-400 animate-pulse' : 'bg-red-400'}`}></span>
              {paused ? tx("休市中") : connectionStatus === 'connected' ? tx("交易中") : connectionStatus === 'connecting' ? tx("连接中...") : quoteAvailable ? tx("已断开") : tx("行情暂不可用")} {!paused && quoteAvailable ? new Date().toLocaleString(getLocale(), {
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit'
            }) : null}
            </div>
          </div>
          <div className="text-end flex flex-col items-end">
            <div className={`text-[24px] font-bold font-mono leading-none tracking-tight ${hasQuote ? getToneTextClass(trendTone) : 'text-[#8a8a93]'}`}>
              {hasQuote ? formatPrice(currentPrice) : '--'}
            </div>
            <div className={`text-[13px] font-medium mt-1 ${hasQuote ? getToneTextClass(trendTone) : 'text-[#8a8a93]'}`}>
              {hasQuote ? `${currentPrice >= firstPrice ? '+' : ''}${formatPrice(currentPrice - firstPrice)} ${currentPrice >= firstPrice ? '+' : ''}${((currentPrice - firstPrice) / firstPrice * 100).toFixed(2)}%` : '--'}
            </div>
          </div>
        </div>
        {/* 时间维度 Tab 栏已移至图表下方（见下方 Tab 层），头部仅保留标题与价格，避免挤压画布 */}
      </div>

      {/* Chart：行情不可用时如实显示占位，不使用模拟行情 */}
      <div className="absolute inset-0 pt-[84px] pb-[92px] flex items-center justify-center">
        {hasQuote || historyData && historyData.length > 0 ? <KLineChart data={activeData} currentPrice={currentPrice} countdownTime={countdown} entryPrice={entryPrice} entryTime={entryTime} entryPointSequence={entryPointSequence} tradeType={tradeType} profitLoss={profitLoss} showProfit={showProfit} chartType={effectiveChartType} isRealtime={viewModeProp === 'rt'} barSeconds={activeConfig?.barSeconds ?? 1} followSignal={followSignal} onFollowChange={setFollowing} onNeedOlder={handleNeedOlder} conditionalOrders={conditionalOrders} getTrendColor={isUp => getToneColor(getTrendTone(isUp))} getProfitColor={value => getToneColor(getProfitTone(value))} getTradeColor={type => getToneColor(getTradeTone(type))} /> : <div className="flex flex-col items-center gap-2 text-[#8a8a93]">
            <svg className="h-8 w-8 opacity-40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 3v18h18" />
              <path d="m7 14 4-4 4 3 5-6" />
            </svg>
            <span className="text-[14px]">{historyLoading ? tx("加载中...") : connectionStatus === 'connecting' ? tx("连接中...") : tx("行情暂不可用，请稍后重试")}</span>
          </div>}
        {/* 历史视图加载中指示 */}
        {historyLoading && activeData.length > 0 && <div className="absolute top-3 end-3 z-10 rounded-full bg-black/60 px-3 py-1 text-[11px] text-white/70">
            {tx("加载中...")}
          </div>}
        {/* 实时视图：用户左滑离开最右侧时提供「回到实时」悬浮按钮 */}
        {viewModeProp === 'rt' && !following && hasQuote && <button onClick={() => setFollowSignal(signal => signal + 1)} className="absolute bottom-2 end-4 z-10 flex items-center gap-1 rounded-full bg-[#1a1a24]/95 border border-white/10 px-3 py-1.5 text-[12px] font-medium text-white shadow-[0_4px_12px_rgba(0,0,0,0.4)] active:scale-95">
            {tx("回到实时")}
            <ChevronRight className="rtl:rotate-180" size={13}  />
          </button>}
        {/* 轻提示（已加载全部数据 / 失败重试 / 实时视图限制） */}
        {toast && <div className="absolute start-1/2 top-1/2 z-20 -translate-x-1/2 rtl:translate-x-1/2 -translate-y-1/2 rounded-full bg-black/80 px-4 py-2 text-[13px] text-white/90 whitespace-nowrap">
            {toast}
          </div>}
      </div>

      {/* 时间维度 Tab 栏：实时 | 近1周 | 近1月 | 近3月 | 近1年 + 右侧固定设置入口
          置于图表下方（买卖情绪条上方），不占用图表上方空间；
          色块样式：选中项主色实底突出，未选中项弱化底色/文字；
          五个色块 flex 均分剩余宽度（flex-1 + truncate），长语言标签（如越南语）下
          也不会超出容器宽度；设置按钮固定尺寸 shrink-0 */}
      <div className="absolute bottom-[52px] start-0 end-0 z-10 flex items-center gap-1 overflow-hidden px-4 pb-1">
        {VIEW_MODES.map(mode => <button key={mode.key} onClick={() => handleViewModeChange(mode.key)} className={`h-[26px] min-w-0 flex-1 truncate rounded-full px-2 text-center text-[11px] leading-none transition-colors ${viewModeProp === mode.key ? 'bg-[#6c48f5] font-semibold text-white shadow-[0_2px_8px_rgba(108,72,245,0.4)]' : 'bg-white/[0.06] font-normal text-white/40 hover:bg-white/[0.1] hover:text-white/60 active:bg-white/[0.12]'}`}>
            <span className="block truncate text-[11px]">{tx(mode.label)}</span>
          </button>)}
        <button aria-label={tx("图表设置")} onClick={() => setShowSettings(true)} className="ms-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.08] text-white/80 shadow-[0_2px_10px_rgba(0,0,0,0.4)] transition hover:bg-white/15 hover:text-white active:scale-95">
          <Settings2 size={14} />
        </button>
      </div>

      {/* Bull/Bear Progress Bar：买卖盘情绪（买一/卖一委托量占比），无数据时显示 -- 占位 */}
      <div className="absolute bottom-0 start-0 end-0 px-4 pb-3 pt-2 z-10">
        <div className="flex justify-between text-[12px] font-medium mb-2 px-1">
          <span className={getToneTextClass(bullTone)}>{tx("看涨")} {hasSentiment ? `${sentiment.buyRatio!.toFixed(2)}%` : '--'}</span>
          <span className={getToneTextClass(bearTone)}>{hasSentiment ? `${sentiment.sellRatio!.toFixed(2)}% ` : '-- '}{tx("看跌")}</span>
        </div>
        {hasSentiment ? <div className="h-[6px] w-full bg-[#1a1a24] rounded-full overflow-hidden flex">
            <div className={`${getToneBgClass(bullTone)} h-full transition-all duration-500`} style={{
          width: `${sentiment.buyRatio}%`
        }}></div>
            <div className={`${getToneBgClass(bearTone)} h-full transition-all duration-500`} style={{
          width: `${sentiment.sellRatio}%`
        }}></div>
          </div> : <div className="h-[6px] w-full bg-[#1a1a24] rounded-full" />}
      </div>

      {/* 图表设置底部弹窗：涨跌颜色 / 图表类型（即时生效） */}
      {showSettings && <div className="fixed inset-0 z-[70]" onClick={() => setShowSettings(false)}>
          <div className="absolute inset-0 bg-black/50" />
          <div className="absolute bottom-0 start-0 end-0 rounded-t-[20px] bg-[#14141c] p-5 pb-8 shadow-[0_-10px_40px_rgba(0,0,0,0.5)]" onClick={event => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-white">{tx("图表设置")}</h3>
              <button type="button" aria-label={tx("关闭")} onClick={() => setShowSettings(false)} className="flex h-8 w-8 items-center justify-center rounded-full text-white/50 transition hover:bg-white/5">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
            {/* 涨跌颜色（单选，即时生效）：迷你蜡烛预览图 + 文字，选中卡片高亮描边 */}
            <div className="mb-5">
              <div className="mb-2.5 text-[13px] text-[#8a8a93]">{tx("涨跌颜色")}</div>
              <div className="grid grid-cols-2 gap-3">
                {[{ key: 'red-up-green-down', label: '红涨绿跌', reversed: false }, { key: 'red-down-green-up', label: '绿涨红跌', reversed: true }].map(option => {
                  const selected = tradeColorMode === option.key;
                  const preview = resolvePreviewColors(option.reversed);
                  return <button key={option.key} type="button" onClick={() => setTradeColorReversed(option.reversed)} className={`relative flex flex-col items-center gap-2.5 rounded-2xl border px-3 py-3.5 transition ${selected ? 'border-[#6c48f5] bg-[#6c48f5]/[0.12]' : 'border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] active:scale-[0.98]'}`}>
                      {selected && <CheckBadge />}
                      <CandlePreview upColor={preview.up} downColor={preview.down} />
                      <span className={`text-[13px] font-medium ${selected ? 'text-white' : 'text-white/50'}`}>{tx(option.label)}</span>
                    </button>;
                })}
              </div>
            </div>
            {/* 图表类型（单选，即时生效；实时视图下蜡烛图不可用）：缩略图预览卡片 */}
            <div>
              <div className="mb-2.5 text-[13px] text-[#8a8a93]">{tx("图表类型")}{viewModeProp === 'rt' ? <span className="ms-2 text-[11px] text-white/40">{tx("实时视图仅支持折线/面积图")}</span> : null}</div>
              <div className="grid grid-cols-3 gap-3">
                {[{ key: 'candle', label: '蜡烛图' }, { key: 'area', label: '面积图' }, { key: 'line', label: '折线图' }].map(option => {
                  const unavailable = viewModeProp === 'rt' && option.key === 'candle';
                  const selected = chartTypeProp === option.key && !unavailable;
                  const preview = resolvePreviewColors(tradeColorMode === 'red-down-green-up');
                  return <button key={option.key} type="button" onClick={() => handleChartTypeSelect(option.key as ChartType)} className={`relative flex flex-col items-center gap-2.5 rounded-2xl border px-2 py-3.5 transition ${unavailable ? 'border-white/[0.08] bg-white/[0.02] opacity-40' : selected ? 'border-[#6c48f5] bg-[#6c48f5]/[0.12]' : 'border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] active:scale-[0.98]'}`}>
                      {selected && <CheckBadge />}
                      {option.key === 'candle'
                        ? <CandlePreview upColor={preview.up} downColor={preview.down} />
                        : <TrendPreview type={option.key as 'area' | 'line'} upColor={preview.up} />}
                      <span className={`text-[13px] font-medium ${selected ? 'text-white' : 'text-white/50'}`}>{tx(option.label)}</span>
                    </button>;
                })}
              </div>
            </div>
          </div>
        </div>}
    </div>;
}
