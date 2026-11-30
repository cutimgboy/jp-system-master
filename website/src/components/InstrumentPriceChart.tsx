'use client';

import { basePath } from '@/lib/base-path';
import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface KlinePoint {
  time: number;
  close?: number;
  price?: number;
  open?: number;
  high?: number;
  low?: number;
}

type RangeKey = 'week' | 'month' | 'quarter' | 'year';

/** 时间范围 → 后台日 K 条数 + 兜底合成走势的天数跨度/点数 */
const RANGES: Array<{ key: RangeKey; limit: number; days: number; points: number }> = [
  { key: 'week', limit: 7, days: 7, points: 28 },
  { key: 'month', limit: 30, days: 30, points: 30 },
  { key: 'quarter', limit: 90, days: 90, points: 36 },
  { key: 'year', limit: 365, days: 365, points: 48 },
];

const W = 600;
const H = 220;

/** 以品种 code 为种子的确定性随机游走（后台 K 线不可用时的兜底走势） */
function synthSeries(
  seed: number,
  points: number,
  positive: boolean,
  open: number,
  price: number,
  days: number,
): { values: number[]; times: number[] } {
  let s = seed || 1;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  // 振幅随时间跨度放大（sqrt(days)），使不同范围视觉差异明显
  const scale = Math.sqrt(days / 30) || 1;
  const values: number[] = [open];
  for (let i = 1; i < points - 1; i++) {
    const progress = i / (points - 1);
    const drift = open + (price - open) * progress;
    values.push(drift * (1 - 0.012 * scale + rand() * 0.024 * scale));
  }
  values.push(price);

  const now = Date.now();
  const step = (days * 86400_000) / (points - 1);
  const times = values.map((_, i) => now - (points - 1 - i) * step);
  return { values, times };
}

/**
 * 品种价格走势图：支持 近1周/近1月/近3月/近1年 时间范围切换（对齐 APP 端 K 线图表）。
 * 数据来自后台历史 K 线接口（日 K 收盘价）；后台不可用或无数据时回退确定性合成走势。
 */
export default function InstrumentPriceChart({
  code,
  quote,
}: {
  code: string;
  quote: { open?: number; price?: number; changePercent?: number } | null;
}) {
  const t = useTranslations('markets.instrument.chart');
  const locale = useLocale();
  const [range, setRange] = useState<RangeKey>('month');
  const [klines, setKlines] = useState<KlinePoint[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const conf = RANGES.find((r) => r.key === range)!;
    setLoading(true);
    fetch(`${basePath}/backend/quote/kline/${encodeURIComponent(code)}?interval=1d&limit=${conf.limit}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled) return;
        const list: KlinePoint[] = Array.isArray(json?.data?.data) ? json.data.data : [];
        setKlines(list.filter((k) => k && (k.close ?? k.price) != null));
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setKlines([]);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code, range]);

  const chart = useMemo(() => {
    const conf = RANGES.find((r) => r.key === range)!;
    const points = klines === null ? [] : klines;
    // 仅当后台返回的数据量覆盖所选范围（如近1周需≥7根日K）才使用真实数据，
    // 覆盖不足（后台快照刚开始积累）时回退合成走势，保证各范围视觉可区分
    const hasReal = points.length >= conf.limit;
    const seed = [...code].reduce((a, c) => a + c.charCodeAt(0) * 31, 0);
    const open = quote?.open ?? quote?.price ?? 0;
    const price = quote?.price ?? open;
    const isSynthetic = !hasReal;

    // 真实数据按时间升序取收盘价；兜底数据锚定开盘价与最新价
    const sorted = [...points].sort((a, b) => a.time - b.time);
    const values = hasReal
      ? sorted.map((k) => k.close ?? k.price ?? 0)
      : synthSeries(seed, conf.points, (quote?.changePercent ?? 0) >= 0, open, price, conf.days).values;
    const times = hasReal
      ? sorted.map((k) => k.time * 1000)
      : synthSeries(seed, conf.points, (quote?.changePercent ?? 0) >= 0, open, price, conf.days).times;

    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const n = values.length;
    const coords = values.map((v, i) => {
      const x = (i / (n - 1)) * W;
      const y = H - ((v - min) / span) * H;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    // 整段涨跌方向取首尾价格
    const first = values[0];
    const last = values[n - 1];
    const positive = last >= first;
    const lineColor = positive ? '#16A34A' : '#E11D48';
    const fillColor = positive ? 'rgba(22,163,74,0.10)' : 'rgba(225,29,72,0.10)';

    // X 轴日期刻度：首/1/3/2/3/尾（近1年含年份，其余显示月-日）
    const dateFmt = new Intl.DateTimeFormat(locale, {
      month: 'short',
      year: range === 'year' ? 'numeric' : undefined,
      day: range === 'year' ? undefined : 'numeric',
    });
    const ticks = [0, Math.floor((n - 1) / 3), Math.floor(((n - 1) * 2) / 3), n - 1]
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .map((idx) => ({ idx, label: dateFmt.format(new Date(times[idx])) }));

    return {
      line: `M${coords.join(' L')}`,
      area: `M0,${H} L${coords.join(' L')} L${W},${H} Z`,
      lineColor,
      fillColor,
      last,
      first,
      changePct: first ? ((last - first) / first) * 100 : 0,
      ticks,
      isSynthetic,
    };
  }, [klines, range, code, quote, locale]);

  const lastPrice = quote?.price != null ? quote.price.toFixed(2) : chart.last.toFixed(2);

  return (
    <div>
      {/* 时间范围切换 */}
      <div className="flex items-center gap-1.5 mb-3">
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => setRange(r.key)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-200 ${
              range === r.key
                ? 'bg-primary-blue text-white'
                : 'bg-gray-100 text-text-secondary hover:bg-gray-200'
            }`}
          >
            {t(`ranges.${r.key}`)}
          </button>
        ))}
        <span
          className={`ml-auto text-xs font-medium flex items-center gap-1 ${
            chart.changePct >= 0 ? 'text-green' : 'text-red'
          }`}
        >
          {chart.changePct >= 0 ? (
            <TrendingUp className="w-3.5 h-3.5" />
          ) : (
            <TrendingDown className="w-3.5 h-3.5" />
          )}
          {chart.changePct >= 0 ? '+' : ''}
          {chart.changePct.toFixed(2)}%
          <span className="text-text-secondary/70 font-normal">{t('periodChange')}</span>
        </span>
      </div>

      <div className="relative rounded-xl bg-gray-50/60">
        {loading ? (
          <div className="h-[220px] flex items-center justify-center text-sm text-text-secondary">
            <span className="animate-pulse">{t('loading')}</span>
          </div>
        ) : (
          <>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[220px]" preserveAspectRatio="none">
              <path d={chart.area} fill={chart.fillColor} />
              <path
                d={chart.line}
                fill="none"
                stroke={chart.lineColor}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div
              className="absolute top-2 right-3 text-sm font-semibold tabular-nums"
              style={{ color: chart.lineColor }}
            >
              {lastPrice}
            </div>
            {/* X 轴日期刻度 */}
            {chart.ticks.length > 0 && (
              <div className="flex justify-between px-1 pt-1 pb-0.5 text-[10px] text-text-secondary/70 tabular-nums">
                {chart.ticks.map((tick) => (
                  <span key={tick.idx}>{tick.label}</span>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
