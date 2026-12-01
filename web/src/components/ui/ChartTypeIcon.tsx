export type ChartType = 'candle' | 'line' | 'area';

/** 图表类型示意图：蜡烛 / 折线 / 面积 */
export function ChartTypeIcon({ type, className }: { type: ChartType; className?: string }) {
  if (type === 'candle') {
    return (
      <svg
        className={className}
        width="15"
        height="11"
        viewBox="0 0 20 14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M4 2.5v9" />
        <rect x="2.4" y="5" width="3.2" height="4" rx="0.6" fill="currentColor" stroke="none" />
        <path d="M10 1.5v11" />
        <rect x="8.4" y="3.5" width="3.2" height="6" rx="0.6" fill="currentColor" stroke="none" />
        <path d="M16 4v8" />
        <rect x="14.4" y="7" width="3.2" height="3" rx="0.6" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  if (type === 'line') {
    return (
      <svg
        className={className}
        width="15"
        height="11"
        viewBox="0 0 20 14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2 10.5 6.5 6 10 8.5 14 3.5 18 5.5" />
      </svg>
    );
  }

  return (
    <svg
      className={className}
      width="15"
      height="11"
      viewBox="0 0 20 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 10.5 6.5 6 10 8.5 14 3.5 18 5.5V13H2Z" fill="currentColor" fillOpacity="0.22" stroke="none" />
      <path d="M2 10.5 6.5 6 10 8.5 14 3.5 18 5.5" />
    </svg>
  );
}
