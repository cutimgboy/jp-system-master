/**
 * 点阵世界地图：用粗粒度大陆多边形生成等距投影点阵，纯前端静态数据。
 * 仅用于 Dashboard 世界指数地图底图，不追求地理精度。
 */

type Point = [number, number]; // [lng, lat]

const LAND_POLYGONS: Point[][] = [
  // 北美大陆
  [
    [-168, 65], [-160, 71], [-140, 70], [-125, 70], [-110, 73], [-92, 72], [-80, 70], [-64, 60],
    [-55, 51], [-65, 45], [-70, 41], [-75, 35], [-81, 25], [-87, 30], [-95, 29], [-97, 26],
    [-105, 20], [-115, 30], [-124, 40], [-130, 54], [-140, 60], [-155, 59],
  ],
  // 中美洲
  [[-92, 17], [-83, 15], [-77, 8], [-83, 8], [-90, 13]],
  // 格陵兰
  [[-55, 82], [-20, 82], [-18, 70], [-40, 60], [-55, 68]],
  // 南美洲
  [
    [-81, 8], [-75, 10], [-60, 10], [-50, 0], [-35, -6], [-38, -22], [-48, -25], [-58, -38],
    [-62, -40], [-65, -55], [-72, -52], [-75, -45], [-71, -30], [-70, -18], [-78, -5],
  ],
  // 欧洲
  [
    [-10, 36], [-10, 44], [-5, 48], [-5, 58], [5, 62], [10, 58], [12, 55], [20, 55], [28, 60],
    [30, 70], [40, 68], [40, 60], [30, 45], [28, 41], [24, 40], [20, 40], [15, 44], [12, 38], [5, 37],
  ],
  // 亚洲（含西伯利亚、印度、中南半岛）
  [
    [28, 41], [35, 42], [40, 38], [48, 30], [56, 25], [60, 25], [67, 25], [72, 20], [77, 8],
    [80, 7], [87, 22], [92, 22], [95, 15], [100, 10], [104, 1], [110, 10], [108, 20], [117, 23],
    [122, 30], [122, 40], [128, 42], [132, 48], [135, 55], [142, 60], [160, 60], [180, 66],
    [180, 70], [160, 72], [140, 75], [100, 78], [60, 72], [40, 68], [30, 60],
  ],
  // 日本
  [[130, 32], [136, 35], [141, 40], [145, 44], [142, 42], [139, 36], [134, 33]],
  // 非洲
  [
    [-17, 15], [-10, 5], [5, 4], [9, 4], [10, 0], [13, -5], [12, -17], [15, -28], [20, -35],
    [28, -33], [33, -26], [40, -16], [41, -2], [43, 11], [38, 18], [33, 31], [25, 32], [15, 37],
    [5, 36], [-6, 35], [-10, 30], [-17, 20],
  ],
  // 澳大利亚
  [
    [113, -22], [114, -34], [118, -35], [130, -32], [138, -35], [145, -38], [150, -35], [153, -27],
    [146, -18], [138, -12], [130, -11], [124, -14],
  ],
  // 印尼/新几内亚
  [[95, 5], [105, -5], [115, -8], [125, -9], [135, -4], [145, -6], [150, -9], [140, -8], [130, -3], [120, 0], [110, 2], [100, 6]],
];

function pointInPolygon(lng: number, lat: number, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export interface DotMapPoint {
  x: number;
  y: number;
}

export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 520;
export const LAT_TOP = 84;
export const LAT_BOTTOM = -58;

export function projectLngLat(lng: number, lat: number): { x: number; y: number } {
  const x = ((lng + 180) / 360) * MAP_WIDTH;
  const y = ((LAT_TOP - lat) / (LAT_TOP - LAT_BOTTOM)) * MAP_HEIGHT;
  return { x, y };
}

export interface MapLabelInput {
  code: string;
  lat: number;
  lng: number;
  dx?: number;
  dy?: number;
  priority: number;
  /** 标签实际渲染宽高（未传时使用统一兜底值） */
  width?: number;
  height?: number;
}

export interface MapLabelPosition {
  x: number;
  y: number;
}

/** 地图标签防重叠：按优先级依次放置，命中碰撞时上下错位，保证任何宽度下不互相遮挡 */
export function layoutMapLabels(
  items: MapLabelInput[],
  width: number,
  height: number,
  labelWidth = 100,
  labelHeight = 44,
): Map<string, MapLabelPosition> {
  const result = new Map<string, MapLabelPosition>();
  if (!width || !height) return result;
  const placed: Array<{ x: number; y: number; width: number; height: number }> = [];
  const verticalSteps = [0, -48, 48, -96, 96, -144, 144, -192, 192];

  for (const item of [...items].sort((a, b) => a.priority - b.priority)) {
    const itemWidth = item.width ?? labelWidth;
    const itemHeight = item.height ?? labelHeight;
    const base = projectLngLat(item.lng, item.lat);
    const baseX = (base.x / MAP_WIDTH) * width + (item.dx ?? 0);
    const baseY = (base.y / MAP_HEIGHT) * height + (item.dy ?? 0);
    const margin = 4;
    const clampX = (value: number) =>
      Math.min(width - itemWidth / 2 - margin, Math.max(itemWidth / 2 + margin, value));
    const clampY = (value: number) =>
      Math.min(height - itemHeight / 2 - margin, Math.max(itemHeight / 2 + margin, value));
    let chosen: { x: number; y: number } | null = null;

    for (const step of verticalSteps) {
      const x = clampX(baseX);
      const y = clampY(baseY + step);
      const collides = placed.some(
        (other) =>
          Math.abs(other.x - x) < (other.width + itemWidth) / 2 + 4 &&
          Math.abs(other.y - y) < (other.height + itemHeight) / 2 + 4,
      );
      if (!collides) {
        chosen = { x, y };
        break;
      }
    }
    const position = chosen ?? { x: clampX(baseX), y: clampY(baseY) };
    placed.push({ ...position, width: itemWidth, height: itemHeight });
    result.set(item.code, position);
  }
  return result;
}

let cachedDots: DotMapPoint[] | null = null;

/** 生成点阵（3° 网格，约 1.4k 个圆点） */
export function getWorldDots(): DotMapPoint[] {
  if (cachedDots) return cachedDots;
  const dots: DotMapPoint[] = [];
  const step = 3;
  for (let lat = LAT_BOTTOM; lat <= LAT_TOP; lat += step) {
    for (let lng = -180; lng <= 180; lng += step) {
      if (LAND_POLYGONS.some((polygon) => pointInPolygon(lng, lat, polygon))) {
        const { x, y } = projectLngLat(lng, lat);
        dots.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
      }
    }
  }
  cachedDots = dots;
  return dots;
}
