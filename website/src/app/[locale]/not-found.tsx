'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';

/**
 * 自定义 404 页（渲染于 [locale]/layout.tsx 内，可用 next-intl 取当前语言文案）。
 * 注意：未知路由的 404 状态码需上线后复测（本地 SPA fallback 可能返回 200 软 404）。
 */
export default function NotFound() {
  const locale = useLocale();
  const t = useTranslations('notFound');

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
      <p className="text-7xl font-bold text-primary-blue">404</p>
      <h1 className="mt-4 text-xl font-semibold text-text-primary">{t('title')}</h1>
      <p className="mt-2 text-sm text-text-secondary">{t('description')}</p>
      <Link
        href={`/${locale}`}
        className="mt-6 inline-flex items-center rounded-full bg-primary-blue px-6 py-2 text-sm font-medium text-white hover:opacity-90 transition"
      >
        {t('back')}
      </Link>
    </div>
  );
}
