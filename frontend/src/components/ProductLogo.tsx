import { useEffect, useState } from 'react';
import { API_BASE_URL, apiClient, extractData } from '../utils/api';

// 模块级缓存：品种 code → 后台配置的品种 Logo（行情管理-品种信息管理维护，
// GET /api/products 下发 logo 字段，/uploads/... 相对地址），整个会话只拉一次
let logoByCode: Map<string, string> | null = null;
let loading: Promise<Map<string, string>> | null = null;

const loadLogoMap = (): Promise<Map<string, string>> => {
  if (logoByCode) return Promise.resolve(logoByCode);
  if (!loading) {
    loading = apiClient
      .get('/api/products')
      .then((response) => {
        const payload = extractData<any[]>(response);
        const list = Array.isArray(payload) ? payload : [];
        logoByCode = new Map(
          list
            .filter((item) => item?.code && typeof item?.logo === 'string' && item.logo)
            .map((item) => [String(item.code), String(item.logo)]),
        );
        return logoByCode;
      })
      .catch(() => {
        logoByCode = new Map();
        return logoByCode;
      });
  }
  return loading;
};

// Figma 导出的品种 SVG 常用 <pattern>+<use>+<image> 结构包裹位图，
// Chrome 在不同栅格化路径（合成层/缩放/导出）下对它渲染不一致：
// 透明像素 RGB=0 + alpha=0 可能被当作黑色整块填充（logo 变黑球）。
// 归一化：把 pattern 内容改写为直接按用户空间定位的 <image>，任何渲染路径结果一致。
// 通用 transform 解析：支持 matrix/scale/translate（Figma 导出两种都有：matrix(...) 与 scale(...)），
// 按出现顺序依次复合成单个仿射矩阵（SVG transform="A B" 等价于 A×B 先作用 B）。
// rotate 等未支持形式返回 null，走回退原路径。
function parseTransformMatrix(transform: string): [number, number, number, number, number, number] | null {
  let [a, b, c, d, e, f] = [1, 0, 0, 1, 0, 0];
  let hasAny = false;
  const re = /(matrix|scale|translate|rotate)\s*\(([^)]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(transform))) {
    const args = m[2].trim().split(/[\s,]+/).map(Number);
    if (!args.length || args.some((n) => !isFinite(n))) return null;
    let [ma, mb, mc, md, me, mf] = [1, 0, 0, 1, 0, 0];
    if (m[1] === 'matrix') {
      if (args.length !== 6) return null;
      [ma, mb, mc, md, me, mf] = args;
    } else if (m[1] === 'scale') {
      const sx = args[0];
      const sy = args.length > 1 ? args[1] : args[0];
      ma = sx;
      md = sy;
    } else if (m[1] === 'translate') {
      me = args[0] || 0;
      mf = args.length > 1 ? args[1] : 0;
    } else {
      return null;
    }
    // total = total × m（保持左到右复合语义）
    const na = a * ma + c * mb;
    const nb = b * ma + d * mb;
    const nc = a * mc + c * md;
    const nd = b * mc + d * md;
    const ne = a * me + c * mf + e;
    const nf = b * me + d * mf + f;
    [a, b, c, d, e, f] = [na, nb, nc, nd, ne, nf];
    hasAny = true;
  }
  return hasAny ? [a, b, c, d, e, f] : null;
}

function normalizeSvgText(text: string): string | null {
  try {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    if (doc.querySelector('parsererror')) return null;
    const svg = doc.documentElement;
    const pattern = doc.querySelector('pattern');
    const image = doc.querySelector('image');
    const use = pattern?.querySelector('use');
    if (!pattern || !image || !use) return null;
    const parsed = parseTransformMatrix(use.getAttribute('transform') || '');
    if (!parsed) return null;
    const [a, b, c, d, e, f] = parsed;
    const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const W = vb.length === 4 ? vb[2] : Number(svg.getAttribute('width')) || 0;
    const H = vb.length === 4 ? vb[3] : Number(svg.getAttribute('height')) || 0;
    const iw = Number(image.getAttribute('width')) || 0;
    const ih = Number(image.getAttribute('height')) || 0;
    if (![a, b, c, d, e, f, W, H, iw, ih].every((n) => isFinite(n)) || !W || !H || !iw || !ih) return null;
    const href = image.getAttribute('href') || image.getAttribute('xlink:href');
    if (!href || !href.startsWith('data:')) return null;
    // pattern 内容坐标系为 objectBoundingBox（1×1）→ 仿射变换后取四角极值映射到 W×H 用户空间
    const corners: Array<[number, number]> = [[0, 0], [iw, 0], [0, ih], [iw, ih]];
    const xs = corners.map(([x, y]) => (e + a * x + c * y) * W);
    const ys = corners.map(([x, y]) => (f + b * x + d * y) * H);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const img = doc.createElementNS('http://www.w3.org/2000/svg', 'image');
    img.setAttribute('x', String(x));
    img.setAttribute('y', String(y));
    img.setAttribute('width', String(Math.max(...xs) - x));
    img.setAttribute('height', String(Math.max(...ys) - y));
    img.setAttribute('preserveAspectRatio', 'none');
    img.setAttribute('href', href);
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.appendChild(img);
    return new XMLSerializer().serializeToString(svg);
  } catch {
    return null;
  }
}

// 归一化结果按原始路径缓存（blob URL 整个会话复用，避免重复拉取/解析）
const normalizedSvgSrcCache = new Map<string, Promise<string>>();

function normalizeSvgSrc(path: string): Promise<string> {
  const cached = normalizedSvgSrcCache.get(path);
  if (cached) return cached;
  const task = fetch(`${API_BASE_URL}${path}`)
    .then((res) => res.text())
    .then((text) => {
      const normalized = normalizeSvgText(text);
      if (!normalized) return `${API_BASE_URL}${path}`;
      return URL.createObjectURL(new Blob([normalized], { type: 'image/svg+xml' }));
    })
    .catch(() => `${API_BASE_URL}${path}`);
  normalizedSvgSrcCache.set(path, task);
  return task;
}

interface ProductLogoProps {
  /** 品种代码（AAPL/BTCUSD...） */
  code: string;
  /** 展示名称（首字母兜底用，缺省用 code） */
  name?: string;
  /** 图片类名，默认撑满父容器（父容器需自行控制尺寸/圆角/overflow-hidden） */
  imgClassName?: string;
  /** 首字母兜底类名（字号按容器大小调整，如 text-[11px]） */
  letterClassName?: string;
}

/**
 * 品种 Logo 统一组件：一律读取后台「品种信息管理」配置的 Logo（uploads 图片），
 * 未配置/加载中/加载失败时显示首字母占位（紫色渐变底）。
 * 仓库静态资源 /logo/{code}.svg 已下线，不再作为兜底。
 * 行情列表/搜索/持仓/订单详情/交易页/分享页共用。
 */
export function ProductLogo({ code, name, imgClassName, letterClassName }: ProductLogoProps) {
  // null=映射加载中，''=后台未配置
  const [dbLogo, setDbLogo] = useState<string | null>(null);
  const [dbFailed, setDbFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    setDbFailed(false);
    loadLogoMap().then((map) => {
      const path = map.get(code) ?? '';
      if (!mounted) return;
      // SVG 品种图先归一化（修复 pattern 结构渲染不一致/黑底），失败时回退原图地址
      if (path.toLowerCase().endsWith('.svg')) {
        normalizeSvgSrc(path)
          .then((src) => {
            if (mounted) setDbLogo(src);
          })
          .catch(() => {
            if (mounted) setDbLogo(path);
          });
      } else {
        setDbLogo(path);
      }
    });
    return () => {
      mounted = false;
    };
  }, [code]);

  if (dbLogo && !dbFailed) {
    return (
      <img
        src={`${API_BASE_URL}${dbLogo}`}
        alt={name || code}
        crossOrigin="anonymous"
        className={imgClassName ?? 'h-full w-full object-cover'}
        onError={() => setDbFailed(true)}
      />
    );
  }

  return (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-[#8c6bff] to-[#6c48f5]">
      <span className={`font-bold text-white ${letterClassName ?? 'text-[14px]'}`}>
        {(name || code).charAt(0).toUpperCase()}
      </span>
    </div>
  );
}
