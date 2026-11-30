import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

/**
 * 学习中心分类配置实体（后台管理端「前端数据配置-学习中心」/ 官网 /learn 页分类筛选数据源）
 * - categoryKey：分类标识（官网 slug，如 basics/strategies；文章按此关联分类）
 * - emoji：分类图标（官网分类筛选条与文章卡片展示）
 * - nameI18n：分类名称多语言（JSON：官网 locale 键→名称）
 * - displayOrder / enabled：筛选条排序与上下线
 */
@Entity('learn_categories')
export class LearnCategoryEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 32, unique: true, name: 'category_key', comment: '分类标识（官网 slug，如 basics/strategies）' })
  categoryKey: string;

  @Column({ type: 'varchar', length: 16, default: '', comment: '分类图标 emoji（官网分类筛选条与卡片展示）' })
  emoji: string;

  @Column({ type: 'json', nullable: true, name: 'name_i18n', comment: '分类名称多语言（JSON：官网 locale 键→名称）' })
  nameI18n: Record<string, string> | null;

  @Column({ type: 'int', default: 0, name: 'display_order', comment: '展示顺序（官网分类筛选条排序，小者靠前）' })
  displayOrder: number;

  @Column({ type: 'tinyint', width: 1, default: 1, comment: '上下线状态：1=展示中 0=已下线' })
  enabled: number;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '更新时间' })
  updatedAt: Date;
}
