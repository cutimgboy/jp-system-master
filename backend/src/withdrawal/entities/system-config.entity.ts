import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * 系统配置（KV，system_configs）：
 * 目前承载大额出金二级审批阈值 withdrawal_secondary_threshold_usd（0=关闭），
 * 后续平台级开关/阈值类配置统一落此表，避免散落硬编码。
 */
@Entity('system_configs')
export class SystemConfigEntity {
  @PrimaryColumn({ type: 'varchar', length: 64, comment: '配置键' })
  configKey: string;

  @Column({ type: 'varchar', length: 255, default: '', comment: '配置值' })
  configValue: string;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '配置说明' })
  remark: string | null;

  @UpdateDateColumn({ type: 'timestamp', comment: '更新时间' })
  updateTime: Date;
}

/** 大额出金二级审批阈值配置键（USD，0=关闭二级审批） */
export const WITHDRAWAL_SECONDARY_THRESHOLD_KEY = 'withdrawal_secondary_threshold_usd';
