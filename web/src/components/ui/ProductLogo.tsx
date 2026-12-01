import { useEffect, useState } from 'react';
import { API_BASE_URL, apiClient, extractData } from '../../lib/api';

// 品种 code → 后台「品种信息管理」配置的 Logo（/uploads/... 相对地址），整个会话只拉一次
let logoByCode: Map<string, string> | null = null;
let loading: Promise<Map<string, string>> | null = null;

const loadLogoMap = (): Promise<Map<string, string>> => {
  if (logoByCode) return Promise.resolve(logoByCode);
  if (!loading) {
    loading = apiClient
      // 轻量 Logo 接口：仅 code+logo，避免拉取全量品种（约 7MB）阻塞首屏
      .get('/api/products/logos')
      .then((response) => {
        const payload = extractData<Array<{ code?: string; logo?: string }>>(response);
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
// 直接把 pattern 内容改写为按用户空间定位的 <image>，避免不同渲染路径下 logo 变黑块
function parseTransformMatrix(transform: string): [number, number, number, number, number, number] | null {
  let [a, b, c, d, e, f] = [1, 0, 0, 1, 0, 0];
  let hasAny = false;
  const re = /(matrix|scale|translate|rotate)\s*\(([^)]*)\)/g;
  let matched: RegExpExecArray | null;
  while ((matched = re.exec(transform))) {
    const args = matched[2].trim().split(/[\s,]+/).map(Number);
    if (!args.length || args.some((n) => !Number.isFinite(n))) return null;
    let [ma, mb, mc, md, me, mf] = [1, 0, 0, 1, 0, 0];
    if (matched[1] === 'matrix') {
      if (args.length !== 6) return null;
      [ma, mb, mc, md, me, mf] = args;
    } else if (matched[1] === 'scale') {
      ma = args[0];
      md = args.length > 1 ? args[1] : args[0];
    } else if (matched[1] === 'translate') {
      me = args[0] || 0;
      mf = args.length > 1 ? args[1] : 0;
    } else {
      return null;
    }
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
    const viewBox = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const width = viewBox.length === 4 ? viewBox[2] : Number(svg.getAttribute('width')) || 0;
    const height = viewBox.length === 4 ? viewBox[3] : Number(svg.getAttribute('height')) || 0;
    const imageWidth = Number(image.getAttribute('width')) || 0;
    const imageHeight = Number(image.getAttribute('height')) || 0;
    if (![a, b, c, d, e, f, width, height, imageWidth, imageHeight].every((n) => Number.isFinite(n)) || !width || !height || !imageWidth || !imageHeight) {
      return null;
    }
    const href = image.getAttribute('href') || image.getAttribute('xlink:href');
    if (!href || !href.startsWith('data:')) return null;
    const corners: Array<[number, number]> = [[0, 0], [imageWidth, 0], [0, imageHeight], [imageWidth, imageHeight]];
    const xs = corners.map(([x, y]) => (e + a * x + c * y) * width);
    const ys = corners.map(([x, y]) => (f + b * x + d * y) * height);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const next = doc.createElementNS('http://www.w3.org/2000/svg', 'image');
    next.setAttribute('x', String(x));
    next.setAttribute('y', String(y));
    next.setAttribute('width', String(Math.max(...xs) - x));
    next.setAttribute('height', String(Math.max(...ys) - y));
    next.setAttribute('preserveAspectRatio', 'none');
    next.setAttribute('href', href);
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.appendChild(next);
    return new XMLSerializer().serializeToString(svg);
  } catch {
    return null;
  }
}

const normalizedSvgSrcCache = new Map<string, Promise<string>>();

function normalizeSvgSrc(path: string): Promise<string> {
  const cached = normalizedSvgSrcCache.get(path);
  if (cached) return cached;
  const task = fetch(`${API_BASE_URL}${path}`)
    .then((response) => response.text())
    .then((text) => {
      const normalized = normalizeSvgText(text);
      if (!normalized) return `${API_BASE_URL}${path}`;
      return URL.createObjectURL(new Blob([normalized], { type: 'image/svg+xml' }));
    })
    .catch(() => `${API_BASE_URL}${path}`);
  normalizedSvgSrcCache.set(path, task);
  return task;
}

/**
 * 品种 Logo：读取后台配置的品种 Logo，未配置/加载中/失败时展示首字母占位
 */
export function ProductLogo({
  code,
  name,
  imgClassName,
  letterClassName,
}: {
  code: string;
  name?: string;
  imgClassName?: string;
  letterClassName?: string;
}) {
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    setFailed(false);
    setLogoPath(null);
    loadLogoMap().then((map) => {
      if (!mounted) return;
      const path = map.get(code) ?? '';
      if (path.toLowerCase().endsWith('.svg')) {
        normalizeSvgSrc(path)
          .then((src) => {
            if (mounted) setLogoPath(src);
          })
          .catch(() => {
            if (mounted) setLogoPath(path);
          });
      } else {
        setLogoPath(path);
      }
    });
    return () => {
      mounted = false;
    };
  }, [code]);

  if (logoPath && !failed) {
    const src = logoPath.startsWith('blob:') ? logoPath : `${API_BASE_URL}${logoPath}`;
    return (
      <img
        src={src}
        alt={name || code}
        className={imgClassName ?? 'h-full w-full object-cover'}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <span className="flex h-full w-full items-center justify-center bg-gradient-to-b from-[#8c6bff] to-[#6c48f5]">
      <span className={`font-bold text-white ${letterClassName ?? 'text-[10px]'}`}>
        {(name || code).charAt(0).toUpperCase()}
      </span>
    </span>
  );
}
