import { useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { COUNTRIES, countryName, type Country } from './countries';
import { tx } from '../../i18n/text';
import { getCurrentLanguage } from '../../i18n/text';

interface CountryPickerSheetProps {
  open: boolean;
  selected?: Country;
  onSelect: (country: Country) => void;
  onClose: () => void;
  /** 配置化国家列表（后台「开户国家配置」下发，按 displayOrder 排序）；缺省时使用全量静态列表 */
  countries?: Country[];
}

/**
 * 选择国家/地区 底部弹窗
 * 带搜索、按字母分组、右侧 A-Z 快捷索引；传入配置列表时按后台排序平铺展示
 */
export function CountryPickerSheet({ open, selected, onSelect, onClose, countries }: CountryPickerSheetProps) {
  const [keyword, setKeyword] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const letterRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const language = getCurrentLanguage();
  const source = countries ?? COUNTRIES;

  const groups = useMemo(() => {
    const keywordTrimmed = keyword.trim().toLowerCase();
    const filtered = source.filter((country) => {
      if (!keywordTrimmed) return true;
      return (
        country.zh.includes(keywordTrimmed) ||
        country.vi.toLowerCase().includes(keywordTrimmed) ||
        country.en.toLowerCase().includes(keywordTrimmed) ||
        country.dial.includes(keywordTrimmed) ||
        country.code.toLowerCase() === keywordTrimmed
      );
    });
    // 配置列表（如越南/泰国/日本等少数几个）按后台 displayOrder 平铺，不做字母分组
    if (countries) {
      return [['', filtered] as [string, Country[]]];
    }
    const map = new Map<string, Country[]>();
    filtered.forEach((country) => {
      const letter = country.en[0].toUpperCase();
      if (!map.has(letter)) map.set(letter, []);
      map.get(letter)!.push(country);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [keyword, source, countries]);

  if (!open) return null;

  const scrollToLetter = (letter: string) => {
    letterRefs.current[letter]?.scrollIntoView({ block: 'start' });
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        className="relative mx-auto flex h-[78vh] w-full max-w-md flex-col overflow-hidden rounded-t-[24px] border-t border-white/8 bg-[#14141c] shadow-[0_-12px_40px_rgba(0,0,0,0.5)]"
        style={{ animation: 'slideUp 0.25s ease-out' }}
      >
        <style>{`
          @keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
          .cp-index { scrollbar-width: none; -ms-overflow-style: none; }
          .cp-index::-webkit-scrollbar { display: none; }
        `}</style>

        {/* 头部 */}
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <h2 className="text-[18px] font-semibold text-white">{tx('选择国家/地区')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 搜索 */}
        <div className="px-5 pb-2">
          <div className="flex items-center gap-2 rounded-full bg-[#1e1e28] px-4 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-white/35" />
            <input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder={tx('搜索')}
              className="min-w-0 flex-1 bg-transparent text-[14px] text-white outline-none placeholder:text-white/25"
            />
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1">
          {/* 列表 */}
          <div ref={listRef} className="flex-1 overflow-y-auto px-5 pb-8">
            {groups.length === 0 && (
              <div className="mt-16 text-center text-[14px] text-white/35">{tx('暂无匹配结果')}</div>
            )}
            {groups.map(([letter, list]) => (
              <div
                key={letter || 'config'}
                ref={letter ? (el) => {
                  letterRefs.current[letter] = el;
                } : undefined}
                className="scroll-mt-2"
              >
                {letter && (
                  <div className="sticky top-0 bg-[#14141c] py-2 text-[13px] font-medium text-white/40">
                    {letter}
                  </div>
                )}
                {list.map((country) => {
                  const isSelected = selected?.code === country.code;
                  return (
                    <button
                      key={`${country.code}-${country.dial}`}
                      type="button"
                      onClick={() => onSelect(country)}
                      className="flex w-full items-center gap-3 rounded-[14px] px-2 py-3 text-start transition active:bg-white/[0.04]"
                    >
                      <span className="text-[22px] leading-none">{country.flag}</span>
                      <span className="flex-1 truncate text-[15px] text-white/90">
                        {countryName(country, language)}
                      </span>
                      <span className="text-[14px] text-white/45">{country.dial}</span>
                      {isSelected && <Check className="h-4 w-4 text-[#8b5cf6]" />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* 右侧字母快捷索引：区域可上下滑动查看全部字母，隐藏滚动条 */}
          {!keyword.trim() && (
            <div className="flex w-6 shrink-0 items-center justify-center overflow-hidden pb-2 pe-1">
              <div className="cp-index max-h-full overflow-y-auto py-1">
                <div className="flex flex-col items-center">
                  {groups.map(([letter]) => (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => scrollToLetter(letter)}
                      className="py-0 text-[10px] leading-[13px] text-white/35 transition active:text-[#a58dff]"
                    >
                      {letter}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** 国家选择字段（展示当前值，点击弹出选择弹窗） */
export function CountrySelectField({
  value,
  placeholder,
  onClick,
}: {
  value?: Country;
  placeholder: string;
  onClick: () => void;
}) {
  const language = getCurrentLanguage();
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4 text-start shadow-[0_12px_24px_rgba(0,0,0,0.2)] transition active:bg-[#181822]"
    >
      {value ? (
        <>
          <span className="text-[20px] leading-none">{value.flag}</span>
          <span className="flex-1 truncate text-[16px] font-medium text-white">
            {countryName(value, language)}
          </span>
        </>
      ) : (
        <span className="flex-1 text-[16px] text-white/25">{placeholder}</span>
      )}
      <ChevronDown className="h-5 w-5 shrink-0 text-white/40" />
    </button>
  );
}
