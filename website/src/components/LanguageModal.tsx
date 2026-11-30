'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Globe, X } from 'lucide-react';
import { routing } from '@/i18n/routing';

interface LanguageModalProps {
  open: boolean;
  currentLocale: string;
  onClose: () => void;
  onSelect: (locale: string) => void;
}

// 语言选择弹窗：点击 Globe 按钮后弹出，网格布局展示全部语言，
// 替代原先一列排到底的下拉列表（18 种语言过长、交互体验差）。
export default function LanguageModal({ open, currentLocale, onClose, onSelect }: LanguageModalProps) {
  const tLang = useTranslations('languageSwitcher');

  useEffect(() => {
    if (!open) return;
    // Escape 关闭 + 打开期间锁定背景滚动
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      {/* 遮罩层：点击空白处关闭 */}
      <div
        className="absolute inset-0 bg-black/50 animate-[fadeIn_0.15s_ease-out]"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tLang('title')}
        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl p-6 animate-[fadeInUp_0.2s_ease-out]"
      >
        {/* 标题栏 */}
        <div className="flex items-center gap-2 mb-5">
          <span className="flex items-center justify-center w-8 h-8 rounded-full bg-primary-blue/10 text-blue-800">
            <Globe className="w-4.5 h-4.5" />
          </span>
          <h3 className="text-base font-bold text-primary-dark flex-1">{tLang('title')}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-text-secondary hover:text-primary-dark hover:bg-gray-100 transition-colors duration-150"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 语言网格：2 列（移动端）/ 3 列（桌面端），当前语言高亮 */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[60vh] overflow-y-auto">
          {routing.locales.map((loc) => {
            const active = loc === currentLocale;
            return (
              <button
                key={loc}
                type="button"
                onClick={() => {
                  if (!active) onSelect(loc);
                  onClose();
                }}
                className={`flex items-center justify-between gap-1 px-3 py-2.5 rounded-lg border text-sm transition-all duration-150 ${
                  active
                    ? 'border-primary-blue bg-primary-blue/5 text-primary-blue font-semibold'
                    : 'border-gray-200 text-primary-dark hover:border-primary-blue/40 hover:bg-gray-50'
                }`}
              >
                <span className="truncate">{tLang(loc)}</span>
                {active && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
