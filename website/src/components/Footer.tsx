import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import CookieSettingsButton from '@/components/CookieSettingsButton';

interface FooterProps {
  locale: string;
}

export default async function Footer({ locale }: FooterProps) {
  const t = await getTranslations('footer');

  return (
    <footer
      className="relative overflow-hidden text-white"
      style={{
        background:
          'radial-gradient(ellipse 80% 60% at 20% 100%, rgba(45, 127, 249, 0.18), transparent 60%),' +
          'radial-gradient(ellipse 60% 50% at 85% 20%, rgba(167, 139, 250, 0.10), transparent 55%),' +
          'linear-gradient(180deg, #0B1A32 0%, #071224 50%, #030812 100%)',
      }}
    >
      {/* Subtle grid overlay */}
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px),' +
            'linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 py-12">
        <div className="border-t border-white/10 pt-6 flex flex-wrap justify-between items-center gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <p className="text-white/55 text-xs">
              {t('bottom.riskWarning')}
            </p>
            <Link
              href={`/${locale}/terms`}
              className="text-white/65 text-xs hover:text-white transition"
            >
              {t('bottom.terms')}
            </Link>
            <Link
              href={`/${locale}/privacy`}
              className="text-white/65 text-xs hover:text-white transition"
            >
              {t('bottom.privacy')}
            </Link>
            <Link
              href={`/${locale}/aml-kyc`}
              className="text-white/65 text-xs hover:text-white transition"
            >
              {t('bottom.amlKyc')}
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <CookieSettingsButton />
            <a
              href={`mailto:${t('bottom.email')}`}
              className="text-white/65 text-xs hover:text-white transition"
            >
              {t('bottom.email')}
            </a>
          </div>
        </div>

        {/* 限制地区说明（位于风险说明下方）*/}
        <div className="mt-4 pt-4 border-t border-white/5">
          <p className="text-white/40 text-xs leading-relaxed max-w-4xl">
            <span className="font-semibold text-white/55">
              {t('bottom.restrictedRegionsLabel')}
            </span>
            <span className="ml-1">{t('bottom.restrictedRegions')}</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
