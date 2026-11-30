/**
 * 学习中心演示数据（前端数据配置-学习中心）
 *
 * 对应后台接口 /admin/frontend-config/learn/categories、/admin/frontend-config/learn/articles。
 * 页面按「接口优先、失败回退演示数据」实现；多语言键为官网 18 locale
 * （en zh-Hans zh-Hant vi th id ms fil ko es ar pt tr ru hi ja bn ur）。
 */

/** 学习中心多语言支持的官网 locale（与官网 src/i18n/routing.ts 一致） */
export const LEARN_I18N_LANGS: Array<{ key: string; label: string }> = [
  { key: 'en', label: 'English' },
  { key: 'zh-Hans', label: '简体中文' },
  { key: 'zh-Hant', label: '繁體中文' },
  { key: 'vi', label: 'Tiếng Việt' },
  { key: 'th', label: 'ไทย' },
  { key: 'id', label: 'Bahasa Indonesia' },
  { key: 'ms', label: 'Bahasa Melayu' },
  { key: 'fil', label: 'Filipino' },
  { key: 'ko', label: '한국어' },
  { key: 'es', label: 'Español' },
  { key: 'pt', label: 'Português' },
  { key: 'ar', label: 'العربية' },
  { key: 'tr', label: 'Türkçe' },
  { key: 'ru', label: 'Русский' },
  { key: 'hi', label: 'हिन्दी' },
  { key: 'ja', label: '日本語' },
  { key: 'bn', label: 'বাংলা' },
  { key: 'ur', label: 'اردو' },
];

export interface LearnCenterCategory {
  id: number;
  /** 分类标识（官网 slug，如 basics/strategies） */
  categoryKey: string;
  /** 分类图标 emoji */
  emoji: string;
  /** 分类名称多语言 */
  nameI18n: Record<string, string>;
  displayOrder: number;
  enabled: boolean;
  createdTime?: string;
}

export interface LearnCenterArticle {
  id: number;
  /** 文章 slug（官网 URL /learn/{slug}） */
  slug: string;
  /** 所属分类标识 */
  categoryKey: string;
  /** 预估阅读时长（如 '5 min'） */
  readTime: string;
  titleI18n: Record<string, string>;
  descI18n: Record<string, string>;
  contentI18n: Record<string, string>;
  seoTitleI18n: Record<string, string>;
  seoDescriptionI18n: Record<string, string>;
  seoKeywordsI18n: Record<string, string>;
  displayOrder: number;
  enabled: boolean;
  publishedTime?: string;
  updatedTime?: string;
}

export const mockLearnCategories: LearnCenterCategory[] = [
  { id: 1, categoryKey: 'basics', emoji: '📊', nameI18n: { en: 'Basics', 'zh-Hans': '入门基础' }, displayOrder: 10, enabled: true },
  { id: 2, categoryKey: 'strategies', emoji: '📈', nameI18n: { en: 'Strategies', 'zh-Hans': '交易策略' }, displayOrder: 20, enabled: true },
  { id: 3, categoryKey: 'risk', emoji: '🛡️', nameI18n: { en: 'Risk Management', 'zh-Hans': '风险管理' }, displayOrder: 30, enabled: true },
  { id: 4, categoryKey: 'technical', emoji: '📉', nameI18n: { en: 'Technical Analysis', 'zh-Hans': '技术分析' }, displayOrder: 40, enabled: true },
  { id: 5, categoryKey: 'fundamental', emoji: '📰', nameI18n: { en: 'Fundamental Analysis', 'zh-Hans': '基本面分析' }, displayOrder: 50, enabled: true },
  { id: 6, categoryKey: 'psychology', emoji: '🧠', nameI18n: { en: 'Trading Psychology', 'zh-Hans': '交易心理' }, displayOrder: 60, enabled: true },
  { id: 7, categoryKey: 'platform', emoji: '💻', nameI18n: { en: 'Platform Guides', 'zh-Hans': '平台指南' }, displayOrder: 70, enabled: true },
  { id: 8, categoryKey: 'legal', emoji: '⚖️', nameI18n: { en: 'Legal & Compliance', 'zh-Hans': '法律合规' }, displayOrder: 80, enabled: true },
  { id: 9, categoryKey: 'payments', emoji: '💰', nameI18n: { en: 'Payments', 'zh-Hans': '出入金' }, displayOrder: 90, enabled: true },
];

export const mockLearnArticles: LearnCenterArticle[] = [
  {
    id: 1,
    slug: 'basics-1',
    categoryKey: 'basics',
    readTime: '5 min',
    titleI18n: { en: "Binary Options Beginner's Guide", 'zh-Hans': '二元期权新手指南' },
    descI18n: {
      en: 'Learn the basic concepts, mechanics, and trading process of binary options',
      'zh-Hans': '了解二元期权的基本概念、运作机制与交易流程',
    },
    contentI18n: {
      en: 'Binary options trading offers a straightforward way to participate in financial markets with predetermined risk and reward...',
      'zh-Hans': '二元期权交易为参与金融市场提供了一种风险与回报事先确定直接的方式……',
    },
    seoTitleI18n: { en: "Binary Options Beginner's Guide | JPM Trading", 'zh-Hans': '二元期权新手指南 | JPM Trading' },
    seoDescriptionI18n: {
      en: 'Learn the basic concepts, mechanics, and trading process of binary options on JPM Trading.',
      'zh-Hans': '在 JPM Trading 学习二元期权的基本概念、运作机制与交易流程。',
    },
    seoKeywordsI18n: { en: 'binary options basics, beginner guide, JPM Trading', 'zh-Hans': '二元期权入门, 新手指南, JPM Trading' },
    displayOrder: 1,
    enabled: true,
    publishedTime: '2026-11-14 10:00:00',
  },
  {
    id: 2,
    slug: 'risk-1',
    categoryKey: 'risk',
    readTime: '6 min',
    titleI18n: { en: 'Risk Management Essentials', 'zh-Hans': '风险管理要点' },
    descI18n: {
      en: 'Master position sizing, stop-loss discipline and capital preservation',
      'zh-Hans': '掌握仓位控制、止损纪律与资金保全',
    },
    contentI18n: {
      en: 'Proper risk management is crucial for long-term success in trading...',
      'zh-Hans': '完善的风险管理是长期交易成功的关键……',
    },
    seoTitleI18n: { en: 'Risk Management Essentials | JPM Trading', 'zh-Hans': '风险管理要点 | JPM Trading' },
    seoDescriptionI18n: {
      en: 'Master position sizing, stop-loss discipline and capital preservation on JPM Trading.',
      'zh-Hans': '在 JPM Trading 掌握仓位控制、止损纪律与资金保全。',
    },
    seoKeywordsI18n: { en: 'risk management, money management, JPM Trading', 'zh-Hans': '风险管理, 资金管理, JPM Trading' },
    displayOrder: 2,
    enabled: true,
    publishedTime: '2026-11-14 10:00:00',
  },
  {
    id: 3,
    slug: 'platform-demo',
    categoryKey: 'platform',
    readTime: '4 min',
    titleI18n: { en: 'Getting Started with JPM Trading', 'zh-Hans': 'JPM Trading 新手起步' },
    descI18n: {
      en: 'Account opening, demo practice and your first trade step by step',
      'zh-Hans': '开户、模拟练习与首笔交易的分步指引',
    },
    contentI18n: {
      en: 'Create your account, switch to the demo account and place your first trade...',
      'zh-Hans': '创建账户、切换模拟账户并完成首笔交易……',
    },
    seoTitleI18n: { en: 'Getting Started with JPM Trading', 'zh-Hans': 'JPM Trading 新手起步' },
    seoDescriptionI18n: {
      en: 'Account opening, demo practice and your first trade step by step on JPM Trading.',
      'zh-Hans': '在 JPM Trading 完成开户、模拟练习与首笔交易的分步指引。',
    },
    seoKeywordsI18n: { en: 'JPM Trading platform, demo account', 'zh-Hans': 'JPM Trading 平台, 模拟账户' },
    displayOrder: 3,
    enabled: false,
    publishedTime: '2026-11-14 10:00:00',
  },
];
