import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

/**
 * 学习中心文章配置实体（后台管理端「前端数据配置-学习中心」/ 官网 /learn 列表与详情页数据源）
 * 多语言列统一 JSON，键为官网 18 locale；SEO 三件套缺失语言由公开接口兜底回退（标题→正文标题，关键词→en）
 * - slug：文章 slug（官网 URL /learn/{slug}）
 * - categoryKey：所属分类（learn_categories.category_key）
 * - title/desc/content：标题、简介、正文多语言（正文段落间双换行分隔，官网按双换行分段渲染）
 * - seoTitle/seoDescription/seoKeywords：SEO 标题、描述、关键词多语言（搜索引擎引流核心字段）
 * - displayOrder / enabled / publishedAt：列表排序、上下线、发布时间（详情页展示）
 */
@Entity('learn_articles')
export class LearnArticleEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 64, unique: true, comment: '文章 slug（官网 URL /learn/{slug}，如 basics-1）' })
  slug: string;

  @Column({ type: 'varchar', length: 32, name: 'category_key', comment: '所属分类标识（learn_categories.category_key）' })
  categoryKey: string;

  @Column({ type: 'varchar', length: 16, default: '5 min', name: 'read_time', comment: '预估阅读时长（官网详情页「xx read」）' })
  readTime: string;

  @Column({ type: 'json', nullable: true, name: 'title_i18n', comment: '标题多语言（JSON：官网 locale 键→标题）' })
  titleI18n: Record<string, string> | null;

  @Column({ type: 'json', nullable: true, name: 'desc_i18n', comment: '简介多语言（JSON：官网 locale 键→简介）' })
  descI18n: Record<string, string> | null;

  @Column({ type: 'json', nullable: true, name: 'content_i18n', comment: '正文多语言（JSON：官网 locale 键→正文，段落间双换行分隔）' })
  contentI18n: Record<string, string> | null;

  @Column({ type: 'json', nullable: true, name: 'seo_title_i18n', comment: 'SEO 标题多语言（JSON；缺失语言公开接口回退 title_i18n）' })
  seoTitleI18n: Record<string, string> | null;

  @Column({ type: 'json', nullable: true, name: 'seo_description_i18n', comment: 'SEO 描述多语言（JSON；缺失语言公开接口回退 desc_i18n）' })
  seoDescriptionI18n: Record<string, string> | null;

  @Column({ type: 'json', nullable: true, name: 'seo_keywords_i18n', comment: 'SEO 关键词多语言（JSON：逗号分隔；缺失语言回退 en 键）' })
  seoKeywordsI18n: Record<string, string> | null;

  @Column({ type: 'int', default: 0, name: 'display_order', comment: '展示顺序（官网列表排序，小者靠前）' })
  displayOrder: number;

  @Column({ type: 'tinyint', width: 1, default: 1, comment: '上下线状态：1=展示中 0=已下线' })
  enabled: number;

  @Column({ type: 'timestamp', nullable: true, name: 'published_at', comment: '发布时间（官网详情页展示；seed 为首次回填时间）' })
  publishedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '更新时间' })
  updatedAt: Date;
}
