'use client';

import { useState } from 'react';
import {
  Headphones,
  LineChart,
  Wallet,
  Coins,
  TrendingUp,
  Gift,
  LucideIcon,
} from 'lucide-react';

interface BenefitFeature {
  title: string;
  desc: string;
}

interface BenefitStat {
  value: string;
  label: string;
}

interface BenefitsShowcaseProps {
  title: string;
  subtitle: string;
  features: BenefitFeature[];
  stats?: BenefitStat[];
}

const ICONS: LucideIcon[] = [Coins, TrendingUp, Gift, Wallet, Headphones, LineChart];

const ACCENTS = [
  {
    iconBg: 'from-emerald-400/15 to-emerald-500/5',
    iconColor: 'text-emerald-500',
    glow: 'bg-emerald-400/10',
    ring: 'group-hover:border-emerald-400/30',
  },
  {
    iconBg: 'from-primary-blue/15 to-primary-blue/5',
    iconColor: 'text-primary-blue',
    glow: 'bg-primary-blue/10',
    ring: 'group-hover:border-primary-blue/30',
  },
  {
    iconBg: 'from-purple-400/15 to-purple-500/5',
    iconColor: 'text-purple-500',
    glow: 'bg-purple-400/10',
    ring: 'group-hover:border-purple-400/30',
  },
  {
    iconBg: 'from-amber-400/15 to-amber-500/5',
    iconColor: 'text-amber-500',
    glow: 'bg-amber-400/10',
    ring: 'group-hover:border-amber-400/30',
  },
  {
    iconBg: 'from-rose-400/15 to-rose-500/5',
    iconColor: 'text-rose-500',
    glow: 'bg-rose-400/10',
    ring: 'group-hover:border-rose-400/30',
  },
  {
    iconBg: 'from-cyan-400/15 to-cyan-500/5',
    iconColor: 'text-cyan-500',
    glow: 'bg-cyan-400/10',
    ring: 'group-hover:border-cyan-400/30',
  },
];

/**
 * "开设JPMTrading账户的优势" showcase.
 * Redesigned with a deep-navy gradient background, glassmorphism cards,
 * numbered badges, decorative glow, and hover-reveal accent colors so the
 * module reads as a premium feature section while staying consistent with
 * the site's primary-blue / dark palette.
 */
export default function BenefitsShowcase({
  title,
  subtitle,
  features,
  stats,
}: BenefitsShowcaseProps) {
  const [active, setActive] = useState<number | null>(null);

  return (
    <section
      className="relative overflow-hidden py-20 px-4"
      style={{
        background:
          'radial-gradient(ellipse 60% 50% at 80% 20%, rgba(45, 127, 249, 0.18), transparent 60%),' +
          'radial-gradient(ellipse 50% 40% at 20% 80%, rgba(167, 139, 250, 0.14), transparent 55%),' +
          'linear-gradient(180deg, #0A1A35 0%, #0D1B2A 100%)',
      }}
    >
      {/* Subtle grid pattern */}
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      <div className="relative max-w-7xl mx-auto">
        {/* Header */}
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-bold text-white">
            {title}
          </h2>
          <p className="text-sm md:text-base text-white/60 mt-3 max-w-2xl mx-auto">
            {subtitle}
          </p>
        </div>

        {/* Cards grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((feature, i) => {
            const Icon = ICONS[i % ICONS.length];
            const accent = ACCENTS[i % ACCENTS.length];
            const isActive = active === i;
            return (
              <div
                key={i}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                className={`group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-sm p-6 transition-all duration-300 hover:-translate-y-1.5 hover:bg-white/[0.06] ${accent.ring}`}
              >
                {/* Decorative glow */}
                <div
                  className={`absolute -top-12 -right-12 w-32 h-32 ${accent.glow} rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500`}
                />

                <div className="relative">
                  {/* Number badge */}
                  <div className="flex items-center justify-between mb-5">
                    <div
                      className={`w-12 h-12 rounded-xl bg-gradient-to-br ${accent.iconBg} flex items-center justify-center transition-transform duration-300 group-hover:scale-110`}
                    >
                      <Icon className={`w-6 h-6 ${accent.iconColor}`} />
                    </div>
                    <span className="text-4xl font-bold text-white/5 group-hover:text-white/10 transition-colors">
                      0{i + 1}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-white mb-2 leading-snug">
                    {feature.title}
                  </h3>
                  <p className="text-xs text-white/55 leading-relaxed">
                    {feature.desc}
                  </p>

                  {/* Animated underline */}
                  <div className="mt-4 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent">
                    <div
                      className={`h-full bg-gradient-to-r ${accent.iconBg.replace('/15', '').replace('/5', '')} transition-all duration-500 ${isActive ? 'w-full' : 'w-0'}`}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Stats strip（i18n 驱动） */}
        {stats && stats.length > 0 && (
          <div className="mt-12 flex flex-wrap justify-center gap-x-12 gap-y-4 text-center">
            {stats.map((stat, i) => (
              <div key={i} className="flex items-center gap-12">
                {i > 0 && <div className="w-px bg-white/10" />}
                <div>
                  <div className="text-2xl md:text-3xl font-bold text-white">
                    {stat.value}
                  </div>
                  <div className="text-xs text-white/50 mt-1">{stat.label}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
