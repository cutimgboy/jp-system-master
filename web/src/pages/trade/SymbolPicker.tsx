import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { ChangeText } from '../../components/ui/Card';
import { ProductLogo } from '../../components/ui/ProductLogo';
import { productTitle, productTypeLabel } from '../../lib/market';
import { useI18n } from '../../store/language';
import type { Quote } from '../../lib/types';

export function SymbolPicker({
  quotes,
  selected,
  hotCodes,
  onSelect,
}: {
  quotes: Quote[];
  selected: string;
  hotCodes: string[];
  onSelect: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const { t, language } = useI18n();

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [open]);

  const list = useMemo(() => {
    const lower = keyword.trim().toLowerCase();
    if (lower) {
      return quotes.filter(
        (quote) =>
          quote.code.toLowerCase().includes(lower) ||
          (quote.name ?? '').toLowerCase().includes(lower) ||
          (quote.nameCn ?? '').toLowerCase().includes(lower),
      );
    }
    const order = new Map(hotCodes.map((code, index) => [code, index]));
    return [...quotes]
      .sort((a, b) => {
        const ai = order.has(a.code) ? (order.get(a.code) as number) : 999;
        const bi = order.has(b.code) ? (order.get(b.code) as number) : 999;
        return ai - bi;
      })
      .slice(0, 30);
  }, [quotes, keyword, hotCodes]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-2 text-[13px] font-semibold"
      >
        <span
          className="flex h-5 w-5 shrink-0 overflow-hidden rounded-full"
          style={{ background: 'var(--bg-panel-2)' }}
        >
          <ProductLogo
            code={selected}
            name={productTitle(quotes.find((quote) => quote.code === selected), language) || selected}
            letterClassName="text-[9px]"
          />
        </span>
        <span className="truncate">{selected}</span>
        <ChevronDown size={14} style={{ color: 'var(--text-tertiary)' }} />
      </button>

      {open ? (
        <div
          className="animate-fade-in absolute left-0 top-8 z-40 w-[320px] overflow-hidden rounded-xl border"
          style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
        >
          <div className="flex items-center gap-2 border-b px-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <Search size={14} style={{ color: 'var(--text-tertiary)' }} />
            <input
              autoFocus
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder={t('搜索品种代码或名称')}
              className="h-10 flex-1 bg-transparent text-[12px] outline-none placeholder:text-[var(--text-tertiary)]"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
          <div className="max-h-[320px] overflow-y-auto p-1.5">
            {list.length === 0 ? (
              <p className="px-3 py-6 text-center text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('没有匹配的品种')}
              </p>
            ) : (
              list.map((quote) => (
                <button
                  key={quote.code}
                  type="button"
                  onClick={() => {
                    onSelect(quote.code);
                    setOpen(false);
                    setKeyword('');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-start transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ background: quote.code === selected ? 'var(--bg-hover)' : 'transparent' }}
                >
                  <span className="h-7 w-7 shrink-0 overflow-hidden rounded-lg" style={{ background: 'var(--bg-panel-2)' }}>
                    <ProductLogo code={quote.code} name={productTitle(quote, language)} letterClassName="text-[10px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px]">{productTitle(quote, language)}</span>
                    <span className="block text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                      {quote.code} · {productTypeLabel(quote.type, language)}
                    </span>
                  </span>
                  <ChangeText value={Number(quote.changePercent)} className="shrink-0 text-[11px]" />
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
