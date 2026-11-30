import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { UserEntity } from '../../user/entities/user.entity';

/**
 * 出金申请记录实体
 * 状态流转：0-待审核 → 1-已打款（审核通过）/ 2-已驳回（金额解冻退回余额）
 */
@Entity('withdrawal_records')
@Index(['userId', 'createTime'])
@Index(['status', 'createTime'])
export class WithdrawalRecordEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    name: 'order_no',
    type: 'varchar',
    length: 32,
    nullable: true,
    unique: true,
    comment: '出金单号：WD+yyyymmdd+8位随机（存量旧数据可为 NULL）',
  })
  orderNo: string | null;

  @Column({ type: 'int', comment: '用户ID' })
  userId: number;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'userId' })
  user: UserEntity;

  @Column({
    type: 'enum',
    enum: ['demo', 'real'],
    default: 'real',
    comment: '账户类型：demo-模拟账户，real-真实账户',
  })
  accountType: 'demo' | 'real';

  @Column({ type: 'decimal', precision: 18, scale: 2, comment: '出金金额' })
  amount: number;

  @Column({ type: 'int', nullable: true, comment: '锁定的出金渠道ID（payment_channels.id，下单时快照）' })
  channelId: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, comment: '手续费（下单按渠道费率/固定费锁定，0=免手续费合法配置）' })
  fee: number;

  @Column({ type: 'decimal', precision: 6, scale: 3, nullable: true, comment: '费率快照（%，审计追溯）' })
  feeRateSnapshot: number | null;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, comment: '固定手续费快照（USD/笔，审计追溯）' })
  feeFixedUsdSnapshot: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, comment: '实际打款净额=amount-fee（审核通过按净额出账）' })
  actualAmount: number;

  @Column({ type: 'tinyint', default: 0, comment: '状态：0-待审核，1-已打款，2-已驳回，3-一审通过待二审（二审通过才打款/驳回解冻）' })
  status: number;

  @Column({ type: 'tinyint', default: 0, comment: '是否需二级审批：1=超阈值大额出金，一审通过后进入二审，二审通过才出账' })
  requireSecondary: number;

  @Column({ type: 'varchar', length: 100, comment: '用户退回卡银行名称' })
  userBankName: string;

  @Column({ type: 'varchar', length: 100, comment: '用户退回卡账户名称' })
  userAccountName: string;

  @Column({ type: 'varchar', length: 50, comment: '用户退回卡卡号' })
  userAccountNumber: string;

  @Column({ type: 'int', nullable: true, comment: '审核人ID' })
  reviewerId: number | null;

  @Column({ type: 'timestamp', nullable: true, comment: '审核时间' })
  reviewTime: Date | null;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: '驳回原因' })
  rejectReason: string | null;

  @CreateDateColumn({ type: 'timestamp', comment: '创建时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', comment: '更新时间' })
  updateTime: Date;
}
