import type { ReactNode } from 'react';

export function SectionCard({
  title,
  extra,
  children,
}: {
  title: string;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-950">{title}</h3>
        {extra}
      </div>
      <div className="px-4 py-3">{children}</div>
    </div>
  );
}

export function InfoField({
  label,
  value,
  tone,
  half,
}: {
  label: string;
  value: ReactNode;
  tone?: 'danger' | 'success' | 'warning';
  half?: boolean;
}) {
  const valueClass =
    tone === 'danger'
      ? 'text-rose-700'
      : tone === 'success'
        ? 'text-emerald-700'
        : 'text-slate-800';
  return (
    <div className={half ? 'flex items-start justify-between gap-3 py-1.5' : 'flex items-center justify-between gap-3 py-1.5'}>
      <span className="shrink-0 text-xs text-slate-500">{label}</span>
      <span className={`text-right text-sm font-medium ${valueClass}`}>{value ?? '-'}</span>
    </div>
  );
}

export function BoolBadge({ value, trueText, falseText }: { value: boolean; trueText: string; falseText: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
        value
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-slate-200 bg-slate-50 text-slate-600'
      }`}
    >
      {value ? trueText : falseText}
    </span>
  );
}
