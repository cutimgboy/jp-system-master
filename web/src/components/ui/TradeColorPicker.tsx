import { Check } from 'lucide-react';
import { useI18n } from '../../store/language';
import { useTradeColor, type TradeColorMode } from '../../store/tradeColor';

const OPTIONS: { value: TradeColorMode; label: string; up: string; down: string }[] = [
  { value: 'red-up-green-down', label: '红涨绿跌', up: '#ef4444', down: '#22c55e' },
  { value: 'red-down-green-up', label: '绿涨红跌', up: '#22c55e', down: '#ef4444' },
];

/** 迷你蜡烛预览：形状一致，仅涨跌颜色不同 */
function CandlePreview({ up, down, className }: { up: string; down: string; className: string }) {
  const candles = [
    { x: 9, up: true, wickTop: 7, wickBottom: 27, bodyTop: 12, bodyBottom: 22 },
    { x: 23, up: false, wickTop: 5, wickBottom: 24, bodyTop: 9, bodyBottom: 19 },
    { x: 37, up: true, wickTop: 3, wickBottom: 21, bodyTop: 8, bodyBottom: 17 },
    { x: 51, up: false, wickTop: 6, wickBottom: 26, bodyTop: 11, bodyBottom: 21 },
  ];
  return (
    <svg viewBox="0 0 60 30" className={className} aria-hidden="true">
      {candles.map((candle, index) => {
        const color = candle.up ? up : down;
        return (
          <g key={index}>
            <line
              x1={candle.x}
              x2={candle.x}
              y1={candle.wickTop}
              y2={candle.wickBottom}
              stroke={color}
              strokeWidth={1.4}
              strokeLinecap="round"
            />
            <rect
              x={candle.x - 3.5}
              y={candle.bodyTop}
              width={7}
              height={candle.bodyBottom - candle.bodyTop}
              rx={1.2}
              fill={color}
            />
          </g>
        );
      })}
    </svg>
  );
}

/**
 * 涨跌颜色选择器：图表设置弹窗使用卡片样式，通用设置使用紧凑样式。
 * 选择结果写入 TradeColorContext，交换全局 --up / --down。
 */
export function TradeColorPicker({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const { mode, setMode } = useTradeColor();

  if (compact) {
    return (
      <div className="flex rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
        {OPTIONS.map((option) => {
          const active = mode === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setMode(option.value)}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors"
              style={{
                background: active ? 'var(--bg-panel)' : 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-tertiary)',
              }}
            >
              <CandlePreview up={option.up} down={option.down} className="h-3.5 w-7 shrink-0" />
              {t(option.label)}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      {OPTIONS.map((option) => {
        const active = mode === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => setMode(option.value)}
            className="relative flex flex-col items-center gap-2 rounded-xl border px-3 py-3 transition-all"
            style={
              active
                ? {
                    borderColor: 'var(--brand-to)',
                    background: 'linear-gradient(135deg, rgba(108,72,245,0.26), rgba(139,92,246,0.1))',
                    boxShadow: 'inset 0 0 0 1px rgba(139,92,246,0.4)',
                  }
                : {
                    borderColor: 'var(--border-subtle)',
                    background: 'var(--bg-base)',
                  }
            }
          >
            {active ? (
              <span
                className="absolute end-2 top-2 flex h-4 w-4 items-center justify-center rounded-full"
                style={{ background: 'var(--brand-to)', color: '#fff' }}
              >
                <Check size={10} strokeWidth={3.2} />
              </span>
            ) : null}
            <CandlePreview up={option.up} down={option.down} className="h-8 w-[60px]" />
            <span
              className="text-[11.5px] font-medium"
              style={{ color: active ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
            >
              {t(option.label)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
