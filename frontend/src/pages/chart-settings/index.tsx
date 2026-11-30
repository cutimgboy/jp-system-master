import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  CandlePreview,
  TrendPreview,
  CheckBadge,
  resolvePreviewColors,
} from '../trading/components/ChartSettingsPreview';
import { useTradeColors } from '../../contexts/TradeColorContext';
import { tx } from '../../i18n/text';

type ChartChartType = 'candle' | 'area' | 'line';

function readChartType(): ChartChartType {
  try {
    const saved = localStorage.getItem('chartChartType');
    return saved === 'candle' || saved === 'area' || saved === 'line' ? saved : 'area';
  } catch {
    return 'area';
  }
}

/**
 * 图表设置页：与交易页「图表设置」弹窗同一套功能，以页面形式呈现。
 * - 涨跌颜色：写入 TradeColorContext（localStorage tradeColorMode），全局生效
 * - 图表类型：写入 localStorage chartChartType，交易页（TradingDetail）挂载时读取
 *   注意：实时视图仅支持折线/面积图，选蜡烛图后在实时视图会自动降级为面积图
 */
export function ChartSettings() {
  const navigate = useNavigate();
  const { mode: tradeColorMode, setIsReversed } = useTradeColors();
  const [chartType, setChartType] = useState<ChartChartType>(readChartType);

  const selectChartType = (type: ChartChartType) => {
    setChartType(type);
    try {
      localStorage.setItem('chartChartType', type);
    } catch {
      // Storage 不可用时忽略（仅当前会话生效）
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-white">
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button
          onClick={() => navigate(-1)}
          className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10"
        >
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx('图表设置')}</h1>
        <div className="w-10" />
      </div>

      <div className="px-5 pb-28 pt-5">
        {/* 涨跌颜色（单选，即时生效）：迷你蜡烛预览卡，与弹窗/交易页共用同一状态 */}
        <div className="mb-7">
          <div className="mb-2.5 text-[13px] text-[#8a8a93]">{tx('涨跌颜色')}</div>
          <div className="grid grid-cols-2 gap-3">
            {[{ key: 'red-up-green-down', label: '红涨绿跌', reversed: false }, { key: 'red-down-green-up', label: '绿涨红跌', reversed: true }].map((option) => {
              const selected = tradeColorMode === option.key;
              const preview = resolvePreviewColors(option.reversed);
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setIsReversed(option.reversed)}
                  className={`relative flex flex-col items-center gap-2.5 rounded-2xl border px-3 py-3.5 transition ${selected ? 'border-[#6c48f5] bg-[#6c48f5]/[0.12]' : 'border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] active:scale-[0.98]'}`}
                >
                  {selected && <CheckBadge />}
                  <CandlePreview upColor={preview.up} downColor={preview.down} />
                  <span className={`text-[13px] font-medium ${selected ? 'text-white' : 'text-white/50'}`}>{tx(option.label)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 图表类型（单选，即时生效）：缩略图预览卡，与交易页图表共用 localStorage chartChartType */}
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-[13px] text-[#8a8a93]">{tx('图表类型')}</span>
            <span className="text-[11px] text-white/40">{tx('实时视图仅支持折线/面积图')}</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[{ key: 'candle', label: '蜡烛图' }, { key: 'area', label: '面积图' }, { key: 'line', label: '折线图' }].map((option) => {
              const selected = chartType === option.key;
              const preview = resolvePreviewColors(tradeColorMode === 'red-down-green-up');
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => selectChartType(option.key as ChartChartType)}
                  className={`relative flex flex-col items-center gap-2.5 rounded-2xl border px-2 py-3.5 transition ${selected ? 'border-[#6c48f5] bg-[#6c48f5]/[0.12]' : 'border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] active:scale-[0.98]'}`}
                >
                  {selected && <CheckBadge />}
                  {option.key === 'candle'
                    ? <CandlePreview upColor={preview.up} downColor={preview.down} />
                    : <TrendPreview type={option.key as 'area' | 'line'} upColor={preview.up} gradientId={`chart-settings-${option.key}`} />}
                  <span className={`text-[13px] font-medium ${selected ? 'text-white' : 'text-white/50'}`}>{tx(option.label)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
