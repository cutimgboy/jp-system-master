// 学习中心数据层：官网 /learn 学习页（列表 + 详情）数据获取
//
// 数据源优先级：
// 1) 后台「前端数据配置-学习中心」配置 → backend 公开接口（后台更新后 ≤ 5 分钟生效，ISR 缓存）
//    GET /api/frontend-config/learn/categories   启用中的分类（多语言名称，官网 locale 键）
//    GET /api/frontend-config/learn/articles     启用中的文章（多语言内容 + SEO 字段已由后端做回退合并）
// 2) 后台不可用时回退官网内置 i18n 文案（src/messages/*.json learn 命名空间），保证 SEO 站可用性
//
// 多语言键为官网 18 locale（en/zh-Hans/zh-Hant/vi/th/id/ms/fil/ko/es/ar/pt/tr/ru/hi/ja/bn/ur），
// 取值回退链：当前语言 → en → 首个非空语言。

import { getTranslations } from 'next-intl/server';

const BACKEND_API_BASE = process.env.BACKEND_API_BASE ?? 'http://localhost:3000';

/** ISR 缓存时长（秒）：后台学习内容更新后最多 5 分钟同步到官网静态页 */
const REVALIDATE_SECONDS = 300;

/** 官网分类图标（后台未配置 emoji 时的兜底，与历史 i18n 视觉一致） */
export const LEARN_CATEGORY_EMOJIS: Record<string, string> = {
  basics: '📊',
  strategies: '📈',
  risk: '🛡️',
  technical: '📉',
  fundamental: '📰',
  psychology: '🧠',
  platform: '💻',
  legal: '⚖️',
  payments: '💰',
};

/** 分类展示名（已剥离 emoji 前缀的兜底，取自当前 locale 的 i18n 分类名） */
const FALLBACK_CATEGORY_ORDER = [
  'basics', 'strategies', 'risk', 'technical', 'fundamental', 'psychology', 'platform', 'legal', 'payments',
];

export interface LearnCategory {
  id: number;
  /** 分类标识（筛选 key） */
  categoryKey: string;
  /** 图标 emoji（后台配置优先，未配置回退内置映射） */
  emoji: string;
  /** 当前语言分类名 */
  label: string;
  displayOrder: number;
}

export interface LearnArticle {
  id: number;
  /** 文章 slug（官网 URL /learn/{slug}） */
  slug: string;
  categoryKey: string;
  readTime: string;
  /** 当前语言标题 */
  title: string;
  /** 当前语言简介 */
  desc: string;
  /** 当前语言正文（段落间双换行分隔） */
  content: string;
  /** 当前语言 SEO 标题（后端已做「SEO←标题」回退合并） */
  seoTitle: string;
  /** 当前语言 SEO 描述（后端已做「SEO←简介」回退合并） */
  seoDescription: string;
  /** 当前语言 SEO 关键词（后端已做缺失语言回退 en） */
  seoKeywords: string;
  publishedTime: string;
}

/** 多语言映射按回退链取当前语言文案 */
const pickI18n = (map: Record<string, string> | null | undefined, locale: string): string => {
  if (!map) return '';
  return (
    map[locale]?.trim()
    || map['en']?.trim()
    || Object.values(map).find((value) => value?.trim())
    || ''
  );
};

/** 剥离 i18n 分类名前缀 emoji（历史 messages 分类名形如「📊 Basics」） */
const stripEmojiPrefix = (label: string) => label.replace(/^[^\w\s]+\s*/, '');

/** 接口不可用时回退官网内置 i18n 学习内容（列表兜底，保证 SEO 站可用） */
async function getFallbackLearnData(locale: string): Promise<{ categories: LearnCategory[]; articles: LearnArticle[] }> {
  const t = await getTranslations('learn');
  const categories: LearnCategory[] = FALLBACK_CATEGORY_ORDER.map((key, index) => ({
    id: index + 1,
    categoryKey: key,
    emoji: LEARN_CATEGORY_EMOJIS[key] ?? '📄',
    label: stripEmojiPrefix(t(`categories.${key}`)),
    displayOrder: (index + 1) * 10,
  }));
  const rawArticles = (t.raw('articles') ?? []) as Array<{
    id: string;
    category: string;
    title: string;
    desc: string;
    content?: string;
    readTime?: string;
  }>;
  const articles: LearnArticle[] = rawArticles.map((article, index) => ({
    id: index + 1,
    slug: article.id,
    categoryKey: article.category,
    readTime: article.readTime || '5 min',
    title: article.title,
    desc: article.desc,
    content: article.content || '',
    seoTitle: article.title,
    seoDescription: article.desc,
    seoKeywords: '',
    publishedTime: '',
  }));
  return { categories, articles };
}

/** 后台接口返回的原始多语言 DTO（categories） */
interface RawLearnCategory {
  id: number;
  categoryKey: string;
  emoji: string;
  nameI18n?: Record<string, string> | null;
  displayOrder: number;
}

/** 后台接口返回的原始多语言 DTO（articles，SEO 字段后端已回退合并） */
interface RawLearnArticle {
  id: number;
  slug: string;
  categoryKey: string;
  readTime: string;
  titleI18n?: Record<string, string> | null;
  descI18n?: Record<string, string> | null;
  contentI18n?: Record<string, string> | null;
  seoTitleI18n?: Record<string, string> | null;
  seoDescriptionI18n?: Record<string, string> | null;
  seoKeywordsI18n?: Record<string, string> | null;
  displayOrder: number;
  publishedTime?: string | null;
}

/**
 * 获取学习中心数据（列表页与详情页共用；fetch 同 URL 自动去重）：
 * 后台「前端数据配置-学习中心」→ 公开接口（ISR 300s），失败回退内置 i18n。
 */
export async function getLearnData(locale: string): Promise<{ categories: LearnCategory[]; articles: LearnArticle[] }> {
  try {
    const [categoryRes, articleRes] = await Promise.all([
      fetch(`${BACKEND_API_BASE}/api/frontend-config/learn/categories`, { next: { revalidate: REVALIDATE_SECONDS } }),
      fetch(`${BACKEND_API_BASE}/api/frontend-config/learn/articles`, { next: { revalidate: REVALIDATE_SECONDS } }),
    ]);
    if (categoryRes.ok && articleRes.ok) {
      const categoryJson = (await categoryRes.json()) as { data?: RawLearnCategory[] | null };
      const articleJson = (await articleRes.json()) as { data?: RawLearnArticle[] | null };
      const rawArticles = articleJson?.data ?? [];
      if (rawArticles.length) {
        const rawCategories = categoryJson?.data ?? [];
        const categories: LearnCategory[] = rawCategories.map((row) => ({
          id: row.id,
          categoryKey: row.categoryKey,
          emoji: row.emoji || LEARN_CATEGORY_EMOJIS[row.categoryKey] || '📄',
          label: pickI18n(row.nameI18n, locale) || row.categoryKey,
          displayOrder: row.displayOrder,
        }));
        const articles: LearnArticle[] = rawArticles.map((row) => ({
          id: row.id,
          slug: row.slug,
          categoryKey: row.categoryKey,
          readTime: row.readTime || '5 min',
          title: pickI18n(row.titleI18n, locale),
          desc: pickI18n(row.descI18n, locale),
          content: pickI18n(row.contentI18n, locale),
          seoTitle: pickI18n(row.seoTitleI18n, locale),
          seoDescription: pickI18n(row.seoDescriptionI18n, locale),
          seoKeywords: pickI18n(row.seoKeywordsI18n, locale),
          publishedTime: row.publishedTime || '',
        }));
        return { categories, articles };
      }
    }
  } catch {
    // 后台不可用时走 i18n 兜底
  }
  return getFallbackLearnData(locale);
}
