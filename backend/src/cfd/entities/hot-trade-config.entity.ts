import { Entity, Column, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 热门交易榜配置（APP 搜索页「热门交易榜」展示顺序与启停，由管理后台「行情管理-热门交易配置」维护）
 */
@Entity('hot_trade_configs')
export class HotTradeConfigEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 50, unique: true, comment: '品种代码（products.code）' })
  code: string;

  @Column({ type: 'int', default: 0, comment: '展示顺序（越小越靠前）' })
  sortOrder: number;

  @Column({ type: 'tinyint', default: 1, comment: '是否启用：1 启用 0 停用' })
  isEnabled: number;

  @UpdateDateColumn({ name: 'update_time', comment: '更新时间' })
  updateTime: Date;
}
