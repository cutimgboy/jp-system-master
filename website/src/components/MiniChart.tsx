interface MiniChartProps {
  isPositive: boolean;
  width?: number;
  height?: number;
}

function generatePoints(isPositive: boolean, width: number, height: number): string {
  const segments = 8;
  const stepX = width / segments;
  const midY = height / 2;
  const amplitude = height * 0.35;

  const seed = isPositive ? 42 : 87;

  const points: string[] = [];
  for (let i = 0; i <= segments; i++) {
    const x = i * stepX;
    const pseudoRandom = Math.sin(seed + i * 3.7) * 0.5 + 0.5;
    const trend = isPositive
      ? -((i / segments) * amplitude * 1.2)
      : (i / segments) * amplitude * 1.2;
    const noise = (pseudoRandom - 0.5) * amplitude * 0.8;
    const y = midY + trend + noise;
    const clampedY = Math.max(2, Math.min(height - 2, y));
    points.push(`${x.toFixed(1)},${clampedY.toFixed(1)}`);
  }

  return points.join(' ');
}

export default function MiniChart({
  isPositive,
  width = 80,
  height = 32,
}: MiniChartProps) {
  const points = generatePoints(isPositive, width, height);
  const color = isPositive ? '#166534' : '#B91C1C'; // 与 tailwind green/red token 保持一致（WCAG AA 对比度）

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <polyline
        points={points}
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}
