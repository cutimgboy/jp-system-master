import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 出入金渠道配置实体
 * 管理侧配置 Visa 信用卡入金（收单扣款）与出金（OCT 原卡退回）渠道
 */
@Entity('payment_channels')
@Index(['type', 'enabled'])
export class PaymentChannelEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 20, comment: '渠道类型：deposit-入金，withdraw-出金' })
  type: 'deposit' | 'withdraw';

  @Column({ type: 'varchar', length: 100, comment: '渠道名称' })
  name: string;

  @Column({ type: 'varchar', length: 10, default: 'VN', comment: '国家/地区代码' })
  region: string;

  @Column({ type: 'varchar', length: 100, comment: '收单机构' })
  provider: string;

  @Column({ type: 'varchar', length: 100, comment: '商户号（同类型 + 同国家/地区内唯一，同一商户号可签约覆盖多个地区）' })
  merchantId: string;

  @Column({ type: 'varchar', length: 20, default: 'VISA', comment: '卡组织（当前仅 VISA）' })
  cardBrand: string;

  @Column({ type: 'decimal', precision: 6, scale: 3, default: 0, comment: '手续费率（%）' })
  feeRate: number;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    comment: '固定手续费（USD/笔，出金 OCT 用）',
  })
  feeFixedUsd: number | null;

  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0, comment: '单笔限额（USD）' })
  perTxLimit: number;

  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0, comment: '日累计限额（USD）' })
  dailyLimit: number;

  @Column({ type: 'simple-json', comment: '支持币种（入金）' })
  currencies: string[];

  @Column({ type: 'tinyint', width: 1, default: 1, comment: '3DS 验证（入金）' })
  threeDs: boolean;

  @Column({ type: 'tinyint', width: 1, default: 0, comment: '原卡退回校验（出金，强制开启）' })
  originalCardOnly: boolean;

  @Column({ type: 'tinyint', width: 1, default: 1, comment: '是否启用' })
  enabled: boolean;

  @Column({ type: 'int', default: 0, comment: '排序（越小越靠前）' })
  sort: number;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '系统收款银行名称' })
  systemBankName: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '系统收款账户名称' })
  systemAccountName: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true, comment: '系统收款账户号码' })
  systemAccountNumber: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true, comment: '最后操作人' })
  updater: string | null;

  @CreateDateColumn({ type: 'timestamp', comment: '创建时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', comment: '更新时间' })
  updateTime: Date;
}
