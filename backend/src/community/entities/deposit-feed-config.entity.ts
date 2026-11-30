import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

/**
 * 用户入金动态配置实体（后台管理端「前端数据配置-用户入金数据配置」）
 * 一行 = 前端 APP 资产页的一条轮播文案「{时间} {匿名用户} 已入金 $X，已解锁 $Y 奖励」：
 * - showTime / maskedName / nationality：文案开头时间与匿名用户信息（不关联真实用户）
 * - currency / amount / rewardAmount：金额币种与入金、解锁奖励额度（按配置币种计价）
 * - displayOrder：展示顺序（前端按此顺序循环轮播）
 * - enabled：上下线状态（1=展示中，轮播仅读取启用中的记录）
 */
@Entity('deposit_feed_config')
export class DepositFeedConfigEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 8, default: '', name: 'show_time', comment: '展示时间（HH:mm，轮播文案开头时间）' })
  showTime: string;

  @Column({ type: 'varchar', length: 32, default: '', name: 'masked_name', comment: '匿名展示名，如 138****22、张**' })
  maskedName: string;

  @Column({ type: 'varchar', length: 32, default: '', comment: '国籍（ISO 3166-1 alpha-2 代码，如 VN/TH/CN；语言中立，前端按代码映射国旗，历史中文值已回填为代码）' })
  nationality: string;

  @Column({ type: 'varchar', length: 8, default: 'USD', comment: '金额币种代码：USD/VND/THB/IDR/PHP/INR' })
  currency: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, comment: '入金金额（按配置币种计价）' })
  amount: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, name: 'reward_amount', comment: '已解锁奖励金额（同币种）' })
  rewardAmount: number;

  @Column({ type: 'int', default: 0, name: 'display_order', comment: '展示顺序（前端按此顺序循环轮播，小者靠前）' })
  displayOrder: number;

  @Column({ type: 'tinyint', width: 1, default: 1, comment: '上下线状态：1=展示中（轮播读取）0=已下线' })
  enabled: number;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '更新时间' })
  updatedAt: Date;
}
