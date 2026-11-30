import { useMemo } from 'react';

interface MiniKLineProps {
  isPositive: boolean;
  // 真实走势数据（价格序列），为空时使用默认曲线
  points?: number[];
}

export function MiniKLine({ isPositive, points }: MiniKLineProps) {
  const coords = useMemo(() => {
    // 基于真实走势数据绘制
    if (points && points.length >= 2) {
      const min = Math.min(...points);
      const max = Math.max(...points);
      const range = max - min || Math.abs(max) * 0.001 || 1;
      return points.map((value, index) => ({
        x: (index / (points.length - 1)) * 100,
        y: Math.max(15, Math.min(85, 85 - ((value - min) / range) * 70)),
      }));
    }
    // 无走势数据时，使用正弦波生成默认曲线
    return Array.from({ length: 12 }, (_, i) => {
      const x = (i / 11) * 100;
      const baseY = 50;
      const wave = Math.sin(i * 0.8) * 15;
      const trend = isPositive ? -i * 2.5 : i * 2.5;
      const noise = (Math.random() - 0.5) * 8;
      const y = Math.max(15, Math.min(85, baseY + wave + trend + noise));
      return { x, y };
    });
  }, [points, isPositive]);

  // 生成平滑的贝塞尔曲线路径
  let pathData = `M ${coords[0].x} ${coords[0].y}`;

  for (let i = 1; i < coords.length; i += 1) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const cpX = (prev.x + curr.x) / 2;
    pathData += ` Q ${cpX} ${prev.y}, ${curr.x} ${curr.y}`;
  }

  // 涨跌配色与 MarketItem 保持一致（红涨绿跌）
  const strokeColor = isPositive ? '#ef4444' : '#10b981';

  return (
    <div className="w-full h-6 flex items-center justify-center px-4">
      <svg
        viewBox="0 0 100 100"
        className="w-full h-full"
        preserveAspectRatio="none"
      >
        {/* 折线 */}
        <path
          d={pathData}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.27"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
