'use client';

import { basePath } from '@/lib/base-path';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ChevronDown, TrendingUp, TrendingDown } from 'lucide-react';
import {
  useInstrumentDetail,
  localizedDescription,
  localizedInstrumentName,
  localizedFaqList,
} from '@/hooks/useMarketData';
import type { BackendProduct } from '@/lib/instrument';
import InstrumentPriceChart from '@/components/InstrumentPriceChart';

interface InstrumentDetailContentProps {
  code: string;
  category: string;
  locale: string;
  /** 服务端 SSR 已拉取的品种数据（page.tsx 传入），保证正文在初始 HTML 中可见 */
  initialProduct?: BackendProduct | null;
}

/** 数字字符串格式化（后台多为 "0.20" 字符串），无效时返回 '—' */
function num(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toLocaleString('en-US') : String(value);
}

/** 中文星期 ↔ 日期序号（2024-01-01 起为周一，配合 UTC 时区格式化出目标语言星期名） */
const ZH_WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

function weekdayLabel(locale: string, zhDay: string): string {
  const idx = ZH_WEEKDAYS.indexOf(zhDay.replace('周', ''));
  if (idx < 0) return zhDay;
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2024, 0, 1 + idx)));
}

/**
 * 交易时间本地化：后台 tradingHours 为中文结构化文本（如
 * "周一 05:00 – 24:00\n周六 全天休市"），按当前语言重排星期名与固定标签词。
 */
function formatTradingHours(
  raw: string,
  locale: string,
  allDay: string,
  closedAllDay: string,
  nextDay: string,
): string {
  // 中文本身即为后台原文格式，直接返回；zh/ja 沿用全角括号，其余语言用半角
  if (locale.startsWith('zh')) return raw;
  const isWide = /^(zh|ja)/.test(locale);
  const wrap = (s: string) => (isWide ? `（${s}）` : ` (${s})`);
  const gap = isWide ? '' : ' ';
  return raw
    .replace(/次日（(周[一二三四五六日])）/g, (_m, d: string) => `${nextDay}${wrap(weekdayLabel(locale, d))}${gap}`)
    .replace(/（全天）/g, wrap(allDay))
    .replace(/全天休市/g, closedAllDay)
    .replace(/周([一二三四五六日])/g, (_m, d: string) => weekdayLabel(locale, d));
}


/**
 * 品种详情页内容：行情 hero + 走势图 + 品种介绍 + 交易条件 + 交易时间。
 * 数据来自后台"行情管理-品种信息管理"（品种字段）与实时行情接口。
 */
export default function InstrumentDetailContent({
  code,
  category,
  locale,
  initialProduct,
}: InstrumentDetailContentProps) {
  const t = useTranslations('markets.instrument');
  const tc = useTranslations('markets');
  const detail = useInstrumentDetail(code, initialProduct);
  const [openFaqId, setOpenFaqId] = useState<number | null>(null);

  if (detail === null) {
    // 后台/本地数据尚未加载
    return (
      <div className="bg-white py-24 text-center text-text-secondary text-sm">
        Loading…
      </div>
    );
  }

  if (detail.notFound) {
    return (
      <section className="bg-white py-24 px-4 text-center">
        <p className="text-text-primary text-lg font-semibold">{t('notFound.title')}</p>
        <p className="text-text-secondary text-sm mt-2">{t('notFound.desc')}</p>
        <Link
          href={`/${locale}/markets/${category}`}
          className="inline-flex items-center gap-1.5 mt-6 text-sm font-medium text-primary-blue hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('notFound.back')}
        </Link>
      </section>
    );
  }

  const { product, quote } = detail;
  const name = localizedInstrumentName(product, locale);
  const description = localizedDescription(product, locale);
  const decimals = Number(product.decimalPlaces) > 0 ? Math.round(Number(product.decimalPlaces)) : 2;
  const isPositive = (quote?.changePercent ?? 0) >= 0;
  const changeColor = isPositive ? 'text-green' : 'text-red';
  const logoUrl = product.logo ? `${basePath}/backend${product.logo}` : '';

  const stats = [
    { label: t('stats.high'), value: (quote?.high ?? 0).toFixed(decimals) },
    { label: t('stats.low'), value: (quote?.low ?? 0).toFixed(decimals) },
    { label: t('stats.open'), value: (quote?.open ?? 0).toFixed(decimals) },
    { label: t('stats.volume'), value: num(quote?.volume ?? 0) },
  ];

  const isZh = locale.startsWith('zh');
  // 公司信息（后台"品种信息管理-公司信息"，仅股票类；字段为空时隐藏该行，与 APP 端一致）
  const companyInfo = (
    category === 'stocks'
      ? [
          product.companyName && { label: t('company.name'), value: product.companyName },
          product.ceo && { label: t('company.ceo'), value: product.ceo },
          product.isinCode && { label: t('company.isin'), value: product.isinCode },
          (isZh ? product.marketCn : product.marketEn) && {
            label: t('company.market'),
            value: (isZh ? product.marketCn : product.marketEn) || '',
          },
          (isZh ? product.countryCn : product.countryEn) && {
            label: t('company.country'),
            value: (isZh ? product.countryCn : product.countryEn) || '',
          },
          product.listingDate && { label: t('company.listingDate'), value: product.listingDate },
          product.issuePrice != null && {
            label: t('company.issuePrice'),
            value: String(product.issuePrice),
          },
          product.foundedYear != null && {
            label: t('company.foundedYear'),
            value: String(product.foundedYear),
          },
          product.fiscalYearEnd && {
            label: t('company.fiscalYearEnd'),
            value: product.fiscalYearEnd,
          },
          product.employees != null && {
            label: t('company.employees'),
            value: num(Number(product.employees)),
          },
          product.website && {
            label: t('company.website'),
            value: product.website,
            href: product.website.startsWith('http') ? product.website : `https://${product.website}`,
          },
        ].filter(Boolean)
      : []
  ) as Array<{ label: string; value: string; href?: string }>;

  // 币种信息（后台"品种信息管理-币种信息"，仅 Crypto 类）
  const coinInfo = (
    category === 'crypto'
      ? [
          product.marketCapRank != null && {
            label: t('coin.marketCapRank'),
            value: `NO.${product.marketCapRank}`,
          },
          product.marketCap && { label: t('coin.marketCap'), value: product.marketCap },
          product.fullyDilutedMarketCap && {
            label: t('coin.fullyDiluted'),
            value: product.fullyDilutedMarketCap,
          },
          product.circulatingSupply && {
            label: t('coin.circulating'),
            value: product.circulatingSupply,
          },
          product.maxSupply && { label: t('coin.maxSupply'), value: product.maxSupply },
          product.totalSupply && { label: t('coin.totalSupply'), value: product.totalSupply },
          product.issueDate && { label: t('coin.issueDate'), value: product.issueDate },
          product.allTimeHigh != null && {
            label: t('coin.ath'),
            value: String(product.allTimeHigh),
          },
          product.allTimeLow != null && {
            label: t('coin.atl'),
            value: String(product.allTimeLow),
          },
        ].filter(Boolean)
      : []
  ) as Array<{ label: string; value: string; href?: string }>;

  // 注意：此处位于条件 return 之后，不能使用 hook（useMemo 等），直接同步计算即可
  const faqs = localizedFaqList(product, locale);

  return (
    <>
      {/* 行情 hero */}
      <section
        className="relative overflow-hidden px-4 py-10"
        style={{
          background:
            'radial-gradient(ellipse 80% 60% at 20% 20%, rgba(45, 127, 249, 0.18), transparent 60%),' +
            'linear-gradient(135deg, #0A1A35 0%, #0D1B2A 40%, #050B18 100%)',
        }}
      >
        <div className="relative max-w-7xl mx-auto">
          <Link
            href={`/${locale}/markets/${category}`}
            className="inline-flex items-center gap-1.5 text-sm text-white/60 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {tc(`category.${category}.title`)}
          </Link>

          <div className="flex flex-col lg:flex-row lg:items-end gap-8 mt-6">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-white/10 border border-white/15 flex items-center justify-center overflow-hidden flex-shrink-0">
                  {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoUrl} alt={name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-2xl">{product.icon || name.charAt(0).toUpperCase()}</span>
                  )}
                </div>
                <div>
                  <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3 flex-wrap">
                    {name}
                    <span className="text-sm font-medium text-white/60">{code}</span>
                  </h1>
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/70">
                      {tc(`category.${category}.title`)}
                    </span>
                    {product.tradeCode && (
                      <span className="text-xs text-white/50">{product.tradeCode}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* 实时价格 */}
              <div className="mt-6 flex items-end gap-4 flex-wrap">
                <p className="text-4xl font-bold text-white tabular-nums">
                  {(quote?.price ?? 0).toFixed(decimals)}
                </p>
                <p className={`text-base font-semibold flex items-center gap-1.5 mb-1 ${changeColor}`}>
                  {isPositive ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                  {isPositive ? '+' : ''}
                  {(quote?.change ?? 0).toFixed(decimals)}
                  <span className="opacity-80">
                    ({isPositive ? '+' : ''}
                    {(quote?.changePercent ?? 0).toFixed(2)}%)
                  </span>
                </p>
              </div>

              {/* 高低开收统计 */}
              <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-xl">
                {stats.map((s) => (
                  <div key={s.label} className="rounded-xl bg-white/[0.05] border border-white/10 px-3 py-2.5">
                    <p className="text-[11px] text-white/50">{s.label}</p>
                    <p className="text-sm font-semibold text-white tabular-nums mt-0.5">{s.value}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* 交易入口 CTA */}
            <div className="flex flex-col gap-3 w-full max-w-xs">
              <Link
                href={`/${locale}/trading`}
                className="w-full py-3.5 rounded-xl text-center text-sm font-semibold text-white bg-primary-blue hover:bg-primary-blue/90 transition-colors shadow-hover"
              >
                {t('cta.trade')}
              </Link>
              <Link
                href={`/${locale}/trading`}
                className="w-full py-3.5 rounded-xl text-center text-sm font-semibold text-white border border-white/20 hover:bg-white/10 transition-colors"
              >
                {t('cta.demo')}
              </Link>
              <p className="text-center text-xs text-white/40">{t('cta.note')}</p>
            </div>
          </div>
        </div>
      </section>

      {/* 走势图（后台历史 K 线，支持 近1周/近1月/近3月/近1年 切换） */}
      <section className="bg-white py-12 px-4">
        <div className="max-w-7xl mx-auto">
          <h2 className="text-lg font-bold text-primary-dark">{t('chart.title')}</h2>
          <div className="mt-4 rounded-2xl border border-gray-100 shadow-card p-4">
            <InstrumentPriceChart code={code} quote={quote} />
          </div>
        </div>
      </section>

      {/* 品种介绍 */}
      {description && (
        <section className="bg-gray-50 py-12 px-4">
          <div className="max-w-7xl mx-auto">
            <h2 className="text-lg font-bold text-primary-dark">{t('overview.title')}</h2>
            <div className="mt-4 rounded-2xl bg-white border border-gray-100 shadow-card p-6">
              <p className="text-sm text-text-secondary leading-relaxed whitespace-pre-line">
                {description}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 公司信息（股票类）/ 币种信息（Crypto 类），后台"品种信息管理"配置 */}
      {(companyInfo.length > 0 || coinInfo.length > 0) && (
        <section className="bg-white py-12 px-4">
          <div className="max-w-7xl mx-auto">
            <h2 className="text-lg font-bold text-primary-dark">
              {companyInfo.length > 0 ? t('company.title') : t('coin.title')}
            </h2>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(companyInfo.length > 0 ? companyInfo : coinInfo).map((info) => (
                <div
                  key={info.label}
                  className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3.5"
                >
                  <p className="text-xs text-text-secondary">{info.label}</p>
                  {info.href ? (
                    <a
                      href={info.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-primary-blue hover:underline mt-0.5 break-all"
                    >
                      {info.value}
                    </a>
                  ) : (
                    <p className="text-sm font-semibold text-primary-dark mt-0.5 break-all">
                      {info.value}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* FAQ（后台"品种信息管理-品种详情页-FAQ 配置"） */}
      {faqs.length > 0 && (
        <section className="bg-white py-12 px-4">
          <div className="max-w-7xl mx-auto">
            <h2 className="text-lg font-bold text-primary-dark">{t('faq.title')}</h2>
            <div className="mt-4 space-y-3">
              {faqs.map((item, index) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-gray-100 bg-gray-50 overflow-hidden transition-colors duration-300"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                      className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left"
                    >
                      <span className="text-sm font-semibold text-primary-dark">
                        {index + 1}. {item.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-text-secondary flex-shrink-0 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                    <div
                      className={`grid transition-all duration-300 ease-in-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                    >
                      <div className="overflow-hidden">
                        <p className="px-5 pb-4 text-sm text-text-secondary leading-relaxed whitespace-pre-line">
                          {item.answer}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 交易时间 */}
      {product.tradingHours && (
        <section className="bg-gray-50 py-12 px-4">
          <div className="max-w-7xl mx-auto">
            <h2 className="text-lg font-bold text-primary-dark">{t('tradingHours.title')}</h2>
            <div className="mt-4 rounded-2xl bg-white border border-gray-100 shadow-card p-6">
              <p className="text-sm text-text-secondary leading-relaxed whitespace-pre-line">
                {formatTradingHours(
                  product.tradingHours,
                  locale,
                  t('tradingHours.allDay'),
                  t('tradingHours.closedAllDay'),
                  t('tradingHours.nextDay'),
                )}
              </p>
              <p className="text-xs text-text-secondary/70 mt-4">{t('tradingHours.note')}</p>
            </div>
          </div>
        </section>
      )}

      {/* 交易引导 CTA */}
      <section className="bg-white py-14 px-4">
        <div className="max-w-7xl mx-auto text-center">
          <h2 className="text-2xl font-bold text-primary-dark">{t('ctaSection.title')}</h2>
          <p className="text-text-secondary text-sm mt-2">{t('ctaSection.desc')}</p>
          <div className="flex justify-center gap-4 mt-6">
            <Link
              href={`/${locale}/trading`}
              className="px-8 py-3.5 rounded-xl text-sm font-semibold text-white bg-primary-blue hover:bg-primary-blue/90 transition-colors shadow-hover"
            >
              {t('cta.trade')}
            </Link>
            <Link
              href={`/${locale}/trading`}
              className="px-8 py-3.5 rounded-xl text-sm font-semibold text-primary-blue border border-primary-blue/30 hover:bg-primary-blue/5 transition-colors"
            >
              {t('cta.demo')}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
