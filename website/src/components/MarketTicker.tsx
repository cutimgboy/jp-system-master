'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { useAllMarketInstruments } from '@/hooks/useMarketData';

/** 跑马灯最多展示的品种数量（保持滚动条长度适中） */
const MAX_ITEMS = 12;

/**
 * 顶部行情跑马灯：品种与行情来自后台"行情管理"（品种目录 + 实时行情，10 秒轮询）。
 */
export default function MarketTicker() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const locale = useLocale();
  const instruments = useAllMarketInstruments(locale);

  const tickers = instruments.slice(0, MAX_ITEMS);
  const items = [...tickers, ...tickers];

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let animationId: number;
    let position = 0;

    const animate = () => {
      if (!isPaused) {
        position -= 0.5;
        if (Math.abs(position) >= el.scrollWidth / 2) {
          position = 0;
        }
        el.style.transform = `translateX(${position}px)`;
      }
      animationId = requestAnimationFrame(animate);
    };

    animationId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationId);
  }, [isPaused]);

  if (tickers.length === 0) return null;

  return (
    <div
      className="overflow-hidden bg-primary-dark/5 border-y border-gray-200"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div ref={scrollRef} className="flex items-center gap-8 py-2 px-4 whitespace-nowrap">
        {items.map((ticker, i) => (
          <span key={`${ticker.code}-${i}`} className="inline-flex items-center gap-2 text-sm">
            <span className="font-medium text-primary-dark">{ticker.name}</span>
            <span className="text-text-secondary">{ticker.price}</span>
            <span className={ticker.changePercent >= 0 ? 'text-green' : 'text-red'}>
              {ticker.changePercent >= 0 ? '+' : ''}
              {ticker.changePercent.toFixed(2)}%
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
