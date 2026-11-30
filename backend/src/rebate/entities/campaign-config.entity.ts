import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 活动规则配置（键值对）
 * 当前用于「邀请好友奖励」档位奖励金额：campaignKey='invite_levels'，configKey='L1'/'L2'/'L3'，value=奖励金额 USD
 */
@Entity('campaign_configs')
@Index('uk_campaign_configs', ['campaignKey', 'configKey'], { unique: true })
export class CampaignConfigEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'campaign_key', type: 'varchar', length: 50, comment: '活动标识' })
  campaignKey: string;

  @Column({ name: 'config_key', type: 'varchar', length: 50, comment: '配置项标识' })
  configKey: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, comment: '配置值（奖励金额 USD）' })
  value: number;

  @UpdateDateColumn({ name: 'update_time', comment: '更新时间' })
  updateTime: Date;
}
