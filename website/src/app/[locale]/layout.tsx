import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { buildAlternates, SITE_URL } from '@/lib/seo';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieConsent from '@/components/CookieConsent';
import '../globals.css';

// latin 字体走 next/font 自托管（预加载 + 免第三方请求）；
// CJK 文字使用系统字体栈（PingFang/雅黑/ヒラギノ等，见 tailwind fontFamily）：
// 避免 render-blocking 的 Google Fonts 外链 CSS —— 这是首页 LCP 4.3s 的主因（Render Delay 90%）
const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
});

const rtlLocales = ['ar', 'ur'];

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/**
 * 全站 metadata 基座：
 * - metadataBase：canonical/hreflang/OG 相对链接的解析基准（来自 NEXT_PUBLIC_SITE_URL）
 * - 默认 TDK：取首页 hero 本地化文案；各页面用各自 generateMetadata 覆盖
 * - title.template：子页面字符串标题自动拼接站点名
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'home' });
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: t('hero.title'),
      template: '%s | JPM Trading',
    },
    description: t('hero.subtitle'),
    alternates: buildAlternates(locale, ''),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as (typeof routing.locales)[number])) {
    notFound();
  }

  // 静态渲染关键：向 next-intl 声明当前 locale（而非动态读取请求头），配合上方
  // generateStaticParams 使 18 个语言版本在构建期预渲染（ƒ Dynamic → ○ Static）
  setRequestLocale(locale);

  const messages = await getMessages();
  const dir = rtlLocales.includes(locale) ? 'rtl' : 'ltr';

  return (
    <html lang={locale} dir={dir} className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <NextIntlClientProvider messages={messages}>
          <Header />
          <main className="flex-1">{children}</main>
          <Footer locale={locale} />
          <CookieConsent />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
