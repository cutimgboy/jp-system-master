'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, Search } from 'lucide-react';
import Link from 'next/link';
import type { LearnArticle, LearnCategory } from '@/services/learn';

interface LearnListClientProps {
  /** 分类（后台「学习中心」配置，已按当前语言取文案；含排序） */
  categories: LearnCategory[];
  /** 文章（后台「学习中心」配置，已按当前语言取文案） */
  articles: LearnArticle[];
}

/**
 * 官网 /learn 学习列表页交互层（搜索 + 分类筛选）：
 * 数据由服务端组件从后台「学习中心」配置取数后注入，本组件只做筛选与展示。
 */
export function LearnListClient({ categories, articles }: LearnListClientProps) {
  const t = useTranslations('learn');
  const locale = useLocale();
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  /** 分类筛选（'all' 为全部；仅展示文章所属分类） */
  const filteredArticles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return articles.filter((article) => {
      if (activeCategory !== 'all' && article.categoryKey !== activeCategory) return false;
      if (!query) return true;
      return (
        article.title.toLowerCase().includes(query)
        || article.desc.toLowerCase().includes(query)
        || article.slug.toLowerCase().includes(query)
      );
    });
  }, [articles, activeCategory, searchQuery]);

  const categoryLabel = (key: string) =>
    categories.find((category) => category.categoryKey === key)?.label ?? key;

  const categoryEmoji = (key: string) =>
    categories.find((category) => category.categoryKey === key)?.emoji ?? '';

  return (
    <div className="bg-slate-50 pb-16">
      {/* 页头：SEO 文案首屏（标题 + 分类描述关键词，利于搜索收录） */}
      <section className="bg-gradient-to-b from-emerald-900 to-slate-900 px-4 py-16 text-center text-white">
        <h1 className="mx-auto max-w-2xl text-3xl font-bold sm:text-4xl">{t('title')}</h1>
        <div className="mx-auto mt-4 flex max-w-3xl flex-wrap justify-center gap-2 text-sm text-emerald-100">
          {categories.map((category) => (
            <span key={category.categoryKey} className="rounded-full bg-white/10 px-3 py-1">
              {category.emoji} {category.label}
            </span>
          ))}
        </div>
        {/* 搜索框 */}
        <div className="relative mx-auto mt-8 w-full max-w-md">
          <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={t('search')}
            className="w-full rounded-full bg-white py-3 pl-12 pr-4 text-slate-900 shadow-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </section>

      <div className="mx-auto mt-8 max-w-5xl px-4">
        {/* 分类筛选条（'all' 永远第一位，其余按后台配置顺序） */}
        <div className="flex gap-2 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm transition ${
              activeCategory === 'all'
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-300 bg-white text-slate-600 hover:border-emerald-600'
            }`}
          >
            {t('categories.all').replace(/^[^\w\s]+\s*/, '')}
          </button>
          {categories.map((category) => (
            <button
              key={category.categoryKey}
              type="button"
              onClick={() => setActiveCategory(category.categoryKey)}
              className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm transition ${
                activeCategory === category.categoryKey
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:border-emerald-600'
              }`}
            >
              {category.emoji} {category.label}
            </button>
          ))}
        </div>

        {/* 文章卡片列表 */}
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredArticles.map((article) => (
            <Link
              key={article.slug}
              href={`/${locale}/learn/${article.slug}`}
              className="group flex flex-col rounded-2xl bg-white p-6 shadow-md transition hover:shadow-xl"
            >
              <span className="w-fit rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                {categoryEmoji(article.categoryKey)} {categoryLabel(article.categoryKey)}
              </span>
              <h2 className="mt-4 text-lg font-bold text-slate-900 group-hover:text-emerald-700">
                {article.title}
              </h2>
              <p className="mt-2 line-clamp-3 flex-1 text-sm text-slate-500">{article.desc}</p>
              <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
                <span>{article.readTime}</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                  {t('readMore')}
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>

        {/* 空结果 */}
        {filteredArticles.length === 0 && (
          <div className="py-16 text-center text-sm text-slate-500">{t('search')}</div>
        )}
      </div>
    </div>
  );
}
