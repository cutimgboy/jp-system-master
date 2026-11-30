/**
 * 学习中心种子数据类型定义（官网 /learn 学习页初始内容，源自官网 i18n）
 * 多语言键为官网 18 locale：en zh-Hans zh-Hant vi th id ms fil ko es ar pt tr ru hi ja bn ur
 */

export interface LearnCategorySeed {
  /** 分类标识（官网 slug，如 basics/strategies） */
  categoryKey: string;
  /** 分类图标 emoji */
  emoji: string;
  /** 展示顺序 */
  displayOrder: number;
  /** 分类名称多语言 */
  nameI18n: Record<string, string>;
}

export interface LearnArticleSeed {
  /** 文章 slug（官网 URL /learn/{slug}） */
  slug: string;
  /** 所属分类标识 */
  categoryKey: string;
  /** 预估阅读时长（如 '5 min'） */
  readTime: string;
  /** 展示顺序 */
  displayOrder: number;
  /** 标题多语言 */
  titleI18n: Record<string, string>;
  /** 简介多语言 */
  descI18n: Record<string, string>;
  /** 正文多语言（段落间双换行分隔） */
  contentI18n: Record<string, string>;
  /** SEO 标题多语言（缺失语言公开接口回退 titleI18n） */
  seoTitleI18n: Record<string, string>;
  /** SEO 描述多语言（缺失语言公开接口回退 descI18n） */
  seoDescriptionI18n: Record<string, string>;
  /** SEO 关键词多语言（逗号分隔，缺失语言回退 en） */
  seoKeywordsI18n: Record<string, string>;
}
