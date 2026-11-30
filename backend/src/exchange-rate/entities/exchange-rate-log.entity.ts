import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

/**
 * 汇率变更留痕实体：每次初始化/手动覆盖/启停都写入一条，
 * 供管理后台「汇率管理-明细」对账（契约：GET /admin/exchange-rates/:code/history）
 */
@Entity('exchange_rate_logs')
@Index(['currencyCode'])
export class ExchangeRateLogEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 10, comment: '币种代码（大写）' })
  currencyCode: string;

  @Column({ type: 'decimal', precision: 18, scale: 6, comment: '本次汇率（1 USD 兑换）' })
  ratePerUsd: number;

  @Column({ type: 'decimal', precision: 12, scale: 4, nullable: true, comment: '较前次涨跌（%，正数=相对 USD 贬值）' })
  changePct: number | null;

  @Column({ type: 'varchar', length: 20, default: 'manual', comment: '来源：scheduled-定时任务，manual-手动' })
  source: 'scheduled' | 'manual';

  @Column({ type: 'varchar', length: 50, nullable: true, comment: '操作人' })
  updater: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true, comment: '备注：定时任务标注数据源，手动覆盖标注原因' })
  note: string | null;

  @CreateDateColumn({ type: 'timestamp', comment: '获取/操作时间' })
  fetchedTime: Date;
}
