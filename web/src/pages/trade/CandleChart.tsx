import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Skeleton } from '../../components/ui/Card';
import { useI18n } from '../../store/language';
import type { KlineBar } from '../../lib/trade';

interface TradeMarker {
  /** 开仓价 */
  entryPrice: number;
  /** 开仓时间（秒） */
  entryTime: number;
  tradeType: 'bull' | 'bear';
}

interface TradeOutcome {
  label: string;
  tone: 'up' | 'down';
  /** 结算时间（秒）与结算价，用于把结果标注在倒计时结束的点上 */
  time?: number;
  price?: number;
}

/** 待触发条件单标记（限价水平线 / 定时垂直虚线） */
export interface ConditionalMarker {
  id: number;
  orderType: 'limit' | 'time';
  tradeType: 'bull' | 'bear';
  triggerPrice?: number | null;
  /** 触发时刻（ISO 字符串） */
  triggerTime?: string | null;
}

interface CandleChartProps {
  data: KlineBar[];
  loading: boolean;
  chartType: 'candle' | 'line' | 'area';
  showGrid: boolean;
  showCrosshair: boolean;
  logScale: boolean;
  maPeriods: number[];
  decimals: number;
  /** 当前持仓：开仓标识 + 倒计时 */
  trade?: TradeMarker | null;
  countdown?: string | null;
  /** 结算结果（有值时在图上展示盈亏） */
  outcome?: TradeOutcome | null;
  /** 待触发条件单标记 */
  conditionalOrders?: ConditionalMarker[];
  /** 条件单标记关闭（撤单） */
  onCancelConditional?: (id: number) => void;
  /** 右侧预留的未来区域占比（实时行情默认 0.25，让最新价停在 3/4 处） */
  futureRatio?: number;
  /** 是否开启缩放（按钮 + 滚轮），默认关闭以免影响迷你图 */
  zoomable?: boolean;
}

const UP = 'var(--up)';
const DOWN = 'var(--down)';

function movingAverage(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) result[i] = sum / period;
  }
  return result;
}

function timeLabel(seconds: number, withSeconds = false): string {
  const date = new Date(seconds * 1000);
  const hm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return withSeconds ? `${hm}:${String(date.getSeconds()).padStart(2, '0')}` : hm;
}

const MA_COLORS = ['#f59e0b', '#60a5fa', '#a78bfa'];

/** 缩放下限：至少展示 12 根 K 线 */
const MIN_VISIBLE_BARS = 12;

export function CandleChart({
  data,
  loading,
  chartType,
  showGrid,
  showCrosshair,
  logScale,
  maPeriods,
  decimals,
  trade,
  countdown,
  outcome,
  conditionalOrders = [],
  onCancelConditional,
  futureRatio = 0,
  zoomable = false,
}: CandleChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { t } = useI18n();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setSize({ width: rect.width, height: rect.height });
    });
    observer.observe(node);
    setSize({ width: node.clientWidth, height: node.clientHeight });
    return () => observer.disconnect();
  }, []);

  /** 缩放：最多展示的数据条数，null 表示展示全部 */
  const [visibleCount, setVisibleCount] = useState<number | null>(null);
  const totalRef = useRef(data.length);
  totalRef.current = data.length;
  const totalBars = data.length;
  const visibleBars = Math.min(totalBars, Math.max(MIN_VISIBLE_BARS, visibleCount ?? totalBars));
  const bars = useMemo(
    () => (visibleBars >= totalBars ? data : data.slice(totalBars - visibleBars)),
    [data, visibleBars, totalBars],
  );
  const canZoomIn = bars.length > MIN_VISIBLE_BARS;
  const canZoomOut = bars.length < totalBars;
  const geometry = useMemo(() => {
    const padLeft = 8;
    const padRight = 62;
    const padTop = 12;
    const padBottom = 22;
    const plotW = Math.max(0, size.width - padLeft - padRight);
    const usableH = Math.max(0, size.height - padTop - padBottom);
    // 二元期权不展示成交量：价格图占满整个绘图区
    const priceH = usableH;
    if (plotW <= 0 || priceH <= 0 || bars.length === 0) {
      return null;
    }
    let min = Infinity;
    let max = -Infinity;
    bars.forEach((bar) => {
      min = Math.min(min, bar.low);
      max = Math.max(max, bar.high);
    });
    maPeriods.forEach((period) => {
      movingAverage(
        bars.map((bar) => bar.close),
        period,
      ).forEach((value) => {
        if (value !== null) {
          min = Math.min(min, value);
          max = Math.max(max, value);
        }
      });
    });
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    const padding = (max - min) * 0.08 || Math.abs(max) * 0.001 || 0.0001;
    min -= padding;
    max += padding;
    // 实时行情：K 线只画到 3/4 处，右侧留出未来区域展示倒计时/结算结果
    const seriesW = plotW * (1 - Math.min(0.45, Math.max(0, futureRatio)));
    const step = seriesW / bars.length;
    // 对数坐标：仅对正价格生效，否则回退线性
    const isLog = logScale && min > 0;
    const logMin = isLog ? Math.log(min) : 0;
    const logMax = isLog ? Math.log(max) : 0;
    const y = (price: number) =>
      isLog
        ? padTop + ((logMax - Math.log(Math.max(price, 1e-8))) / (logMax - logMin)) * priceH
        : padTop + ((max - price) / (max - min)) * priceH;
    const priceAt = (ratio: number) => (isLog ? Math.exp(logMax - (logMax - logMin) * ratio) : max - (max - min) * ratio);
    const x = (index: number) => padLeft + step * (index + 0.5);
    return { padLeft, padRight, padTop, padBottom, plotW, seriesW, priceH, step, min, max, y, x, priceAt };
  }, [size, bars, maPeriods, logScale, futureRatio]);

  const last = bars.length > 0 ? bars[bars.length - 1] : null;
  const hoverBar = hover !== null ? bars[hover] : null;
  // 秒级（实时）视图在时间轴上显示到秒
  const showSeconds = useMemo(() => {
    if (bars.length < 2) return false;
    const avgStep = (bars[bars.length - 1].time - bars[0].time) / (bars.length - 1);
    return avgStep < 60;
  }, [bars]);

  // 开仓标识：锚定到开仓时间所在（或之后第一根）K 线，价格超出绘图区时夹取
  const marker = useMemo(() => {
    if (!geometry || !trade) return null;
    const entryPrice = Number(trade.entryPrice);
    if (!Number.isFinite(entryPrice)) return null;
    let index = bars.findIndex((bar) => bar.time >= trade.entryTime);
    if (index < 0) {
      const latest = bars[bars.length - 1];
      if (!latest || trade.entryTime > latest.time) index = bars.length - 1;
      else return null;
    }
    if (index < 0) return null;
    const clamped = Math.min(geometry.max, Math.max(geometry.min, entryPrice));
    return {
      index,
      x: geometry.x(index),
      y: geometry.y(clamped),
      color: trade.tradeType === 'bull' ? UP : DOWN,
      entryPrice,
    };
  }, [geometry, bars, trade]);

  // 开仓方向徽标：固定在开仓点上方，水平方向避免超出绘图区
  const markerBadge = marker && geometry
    ? {
        cx: Math.min(size.width - geometry.padRight - 38, Math.max(geometry.padLeft + 38, marker.x)),
        top: Math.max(geometry.padTop + 4, marker.y - 44),
      }
    : null;

  // 倒计时徽标贴在最新行情点对应的 X 轴刻度上，避免遮挡 K 线
  const countdownBadge = countdown && geometry && bars.length > 0
    ? {
        x: Math.min(
          size.width - geometry.padRight - 74,
          Math.max(geometry.padLeft, geometry.x(bars.length - 1) - 37),
        ),
        y: size.height - 17,
      }
    : null;

  // 结算结果：标注在倒计时结束的点右上方
  const outcomeBadge = outcome && geometry && bars.length > 0
    ? (() => {
        let index = bars.length - 1;
        if (Number.isFinite(outcome.time)) {
          let best = Infinity;
          bars.forEach((bar, i) => {
            const diff = Math.abs(bar.time - Number(outcome.time));
            if (diff < best) {
              best = diff;
              index = i;
            }
          });
        }
        const pointPrice = Number.isFinite(outcome.price) ? Number(outcome.price) : bars[index].close;
        const px = geometry.x(index);
        const py = geometry.y(pointPrice);
        return {
          x: Math.min(size.width - geometry.padRight - 84, Math.max(geometry.padLeft + 4, px + 8)),
          y: Math.max(geometry.padTop + 2, py - 26),
        };
      })()
    : null;

  // 条件单标记：限价 → 水平虚线（触发价）；时间 → 垂直虚线（触发时刻），窗口外则右上角列表
  const conditionMarkers = useMemo(() => {
    const empty = { limits: [], times: [], offscreen: [] } as {
      limits: Array<{ id: number; y: number; price: number; color: string; label: string }>;
      times: Array<{ id: number; x: number; color: string; label: string }>;
      offscreen: Array<{ id: number; label: string; color: string }>;
    };
    if (!geometry || bars.length === 0) return empty;

    const lastBar = bars[bars.length - 1];
    const firstBar = bars[0];
    const avgStep = bars.length > 1 ? (lastBar.time - firstBar.time) / (bars.length - 1) : 60;
    const limits = empty.limits;
    const times = empty.times;
    const offscreen = empty.offscreen;

    conditionalOrders.forEach((order) => {
      const color = order.tradeType === 'bull' ? UP : DOWN;
      if (order.orderType === 'limit') {
        const price = Number(order.triggerPrice);
        if (!Number.isFinite(price) || price <= 0) return;
        const clamped = Math.min(geometry.max, Math.max(geometry.min, price));
        limits.push({
          id: order.id,
          y: geometry.y(clamped),
          price,
          color,
          label: `${t('限价')} ${price.toFixed(decimals)}`,
        });
        return;
      }
      const ts = order.triggerTime ? Math.floor(new Date(order.triggerTime).getTime() / 1000) : NaN;
      if (!Number.isFinite(ts)) return;
      const x = geometry.x(bars.length - 1) + ((ts - lastBar.time) / avgStep) * geometry.step;
      const label = timeLabel(ts);
      const inView = x >= geometry.padLeft + 2 && x <= size.width - geometry.padRight - 2;
      if (inView) times.push({ id: order.id, x, color, label });
      else offscreen.push({ id: order.id, label, color });
    });

    return { limits, times, offscreen };
  }, [geometry, bars, conditionalOrders, decimals, size.width, t]);

  const handleMove = (event: MouseEvent<SVGSVGElement>) => {
    if (!geometry || bars.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const relative = event.clientX - rect.left - geometry.padLeft;
    const index = Math.round(relative / geometry.step - 0.5);
    setHover(Math.max(0, Math.min(bars.length - 1, index)));
  };

  /** 放大：减少展示条数，K 线变宽 */
  const zoomIn = () => {
    setVisibleCount((prev) => {
      const total = totalRef.current;
      const current = prev ?? total;
      return Math.max(Math.min(MIN_VISIBLE_BARS, total), Math.round(current * 0.85));
    });
    setHover(null);
  };

  /** 缩小：增加展示条数，K 线变窄 */
  const zoomOut = () => {
    setVisibleCount((prev) => {
      const total = totalRef.current;
      const current = prev ?? total;
      const next = Math.round(current * 1.18);
      return next >= total ? null : next;
    });
    setHover(null);
  };

  // 主图与均线抽成 memo：鼠标在图上移动会高频重渲染，复用同一批 SVG 元素，
  // 避免每次 mousemove 都重建全部 K 线节点（实时视图 150 根 × 2 节点）。
  const mainSeries = useMemo(() => {
    if (!geometry) return null;
    if (chartType === 'candle') {
      return bars.map((bar, index) => {
        const up = bar.close >= bar.open;
        const color = up ? UP : DOWN;
        const cx = geometry.x(index);
        const bodyW = Math.max(1, geometry.step * 0.62);
        const yOpen = geometry.y(bar.open);
        const yClose = geometry.y(bar.close);
        const top = Math.min(yOpen, yClose);
        const height = Math.max(1, Math.abs(yClose - yOpen));
        return (
          <g key={bar.time}>
            <line x1={cx} x2={cx} y1={geometry.y(bar.high)} y2={geometry.y(bar.low)} stroke={color} strokeWidth={1} />
            <rect x={cx - bodyW / 2} y={top} width={bodyW} height={height} fill={color} />
          </g>
        );
      });
    }
    const points = bars.map((bar, index) => `${geometry.x(index)},${geometry.y(bar.close)}`).join(' ');
    if (chartType === 'line') {
      return <polyline points={points} fill="none" stroke="var(--brand-to)" strokeWidth={1.6} />;
    }
    const area = `${geometry.padLeft},${geometry.padTop + geometry.priceH} ${points} ${
      geometry.padLeft + geometry.seriesW
    },${geometry.padTop + geometry.priceH}`;
    return (
      <>
        <defs>
          <linearGradient id="trade-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--brand-to)" stopOpacity={0.32} />
            <stop offset="100%" stopColor="var(--brand-to)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <polygon points={area} fill="url(#trade-area)" />
        <polyline points={points} fill="none" stroke="var(--brand-to)" strokeWidth={1.6} />
      </>
    );
  }, [bars, geometry, chartType]);

  const maSeries = useMemo(() => {
    if (!geometry) return null;
    return maPeriods.map((period, maIndex) => {
      const averages = movingAverage(
        bars.map((bar) => bar.close),
        period,
      );
      const points = averages
        .map((value, index) => (value === null ? null : `${geometry.x(index)},${geometry.y(value)}`))
        .filter(Boolean)
        .join(' ');
      return (
        <polyline
          key={period}
          points={points}
          fill="none"
          stroke={MA_COLORS[maIndex % MA_COLORS.length]}
          strokeWidth={1.2}
          strokeOpacity={0.85}
        />
      );
    });
  }, [bars, geometry, maPeriods]);

  // 滚轮缩放：向上放大、向下缩小；必须非被动监听才能阻止页面跟随滚动
  useEffect(() => {
    if (!zoomable) return;
    const node = containerRef.current;
    if (!node) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (Math.abs(event.deltaY) < 0.5) return;
      setVisibleCount((prev) => {
        const total = totalRef.current;
        const current = prev ?? total;
        if (event.deltaY < 0) {
          return Math.max(Math.min(MIN_VISIBLE_BARS, total), Math.round(current * 0.86));
        }
        const next = Math.round(current * 1.16);
        return next >= total ? null : next;
      });
      setHover(null);
    };
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, [zoomable]);

  return (
    <div ref={containerRef} className="relative h-full w-full">
      {loading && bars.length === 0 ? (
        <div className="flex h-full items-center px-2">
          <Skeleton className="h-full w-full" />
        </div>
      ) : !geometry ? (
        // 有数据但绘图区被挤到 0 宽（窄窗口）时不要再提示「暂无K线数据」，避免误导
        bars.length === 0 ? (
          <div className="flex h-full items-center justify-center text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            {t('暂无K线数据')}
          </div>
        ) : null
      ) : (
        <svg
          width={size.width}
          height={size.height}
          onMouseMove={handleMove}
          onMouseLeave={() => setHover(null)}
          className="block"
        >
          {/* 横向网格与价格刻度 */}
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = geometry.padTop + geometry.priceH * ratio;
            const price = geometry.priceAt(ratio);
            return (
              <g key={ratio}>
                {showGrid ? (
                  <line
                    x1={geometry.padLeft}
                    x2={size.width - geometry.padRight}
                    y1={y}
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeDasharray="3 4"
                    strokeOpacity={0.7}
                  />
                ) : null}
                <text x={size.width - geometry.padRight + 6} y={y + 3.5} fontSize={10} fill="var(--text-tertiary)">
                  {price.toFixed(decimals)}
                </text>
              </g>
            );
          })}

          {/* 纵向时间刻度 */}
          {[0.15, 0.4, 0.65, 0.9].map((ratio) => {
            const index = Math.min(bars.length - 1, Math.floor(bars.length * ratio));
            const x = geometry.x(index);
            return (
              <g key={ratio}>
                {showGrid ? (
                  <line
                    x1={x}
                    x2={x}
                    y1={geometry.padTop}
                    y2={geometry.padTop + geometry.priceH}
                    stroke="var(--border-subtle)"
                    strokeDasharray="3 4"
                    strokeOpacity={0.45}
                  />
                ) : null}
                <text x={x} y={size.height - 6} fontSize={10} textAnchor="middle" fill="var(--text-tertiary)">
                  {timeLabel(bars[index].time, showSeconds)}
                </text>
              </g>
            );
          })}

          {/* 主图（memo 复用，避免 hover 时重建全部 K 线节点） */}
          {mainSeries}

          {/* 均线（memo 复用） */}
          {maSeries}

          {/* 最新价线 */}
          {last ? (
            <g>
              <line
                x1={geometry.padLeft}
                x2={size.width - geometry.padRight}
                y1={geometry.y(last.close)}
                y2={geometry.y(last.close)}
                stroke="var(--brand-to)"
                strokeDasharray="4 3"
                strokeOpacity={0.9}
              />
              <rect
                x={size.width - geometry.padRight + 2}
                y={geometry.y(last.close) - 7.5}
                width={geometry.padRight - 6}
                height={15}
                rx={3}
                fill="var(--brand-to)"
              />
              <text x={size.width - geometry.padRight + 6} y={geometry.y(last.close) + 3.5} fontSize={10} fill="#fff">
                {last.close.toFixed(decimals)}
              </text>
              {/* 最新价呼吸点：实时行情每跳一次都保持脉动 */}
              <circle
                className="price-pulse"
                cx={geometry.x(bars.length - 1)}
                cy={geometry.y(last.close)}
                r={4}
                fill={last.close >= last.open ? UP : DOWN}
              />
              <circle
                cx={geometry.x(bars.length - 1)}
                cy={geometry.y(last.close)}
                r={2.6}
                fill={last.close >= last.open ? UP : DOWN}
                stroke="#fff"
                strokeWidth={1}
              />
            </g>
          ) : null}

          {/* 开仓标识：开仓价虚线 + 开仓点 + 右侧价格标签 */}
          {marker ? (
            <g pointerEvents="none">
              <line
                x1={marker.x}
                x2={size.width - geometry.padRight}
                y1={marker.y}
                y2={marker.y}
                stroke={marker.color}
                strokeDasharray="4 3"
                strokeWidth={1}
                strokeOpacity={0.9}
              />
              <line
                x1={marker.x}
                x2={marker.x}
                y1={geometry.padTop}
                y2={geometry.padTop + geometry.priceH}
                stroke={marker.color}
                strokeDasharray="2 3"
                strokeOpacity={0.35}
              />
              {/* 大号开仓点：外圈光晕 + 白边圆点 + 方向箭头 */}
              <circle cx={marker.x} cy={marker.y} r={9} fill={marker.color} fillOpacity={0.16} />
              <circle cx={marker.x} cy={marker.y} r={5.4} fill={marker.color} stroke="#fff" strokeWidth={1.8} />
              <path
                d={trade?.tradeType === 'bear' ? 'M0,2.8 L2.8,-1.8 L-2.8,-1.8 Z' : 'M0,-2.8 L2.8,1.8 L-2.8,1.8 Z'}
                fill="#fff"
                transform={`translate(${marker.x}, ${marker.y})`}
              />
              <rect
                x={size.width - geometry.padRight + 2}
                y={marker.y - 7.5}
                width={geometry.padRight - 6}
                height={15}
                rx={3}
                fill={marker.color}
              />
              <text x={size.width - geometry.padRight + 6} y={marker.y + 3.5} fontSize={10} fill="#fff">
                {marker.entryPrice.toFixed(decimals)}
              </text>
              {/* 方向 + 倒计时徽标：始终固定在开仓点上方 */}
              {markerBadge ? (
                <g>
                  <rect
                    x={markerBadge.cx - 29}
                    y={markerBadge.top}
                    width={58}
                    height={19}
                    rx={9.5}
                    fill={marker.color}
                    fillOpacity={0.18}
                    stroke={marker.color}
                    strokeOpacity={0.55}
                  />
                  <text
                    x={markerBadge.cx}
                    y={markerBadge.top + 13}
                    fontSize={10.5}
                    fontWeight={700}
                    textAnchor="middle"
                    fill={marker.color}
                  >
                    {trade?.tradeType === 'bear' ? `▼ ${t('看跌')}` : `▲ ${t('看涨')}`}
                  </text>
                </g>
              ) : null}
            </g>
          ) : null}

          {/* 倒计时：贴在最新行情点对应的 X 轴上 */}
          {countdownBadge && countdown ? (
            <g pointerEvents="none">
              <rect
                x={countdownBadge.x}
                y={countdownBadge.y}
                width={74}
                height={15}
                rx={3.5}
                fill="rgba(108,72,245,0.92)"
              />
              <text
                x={countdownBadge.x + 37}
                y={countdownBadge.y + 10.8}
                fontSize={9.5}
                fontWeight={600}
                textAnchor="middle"
                fill="#fff"
              >
                {t('倒计时 {n}', { n: countdown ?? 0 })}
              </text>
            </g>
          ) : null}

          {/* 结算结果：倒计时结束点右上方 */}
          {outcomeBadge && outcome ? (
            <g pointerEvents="none">
              <rect
                x={outcomeBadge.x}
                y={outcomeBadge.y}
                width={78}
                height={20}
                rx={10}
                fill="var(--bg-panel)"
                stroke={outcome.tone === 'up' ? 'var(--up)' : 'var(--down)'}
                strokeOpacity={0.55}
                strokeWidth={1}
              />
              <text
                x={outcomeBadge.x + 39}
                y={outcomeBadge.y + 13.5}
                fontSize={10.5}
                fontWeight={700}
                textAnchor="middle"
                fill={outcome.tone === 'up' ? UP : DOWN}
              >
                {t('结算 {label}', { label: t(outcome.label) })}
              </text>
            </g>
          ) : null}

          {/* 条件单：限价水平虚线（触发价）+ 右侧价格标签 + 撤单 × */}
          {conditionMarkers.limits.map((item) => (
            <g key={`cond-limit-${item.id}`}>
              <g pointerEvents="none">
                <line
                  x1={geometry.padLeft}
                  x2={size.width - geometry.padRight}
                  y1={item.y}
                  y2={item.y}
                  stroke={item.color}
                  strokeDasharray="4 3"
                  strokeWidth={1}
                  strokeOpacity={0.8}
                />
                <rect
                  x={geometry.padLeft + 2}
                  y={item.y - 18}
                  width={86}
                  height={14}
                  rx={3}
                  fill={item.color}
                  fillOpacity={0.92}
                />
                <text x={geometry.padLeft + 6} y={item.y - 8} fontSize={9.5} fill="#fff">
                  {item.label}
                </text>
                <rect
                  x={size.width - geometry.padRight + 2}
                  y={item.y - 7.5}
                  width={geometry.padRight - 6}
                  height={15}
                  rx={3}
                  fill={item.color}
                />
                <text
                  x={size.width - geometry.padRight + 6}
                  y={item.y + 3.5}
                  fontSize={10}
                  fill="#fff"
                >
                  {item.price.toFixed(decimals)}
                </text>
              </g>
              {onCancelConditional ? (
                <g
                  className="cursor-pointer"
                  onClick={(event) => {
                    event.stopPropagation();
                    onCancelConditional(item.id);
                  }}
                >
                  <circle
                    cx={geometry.padLeft + 2 + 86 + 9}
                    cy={item.y - 11}
                    r={8}
                    fill="var(--bg-panel)"
                    stroke={item.color}
                    strokeOpacity={0.7}
                  />
                  <text
                    x={geometry.padLeft + 2 + 86 + 9}
                    y={item.y - 7.4}
                    fontSize={11}
                    textAnchor="middle"
                    fill={item.color}
                  >
                    ×
                  </text>
                </g>
              ) : null}
            </g>
          ))}

          {/* 条件单：时间单垂直虚线（触发时刻）+ X 轴徽标 + 撤单 × */}
          {conditionMarkers.times.map((item) => {
            const badgeX = Math.min(
              size.width - geometry.padRight - 34,
              Math.max(geometry.padLeft + 2, item.x - 26),
            );
            const cancelX = Math.min(size.width - geometry.padRight - 8, badgeX + 60);
            return (
              <g key={`cond-time-${item.id}`}>
                <g pointerEvents="none">
                  <line
                    x1={item.x}
                    x2={item.x}
                    y1={geometry.padTop}
                    y2={geometry.padTop + geometry.priceH}
                    stroke={item.color}
                    strokeDasharray="3 4"
                    strokeOpacity={0.75}
                  />
                  <rect
                    x={badgeX}
                    y={size.height - 21}
                    width={52}
                    height={15}
                    rx={3.5}
                    fill={item.color}
                    fillOpacity={0.92}
                  />
                  <text
                    x={badgeX + 26}
                    y={size.height - 10.4}
                    fontSize={9.5}
                    fontWeight={600}
                    textAnchor="middle"
                    fill="#fff"
                  >
                    {item.label}
                  </text>
                </g>
                {onCancelConditional ? (
                  <g
                    className="cursor-pointer"
                    onClick={(event) => {
                      event.stopPropagation();
                      onCancelConditional(item.id);
                    }}
                  >
                    <circle
                      cx={cancelX}
                      cy={size.height - 13.5}
                      r={8}
                      fill="var(--bg-panel)"
                      stroke={item.color}
                      strokeOpacity={0.7}
                    />
                    <text
                      x={cancelX}
                      y={size.height - 9.9}
                      fontSize={11}
                      textAnchor="middle"
                      fill={item.color}
                    >
                      ×
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}

          {/* 十字光标 */}
          {showCrosshair && hover !== null && hoverBar ? (
            <g pointerEvents="none">
              <line
                x1={geometry.x(hover)}
                x2={geometry.x(hover)}
                y1={geometry.padTop}
                y2={geometry.padTop + geometry.priceH}
                stroke="var(--text-tertiary)"
                strokeDasharray="3 3"
                strokeOpacity={0.55}
              />
              <line
                x1={geometry.padLeft}
                x2={size.width - geometry.padRight}
                y1={geometry.y(hoverBar.close)}
                y2={geometry.y(hoverBar.close)}
                stroke="var(--text-tertiary)"
                strokeDasharray="3 3"
                strokeOpacity={0.55}
              />
              <rect
                x={size.width - geometry.padRight + 2}
                y={geometry.y(hoverBar.close) - 7.5}
                width={geometry.padRight - 6}
                height={15}
                rx={3}
                fill="var(--bg-panel-2)"
              />
              <text
                x={size.width - geometry.padRight + 6}
                y={geometry.y(hoverBar.close) + 3.5}
                fontSize={10}
                fill="var(--text-primary)"
              >
                {hoverBar.close.toFixed(decimals)}
              </text>
            </g>
          ) : null}
        </svg>
      )}

      {/* 缩放控制：悬浮在图表底部中间，半透明不遮挡行情 */}
      {zoomable && bars.length > 0 ? (
        <div
          className="absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-full border px-1 py-1"
          style={{
            background: 'color-mix(in srgb, var(--bg-panel) 78%, transparent)',
            borderColor: 'var(--border-subtle)',
            backdropFilter: 'blur(8px)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          <button
            type="button"
            title={t('缩小')}
            aria-label={t('缩小')}
            disabled={!canZoomOut}
            onClick={zoomOut}
            className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-35"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Minus size={13} />
          </button>
          <span
            className="tabular min-w-[26px] select-none text-center text-[10px]"
            style={{ color: 'var(--text-tertiary)' }}
          >
            {bars.length}
          </span>
          <button
            type="button"
            title={t('放大')}
            aria-label={t('放大')}
            disabled={!canZoomIn}
            onClick={zoomIn}
            className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-35"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Plus size={13} />
          </button>
        </div>
      ) : null}

      {/* 持仓倒计时 / 结算盈亏（与下单联动） */}
      {trade && !outcome ? (
        <div
          className="pointer-events-none absolute right-2 top-1.5 z-10 flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-medium"
          style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-subtle)', boxShadow: 'var(--shadow-float)' }}
        >
          <span style={{ color: trade.tradeType === 'bull' ? 'var(--up)' : 'var(--down)' }}>
            {trade.tradeType === 'bull' ? t('看涨') : t('看跌')}{t('开仓')}
          </span>
          <span className="tabular" style={{ color: 'var(--text-secondary)' }}>
            {t('倒计时')} {countdown ?? '--'}
          </span>
        </div>
      ) : null}

      {/* 窗口外的时间单：右上角列表式徽标（触发时刻不在可视时间窗内） */}
      {conditionMarkers.offscreen.length > 0 ? (
        <div className="pointer-events-none absolute right-2 top-9 z-10 flex flex-col items-end gap-1">
          {conditionMarkers.offscreen.map((item) => (
            <div
              key={`cond-off-${item.id}`}
              className="pointer-events-auto flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-medium"
              style={{
                background: 'var(--bg-panel)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-float)',
                color: item.color,
              }}
            >
              <span className="tabular">⏱ {item.label}</span>
              {onCancelConditional ? (
                <button
                  type="button"
                  onClick={() => onCancelConditional(item.id)}
                  className="flex h-4 w-4 items-center justify-center rounded-full text-[11px] leading-none"
                  style={{ background: 'var(--bg-panel-2)', color: 'var(--text-secondary)' }}
                  aria-label={t('撤单')}
                >
                  ×
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {showCrosshair && hoverBar ? (
        <div
          className="pointer-events-none absolute left-2 top-1 rounded-lg border px-2 py-1 text-[10px]"
          style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-subtle)', color: 'var(--text-tertiary)' }}
        >
          <span className="tabular">{timeLabel(hoverBar.time, showSeconds)}</span>
          <span className="tabular ms-2">{t('开')} {hoverBar.open.toFixed(decimals)}</span>
          <span className="tabular ms-2">{t('高')} {hoverBar.high.toFixed(decimals)}</span>
          <span className="tabular ms-2">{t('低')} {hoverBar.low.toFixed(decimals)}</span>
          <span className="tabular ms-2">{t('收')} {hoverBar.close.toFixed(decimals)}</span>
        </div>
      ) : null}
    </div>
  );
}
