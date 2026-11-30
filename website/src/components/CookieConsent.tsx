'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { readCookieConsent, saveCookieConsent } from '@/lib/cookieConsent';

/**
 * Cookie 同意横幅 + 设置弹窗（合规要求）。
 * - 首次访问展示底部横幅：接受全部 / 仅必要 / 打开设置
 * - 设置弹窗：三类 Cookie 分类开关（必要类始终开启）
 * - 选择结果持久化到 localStorage，之后不再自动弹出
 * - 页脚"Cookie 设置"按钮通过全局事件重新打开弹窗
 */
export default function CookieConsent() {
  const t = useTranslations('cookie');
  const locale = useLocale();

  const [showBanner, setShowBanner] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    if (!readCookieConsent()) setShowBanner(true);
    const open = () => {
      const c = readCookieConsent();
      setAnalytics(c?.analytics ?? false);
      setMarketing(c?.marketing ?? false);
      setShowModal(true);
    };
    window.addEventListener('cookie-consent:open', open);
    return () => window.removeEventListener('cookie-consent:open', open);
  }, []);

  const acceptAll = () => {
    saveCookieConsent({ analytics: true, marketing: true });
    setShowBanner(false);
    setShowModal(false);
  };

  const rejectAll = () => {
    saveCookieConsent({ analytics: false, marketing: false });
    setShowBanner(false);
  };

  const savePrefs = () => {
    saveCookieConsent({ analytics, marketing });
    setShowBanner(false);
    setShowModal(false);
  };

  return (
    <>
      {showBanner && (
        <div
          role="dialog"
          aria-live="polite"
          aria-label={t('modalTitle')}
          className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-slate-900/95 p-4 backdrop-blur"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center">
            <p className="flex-1 text-sm leading-relaxed text-slate-200">
              {t('notice')}{' '}
              <Link href={`/${locale}/privacy`} className="text-primary-blue underline hover:text-blue-300">
                {t('privacyLink')}
              </Link>
            </p>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={rejectAll}
                className="rounded-lg border border-white/20 px-4 py-2 text-sm text-white transition hover:bg-white/10"
              >
                {t('rejectAll')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const c = readCookieConsent();
                  setAnalytics(c?.analytics ?? false);
                  setMarketing(c?.marketing ?? false);
                  setShowBanner(false);
                  setShowModal(true);
                }}
                className="rounded-lg border border-white/20 px-4 py-2 text-sm text-white transition hover:bg-white/10"
              >
                {t('openSettings')}
              </button>
              <button
                type="button"
                onClick={acceptAll}
                className="rounded-lg bg-primary-blue px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-600"
              >
                {t('acceptAll')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={t('modalTitle')}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">{t('modalTitle')}</h2>

            {/* 必要 Cookie：始终开启 */}
            <Category
              title={t('necessary')}
              desc={t('necessaryDesc')}
              checked
              disabled
            />
            <Category
              title={t('analytics')}
              desc={t('analyticsDesc')}
              checked={analytics}
              onChange={setAnalytics}
            />
            <Category
              title={t('marketing')}
              desc={t('marketingDesc')}
              checked={marketing}
              onChange={setMarketing}
            />

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={rejectAll}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-100"
              >
                {t('rejectAll')}
              </button>
              <button
                type="button"
                onClick={acceptAll}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-100"
              >
                {t('acceptAll')}
              </button>
              <button
                type="button"
                onClick={savePrefs}
                className="rounded-lg bg-primary-blue px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-600"
              >
                {t('save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Category({
  title,
  desc,
  checked,
  disabled = false,
  onChange,
}: {
  title: string;
  desc: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (v: boolean) => void;
}) {
  return (
    <div className="mt-4 flex items-start gap-3 rounded-xl border border-slate-200 p-4">
      <input
        id={`cookie-${title}`}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 accent-blue-600"
      />
      <div>
        <label htmlFor={`cookie-${title}`} className="text-sm font-semibold text-slate-900">
          {title}
        </label>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">{desc}</p>
      </div>
    </div>
  );
}
