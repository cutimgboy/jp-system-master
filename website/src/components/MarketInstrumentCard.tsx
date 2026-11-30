'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

interface MarketInstrumentCardProps {
  name: string;
  code: string;
  logo: string;
  price: number;
  changeAmount: number;
  changePercent: number;
  sparkline: number[];
  /** Decimal places to render the price with. Auto-detected if omitted. */
  decimals?: number;
  /** 详情页链接（可选）；提供时整张卡片可点击跳转 */
  href?: string;
}

function formatPrice(price: number): string {
  let decimals = 2;
  if (price >= 1000) decimals = 2;
  else if (price >= 1) decimals = 2;
  else if (price >= 0.01) decimals = 4;
  else decimals = 6;
  return price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatChangeAmount(amount: number): string {
  const sign = amount >= 0 ? '+' : '-';
  const abs = Math.abs(amount);
  let decimals = 2;
  if (abs >= 1) decimals = 2;
  else if (abs >= 0.01) decimals = 4;
  else decimals = 6;
  return `${sign}${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/** Build a smooth SVG polyline path from a 0..1 sparkline series. */
function buildSparklinePath(values: number[], width: number, height: number): string {
  if (values.length === 0) return '';
  const stepX = width / Math.max(values.length - 1, 1);
  const pad = 4;
  const innerH = height - pad * 2;
  return values
    .map((v, i) => {
      const x = i * stepX;
      const y = pad + (1 - v) * innerH;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
}

export default function MarketInstrumentCard({
  name,
  code,
  logo,
  price,
  changeAmount,
  changePercent,
  sparkline,
  href,
}: MarketInstrumentCardProps) {
  // logo 为空或后台图片加载失败时，用首字母占位
  const [logoBroken, setLogoBroken] = useState(false);
  const isPositive = changePercent >= 0;
  const lineColor = isPositive ? '#166534' : '#B91C1C'; // 与 tailwind green/red token 保持一致（WCAG AA 对比度）
  const fillColor = isPositive ? 'rgba(0,200,83,0.12)' : 'rgba(255,23,68,0.12)';

  const { linePath, areaPath, width, height } = useMemo(() => {
    const w = 120;
    const h = 40;
    const line = buildSparklinePath(sparkline, w, h);
    const area = `${line} L${w},${h} L0,${h} Z`;
    return { linePath: line, areaPath: area, width: w, height: h };
  }, [sparkline]);

  const cardBody = (
    <div className="group bg-white rounded-2xl border border-gray-100 shadow-card hover:shadow-hover p-5 transition-all duration-300 hover:-translate-y-1 hover:border-primary-blue/20 h-full">
      {/* Top row: logo + name/code */}
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-full bg-gray-50 border border-gray-100 flex items-center justify-center overflow-hidden flex-shrink-0">
          {logo && !logoBroken ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={logo}
              alt={name}
              className="w-full h-full object-cover"
              draggable={false}
              onError={() => setLogoBroken(true)}
            />
          ) : (
            <span className="text-sm font-bold text-text-secondary select-none">
              {name.charAt(0).toUpperCase()}
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-text-primary truncate">
            {name}
          </h3>
          <p className="text-xs text-text-secondary font-mono">{code}</p>
        </div>
      </div>

      {/* Price + change */}
      <div className="mt-4 flex items-end justify-between gap-2">
        <div>
          <p className="text-xl font-bold text-text-primary tabular-nums">
            {formatPrice(price)}
          </p>
          <p
            className="text-xs font-medium mt-0.5 tabular-nums"
            style={{ color: lineColor }}
          >
            {formatChangeAmount(changeAmount)} ({isPositive ? '+' : ''}{changePercent.toFixed(2)}%)
          </p>
        </div>

        {/* Sparkline chart */}
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`grad-${code}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={fillColor} />
              <stop offset="100%" stopColor="transparent" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill={`url(#grad-${code})`} />
          <path
            d={linePath}
            fill="none"
            stroke={lineColor}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Footer hint */}
      <div className="mt-4 pt-3 border-t border-gray-50 flex items-center justify-between">
        <span className="text-[10px] text-text-secondary uppercase tracking-wider">
          24h
        </span>
        <span
          className="text-[10px] font-medium px-1.5 py-0.5 rounded"
          style={{
            color: lineColor,
            background: isPositive ? 'rgba(0,200,83,0.08)' : 'rgba(255,23,68,0.08)',
          }}
        >
          {isPositive ? '▲' : '▼'} {Math.abs(changePercent).toFixed(2)}%
        </span>
      </div>
    </div>
  );

  // 提供详情页链接时整卡可点击跳转
  if (href) {
    return (
      <Link href={href} className="block h-full">
        {cardBody}
      </Link>
    );
  }
  return cardBody;
}
