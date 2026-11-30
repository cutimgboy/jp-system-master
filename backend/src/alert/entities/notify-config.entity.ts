import { Entity, Column, PrimaryGeneratedColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * 通知配置表：routes 路由 / channels 渠道参数 / global 全局开关 / events 事件开关 / templates 模板
 * value 为 JSON，由 AlertConfigService 读取并做 30s 内存缓存
 */
@Entity('notify_configs')
@Index('uk_notify_configs_key', ['key'], { unique: true })
export class NotifyConfigEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 64, name: 'key', comment: '配置键：global/channels/routes/events/templates' })
  key: string;

  @Column({ type: 'json', name: 'value', comment: '配置值（JSON）' })
  value: Record<string, unknown>;

  @Column({ type: 'varchar', length: 200, nullable: true, name: 'remark', comment: '备注' })
  remark: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'updated_by', comment: '最后修改人' })
  updatedBy: string | null;

  @UpdateDateColumn({ type: 'timestamp', name: 'update_time', comment: '更新时间' })
  updateTime: Date;
}
