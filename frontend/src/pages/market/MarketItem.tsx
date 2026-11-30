import { TrendingUp, TrendingDown, Ban } from 'lucide-react';
import { MiniKLine } from './MiniKLine';
import { ProductLogo } from '../../components/ProductLogo';
import { tx } from '../../i18n/text';

interface MarketItemProps {
  symbol: string;
  name: string;
  price: string;
  change: number;
  changePercent: string;
  sparkline?: number[];
  closed?: boolean;
  onClick?: () => void;
}

export function MarketItem({ symbol, name, price, change, changePercent, sparkline, closed, onClick }: MarketItemProps) {
  const isPositive = change >= 0;

  return (
    <button
      className="w-full bg-[#14141c] rounded-[24px] p-[16px] flex items-center justify-between hover:bg-[#1a1a24] transition-colors text-start border border-white/5 shadow-[0px_4px_6px_0px_rgba(0,0,0,0.1),0px_2px_4px_0px_rgba(0,0,0,0.1)]"
      onClick={onClick}
    >
      {/* 左侧：图标和名称（flex-1 优先占据空间，名称展示优先级最高） */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden shadow-[0px_10px_15px_0px_rgba(108,72,245,0.2),0px_4px_6px_0px_rgba(108,72,245,0.2)]">
          {/* 品种 Logo：读取后台「品种信息管理」配置的 Logo，未配置显示首字母（静态 /logo 资源已下线） */}
          <ProductLogo code={symbol} name={name} />
        </div>

        <div className="flex flex-col justify-center min-w-0">
          <div className="flex items-center gap-1.5">
            {/* 股票代码固定宽度且不收缩，保证休市图标不会挤压名称展示 */}
            <h4 className="w-[72px] shrink-0 text-white text-[15px] font-semibold leading-[22.5px] tracking-[-0.23px] truncate">
              {symbol}
            </h4>
            {/* 休市标识：固定尺寸小图标替代文字标签（悬停查看原生提示），不随语言变长 */}
            {closed && <Ban className="w-3 h-3 shrink-0 text-[#8a8a93]" strokeWidth={2} role="img" aria-label={tx("休市中")} />}
          </div>
          <p className="text-[#6a7282] text-[11px] leading-[16.5px] tracking-[0.06px] truncate">
            {name}
          </p>
        </div>
      </div>

      {/* 中间：迷你图表（固定宽度，避免挤压左侧名称区） */}
      <div className="w-[80px] shrink-0 mx-3">
        <MiniKLine isPositive={isPositive} points={sparkline} />
      </div>

      {/* 右侧：价格和涨跌幅 */}
      <div className="flex flex-col items-end gap-0.5 min-w-[90px] shrink-0">
        <p className="text-white text-[15px] font-semibold leading-[22.5px] tracking-[-0.23px] whitespace-nowrap">
          {price}
        </p>
        <div className={`flex items-center gap-1 text-[10px] leading-[15px] tracking-[0.12px] ${
          isPositive ? 'text-[#ef4444]' : 'text-[#10b981]'
        }`}>
          {isPositive ? (
            <TrendingUp className="w-2.5 h-2.5" strokeWidth={2} />
          ) : (
            <TrendingDown className="w-2.5 h-2.5" strokeWidth={2} />
          )}
          <span>{changePercent}</span>
        </div>
      </div>
    </button>
  );
}
