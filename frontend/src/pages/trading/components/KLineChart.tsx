import { useEffect, useRef, useState } from 'react';
import { tx } from "../../../i18n/text";
import { getCurrentDisplayCurrency } from '../../../utils/currencies';
import { formatPrice } from '../../../mock/marketData';
export interface KLineData {
  time: number;
  price: number;
  sequence?: number;
  volume?: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
}
export type ChartType = 'candle' | 'area' | 'line';
/** 待触发条件单标记（限价=触发价水平线；定时=触发时刻垂直线） */
export interface ConditionalMarker {
  id: number;
  orderType: 'limit' | 'time';
  tradeType: 'bull' | 'bear';
  triggerPrice?: number | null;
  triggerTime?: string | null;
}
interface KLineChartProps {
  data: KLineData[];
  width?: number;
  height?: number;
  currentPrice?: number;
  countdownTime?: number;
  entryPrice?: number;
  entryTime?: number;
  entryPointSequence?: number;
  tradeType?: 'bull' | 'bear' | null;
  profitLoss?: number;
  showProfit?: boolean;
  getTrendColor?: (isUp: boolean) => string;
  getProfitColor?: (value: number) => string;
  getTradeColor?: (tradeType: 'bull' | 'bear') => string;
  /** 图表类型：蜡烛图 / 面积图 / 折线图（实时视图仅支持折线/面积） */
  chartType?: ChartType;
  /** 是否实时视图（实时视图有脉冲头/倒计时/开仓标注；历史视图为静态窗口） */
  isRealtime?: boolean;
  /** 历史视图单根 K 线的秒数（决定横轴时间标签格式），实时视图可省略 */
  barSeconds?: number;
  /** 外部递增该值时强制回到最右（跟随最新价），如「回到实时」按钮 */
  followSignal?: number;
  /** 跟随状态变化回调：false = 用户已平移离开最右侧（实时视图据此显示「回到实时」按钮） */
  onFollowChange?: (following: boolean) => void;
  /** 最左可见数据逼近左端时触发（父组件负责防抖分页加载） */
  onNeedOlder?: () => void;
  /** 待触发条件单标记：限价=触发价水平虚线，定时=触发时刻垂直虚线 */
  conditionalOrders?: ConditionalMarker[];
}
type CanvasPoint = KLineData & {
  x: number;
  y: number;
  drawPrice: number;
};
type CanvasSize = {
  width: number;
  height: number;
};
type EntryAnchor = {
  key: string;
  point: KLineData | null;
};
type ChartRenderState = {
  data: KLineData[];
  canvasSize: CanvasSize;
  currentPrice?: number;
  countdownTime?: number;
  entryPrice?: number;
  entryTime?: number;
  entryPointSequence?: number;
  tradeType?: 'bull' | 'bear' | null;
  profitLoss?: number;
  showProfit: boolean;
  chartType: ChartType;
  isRealtime: boolean;
  barSeconds: number;
  getTrendColor: (isUp: boolean) => string;
  getProfitColor: (value: number) => string;
  getTradeColor: (tradeType: 'bull' | 'bear') => string;
  conditionalOrders: ConditionalMarker[];
};
const MAX_CHART_SLOTS = 70;
const FIXED_HEAD_INDEX = 42;
// 实时跟随态动态时间窗口：开仓点距今越久，可视范围越大，保证 15s~30min 倒计时的
// 开仓标识在倒计时结束前后始终处于可视区内（实时 1 数据点 = 1 秒）。
const RT_MIN_VISIBLE_SECONDS = FIXED_HEAD_INDEX; // 42s：短周期保持现有展示体验
const RT_MAX_VISIBLE_SECONDS = 30 * 60 + 60;     // 30 分钟 + 60s 缓冲
const RT_ENTRY_BUFFER_SECONDS = 20;              // 开仓点左侧预留缓冲，避免图标贴边/被遮挡
const HEAD_RATIO = FIXED_HEAD_INDEX / MAX_CHART_SLOTS; // 0.6：头部固定在可视区 60% 处，右侧留价格标签空间
const TRANSITION_MS = 850;
const FRAME_INTERVAL_MS = 1000 / 30;
const DEFAULT_RED = '#ef4444';
const DEFAULT_GREEN = '#10b981';
const defaultTrendColor = (isUp: boolean) => isUp ? DEFAULT_RED : DEFAULT_GREEN;
const defaultProfitColor = (value: number) => value >= 0 ? DEFAULT_RED : DEFAULT_GREEN;
const defaultTradeColor = (tradeType: 'bull' | 'bear') => tradeType === 'bull' ? DEFAULT_RED : DEFAULT_GREEN;
/** 秒级时间戳 → 时:分（条件单标记标签用） */
function formatHourMinute(timestampSeconds: number) {
  const date = new Date(timestampSeconds * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}
function getEntryAnchorKey(
  entryPrice: number | undefined,
  entryTime: number | undefined,
  entryPointSequence: number | undefined,
  tradeType: 'bull' | 'bear' | null | undefined
) {
  if (typeof entryPrice !== 'number' || typeof entryTime !== 'number' || !tradeType) {
    return null;
  }
  return `${tradeType}:${entryTime}:${entryPrice}:${entryPointSequence ?? 'no-sequence'}`;
}
function resolveEntryAnchorPoint(
  data: KLineData[],
  entryTime: number,
  entryPrice: number,
  entryPointSequence: number | undefined
) {
  if (typeof entryPointSequence === 'number' && Number.isFinite(entryPointSequence)) {
    const sequencedPoint = data.find(point => point.sequence === entryPointSequence) ?? null;
    if (sequencedPoint && Math.abs(sequencedPoint.time - entryTime) <= 2) {
      return sequencedPoint;
    }
  }
  let closest: KLineData | null = null;
  let closestTimeDistance = Number.POSITIVE_INFINITY;
  let closestPriceDistance = Number.POSITIVE_INFINITY;
  data.forEach(point => {
    const timeDistance = Math.abs(point.time - entryTime);
    const priceDistance = Math.abs(point.price - entryPrice);
    if (timeDistance < closestTimeDistance || timeDistance === closestTimeDistance && priceDistance <= closestPriceDistance) {
      closest = point;
      closestTimeDistance = timeDistance;
      closestPriceDistance = priceDistance;
    }
  });
  return closest && closestTimeDistance <= 2 ? closest : null;
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
function drawSmoothLine(ctx: CanvasRenderingContext2D, points: CanvasPoint[]) {
  if (points.length === 0) {
    return;
  }
  ctx.moveTo(points[0].x, points[0].y);
  if (points.length === 1) {
    return;
  }
  for (let i = 0; i < points.length - 1; i += 1) {
    const previous = points[Math.max(0, i - 1)];
    const current = points[i];
    const next = points[i + 1];
    const following = points[Math.min(points.length - 1, i + 2)];
    ctx.bezierCurveTo(
      current.x + (next.x - previous.x) / 6,
      current.y + (next.y - previous.y) / 6,
      next.x - (following.x - current.x) / 6,
      next.y - (following.y - current.y) / 6,
      next.x,
      next.y
    );
  }
}
function drawTradeIcon(ctx: CanvasRenderingContext2D, x: number, y: number, isBull: boolean, color: string) {
  ctx.save();
  // 整体放大 1.2 倍绘制，避免方向标识在图上显得局促/被压缩
  ctx.translate(x, y);
  ctx.scale(1.2, 1.2);
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (isBull) {
    ctx.moveTo(-5.5, 3.5);
    ctx.lineTo(-1.5, -0.5);
    ctx.lineTo(1.5, 2.5);
    ctx.lineTo(6, -4);
    ctx.moveTo(2, -4);
    ctx.lineTo(6, -4);
    ctx.lineTo(6, 0);
  } else {
    ctx.moveTo(-5.5, -3.5);
    ctx.lineTo(-1.5, 0.5);
    ctx.lineTo(1.5, -2.5);
    ctx.lineTo(6, 4);
    ctx.moveTo(2, 4);
    ctx.lineTo(6, 4);
    ctx.lineTo(6, 0);
  }
  ctx.stroke();
  ctx.restore();
}
function drawEntryDot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}
function hasOhlc(point: KLineData) {
  return typeof point.open === 'number' && Number.isFinite(point.open)
    && typeof point.high === 'number' && Number.isFinite(point.high)
    && typeof point.low === 'number' && Number.isFinite(point.low)
    && typeof point.close === 'number' && Number.isFinite(point.close);
}
export function KLineChart({
  data,
  width = 420,
  height = 300,
  currentPrice,
  countdownTime,
  entryPrice,
  entryTime,
  entryPointSequence,
  tradeType,
  profitLoss,
  showProfit = false,
  getTrendColor = defaultTrendColor,
  getProfitColor = defaultProfitColor,
  getTradeColor = defaultTradeColor,
  chartType = 'area',
  isRealtime = true,
  barSeconds = 1,
  followSignal = 0,
  onFollowChange,
  onNeedOlder,
  conditionalOrders = []
}: KLineChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({
    width,
    height
  });
  // 画布逻辑尺寸必须跟随容器实际 CSS 尺寸：backing = 逻辑尺寸 × dpr，canvas 再被 CSS 拉伸回
  // 容器尺寸。若逻辑尺寸与容器真实比例不一致（如固定 420×300 默认值），X/Y 拉伸比不同，
  // 圆形（开仓方向标识、开仓点）会被拉成椭圆。这里用 ResizeObserver 持续测量容器尺寸。
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      setCanvasSize(previous =>
        Math.abs(previous.width - rect.width) > 0.5 || Math.abs(previous.height - rect.height) > 0.5
          ? { width: rect.width, height: rect.height }
          : previous
      );
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const backingSizeRef = useRef({
    width: 0,
    height: 0,
    dpr: 0
  });
  const lastPointRef = useRef<KLineData | null>(null);
  const entryAnchorRef = useRef<EntryAnchor | null>(null);
  const transitionRef = useRef({
    latestTime: 0,
    startedAt: 0,
    previousPrice: 0
  });
  // 平移窗口：viewEnd = 最右可见数据在 data 中的下标；following = 窗口贴住最右端
  const viewEndRef = useRef<number>(data.length > 0 ? data.length - 1 : 0);
  const followingRef = useRef(true);
  const followNotifiedRef = useRef(true);
  const needOlderAtRef = useRef(0);
  const touchStateRef = useRef<{
    startX: number;
    startY: number;
    startViewEnd: number;
    horizontal: boolean | null;
    active: boolean;
    startedAt: number;
  }>({
    startX: 0,
    startY: 0,
    startViewEnd: 0,
    horizontal: null,
    active: false,
    startedAt: 0
  });
  // 历史视图点选：选中点按 time 存储（分页 prepend 会使索引偏移，time 稳定），null = 未选中
  const selectedPointRef = useRef<{ time: number } | null>(null);
  const selectedIndexRef = useRef(-1);
  const selectedDataRef = useRef<KLineData[] | null>(null);
  // touchend 与合成 click 双触发的去重
  const lastTapAtRef = useRef(0);
  const callbacksRef = useRef({ onFollowChange, onNeedOlder });
  callbacksRef.current = { onFollowChange, onNeedOlder };
  const sizeRef = useRef(canvasSize);
  sizeRef.current = canvasSize;
  const dataLengthRef = useRef(data.length);
  dataLengthRef.current = data.length;
  const renderStateRef = useRef<ChartRenderState>({
    data,
    canvasSize: {
      width,
      height
    },
    currentPrice,
    countdownTime,
    entryPrice,
    entryTime,
    entryPointSequence,
    tradeType,
    profitLoss,
    showProfit,
    chartType,
    isRealtime,
    barSeconds,
    getTrendColor,
    getProfitColor,
    getTradeColor,
    conditionalOrders
  });

  const setFollowing = (value: boolean) => {
    if (followingRef.current === value) {
      return;
    }
    followingRef.current = value;
    if (followNotifiedRef.current !== value) {
      followNotifiedRef.current = value;
      callbacksRef.current.onFollowChange?.(value);
    }
  };
  // 跟随模式下始终贴住最右端；外部 followSignal 变化时强制回到实时
  useEffect(() => {
    viewEndRef.current = Math.max(0, data.length - 1);
    setFollowing(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.length === 0, followSignal]);
  useEffect(() => {
    const latestPoint = data[data.length - 1];
    if (!latestPoint || latestPoint.time === transitionRef.current.latestTime) {
      return;
    }
    const previousPoint = lastPointRef.current ?? data[data.length - 2] ?? latestPoint;
    transitionRef.current = {
      latestTime: latestPoint.time,
      startedAt: performance.now(),
      previousPrice: previousPoint.price
    };
    lastPointRef.current = latestPoint;
  }, [data]);
  useEffect(() => {
    const key = getEntryAnchorKey(entryPrice, entryTime, entryPointSequence, tradeType);
    if (!key) {
      entryAnchorRef.current = null;
      return;
    }
    if (entryAnchorRef.current?.key === key && entryAnchorRef.current.point) {
      return;
    }
    const resolved = resolveEntryAnchorPoint(data, entryTime as number, entryPrice as number, entryPointSequence);
    entryAnchorRef.current = {
      key,
      point: resolved
    };
  }, [data, entryPointSequence, entryPrice, entryTime, tradeType]);
  useEffect(() => {
    renderStateRef.current = {
      data,
      canvasSize,
      currentPrice,
      countdownTime,
      entryPrice,
      entryTime,
      entryPointSequence,
      tradeType,
      profitLoss,
      showProfit,
      chartType,
      isRealtime,
      barSeconds,
      getTrendColor,
      getProfitColor,
      getTradeColor,
      conditionalOrders
    };
  }, [barSeconds, canvasSize, chartType, conditionalOrders, countdownTime, currentPrice, data, entryPointSequence, entryPrice, entryTime, getProfitColor, getTradeColor, getTrendColor, isRealtime, profitLoss, showProfit, tradeType]);
  // 触摸平移：水平拖动查看历史/回看最新（垂直滑动透传给页面滚动），到左端触发分页加载
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') {
      return;
    }
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) {
        return;
      }
      touchStateRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        // 跟随态起点取最新下标，避免数据增长后起点过期造成跳变
        startViewEnd: followingRef.current ? Math.max(0, dataLengthRef.current - 1) : viewEndRef.current,
        horizontal: null,
        active: true,
        startedAt: Date.now()
      };
    };
    const onTouchMove = (event: TouchEvent) => {
      const state = touchStateRef.current;
      if (!state.active) {
        return;
      }
      const touch = event.touches[0];
      if (!touch) {
        return;
      }
      const dx = touch.clientX - state.startX;
      const dy = touch.clientY - state.startY;
      if (state.horizontal === null) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
          return;
        }
        state.horizontal = Math.abs(dx) > Math.abs(dy) * 1.1;
        if (!state.horizontal) {
          state.active = false;
          return;
        }
      }
      if (!state.horizontal) {
        return;
      }
      event.preventDefault();
      const total = dataLengthRef.current;
      if (total <= 0) {
        return;
      }
      const { width: logicalWidth } = sizeRef.current;
      const chartPadding = { top: 12, right: 28, bottom: 30, left: 8 };
      const chartWidth = Math.max(1, logicalWidth - chartPadding.left - chartPadding.right);
      const slotWidth = chartWidth / (MAX_CHART_SLOTS - 1);
      const minViewEnd = Math.min(total - 1, MAX_CHART_SLOTS - 1);
      const shifted = state.startViewEnd - Math.round(dx / slotWidth);
      const nextViewEnd = clamp(shifted, minViewEnd, total - 1);
      viewEndRef.current = nextViewEnd;
      setFollowing(nextViewEnd >= total - 1);
      // 逼近最左端（最早数据）时请求更早一页（父组件 200ms 防抖）
      if (nextViewEnd - (MAX_CHART_SLOTS - 1) <= 2 && nextViewEnd >= MAX_CHART_SLOTS - 1) {
        const now = Date.now();
        if (now - needOlderAtRef.current >= 500) {
          needOlderAtRef.current = now;
          callbacksRef.current.onNeedOlder?.();
        }
      }
    };
    // 历史视图点按选中：把触点 x 换算为可见窗口数据下标（与 draw 的 settledIndex/窗口切片
    // 逻辑一致）；仅历史模式生效，实时视图点按清除选中；再次点按同一点取消选中
    const handleTapSelect = (clientX: number) => {
      const now = Date.now();
      if (now - lastTapAtRef.current < 300) {
        return;
      }
      lastTapAtRef.current = now;
      if (renderStateRef.current.isRealtime) {
        selectedPointRef.current = null;
        return;
      }
      const tapData = renderStateRef.current.data;
      if (!canvasRef.current || tapData.length === 0) {
        return;
      }
      const rect = canvasRef.current.getBoundingClientRect();
      const padLeft = 8;
      const padRight = 28;
      const chartWidth = Math.max(1, rect.width - padLeft - padRight);
      const slotWidth = chartWidth / (MAX_CHART_SLOTS - 1);
      const slot = Math.round((clientX - rect.left - padLeft) / slotWidth);
      // 可见窗口起点与 draw 的 slice 逻辑一致：未拖动贴右缘，拖动后以 viewEnd 为右端
      const viewEnd = followingRef.current ? tapData.length - 1 : viewEndRef.current;
      const winStart = Math.max(0, viewEnd - (MAX_CHART_SLOTS - 1));
      const winLen = Math.min(tapData.length - winStart, MAX_CHART_SLOTS);
      // 点数不足 MAX_CHART_SLOTS 时从右缘向左排布（与 settledIndex 的右移偏移一致）
      const localIndex = slot - Math.max(0, MAX_CHART_SLOTS - winLen);
      if (localIndex < 0 || localIndex >= winLen) {
        // 点击空白区域：清除选中
        selectedPointRef.current = null;
        return;
      }
      const dataIndex = winStart + localIndex;
      const tapped = tapData[dataIndex];
      if (!tapped) {
        return;
      }
      if (selectedPointRef.current?.time === tapped.time) {
        selectedPointRef.current = null;
        return;
      }
      selectedPointRef.current = { time: tapped.time };
      selectedIndexRef.current = dataIndex;
      selectedDataRef.current = tapData;
    };
    const onTouchEnd = (event: TouchEvent) => {
      const state = touchStateRef.current;
      // 点按判定：从未进入横向拖动（horizontal === null）且总时长较短
      const wasTap = state.active && state.horizontal === null && Date.now() - state.startedAt < 400;
      state.active = false;
      if (!wasTap) {
        return;
      }
      const touch = event.changedTouches[0];
      if (touch) {
        handleTapSelect(touch.clientX);
      }
    };
    const onMouseClick = (event: MouseEvent) => {
      handleTapSelect(event.clientX);
    };
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: true });
    canvas.addEventListener('touchcancel', onTouchEnd, { passive: true });
    canvas.addEventListener('click', onMouseClick);
    return () => {
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
      canvas.removeEventListener('click', onMouseClick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    let animationId = 0;
    let lastDrawAt = 0;
    const draw = () => {
      const {
        data: renderData,
        canvasSize: size,
        currentPrice: renderCurrentPrice,
        countdownTime: renderCountdownTime,
        entryPrice: renderEntryPrice,
        entryTime: renderEntryTime,
        entryPointSequence: renderEntryPointSequence,
        tradeType: renderTradeType,
        profitLoss: renderProfitLoss,
        showProfit: renderShowProfit,
        chartType: renderChartType,
        isRealtime: renderIsRealtime,
        barSeconds: renderBarSeconds,
        getTrendColor: renderTrendColor,
        getProfitColor: renderProfitColor,
        getTradeColor: renderTradeColor,
        conditionalOrders: renderConditionalOrders
      } = renderStateRef.current;
      const canvas = canvasRef.current;
      if (!canvas || renderData.length === 0 || size.width <= 0 || size.height <= 0) {
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }
      const dpr = window.devicePixelRatio || 1;
      const logicalWidth = size.width;
      const logicalHeight = size.height;
      const backingWidth = Math.max(1, Math.floor(logicalWidth * dpr));
      const backingHeight = Math.max(1, Math.floor(logicalHeight * dpr));
      if (backingSizeRef.current.width !== backingWidth || backingSizeRef.current.height !== backingHeight || backingSizeRef.current.dpr !== dpr) {
        canvas.width = backingWidth;
        canvas.height = backingHeight;
        backingSizeRef.current = {
          width: backingWidth,
          height: backingHeight,
          dpr
        };
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, logicalWidth, logicalHeight);
      const chartPadding = {
        top: 12,
        right: 28,
        bottom: 30,
        left: 8
      };
      const chartWidth = logicalWidth - chartPadding.left - chartPadding.right;
      const chartHeight = logicalHeight - chartPadding.top - chartPadding.bottom;
      // 可见窗口：跟随实时时固定 42 号位为头部并做平移动画；平移/历史视图为静态窗口
      const total = renderData.length;
      const isFollowing = followingRef.current && renderIsRealtime;
      // 动态可视窗口（实时跟随态）：开仓点距今越久，可视时间范围越大，保证长周期
      // 倒计时（15s~30min）的开仓标识在倒计时结束前后始终位于可视区内。短周期（如
      // 15s）开仓点距最新不足阈值时保持现有 70 槽/头部 42 号位的展示体验。
      let layoutSlots = MAX_CHART_SLOTS;
      let headSlot = FIXED_HEAD_INDEX;
      if (isFollowing && typeof renderEntryTime === 'number' && Number.isFinite(renderEntryTime) && total > 0) {
        const latestSec = renderData[total - 1]?.time ?? 0;
        const elapsedSeconds = Math.max(0, Math.floor(latestSec - renderEntryTime));
        const visibleSeconds = Math.min(
          RT_MAX_VISIBLE_SECONDS,
          Math.max(RT_MIN_VISIBLE_SECONDS, elapsedSeconds + RT_ENTRY_BUFFER_SECONDS)
        );
        layoutSlots = Math.max(MAX_CHART_SLOTS, Math.ceil(visibleSeconds / HEAD_RATIO));
        headSlot = visibleSeconds;
      }
      const animatedTransition = isFollowing && transitionRef.current.latestTime === renderData[total - 1]?.time
        ? clamp((performance.now() - transitionRef.current.startedAt) / TRANSITION_MS, 0, 1)
        : 1;
      const easedProgress = animatedTransition < 1 ? 1 - Math.pow(1 - animatedTransition, 3) : 1;
      const sourceData = isFollowing
        ? renderData.slice(-Math.min(total, headSlot + 1))
        : followingRef.current
          // 历史视图未拖动时窗口贴住最右端（数据随 SSE 追加时最新点始终在右缘）
          ? renderData.slice(-Math.min(total, MAX_CHART_SLOTS))
          : renderData.slice(Math.max(0, viewEndRef.current - (MAX_CHART_SLOTS - 1)), viewEndRef.current + 1);
      const latestPoint = sourceData[sourceData.length - 1];
      if (!latestPoint) {
        return;
      }
      const slotWidth = chartWidth / (layoutSlots - 1);
      const hasScrolled = isFollowing && total > headSlot + 1;
      const scrollShift = hasScrolled ? (1 - easedProgress) * slotWidth : 0;
      const animatedLatestPrice = hasScrolled
        ? transitionRef.current.previousPrice + (latestPoint.price - transitionRef.current.previousPrice) * easedProgress
        : latestPoint.price;
      // 价格域：可见窗口内所有价格（蜡烛图含高低价），跟随实时时并入最新价/开仓价
      const domainPrices: number[] = [];
      sourceData.forEach((point, index) => {
        if (renderChartType === 'candle' && hasOhlc(point)) {
          domainPrices.push(point.high as number, point.low as number);
        } else {
          domainPrices.push(index === sourceData.length - 1 && isFollowing ? animatedLatestPrice : point.price);
        }
      });
      if (isFollowing && typeof renderCurrentPrice === 'number' && Number.isFinite(renderCurrentPrice)) {
        domainPrices.push(renderCurrentPrice);
      }
      if (typeof renderEntryPrice === 'number' && Number.isFinite(renderEntryPrice)
        && renderData.some(point => Math.abs(point.time - (renderEntryTime ?? NaN)) <= renderBarSeconds)) {
        domainPrices.push(renderEntryPrice);
      }
      if (domainPrices.length === 0) {
        return;
      }
      const rawMin = Math.min(...domainPrices);
      const rawMax = Math.max(...domainPrices);
      const rawRange = Math.max(rawMax - rawMin, Math.max(Math.abs(rawMax) * 0.02, 1));
      const priceMin = rawMin - rawRange * 0.18;
      const priceMax = rawMax + rawRange * 0.18;
      const priceRange = priceMax - priceMin || 1;
      const priceToY = (price: number) => {
        const normalized = (price - priceMin) / priceRange;
        return chartPadding.top + chartHeight - normalized * chartHeight;
      };
      const points: CanvasPoint[] = sourceData.map((point, index) => {
        // 跟随实时：42号位为头部，历史点向左延伸；非跟随（平移/历史视图）：锚定最新点在右缘，
        // 点数不足 MAX_CHART_SLOTS 时从右缘向左排布，避免挤在图表左侧
        const settledIndex = hasScrolled
          ? headSlot - (sourceData.length - 1 - index)
          : index + Math.max(0, layoutSlots - sourceData.length);
        const isLatest = index === sourceData.length - 1;
        const drawPrice = isLatest && isFollowing ? animatedLatestPrice : (renderChartType === 'candle' ? point.close ?? point.price : point.price);
        const x = chartPadding.left + settledIndex * slotWidth + (hasScrolled && !isLatest ? scrollShift : 0);
        return {
          ...point,
          x,
          y: priceToY(drawPrice),
          drawPrice
        };
      });
      const firstPoint = points[0];
      const currentPoint = points[points.length - 1];
      const isUpTrend = currentPoint.drawPrice >= firstPoint.drawPrice;
      const trendColor = renderTrendColor(isUpTrend);
      const trendFill = trendColor.toLowerCase() === DEFAULT_RED ? 'rgba(239, 68, 68, ' : 'rgba(16, 185, 129, ';
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      const gridStep = Math.max(1, Math.ceil(layoutSlots / 10));
      for (let i = 0; i <= layoutSlots - 1; i += gridStep) {
        const x = chartPadding.left + i * slotWidth;
        ctx.beginPath();
        ctx.moveTo(x, chartPadding.top);
        ctx.lineTo(x, chartPadding.top + chartHeight);
        ctx.stroke();
      }
      for (let i = 0; i <= 4; i += 1) {
        const y = chartPadding.top + chartHeight * i / 4;
        ctx.beginPath();
        ctx.moveTo(chartPadding.left, y);
        ctx.lineTo(logicalWidth - chartPadding.right, y);
        ctx.stroke();
      }
      ctx.restore();
      const bottomY = chartPadding.top + chartHeight;
      if (renderChartType === 'candle' && sourceData.some(hasOhlc)) {
        // 蜡烛图：涨跌颜色随「红涨绿跌/绿涨红跌」设置（close>=open 为涨）
        const bodyWidth = Math.max(2, Math.min(10, slotWidth * 0.62));
        points.forEach(point => {
          if (!hasOhlc(point)) {
            return;
          }
          const up = (point.close as number) >= (point.open as number);
          const color = renderTrendColor(up);
          const bodyTop = priceToY(Math.max(point.open as number, point.close as number));
          const bodyBottom = priceToY(Math.min(point.open as number, point.close as number));
          const wickTop = priceToY(point.high as number);
          const wickBottom = priceToY(point.low as number);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(point.x, wickTop);
          ctx.lineTo(point.x, wickBottom);
          ctx.stroke();
          const bodyHeight = Math.max(1, bodyBottom - bodyTop);
          ctx.fillStyle = color;
          ctx.fillRect(point.x - bodyWidth / 2, bodyTop, bodyWidth, bodyHeight);
        });
      } else if (points.length > 1) {
        const gradient = ctx.createLinearGradient(0, chartPadding.top, 0, bottomY);
        gradient.addColorStop(0, `${trendFill}0.28)`);
        gradient.addColorStop(0.65, `${trendFill}0.08)`);
        gradient.addColorStop(1, `${trendFill}0)`);
        ctx.beginPath();
        drawSmoothLine(ctx, points);
        if (renderChartType === 'area') {
          ctx.lineTo(currentPoint.x, bottomY);
          ctx.lineTo(firstPoint.x, bottomY);
          ctx.closePath();
          ctx.fillStyle = gradient;
          ctx.fill();
          ctx.beginPath();
          drawSmoothLine(ctx, points);
        }
        ctx.strokeStyle = trendColor;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = trendColor;
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      const fixedX = currentPoint.x;
      // 待触发条件单标记：限价=触发价水平虚线；定时=触发时刻垂直虚线（时刻超出窗口时收进右上角标签）
      if (renderConditionalOrders.length > 0) {
        const markerLatestSec = latestPoint.time;
        const markerBarSeconds = renderIsRealtime ? 1 : Math.max(1, renderBarSeconds);
        const offscreenMarkers: Array<{
          text: string;
          color: string;
        }> = [];
        renderConditionalOrders.forEach(order => {
          const color = renderTradeColor(order.tradeType);
          if (order.orderType === 'limit') {
            const price = Number(order.triggerPrice);
            if (!Number.isFinite(price) || price <= 0) {
              return;
            }
            const y = priceToY(clamp(price, priceMin, priceMax));
            ctx.save();
            ctx.strokeStyle = color;
            ctx.globalAlpha = 0.8;
            ctx.lineWidth = 1;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(chartPadding.left, y);
            ctx.lineTo(logicalWidth - chartPadding.right, y);
            ctx.stroke();
            ctx.restore();
            const label = `${tx("限价")} ${formatPrice(price)}`;
            ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
            const labelWidth = Math.ceil(ctx.measureText(label).width) + 14;
            const labelX = chartPadding.left + 2;
            const labelY = clamp(y - 19, chartPadding.top, bottomY - 20);
            roundRect(ctx, labelX, labelY, labelWidth, 18, 6);
            ctx.fillStyle = 'rgba(26, 26, 36, 0.92)';
            ctx.fill();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = color;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, labelX + 7, labelY + 9);
            return;
          }
          const triggerSeconds = order.triggerTime ? Math.floor(new Date(order.triggerTime).getTime() / 1000) : NaN;
          if (!Number.isFinite(triggerSeconds)) {
            return;
          }
          const markerX = fixedX + (triggerSeconds - markerLatestSec) / markerBarSeconds * slotWidth;
          const label = `${tx("定时")} ${formatHourMinute(triggerSeconds)}`;
          if (markerX < chartPadding.left + 2 || markerX > logicalWidth - chartPadding.right - 2) {
            offscreenMarkers.push({
              text: label,
              color
            });
            return;
          }
          ctx.save();
          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.8;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(markerX, chartPadding.top);
          ctx.lineTo(markerX, bottomY);
          ctx.stroke();
          ctx.restore();
          ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
          const labelWidth = Math.ceil(ctx.measureText(label).width) + 12;
          const labelX = clamp(markerX - labelWidth / 2, chartPadding.left + 2, logicalWidth - chartPadding.right - labelWidth - 2);
          roundRect(ctx, labelX, chartPadding.top + 2, labelWidth, 18, 6);
          ctx.fillStyle = 'rgba(26, 26, 36, 0.92)';
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, labelX + labelWidth / 2, chartPadding.top + 11);
        });
        // 窗口外标记：右上角纵向排列，保证待触发信息始终可见
        let chipTop = chartPadding.top + 2;
        offscreenMarkers.forEach(item => {
          ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
          const chipWidth = Math.ceil(ctx.measureText(item.text).width) + 14;
          const chipX = logicalWidth - chartPadding.right - chipWidth - 2;
          roundRect(ctx, chipX, chipTop, chipWidth, 18, 6);
          ctx.fillStyle = 'rgba(26, 26, 36, 0.92)';
          ctx.fill();
          ctx.strokeStyle = item.color;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = item.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(item.text, chipX + chipWidth / 2, chipTop + 9);
          chipTop += 22;
        });
      }
      // 跟随实时：虚线定位 + 小旗标 + 脉冲点；平移/历史视图：仅最新点小圆点
      if (isFollowing) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.moveTo(fixedX, chartPadding.top + 2);
        ctx.lineTo(fixedX, bottomY);
        ctx.stroke();
        ctx.restore();
        const flagTop = chartPadding.top + 2;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(fixedX, flagTop);
        ctx.lineTo(fixedX, flagTop + 20);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(fixedX + 1, flagTop);
        ctx.lineTo(fixedX + 15, flagTop + 4);
        ctx.lineTo(fixedX + 1, flagTop + 8);
        ctx.closePath();
        ctx.fill();
        const pulse = 0.72 + Math.sin(performance.now() / 240) * 0.28;
        ctx.fillStyle = `${trendFill}${0.24 * pulse})`;
        ctx.beginPath();
        ctx.arc(fixedX, currentPoint.y, 13 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `${trendFill}${0.42 * pulse})`;
        ctx.beginPath();
        ctx.arc(fixedX, currentPoint.y, 7 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = trendColor;
      ctx.beginPath();
      ctx.arc(fixedX, currentPoint.y, isFollowing ? 3.2 : 2.4, 0, Math.PI * 2);
      ctx.fill();
      // 最新价标签：精度与开仓价一致（formatPrice 按量级保留全部小数位，避免小价差品种被四舍五入），
      // 字号与开仓价标签统一为 11px，宽度按实际文本测量（font 需在 measureText 之前设置）
      const currentLabel = formatPrice(currentPoint.drawPrice);
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const labelWidth = Math.max(68, Math.ceil(ctx.measureText(currentLabel).width) + 16);
      const labelHeight = 22;
      const labelX = clamp(fixedX + 10, chartPadding.left, logicalWidth - labelWidth - 2);
      const labelY = clamp(currentPoint.y - labelHeight / 2, chartPadding.top, bottomY - labelHeight);
      roundRect(ctx, labelX, labelY, labelWidth, labelHeight, 6);
      ctx.fillStyle = 'rgba(26, 26, 36, 0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.stroke();
      ctx.fillStyle = '#f4f4f5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(currentLabel, labelX + labelWidth / 2, labelY + labelHeight / 2);
      // 持仓倒计时：只要在倒计时中就显示，不依赖实时视图/跟随状态。
      // 此前要求 isFollowing && renderIsRealtime，导致用户切到历史视图（1m/5m tab，
      // localStorage 持久化）或拖动 K 线离开跟随态时倒计时框凭空消失。
      if (typeof renderCountdownTime === 'number' && renderCountdownTime > 0) {
        const countdownText = `${Math.ceil(renderCountdownTime)}s`;
        const boxWidth = 48;
        const boxHeight = 24;
        const boxX = clamp(fixedX - boxWidth / 2, 4, logicalWidth - boxWidth - 4);
        const boxY = bottomY - boxHeight - 6;
        roundRect(ctx, boxX, boxY, boxWidth, boxHeight, 8);
        ctx.fillStyle = 'rgba(26, 26, 36, 0.95)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(countdownText, boxX + boxWidth / 2, boxY + boxHeight / 2);
      }
      // 开仓标注：实时视图且开仓点在可见窗口内时绘制（蜡烛/面积/折线均支持）
      if (renderIsRealtime && typeof renderEntryPrice === 'number' && typeof renderEntryTime === 'number' && renderTradeType) {
        const isBull = renderTradeType === 'bull';
        const tradeColor = renderTradeColor(renderTradeType);
        const anchorKey = getEntryAnchorKey(renderEntryPrice, renderEntryTime, renderEntryPointSequence, renderTradeType);
        const entryAnchor = anchorKey && entryAnchorRef.current?.key === anchorKey ? entryAnchorRef.current : null;
        const entrySourceIndex = entryAnchor?.point ? sourceData.indexOf(entryAnchor.point) : -1;
        const entryPoint = entrySourceIndex >= 0 ? points[entrySourceIndex] : null;
        if (entryPoint) {
          const entryX = entryPoint.x;
          const entryY = clamp(entryPoint.y, chartPadding.top, bottomY);
          // 价格标签：精度与最新价标签一致（formatPrice 按量级保留全部小数位，toFixed(2) 会丢失
          // forex 等小价差品种的后两位），宽度按文本自适应，字号与最新价标签统一为 11px
          const entryPriceLabel = formatPrice(entryPoint.drawPrice);
          ctx.save();
          ctx.strokeStyle = tradeColor;
          ctx.lineWidth = 1.2;
          ctx.shadowColor = tradeColor;
          ctx.shadowBlur = 5;
          ctx.beginPath();
          ctx.moveTo(entryX, entryY);
          ctx.lineTo(logicalWidth - chartPadding.right, entryY);
          ctx.stroke();
          ctx.restore();
          // 价格标签：按文本自适应宽度 + 11px 半粗等宽字体（与最新价标签一致），避免固定宽度导致的挤压感
          const entryLabelHeight = 24;
          ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          const entryTextWidth = ctx.measureText(entryPriceLabel).width;
          const entryLabelWidth = Math.max(64, Math.ceil(entryTextWidth) + 22);
          const entryLabelX = logicalWidth - chartPadding.right - entryLabelWidth;
          let entryLabelY = clamp(entryY - entryLabelHeight / 2, chartPadding.top, bottomY - entryLabelHeight);
          // 与最新价标签（右侧同区域）重叠时上下避让，避免两个价格标签叠在一起
          if (entryLabelY < labelY + labelHeight && labelY < entryLabelY + entryLabelHeight) {
            const shifted = entryY <= labelY + labelHeight / 2
              ? labelY - entryLabelHeight - 6
              : labelY + labelHeight + 6;
            entryLabelY = clamp(shifted, chartPadding.top, bottomY - entryLabelHeight);
          }
          roundRect(ctx, entryLabelX, entryLabelY, entryLabelWidth, entryLabelHeight, 7);
          ctx.fillStyle = tradeColor;
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(entryPriceLabel, entryLabelX + entryLabelWidth / 2, entryLabelY + entryLabelHeight / 2);
          drawEntryDot(ctx, entryX, entryY, tradeColor);
          // 方向标识：始终置于开仓点上方（不得落到 K 线下方）；与右侧最新价标签相交时
          // 继续上移越过标签，而非翻转到开仓点下方；贴近图表顶部时钳制在顶部区域内
          let iconY = entryY - 34;
          const iconOverlapsPriceLabel = entryX + 14 > labelX
            && iconY + 14 > labelY && labelY + labelHeight > iconY - 14;
          if (iconOverlapsPriceLabel) iconY = Math.min(iconY, labelY - 14 - 34);
          iconY = clamp(iconY, chartPadding.top + 18, bottomY - 18);
          drawTradeIcon(ctx, entryX, iconY, isBull, tradeColor);
        }
      }
      // 横轴时间标签：统一只显示时:分（不显示月/日）
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const latestTime = latestPoint.time;
      const formatLabel = (timestamp: number) => {
        const date = new Date(timestamp * 1000);
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
      };
      // 历史视图选中点：高亮竖线 + 圆点 + 顶部信息卡（时间/最新价/涨跌额/涨跌幅）。
      // 选中按 time 存储以便分页 prepend 后重算索引；实时视图自动清除选中
      if (renderIsRealtime) {
        if (selectedPointRef.current) {
          selectedPointRef.current = null;
        }
        selectedIndexRef.current = -1;
        selectedDataRef.current = null;
      } else if (selectedPointRef.current) {
        if (selectedDataRef.current !== renderData) {
          selectedDataRef.current = renderData;
          selectedIndexRef.current = renderData.findIndex(point => point.time === selectedPointRef.current?.time);
        }
        const selIdx = selectedIndexRef.current;
        const selPoint = selIdx >= 0 ? renderData[selIdx] : null;
        // 可见窗口起点与上方 sourceData 切片一致
        const winStart = followingRef.current
          ? Math.max(0, total - MAX_CHART_SLOTS)
          : Math.max(0, viewEndRef.current - (MAX_CHART_SLOTS - 1));
        const selLocal = selIdx - winStart;
        if (selPoint && selLocal >= 0 && selLocal < sourceData.length) {
          const selDrawPoint = points[selLocal];
          // 选中列竖虚线
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 5]);
          ctx.beginPath();
          ctx.moveTo(selDrawPoint.x, chartPadding.top);
          ctx.lineTo(selDrawPoint.x, chartPadding.top + chartHeight);
          ctx.stroke();
          ctx.restore();
          // 选中点白色圆点标记
          ctx.beginPath();
          ctx.arc(selDrawPoint.x, selDrawPoint.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          // 信息卡：涨跌额/幅相对前一根收盘价（首根无前收则用自身开盘价）
          const selClose = selPoint.close ?? selPoint.price;
          const prevPoint = selIdx > 0 ? renderData[selIdx - 1] : null;
          const prevClose = prevPoint ? (prevPoint.close ?? prevPoint.price) : (selPoint.open ?? selPoint.price);
          const selChange = selClose - prevClose;
          const selChangePct = prevClose !== 0 ? selChange / prevClose * 100 : 0;
          const selUp = selChange >= 0;
          const changeColor = renderTrendColor(selUp);
          const sign = selUp ? '+' : '';
          const priceText = formatPrice(selClose);
          const changeText = `${sign}${formatPrice(Math.abs(selChange) * (selUp ? 1 : -1))}`;
          const pctText = `(${sign}${Math.abs(selChangePct).toFixed(2)}%)`;
          ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
          const timeText = formatLabel(selPoint.time);
          const row1Width = ctx.measureText(timeText).width;
          ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          const priceWidth = ctx.measureText(priceText).width;
          ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
          const changeWidth = ctx.measureText(changeText).width;
          const pctWidth = ctx.measureText(pctText).width;
          const cardWidth = Math.ceil(Math.max(row1Width, priceWidth + changeWidth + pctWidth)) + 20;
          const cardHeight = 42;
          const cardX = chartPadding.left + 2;
          const cardY = chartPadding.top + 2;
          roundRect(ctx, cardX, cardY, cardWidth, cardHeight, 10);
          ctx.fillStyle = 'rgba(20, 20, 28, 0.92)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillText(timeText, cardX + 10, cardY + 12);
          ctx.fillStyle = '#f4f4f5';
          ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillText(priceText, cardX + 10, cardY + 29);
          ctx.fillStyle = changeColor;
          ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillText(changeText, cardX + 10 + priceWidth + 6, cardY + 29);
          ctx.fillText(pctText, cardX + 10 + priceWidth + 6 + changeWidth + 4, cardY + 29);
        }
      }
      const labelStep = renderIsRealtime ? Math.max(1, Math.round(layoutSlots / 7)) : 14;
      // 标签锚点 = 最新点所在 slot：跟随实时锚定头部号位；非跟随锚定右缘（与 settledIndex 逻辑一致）
      const latestSlot = isFollowing ? headSlot : layoutSlots - 1;
      for (let i = 0; i <= layoutSlots - 1; i += labelStep) {
        const x = chartPadding.left + i * slotWidth;
        const labelTime = latestTime - (latestSlot - i) * (renderIsRealtime ? 1 : Math.max(1, renderBarSeconds));
        ctx.fillText(formatLabel(labelTime), x, bottomY + 7);
      }
      if (renderShowProfit && isFollowing && typeof renderProfitLoss === 'number') {
        const isProfit = renderProfitLoss >= 0;
        const color = renderProfitColor(renderProfitLoss);
        const boxWidth = 136;
        const boxHeight = 64;
        const boxX = clamp(fixedX - boxWidth - 16, 8, logicalWidth - boxWidth - 8);
        const boxY = clamp(currentPoint.y - boxHeight / 2, chartPadding.top, bottomY - boxHeight);
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = 24;
        roundRect(ctx, boxX, boxY, boxWidth, boxHeight, 12);
        ctx.fillStyle = isProfit ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.22)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
        ctx.font = '600 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isProfit ? tx("盈利") : tx("亏损"), boxX + boxWidth / 2, boxY + 19);
        ctx.fillStyle = color;
        ctx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, monospace';
        // 金额按当前展示币种小数位四舍五入（USD/USDT 等 2 位，VND 等 0 位），
        // 与底部「投资收益」/持仓页同一口径；不用 Math.floor 以避免与其他展示点数值差 1
        const currency = getCurrentDisplayCurrency();
        const valueText = renderProfitLoss.toLocaleString('en-US', {
          minimumFractionDigits: currency.decimals,
          maximumFractionDigits: currency.decimals
        });
        ctx.fillText(`${isProfit ? '+' : ''}${valueText}`, boxX + boxWidth / 2, boxY + 42);
      }
    };
    const animate = (now: number) => {
      if (document.visibilityState !== 'hidden' && now - lastDrawAt >= FRAME_INTERVAL_MS) {
        lastDrawAt = now;
        draw();
      }
      animationId = requestAnimationFrame(animate);
    };
    animationId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationId);
  }, []);
  return <div ref={containerRef} className="relative h-full w-full">
      <canvas ref={canvasRef} className="block h-full w-full" style={{
      width: '100%',
      height: '100%',
      touchAction: 'pan-y'
    }} />
    </div>;
}
