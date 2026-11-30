/**
 * 图表设置预览组件：交易页「图表设置」弹窗与 /chart-settings 设置页共用。
 * 预览颜色与 KLineChart 主色一致，且随「涨跌颜色」设置联动。
 */
export const PREVIEW_UP_DEFAULT = '#ef4444';
export const PREVIEW_DOWN_DEFAULT = '#10b981';

/** 按是否反转（绿涨红跌）解析预览用的涨/跌颜色 */
export const resolvePreviewColors = (reversed: boolean) => reversed
  ? { up: PREVIEW_DOWN_DEFAULT, down: PREVIEW_UP_DEFAULT }
  : { up: PREVIEW_UP_DEFAULT, down: PREVIEW_DOWN_DEFAULT };

/** 迷你蜡烛预览：四根涨跌交替的蜡烛，形状一致仅颜色不同，直观对比红涨绿跌 / 绿涨红跌 */
export function CandlePreview({ upColor, downColor }: { upColor: string; downColor: string }) {
  const candles = [{
    x: 12, up: true, wickTop: 16, wickBottom: 36, bodyTop: 22, bodyBottom: 32
  }, {
    x: 28, up: false, wickTop: 10, wickBottom: 30, bodyTop: 14, bodyBottom: 26
  }, {
    x: 44, up: true, wickTop: 8, wickBottom: 28, bodyTop: 14, bodyBottom: 24
  }, {
    x: 60, up: false, wickTop: 12, wickBottom: 32, bodyTop: 18, bodyBottom: 28
  }];
  return <svg viewBox="0 0 72 44" className="h-11 w-[72px]" aria-hidden="true">
    {candles.map((candle, index) => {
      const color = candle.up ? upColor : downColor;
      return <g key={index}>
        <line x1={candle.x} x2={candle.x} y1={candle.wickTop} y2={candle.wickBottom} stroke={color} strokeWidth={1.5} strokeLinecap="round" />
        <rect x={candle.x - 4} y={candle.bodyTop} width={8} height={candle.bodyBottom - candle.bodyTop} rx={1.5} fill={color} />
      </g>;
    })}
  </svg>;
}

/** 迷你折线/面积预览：共用一条平滑走势路径，面积图叠加同色渐变填充 */
export function TrendPreview({ type, upColor, gradientId }: { type: 'area' | 'line'; upColor: string; gradientId?: string }) {
  // 渐变 id 默认共享一个即可：同色重复定义在 SVG 中合法，取首个生效
  const id = gradientId ?? 'chart-area-preview-gradient';
  const linePath = 'M4 32 C 14 26 20 34 28 24 C 36 14 44 28 54 18 C 60 12 64 16 68 12';
  return <svg viewBox="0 0 72 44" className="h-11 w-[72px]" aria-hidden="true">
    {type === 'area' && <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={upColor} stopOpacity={0.42} />
          <stop offset="100%" stopColor={upColor} stopOpacity={0.02} />
        </linearGradient>
      </defs>
      <path d={`${linePath} L 68 42 L 4 42 Z`} fill={`url(#${id})`} />
    </>}
    <path d={linePath} fill="none" stroke={upColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

/** 设置卡片右上角的选中角标 */
export function CheckBadge() {
  return <span className="absolute end-2 top-2 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#6c48f5] shadow-[0_2px_8px_rgba(108,72,245,0.5)]">
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 6 9 17l-5-5" />
      </svg>
    </span>;
}
