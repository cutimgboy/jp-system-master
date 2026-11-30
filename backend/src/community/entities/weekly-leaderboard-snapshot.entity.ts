import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * 榜单条目快照结构（与后台管理端「本周交易榜单配置」导入结构、前端 App 展示字段一致）：
 * rank / userId / nickname / nationality / trades / winRate / profitUsd / amountUsd / maskName
 */
export interface WeeklyLeaderboardEntrySnapshot {
  rank: number;
  userId: number;
  /** 展示昵称（支持匿名格式，如 N***A） */
  nickname: string;
  nationality: string;
  /** 本周已平仓笔数（周一至今累计） */
  trades: number;
  /** 胜率（%，平局计入分母） */
  winRate: number;
  /** 本周盈利（USD） */
  profitUsd: number;
  /** 本周交易额（USD） */
  amountUsd: number;
  /** 前端是否匿名展示昵称 */
  maskName?: boolean;
}

/**
 * 本周交易榜单-日终快照实体
 * 一行 = 某周（week）某榜单（board）某一天（dataDate）的全量榜单快照，
 * 与 admin/src/mock/leaderboards.ts 的「周 × 三榜单 × 日终快照」业务口径对齐。
 */
@Entity('weekly_leaderboard_snapshots')
@Index('idx_weekly_leaderboard_week', ['week'])
@Index('uk_weekly_leaderboard_week_board_date', ['week', 'board', 'dataDate'], { unique: true })
export class WeeklyLeaderboardSnapshotEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 20, name: 'week', comment: '周标签，如 2026-W45' })
  week: string;

  @Column({ type: 'varchar', length: 20, name: 'board', comment: '榜单类型：winrate|profit|amount' })
  board: string;

  @Column({ type: 'varchar', length: 10, name: 'data_date', comment: '快照日期（YYYY-MM-DD，应为该周内日期）' })
  dataDate: string;

  @Column({ type: 'json', name: 'entries', comment: '榜单条目快照数组（周一至当日累计口径）' })
  entries: WeeklyLeaderboardEntrySnapshot[];

  @Column({ type: 'int', default: 0, name: 'participants', comment: '本周参与人数（同一周内各快照行冗余存储，取最大值）' })
  participants: number;

  @Column({ type: 'varchar', length: 64, default: 'admin', name: 'updater', comment: '最后更新人' })
  updater: string;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '更新时间' })
  updatedAt: Date;
}
