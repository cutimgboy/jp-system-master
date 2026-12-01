import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 行情状态变更日志（只记录状态跃迁，不记录每条 tick）
 * 用于复盘「这一笔为什么没有结算」以及审计打标时刻。
 */
@Entity('tick_state_log')
export class TickStateLogEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 32, comment: '行情代码' })
  symbol: string;

  @Column({ name: 'from_state', type: 'varchar', length: 16, comment: '变更前状态' })
  fromState: string;

  @Column({ name: 'to_state', type: 'varchar', length: 16, comment: '变更后状态' })
  toState: string;

  @Column({ type: 'varchar', length: 32, nullable: true, comment: '变更原因' })
  reason: string | null;

  @Column({ type: 'bigint', default: 0, comment: '行情源时间戳（毫秒）' })
  ts: string;

  @Column({ name: 'recv_ts', type: 'bigint', default: 0, comment: '本机接收时间戳（毫秒）' })
  recvTs: string;

  @Column({ type: 'int', default: 0, comment: '采集任期' })
  epoch: number;

  @Index('idx_tick_state_log_symbol_time')
  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;
}
