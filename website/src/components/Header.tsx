'use client';

import { basePath } from '@/lib/base-path';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, usePathname } from 'next/navigation';
import { ChevronDown, Menu, X, Globe, Search } from 'lucide-react';
import Button from './Button';
import LanguageModal from './LanguageModal';
import { useAuthAction, QrModal } from './useAuthAction';

type DropdownKey =
  | 'trading'
  | 'markets'
  | 'leaderboard'
  | 'activity'
  | 'learn'
  | 'about'
  | null;

interface NavItem {
  key: DropdownKey;
  label: string;
  href?: string;
  items?: { label: string; href: string }[];
}

const localeLabels: Record<string, string> = {
  en: 'EN',
  'zh-Hans': 'ZH',
  'zh-Hant': 'ZH',
  vi: 'VI',
  th: 'TH',
  id: 'ID',
  ms: 'MS',
  fil: 'FIL',
  ko: 'KO',
  es: 'ES',
  ar: 'AR',
  pt: 'PT',
  tr: 'TR',
  ru: 'RU',
  hi: 'HI',
  ja: 'JA',
  bn: 'BN',
  ur: 'UR',
};

export default function Header() {
  const t = useTranslations('nav');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const [activeDropdown, setActiveDropdown] = useState<DropdownKey>(null);
  const [isLangModalOpen, setIsLangModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [mobileDropdowns, setMobileDropdowns] = useState<Record<string, boolean>>({});
  const auth = useAuthAction();
  const headerRef = useRef<HTMLElement>(null);

  const navItems: NavItem[] = [
    {
      key: 'trading',
      label: t('trading'),
      href: `/${locale}/trading`,
    },
    {
      key: 'markets',
      label: t('markets'),
      items: [
        { label: t('marketsDropdown.forex'), href: `/${locale}/markets/forex` },
        { label: t('marketsDropdown.indices'), href: `/${locale}/markets/indices` },
        { label: t('marketsDropdown.commodities'), href: `/${locale}/markets/commodities` },
        { label: t('marketsDropdown.crypto'), href: `/${locale}/markets/crypto` },
        { label: t('marketsDropdown.stocks'), href: `/${locale}/markets/stocks` },
      ],
    },
    {
      key: 'leaderboard',
      label: t('leaderboard'),
      href: `/${locale}/markets/leaderboard`,
    },
    {
      key: 'activity',
      label: t('activity'),
      href: `/${locale}/activity`,
    },
    {
      key: 'learn',
      label: t('learn'),
      href: `/${locale}/learn`,
    },
    {
      key: 'about',
      label: t('aboutUs'),
      href: `/${locale}/about`,
    },
  ];

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && headerRef.current.contains(e.target as Node)) return;
      setActiveDropdown(null);
      setIsLangModalOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleAuthClick = () => {
    // Close mobile menu so the QR modal is the only overlay on PC.
    setIsMobileMenuOpen(false);
    auth.trigger();
  };

  useEffect(() => {
    setIsMobileMenuOpen(false);
    setMobileDropdowns({});
    setIsLangModalOpen(false);
  }, [pathname]);

  const handleLangClick = () => {
    setIsLangModalOpen(true);
    setActiveDropdown(null);
    setIsMobileMenuOpen(false);
  };

  const handleNavClick = (key: DropdownKey) => {
    setActiveDropdown((prev) => (prev === key ? null : key));
    setIsLangModalOpen(false);
  };

  const toggleMobileDropdown = (key: string) => {
    setMobileDropdowns((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const switchLocale = (newLocale: string) => {
    const pathWithoutLocale = pathname.replace(`/${locale}`, '');
    const newPath = `/${newLocale}${pathWithoutLocale || ''}`;
    router.push(newPath);
    setIsLangModalOpen(false);
    setIsMobileMenuOpen(false);
  };

  return (
    <header ref={headerRef} className="sticky top-0 z-50 bg-white shadow-sm">
      <div className="max-w-7xl mx-auto px-4 flex items-center justify-between h-16">
        <Link href={`/${locale}`} className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <Image src={`${basePath}/images/logo.svg`} alt="JPM Trading Logo" width={32} height={32} className="h-8 w-8" />
          <span className="text-xl font-bold text-primary-dark">JPM Trading</span>
        </Link>

        <nav className="hidden md:flex items-center gap-1">
          {navItems.map((item) => {
            if (item.href) {
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className="px-3 py-2 text-sm font-medium text-primary-dark hover:text-primary-blue transition-colors duration-200"
                >
                  {item.label}
                </Link>
              );
            }
            return (
              <div
                key={item.key}
                className="relative"
                onMouseEnter={() => { setActiveDropdown(item.key); setIsLangModalOpen(false); }}
                onMouseLeave={() => setActiveDropdown(null)}
              >
                <button
                  type="button"
                  onClick={() => handleNavClick(item.key)}
                  className="flex items-center gap-1 px-3 py-2 text-sm font-medium text-primary-dark hover:text-primary-blue transition-colors duration-200"
                >
                  {item.label}
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-200 ${activeDropdown === item.key ? 'rotate-180' : ''}`}
                  />
                </button>
                {activeDropdown === item.key && item.items && (
                  <div className="absolute top-full left-0 mt-0 bg-white rounded-card shadow-hover p-3 min-w-48 animate-[fadeIn_0.15s_ease-in-out]">
                    {item.items.map((subItem) => (
                      <Link
                        key={subItem.href}
                        href={subItem.href}
                        className="block text-sm text-primary-dark hover:bg-gray-50 rounded-md p-2 transition-colors duration-150"
                      >
                        {subItem.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {/* 品种搜索入口 */}
          <Link
            href={`/${locale}/search`}
            className="flex items-center gap-2 h-9 px-3.5 rounded-full bg-gray-100 text-sm text-text-secondary hover:bg-gray-50 hover:text-primary-blue transition-colors duration-200"
          >
            <Search className="w-4 h-4" />
            <span className="hidden lg:inline">{t('search')}</span>
          </Link>
          <div className="relative">
            <button
              type="button"
              onClick={handleLangClick}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-sm font-medium text-primary-dark hover:text-primary-blue rounded-md hover:bg-gray-50 transition-colors duration-200"
            >
              <Globe className="w-4 h-4" />
              {localeLabels[locale] || locale.toUpperCase()}
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>

          <Button variant="ghost" size="sm" onClick={handleAuthClick}>
            {t('login')}
          </Button>

          <Button variant="primary" size="sm" onClick={handleAuthClick}>
            {t('demoTrading')}
          </Button>
        </div>

        <div className="md:hidden flex items-center gap-1">
          {/* 品种搜索入口 */}
          <Link
            href={`/${locale}/search`}
            className="p-2 text-primary-dark hover:text-primary-blue transition-colors duration-200"
            aria-label={t('search')}
          >
            <Search className="w-6 h-6" />
          </Link>
          <button
            type="button"
            className="p-2 text-primary-dark hover:text-primary-blue transition-colors duration-200"
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label="Menu"
          >
            <Menu className="w-6 h-6" />
          </button>
        </div>
      </div>

      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <div className="fixed inset-y-0 right-0 w-80 bg-white shadow-2xl z-50 flex flex-col">
            <div className="flex items-center justify-between px-4 h-16 border-b border-gray-100">
              <Link
                href={`/${locale}`}
                className="flex items-center gap-2 text-xl font-bold text-primary-dark"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <Image src={`${basePath}/images/logo.svg`} alt="JPM Trading Logo" width={32} height={32} className="h-8 w-8" />
                <span>JPM Trading</span>
              </Link>
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
                className="p-2 text-primary-dark hover:text-primary-blue transition-colors duration-200"
                aria-label="Close menu"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-2">
              {/* 品种搜索入口 */}
              <Link
                href={`/${locale}/search`}
                className="flex items-center gap-2 py-3 text-sm font-medium text-primary-dark hover:text-primary-blue transition-colors duration-150 border-b border-gray-100"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <Search className="w-4 h-4" />
                {t('search')}
              </Link>
              {navItems.map((item) => {
                if (item.href) {
                  return (
                    <div key={item.key} className="border-b border-gray-100">
                      <Link
                        href={item.href}
                        className="block py-3 text-sm font-medium text-primary-dark hover:text-primary-blue transition-colors duration-150"
                        onClick={() => setIsMobileMenuOpen(false)}
                      >
                        {item.label}
                      </Link>
                    </div>
                  );
                }
                return (
                  <div key={item.key} className="border-b border-gray-100">
                    <button
                      type="button"
                      onClick={() => toggleMobileDropdown(item.key!)}
                      className="flex items-center justify-between w-full py-3 text-sm font-medium text-primary-dark"
                    >
                      {item.label}
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${mobileDropdowns[item.key!] ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {mobileDropdowns[item.key!] && item.items && (
                      <div className="pb-2">
                        {item.items.map((subItem) => (
                          <Link
                            key={subItem.href}
                            href={subItem.href}
                            className="block py-2 pl-4 text-sm text-primary-dark hover:text-primary-blue transition-colors duration-150"
                            onClick={() => setIsMobileMenuOpen(false)}
                          >
                            {subItem.label}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="border-t border-gray-100 px-4 py-4 space-y-3">
              <div className="relative">
                <button
                  type="button"
                  onClick={handleLangClick}
                  className="flex items-center gap-1.5 w-full px-3 py-2 text-sm font-medium text-primary-dark hover:text-primary-blue rounded-md hover:bg-gray-50 transition-colors duration-200"
                >
                  <Globe className="w-4 h-4" />
                  {localeLabels[locale] || locale.toUpperCase()}
                  <ChevronDown className="w-4 h-4 ml-auto" />
                </button>
              </div>

              <Button variant="ghost" size="md" className="w-full" onClick={handleAuthClick}>
                {t('login')}
              </Button>

              <Button variant="primary" size="md" className="w-full" onClick={handleAuthClick}>
                {t('demoTrading')}
              </Button>
            </div>
          </div>
        </div>
      )}

      <QrModal
        isOpen={auth.isQrModalOpen}
        onClose={() => auth.setIsQrModalOpen(false)}
      />

      <LanguageModal
        open={isLangModalOpen}
        currentLocale={locale}
        onClose={() => setIsLangModalOpen(false)}
        onSelect={switchLocale}
      />
    </header>
  );
}
