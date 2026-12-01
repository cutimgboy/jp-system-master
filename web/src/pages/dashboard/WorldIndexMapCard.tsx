import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Globe2 } from 'lucide-react';
import { ChangeText, Skeleton } from '../../components/ui/Card';
import { ProductLogo } from '../../components/ui/ProductLogo';
import { formatPrice } from '../../lib/format';
import { INDEX_GEO, productTitle } from '../../lib/market';
import type { Quote } from '../../lib/types';
import { getWorldDots, layoutMapLabels, MAP_HEIGHT, MAP_WIDTH, projectLngLat } from '../../lib/world';
import { useI18n } from '../../store/language';

export function WorldIndexMapCard({
  byCode,
  loading,
  holidaySymbols,
}: {
  byCode: Map<string, Quote>;
  loading: boolean;
  holidaySymbols: Set<string>;
}) {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const [hovered, setHovered] = useState<string | null>(null);
  const dots = useMemo(() => getWorldDots(), []);
  const mapRef = useRef<HTMLDivElement>(null);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });

  const items = useMemo(
    () =>
      INDEX_GEO.map((geo) => ({ geo, quote: byCode.get(geo.code) }))
        .filter((item): item is { geo: (typeof INDEX_GEO)[number]; quote: Quote } => Boolean(item.quote))
        .sort((a, b) => a.geo.priority - b.geo.priority),
    [byCode],
  );

  useEffect(() => {
    const element = mapRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setMapSize({ width: rect.width, height: rect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const labelRefs = useRef(new Map<string, HTMLButtonElement>());
  const [labelSizes, setLabelSizes] = useState<Record<string, { width: number; height: number }>>({});

  // 标签实际宽高随文案变化：先渲染测量，再按真实尺寸做防重叠布局
  useEffect(() => {
    if (!mapSize.width || items.length === 0) return;
    const next: Record<string, { width: number; height: number }> = {};
    let changed = false;
    labelRefs.current.forEach((element, code) => {
      const rect = element.getBoundingClientRect();
      const size = { width: Math.round(rect.width), height: Math.round(rect.height) };
      next[code] = size;
      const prev = labelSizes[code];
      if (!prev || prev.width !== size.width || prev.height !== size.height) changed = true;
    });
    if (changed) setLabelSizes(next);
  }, [items, mapSize, labelSizes]);

  const labelPositions = useMemo(
    () =>
      layoutMapLabels(
        items.map(({ geo }) => ({ ...geo, ...(labelSizes[geo.code] ?? {}) })),
        mapSize.width,
        mapSize.height,
      ),
    [items, mapSize, labelSizes],
  );

  const openTrade = (code: string) => navigate(`/trade?symbol=${code}`);

  return (
    <div className="card flex h-full flex-col overflow-hidden p-5">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold">{t('世界指数')}</h2>
          <span
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px]"
            style={{ background: 'color-mix(in srgb, var(--up) 12%, transparent)', color: 'var(--up)' }}
          >
            <span className="h-1 w-1 rounded-full" style={{ background: 'var(--up)' }} />
            {t('实时')}
          </span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/markets')}
          className="flex items-center gap-1 text-[12px] transition-opacity hover:opacity-80"
          style={{ color: 'var(--text-tertiary)' }}
        >
          {t('全部行情')} <ArrowUpRight size={13} />
        </button>
      </header>

      <div className="mt-3 grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_304px]">
        <div
          ref={mapRef}
          className="relative w-full self-center overflow-hidden rounded-2xl"
          style={{
            aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}`,
            background:
              'radial-gradient(680px 320px at 50% 42%, rgba(108,72,245,0.14), transparent 70%), var(--bg-panel-2)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {loading && items.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <Skeleton className="h-[70%] w-[86%]" />
            </div>
          ) : (
            <>
              <svg
                viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                preserveAspectRatio="xMidYMid meet"
                className="absolute inset-0 h-full w-full"
                aria-label={t('世界指数地图')}
              >
                <g fill="var(--map-dot)">
                  {dots.map((dot, index) => (
                    <circle key={index} cx={dot.x} cy={dot.y} r={1.7} />
                  ))}
                </g>
              </svg>

              <div className="absolute inset-0">
                {items.map(({ geo, quote }) => {
                  const measured = labelPositions.get(geo.code);
                  const left = measured ? `${measured.x}px` : `${(projectLngLat(geo.lng, geo.lat).x / MAP_WIDTH) * 100}%`;
                  const top = measured ? `${measured.y}px` : `${(projectLngLat(geo.lng, geo.lat).y / MAP_HEIGHT) * 100}%`;
                  const active = hovered === geo.code;
                  const change = Number(quote.changePercent) || 0;
                  return (
                    <button
                      key={geo.code}
                      ref={(element) => {
                        if (element) labelRefs.current.set(geo.code, element);
                        else labelRefs.current.delete(geo.code);
                      }}
                      type="button"
                      onMouseEnter={() => setHovered(geo.code)}
                      onMouseLeave={() => setHovered(null)}
                      onClick={() => openTrade(geo.code)}
                      className="absolute whitespace-nowrap rounded-lg border px-2 py-1 text-start transition-all duration-150"
                      style={{
                        left,
                        top,
                        transform: 'translate(-50%, -50%)',
                        background: active
                          ? 'color-mix(in srgb, var(--bg-panel) 96%, transparent)'
                          : 'color-mix(in srgb, var(--bg-panel) 84%, transparent)',
                        color: 'var(--text-primary)',
                        borderColor: active ? 'var(--brand-to)' : 'var(--border-subtle)',
                        boxShadow: active
                          ? '0 6px 20px rgba(108,72,245,0.30)'
                          : '0 2px 10px rgba(15,23,42,0.10)',
                        backdropFilter: 'blur(6px)',
                        WebkitBackdropFilter: 'blur(6px)',
                        zIndex: active ? 20 : 10,
                      }}
                      title={`${t(geo.country)} · ${productTitle(quote, language)}`}
                    >
                      <span className="flex items-center gap-1.5">
                        <span className="h-4 w-4 shrink-0 overflow-hidden rounded-[3px]">
                          <ProductLogo code={geo.code} name={geo.short} letterClassName="text-[7px]" />
                        </span>
                        <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                          {t(geo.country)}
                        </span>
                      </span>
                      <span className="mt-0.5 flex items-baseline gap-1.5">
                        <span className="text-[11px] font-medium">{t(geo.short)}</span>
                        <span
                          className="tabular text-[10px] font-medium"
                          style={{ color: change >= 0 ? 'var(--up)' : 'var(--down)' }}
                        >
                          {change > 0 ? '+' : ''}
                          {change.toFixed(2)}%
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {items.length === 0 ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2" style={{ color: 'var(--text-tertiary)' }}>
                  <Globe2 size={26} />
                  <span className="text-[12px]">{t('指数行情加载中…')}</span>
                </div>
              ) : null}

              <div
                className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px]"
                style={{
                  background: 'color-mix(in srgb, var(--bg-panel) 86%, transparent)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                  backdropFilter: 'blur(6px)',
                  WebkitBackdropFilter: 'blur(6px)',
                }}
              >
                <span className="h-1 w-1 rounded-full" style={{ background: 'var(--up)' }} />
                {t('{n} 个市场 · 5s 刷新', { n: items.length })}
              </div>
            </>
          )}
        </div>

        <div className="relative min-h-0">
          <div className="flex min-h-0 flex-col xl:absolute xl:inset-0">
          <div className="flex items-center justify-between px-1 pb-1.5 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
            <span>{t('市场')}</span>
            <span className="flex items-center gap-2">
              <span className="w-[64px] text-end">{t('最新价')}</span>
              <span className="w-[62px] text-end">{t('涨跌幅')}</span>
            </span>
          </div>
          <div className="max-h-[300px] shrink-0 overflow-y-auto pe-0.5 xl:max-h-none xl:min-h-0 xl:flex-1">
            {items.map(({ geo, quote }) => {
              const closed = holidaySymbols.has(quote.code);
              return (
                <button
                  key={geo.code}
                  type="button"
                  onMouseEnter={() => setHovered(geo.code)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => openTrade(geo.code)}
                  className="flex w-full items-center gap-2 border-b py-2.5 text-start transition-colors last:border-b-0 hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    background: hovered === geo.code ? 'var(--bg-hover)' : 'transparent',
                  }}
                >
                  <span className="h-5 w-5 shrink-0 overflow-hidden rounded-md">
                    <ProductLogo code={quote.code} name={geo.short} letterClassName="text-[8px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[12px] font-medium">{t(geo.short)}</span>
                      {closed ? (
                        <span className="rounded px-1 text-[9px]" style={{ background: 'var(--bg-panel-2)', color: 'var(--text-tertiary)' }}>
                          {t('休市')}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t(geo.country)} · {quote.code}
                    </span>
                  </span>
                  <span className="tabular w-[64px] text-end text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                    {formatPrice(quote.price)}
                  </span>
                  <ChangeText value={quote.changePercent} className="w-[62px] text-end text-[11.5px]" />
                </button>
              );
            })}
            {items.length === 0 ? (
              <div className="flex h-24 items-center justify-center text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('暂无指数数据')}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => navigate('/markets')}
            className="btn-ghost mt-2 h-8 shrink-0 text-[11.5px]"
          >
            {t('查看全部指数行情')}
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}
