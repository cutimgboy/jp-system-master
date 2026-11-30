'use client';

import { useTranslations } from 'next-intl';
import { COOKIE_CONSENT_OPEN_EVENT } from '@/lib/cookieConsent';

/** 页脚"Cookie 设置"按钮：打开 CookieConsent 弹窗 */
export default function CookieSettingsButton() {
  const t = useTranslations('cookie');
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_OPEN_EVENT))}
      className="text-white/65 text-xs hover:text-white transition"
    >
      {t('openSettings')}
    </button>
  );
}
