import { Column, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** 行情权威状态：live=可结算，stale=不可结算，halted=人工停牌 */
export type TickState = 'live' | 'stale' | 'halted';

/** 打标原因，写入 tick_state.stale_reason 便于排查 */
export type StaleReason = 'ws_down' | 'timeout' | 'gap' | 'reconnect' | 'halted' | 'no_tick';

/**
 * 行情权威状态表（结算取价的唯一来源）
 * 与 APP 展示链路（Redis stock:quote / 内存缓存）物理隔离：
 * 展示可以容忍旧价，结算绝不允许。
 */
@Entity('tick_state')
export class TickStateEntity {
  @PrimaryColumn({ type: 'varchar', length: 32, comment: '行情代码（products.code）' })
  symbol: string;

  @Column({ type: 'decimal', precision: 20, scale: 8, nullable: true, comment: '最近有效价格' })
  price: string | null;

  @Column({
    name: 'price_raw',
    type: 'varchar',
    length: 32,
    nullable: true,
    comment: '原始价格字符串（避免浮点往返误差）',
  })
  priceRaw: string | null;

  @Column({ type: 'bigint', default: 0, comment: '行情源时间戳（毫秒）' })
  ts: string;

  @Column({ name: 'recv_ts', type: 'bigint', default: 0, comment: '本机接收时间戳（毫秒）' })
  recvTs: string;

  @Column({ type: 'bigint', default: 0, comment: '行情源序列号（单调递增）' })
  seq: string;

  @Column({ type: 'int', default: 0, comment: '采集任期（fencing）' })
  epoch: number;

  @Column({ type: 'varchar', length: 16, default: 'stale', comment: 'live/stale/halted' })
  state: TickState;

  @Column({ name: 'stale_reason', type: 'varchar', length: 32, nullable: true, comment: '打标原因' })
  staleReason: StaleReason | null;

  @Column({ name: 'stale_since', type: 'bigint', nullable: true, comment: '转为 stale 的时刻（毫秒）' })
  staleSince: string | null;

  @Column({ name: 'expected_ivl', type: 'int', default: 1000, comment: '预期 tick 间隔（毫秒）' })
  expectedIvl: number;

  @Index('idx_tick_state_state')
  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
