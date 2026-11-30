import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import InstrumentDetailContent from '@/components/InstrumentDetailContent';
import { MARKET_CATEGORIES } from '@/data/markets';
import { keepExtras, backendLangKey, localizedFaqList, type BackendProduct } from '@/lib/instrument';
import { buildAlternates, buildBreadcrumb, buildOgMeta } from '@/lib/seo';

/** 后台 API 基地址（与 next.config rewrites 一致） */
const BACKEND_API_BASE = process.env.BACKEND_API_BASE ?? 'http://localhost:3000';

// 品种详情页为动态路由：TDK/品种数据来自后台管理配置，需按请求实时生成（后台更新后即时生效）
export const dynamic = 'force-dynamic';

interface ProductTdkPayload {
  tdk?: Record<string, { title?: string; description?: string; keywords?: string }> | null;
}

/**
 * 服务端拉取品种信息（品种列表 + 详情接口合并，与客户端 hook 的合并规则一致），
 * 供 SSR 首屏渲染品种名/介绍/FAQ/交易时间等正文（爬虫无需执行 JS 即可看到内容）。
 * 后台不可用或品种不存在时返回 null，页面回退为客户端取数兜底。
 */
async function fetchProduct(code: string): Promise<BackendProduct | null> {
  try {
    const [listRes, detailRes] = await Promise.all([
      fetch(`${BACKEND_API_BASE}/api/products`, { cache: 'no-store' }),
      fetch(`${BACKEND_API_BASE}/api/products/${encodeURIComponent(code)}`, { cache: 'no-store' }),
    ]);
    if (!listRes.ok) return null;
    const listJson = (await listRes.json()) as { data?: BackendProduct[] | null };
    const product = (listJson.data ?? []).find(
      (p) => p.code?.toUpperCase() === code.toUpperCase(),
    );
    if (!product) return null;
    if (detailRes.ok) {
      const detailJson = (await detailRes.json()) as { data?: Partial<BackendProduct> | null };
      if (detailJson.data) {
        return { ...product, ...keepExtras(product, detailJson.data) };
      }
    }
    return product;
  } catch {
    return null;
  }
}

/** 品种详情页：/markets/[category]/[code]，品种信息/TDK/FAQ 均来自后台"行情管理-品种信息管理" */
export default async function InstrumentDetailPage({
  params,
}: {
  params: Promise<{ locale: string; category: string; code: string }>;
}) {
  const { locale, category, code } = await params;
  const isValidCategory = MARKET_CATEGORIES.some((cat) => cat.slug === category);
  if (!isValidCategory) notFound();

  const decodedCode = decodeURIComponent(code);
  const product = await fetchProduct(decodedCode);

  // FAQPage 结构化数据（后台"品种详情页-FAQ"配置，已按当前语言本地化）：
  // 仅在品种与 FAQ 均存在时输出，帮助搜索/AI 引擎抽取问答对
  const faqs = product ? localizedFaqList(product, locale) : [];
  const faqJsonLd =
    faqs.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faqs.map((faq) => ({
            '@type': 'Question',
            name: faq.question,
            acceptedAnswer: { '@type': 'Answer', text: faq.answer },
          })),
        }
      : null;

  // BreadcrumbList 结构化数据：Home > Markets > 分类 > 品种
  const tNav = await getTranslations('nav');
  const tMarkets = await getTranslations('markets');
  const breadcrumbJsonLd = buildBreadcrumb(locale, [
    { name: tNav('home'), path: '' },
    { name: tNav('markets'), path: '/markets' },
    { name: tMarkets(`category.${category}.title`), path: `/markets/${category}` },
    { name: decodedCode },
  ]);

  return (
    <>
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <InstrumentDetailContent
        code={decodedCode}
        category={category}
        locale={locale}
        initialProduct={product}
      />
    </>
  );
}

/**
 * TDK 数据来自后台"品种信息管理-品种详情页-TDK 配置"：
 * 按品种 code 拉取后台数据，取当前语言的 title/description/keywords；
 * 未配置该品种或该语言时回退默认值。
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; category: string; code: string }>;
}): Promise<Metadata> {
  const { locale, category, code } = await params;
  const decodedCode = decodeURIComponent(code);
  // 布局层 title.template 会自动追加 "| JPM Trading" 后缀，这里只给品种主题词
  const fallbackTitle = decodedCode;

  const product = await fetchProduct(decodedCode);
  const tdk = product?.tdk?.[backendLangKey(locale)];

  const title = tdk?.title?.trim() || fallbackTitle;
  const description =
    tdk?.description?.trim() || `${decodedCode} real-time quotes and trading on JPM Trading.`;

  return {
    title,
    description,
    ...(tdk?.keywords?.trim() ? { keywords: tdk.keywords.trim() } : {}),
    alternates: buildAlternates(locale, `/markets/${category}/${code}`),
    ...buildOgMeta(locale, `/markets/${category}/${code}`, title, description),
  };
}
