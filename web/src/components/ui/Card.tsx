import type { CSSProperties, ReactNode } from 'react';
import { formatPercent } from '../../lib/format';

export function Card({
  children,
  className = '',
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <section className={`card ${className}`} style={style}>
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold leading-6" style={{ color: 'var(--text-primary)' }}>
          {title}
        </h2>
        {subtitle ? (
          <p className="mt-0.5 truncate text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            {subtitle}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

export function ChangeText({
  value,
  className = '',
  showArrow = false,
}: {
  value: number | null | undefined;
  className?: string;
  showArrow?: boolean;
}) {
  const num = Number(value ?? 0);
  const color = num > 0 ? 'var(--up)' : num < 0 ? 'var(--down)' : 'var(--text-secondary)';
  return (
    <span className={`tabular font-medium ${className}`} style={{ color }}>
      {showArrow ? (num > 0 ? '▲ ' : num < 0 ? '▼ ' : '') : null}
      {formatPercent(num)}
    </span>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-1 px-6 text-center">
      <p className="text-[13px] font-medium" style={{ color: 'var(--text-secondary)' }}>
        {title}
      </p>
      {hint ? (
        <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Tag({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'brand' | 'up' | 'down' | 'warn' }) {
  const tones: Record<string, { bg: string; color: string }> = {
    default: { bg: 'var(--bg-panel-2)', color: 'var(--text-secondary)' },
    brand: { bg: 'rgba(108,72,245,0.16)', color: '#a78bfa' },
    up: { bg: 'color-mix(in srgb, var(--up) 14%, transparent)', color: 'var(--up)' },
    down: { bg: 'color-mix(in srgb, var(--down) 14%, transparent)', color: 'var(--down)' },
    warn: { bg: 'rgba(245,158,11,0.16)', color: '#f59e0b' },
  };
  const toneStyle = tones[tone];
  return (
    <span
      className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4"
      style={{ background: toneStyle.bg, color: toneStyle.color }}
    >
      {children}
    </span>
  );
}
