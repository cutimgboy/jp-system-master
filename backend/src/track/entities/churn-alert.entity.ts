import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 流失预警名单表（churn_alert_ds）：由每日流失扫描定时任务产出，按日快照。
 * - signal 分层信号：no_login_3d / no_login_7d / no_login_14d / no_trade_after_deposit / withdraw_and_gone；
 * - 同一用户同一信号同一天仅一行（唯一键 user_id+signal+signal_date）；
 * - 每次扫描整体替换当日快照（delete + insert，幂等）。
 */
export const CHURN_SIGNALS = [
  'no_login_3d',
  'no_login_7d',
  'no_login_14d',
  'no_trade_after_deposit',
  'withdraw_and_gone',
] as const;

export type ChurnSignal = (typeof CHURN_SIGNALS)[number];

/** 信号 → 运营动作中文说明（admin 展示口径） */
export const CHURN_SIGNAL_LABELS: Record<ChurnSignal, string> = {
  no_login_3d: '注册/开户后 3 日未活跃',
  no_login_7d: '模拟交易后 7 日未活跃',
  no_login_14d: '入金/真实交易后 14 日未活跃',
  no_trade_after_deposit: '入金后 72h 未真实下单',
  withdraw_and_gone: '出金后 7 日未回访',
};

@Entity('churn_alert_ds')
@Index('uk_churn_user_signal_date', ['userId', 'signal', 'signalDate'], { unique: true })
@Index('idx_churn_signal_date', ['signal', 'signalDate'])
export class ChurnAlertEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '用户ID' })
  userId: number;

  @Column({ name: 'signal', type: 'varchar', length: 32, comment: '流失信号：no_login_3d/no_login_7d/no_login_14d/no_trade_after_deposit/withdraw_and_gone' })
  signal: ChurnSignal;

  @Column({ name: 'stage', type: 'varchar', length: 16, comment: '检出时生命周期阶段' })
  stage: string;

  @Column({ name: 'last_action', type: 'varchar', length: 64, nullable: true, comment: '最后一次上报的事件名' })
  lastAction: string | null;

  @Column({ name: 'last_action_at', type: 'datetime', nullable: true, comment: '最后一次活跃时间' })
  lastActionAt: Date | null;

  @Column({ name: 'language', type: 'varchar', length: 16, default: '', comment: '用户语言' })
  language: string;

  @Column({ name: 'signal_date', type: 'date', comment: '快照日期（每日重算）' })
  signalDate: string;

  @Column({ name: 'created_at', type: 'datetime', comment: '写入时间' })
  createdAt: Date;
}
