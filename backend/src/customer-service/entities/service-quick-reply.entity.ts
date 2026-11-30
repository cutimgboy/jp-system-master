import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn } from 'typeorm';

/**
 * 客服快捷回复短语库（后台客服工作台维护，APP/工作台回复时快捷选用）
 */
@Entity('service_quick_replies')
export class ServiceQuickReplyEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 50, comment: '短语标题' })
  title: string;

  @Column({ type: 'varchar', length: 500, comment: '短语内容' })
  content: string;

  @Column({ type: 'tinyint', width: 1, default: 1, comment: '是否启用：0-停用 1-启用' })
  enabled: number;

  @Column({ type: 'int', default: 0, name: 'sort_order', comment: '排序值（越小越靠前）' })
  sortOrder: number;

  @CreateDateColumn({ type: 'timestamp', comment: '创建时间' })
  createTime: Date;
}
