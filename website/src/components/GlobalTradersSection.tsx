'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Users, Globe2, TrendingUp } from 'lucide-react';
import { useAuthAction, QrModal } from './useAuthAction';

interface GlobalTradersSectionProps {
  title: string;
  subtitle: string;
  stats: { value: string; label: string }[];
  traders: { name: string; country: string; flag: string; pnl: string }[];
  ctaText: string;
}

export default function GlobalTradersSection({
  title,
  subtitle,
  stats,
  traders,
  ctaText,
}: GlobalTradersSectionProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const auth = useAuthAction();

  useEffect(() => {
    if (isPaused) return;
    intervalRef.current = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % traders.length);
    }, 2800);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isPaused, traders.length]);

  const handleDotClick = useCallback((index: number) => {
    setActiveIndex(index);
  }, []);

  return (
    <section className="relative bg-gradient-to-br from-primary-dark via-[#0F1A36] to-black overflow-hidden py-24 px-4">
      {/* Background glow */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-[600px] h-[600px] bg-primary-blue/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[500px] bg-purple-500/10 rounded-full blur-3xl" />
      </div>

      {/* Grid pattern */}
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      <div className="relative max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        {/* Left: Text + Stats */}
        <div className="space-y-8 animate-[fadeInUp_0.6s_ease-out]">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 backdrop-blur-sm">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              <span className="text-xs font-medium text-emerald-300">
                {ctaText}
              </span>
            </div>
            <h2 className="text-4xl md:text-5xl font-bold text-white leading-tight">
              {title}
            </h2>
            <p className="text-lg text-white/60 leading-relaxed">{subtitle}</p>
          </div>

          {/* Stats grid */}
          <div className="grid grid-cols-3 gap-4">
            {stats.map((stat, i) => {
              const Icon = [Users, Globe2, TrendingUp][i] || Users;
              return (
                <div
                  key={i}
                  className="p-4 rounded-xl bg-white/[0.03] border border-white/10 backdrop-blur-sm hover:bg-white/[0.06] transition-colors"
                >
                  <Icon className="w-4 h-4 text-primary-blue mb-2" />
                  <div className="text-2xl md:text-3xl font-bold text-white">
                    {stat.value}
                  </div>
                  <div className="text-xs text-white/50 mt-1">{stat.label}</div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={auth.trigger}
              className="inline-flex items-center justify-center px-6 py-3 rounded-full bg-primary-blue text-white font-semibold hover:bg-[#1A6AD9] transition-colors"
            >
              {ctaText}
            </button>
            <QrModal
              isOpen={auth.isQrModalOpen}
              onClose={() => auth.setIsQrModalOpen(false)}
            />
            <div className="flex -space-x-2">
              {traders.slice(0, 5).map((t, i) => (
                <div
                  key={i}
                  className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-blue to-purple-500 border-2 border-primary-dark flex items-center justify-center text-xs"
                  title={t.name}
                >
                  {t.flag}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Interactive trader cards */}
        <div
          className="relative h-[480px]"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
        >
          {/* Floating cards */}
          <div className="absolute inset-0">
            {traders.map((trader, i) => {
              const position = (i - activeIndex + traders.length) % traders.length;
              const half = Math.floor(traders.length / 2);
              const offset =
                position <= half ? position : position - traders.length;
              const translateY = offset * 80;
              const scale = offset === 0 ? 1 : 0.85;
              const opacity = Math.abs(offset) > 2 ? 0 : 1 - Math.abs(offset) * 0.3;
              const zIndex = 10 - Math.abs(offset);

              return (
                <div
                  key={i}
                  className="absolute left-1/2 top-1/2 w-[340px] max-w-[90%]"
                  style={{
                    transform: `translate(-50%, -50%) translateY(${translateY}px) scale(${scale})`,
                    opacity,
                    zIndex,
                    transition: 'all 0.6s cubic-bezier(0.4, 0, 0.2, 1)',
                  }}
                >
                  <div className="bg-gradient-to-br from-white/[0.08] to-white/[0.02] backdrop-blur-xl border border-white/10 rounded-2xl p-5 shadow-2xl">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary-blue to-purple-500 flex items-center justify-center text-xl">
                        {trader.flag}
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {trader.name}
                        </div>
                        <div className="text-xs text-white/50">{trader.country}</div>
                      </div>
                      <div className="ml-auto px-2 py-1 rounded-md bg-emerald-500/15 text-emerald-400 text-xs font-semibold">
                        {trader.pnl}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-white/5">
                      <span className="text-xs text-white/40">BTC/USD</span>
                      <span className="text-xs text-white/60">→ Call Option</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dots indicator（外层 padding 扩大触控区以满足移动端 ≥24px 目标，视觉圆点不变） */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-1.5 z-30">
            {traders.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => handleDotClick(i)}
                className="p-2 flex items-center justify-center"
                aria-label={`View trader ${i + 1}`}
              >
                <span
                  className={`h-2 rounded-full transition-all block ${
                    i === activeIndex
                      ? 'w-6 bg-primary-blue'
                      : 'w-2 bg-white/30 hover:bg-white/50'
                  }`}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
