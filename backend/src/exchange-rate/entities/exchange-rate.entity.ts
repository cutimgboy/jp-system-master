import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 汇率配置实体（1 USD 兑换该币种金额）
 * 用户侧 GET /api/exchange-rates 下发已启用币种；管理后台「汇率管理」页维护
 */
@Entity('exchange_rates')
export class ExchangeRateEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 10, unique: true, comment: '币种代码（大写，如 VND）' })
  currencyCode: string;

  @Column({ type: 'varchar', length: 50, comment: '币种名称' })
  name: string;

  @Column({ type: 'varchar', length: 10, comment: '币种符号（APP 金额展示用，如 ₫ / ฿ / Rp）' })
  symbol: string;

  @Column({ type: 'decimal', precision: 18, scale: 6, default: 1, comment: '汇率（1 USD 兑换该币种金额，6 位小数）' })
  ratePerUsd: number;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true, comment: '上一次汇率（用于计算涨跌）' })
  prevRatePerUsd: number | null;

  @Column({ type: 'varchar', length: 20, default: 'manual', comment: '来源：scheduled-定时任务，manual-手动' })
  source: 'scheduled' | 'manual';

  @Column({ type: 'varchar', length: 100, default: '后台手动配置', comment: '数据来源说明' })
  apiSource: string;

  @Column({ type: 'varchar', length: 20, default: 'active', comment: '生效状态：active-正常生效，fallback-回退使用' })
  status: 'active' | 'fallback';

  @Column({ type: 'tinyint', width: 1, default: 1, comment: '是否启用（用户侧仅下发启用币种）' })
  enabled: boolean;

  @Column({ type: 'int', default: 0, comment: '排序（越小越靠前）' })
  sort: number;

  @Column({ type: 'varchar', length: 50, nullable: true, comment: '最后操作人' })
  updater: string | null;

  @CreateDateColumn({ type: 'timestamp', comment: '创建时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', comment: '更新时间' })
  updateTime: Date;
}
