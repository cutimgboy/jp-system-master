import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import MarketSearchPage from '@/components/MarketSearchPage';

/** 搜索页：站内工具页，不希望被搜索引擎收录（避免软内容/重复内容稀释收录质量） */
export const metadata: Metadata = {
  title: 'Search',
  robots: { index: false, follow: true },
};

export default async function SearchPage() {
  // 页面标题等静态区由 Header/Footer 布局承载，主体为客户端搜索组件
  await getTranslations('search');
  return <MarketSearchPage />;
}
