import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 行情推送策略配置实体（每品种一行）
 * 四大策略：
 * - S1 极速脉冲：分钟开盘价起算，窗口内波动达阈值且连续 5 秒确认 → 急涨/急跌推送
 * - S2 连击形态：最近 N 根 1 分钟 K 线全阳/全阴且累计涨跌幅达标 → 连阳/连阴推送
 * - S3 假突破：突破 N 日高/低且穿透达标，窗口内跌回 → 假突破推送
 * - S4 点差异常：点差高于均值×倍数并持续 5 秒 → 点差异常推送（需盘口 bid/ask 字段）
 */
@Entity('market_push_configs')
@Index('uk_market_push_configs_code', ['code'], { unique: true })
export class MarketPushConfigEntity {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'varchar', length: 20, comment: '品种代码（products.code）' })
  code: string;

  @Column({
    type: 'tinyint',
    default: 1,
    comment: '行情推送总开关（策略级开关各自独立）',
  })
  isEnabled: number;

  // ── 策略1 极速脉冲 ──
  @Column({ type: 'tinyint', default: 0, comment: 'S1 极速脉冲启用' })
  s1Enabled: number;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 4,
    default: 0.1,
    comment: 'S1 波动阈值（%，相对分钟开盘价）',
  })
  s1Threshold: number;

  @Column({
    type: 'int',
    default: 45,
    comment: 'S1 观察窗口（秒，分钟内已过该秒数后开始判定）',
  })
  s1TimeWindow: number;

  @Column({ type: 'int', default: 15, comment: 'S1 冷却（分钟）' })
  s1CooldownMin: number;

  // ── 策略2 连击形态 ──
  @Column({ type: 'tinyint', default: 0, comment: 'S2 连击形态启用' })
  s2Enabled: number;

  @Column({ type: 'int', default: 3, comment: 'S2 连击根数（1 分钟 K 线）' })
  s2Count: number;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 4,
    default: 0.2,
    comment: 'S2 累计涨跌幅阈值（%）',
  })
  s2Threshold: number;

  @Column({ type: 'int', default: 30, comment: 'S2 冷却（分钟）' })
  s2CooldownMin: number;

  // ── 策略3 假突破 ──
  @Column({ type: 'tinyint', default: 0, comment: 'S3 假突破启用' })
  s3Enabled: number;

  @Column({ type: 'int', default: 5, comment: 'S3 N 日高/低（日线根数）' })
  s3Days: number;

  @Column({
    type: 'int',
    default: 10,
    comment: 'S3 回落观察窗口（秒，超时未回落视为真突破）',
  })
  s3TimeWindow: number;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 4,
    default: 0.1,
    comment: 'S3 穿透幅度（%，突破高/低点后需达到的最小穿越幅度）',
  })
  s3Penetration: number;

  @Column({ type: 'int', default: 120, comment: 'S3 冷却（分钟）' })
  s3CooldownMin: number;

  // ── 策略4 点差异常 ──
  @Column({ type: 'tinyint', default: 0, comment: 'S4 点差异常启用（需行情快照含盘口 bid/ask）' })
  s4Enabled: number;

  @Column({
    type: 'int',
    default: 10,
    comment: 'S4 点差均值窗口（分钟，滚动样本）',
  })
  s4WindowMin: number;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 3,
    comment: 'S4 异常倍数（当前点差 > 均值×倍数）',
  })
  s4Multiplier: number;

  @Column({ type: 'int', default: 30, comment: 'S4 冷却（分钟）' })
  s4CooldownMin: number;

  @CreateDateColumn({ type: 'timestamp', comment: '创建时间' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', comment: '更新时间' })
  updatedAt: Date;
}
