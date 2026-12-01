import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Search, TrendingUp } from 'lucide-react';
import { useQuotes } from '../../hooks/useQuotes';
import { ChangeText } from '../ui/Card';
import { ProductLogo } from '../ui/ProductLogo';
import { apiClient, extractData } from '../../lib/api';
import { productTypeLabel, productTitle, resolveHotProducts } from '../../lib/market';
import { formatPrice } from '../../lib/format';
import { useI18n } from '../../store/language';
import type { Quote } from '../../lib/types';

export function SearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { quotes } = useQuotes();
  const { t, language } = useI18n();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  // 后台「前端数据配置-热门交易配置」的品种代码与顺序；空数组时按涨跌幅兜底（与 APP 搜索页一致）
  const [hotCodes, setHotCodes] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    apiClient
      .get('/api/products/hot-trades')
      .then((response) => {
        if (cancelled) return;
        const list = extractData<Array<{ code?: string }>>(response);
        setHotCodes(Array.isArray(list) ? list.map((item) => item.code).filter((code): code is string => Boolean(code)) : []);
      })
      .catch(() => {
        if (!cancelled) setHotCodes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const keyword = query.trim().toLowerCase();
  const results = useMemo<Quote[]>(() => {
    if (!keyword) return [];
    return quotes.filter(
      (quote) =>
        quote.code.toLowerCase().includes(keyword) ||
        (quote.name ?? '').toLowerCase().includes(keyword) ||
        (quote.nameCn ?? '').toLowerCase().includes(keyword),
    );
  }, [quotes, keyword]);

  const hotProducts = useMemo(() => resolveHotProducts(quotes, hotCodes), [quotes, hotCodes]);
  // 仅搜索交易品种，不包含页面与帮助入口
  const items = keyword ? results : hotProducts;

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (event.key === 'Enter') {
        const item = items[activeIndex];
        if (!item) return;
        event.preventDefault();
        navigate(`/trade?symbol=${item.code}`);
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, items, activeIndex, navigate, onClose]);

  if (!open) return null;

  const goto = (code: string) => {
    navigate(`/trade?symbol=${code}`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        className="animate-fade-in mx-auto mt-[12vh] w-[min(680px,calc(100vw-32px))] overflow-hidden rounded-2xl border"
        style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b px-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <Search size={17} style={{ color: 'var(--text-tertiary)' }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('搜索交易品种代码或名称')}
            className="h-14 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--text-tertiary)]"
            style={{ color: 'var(--text-primary)' }}
          />
          <span className="rounded-md border px-1.5 py-0.5 text-[10px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-tertiary)' }}>
            ESC
          </span>
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2">
          {!keyword ? (
            <>
              <div className="flex items-center gap-1.5 px-3 pb-1 pt-2 text-[11.5px] font-semibold">
                <TrendingUp size={13} style={{ color: 'var(--brand-to)' }} />
                {t('热门交易榜')}
              </div>
              <div
                className="flex items-center px-3 py-2 text-[10.5px]"
                style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-tertiary)' }}
              >
                <span className="flex-1">{t('名称 / 代码')}</span>
                <span className="w-[84px] text-end">{t('最新价')}</span>
                <span className="w-[76px] text-end">{t('今日涨幅')}</span>
              </div>
            </>
          ) : null}

          {items.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center gap-1 text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
              <Search size={22} />
              {keyword ? t('没有找到匹配的品种') : t('暂无报价')}
            </div>
          ) : (
            items.map((quote, index) => {
              const active = index === activeIndex;
              return (
                <button
                  key={quote.code}
                  type="button"
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => goto(quote.code)}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition-colors"
                  style={{ background: active ? 'var(--bg-hover)' : 'transparent' }}
                >
                  <span className="h-8 w-8 shrink-0 overflow-hidden rounded-lg" style={{ background: 'var(--bg-panel-2)' }}>
                    <ProductLogo code={quote.code} name={productTitle(quote, language)} letterClassName="text-[11px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[13px] font-medium">
                      {productTitle(quote, language)}
                      <span className="text-[11px] font-normal" style={{ color: 'var(--text-tertiary)' }}>
                        {quote.code}
                      </span>
                    </span>
                    <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      {productTypeLabel(quote.type, language)}
                    </span>
                  </span>
                  <span className="tabular w-[84px] shrink-0 text-end text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {formatPrice(Number(quote.price))}
                  </span>
                  <ChangeText value={Number(quote.changePercent)} className="w-[76px] text-end text-[12px]" />
                  {active ? <CornerDownLeft size={13} className="shrink-0" style={{ color: 'var(--text-tertiary)' }} /> : null}
                </button>
              );
            })
          )}
        </div>

        <div
          className="flex items-center justify-between border-t px-4 py-2.5 text-[11px]"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-tertiary)' }}
        >
          <span className="flex items-center gap-3">
            <span>{t('↑↓ 选择')}</span>
            <span>{t('↵ 打开')}</span>
          </span>
          <span className="flex items-center gap-1">
            <TrendingUp size={12} />
            {t('共 {n} 个品种实时行情', { n: quotes.length })}
          </span>
        </div>
      </div>
    </div>
  );
}
