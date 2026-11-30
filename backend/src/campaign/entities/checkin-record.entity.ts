import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

/**
 * 打卡记录（本月交易打卡挑战）
 * 每用户每自然月每天最多一行；补签行 isMakeup=1 且记录 makeupDate（每天限补签 1 次）
 */
@Entity('checkin_records')
@Index('uk_checkin_records', ['userId', 'month', 'day'], { unique: true })
@Index('idx_checkin_records_user_month', ['userId', 'month'])
export class CheckinRecordEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '用户ID' })
  userId: number;

  /** 挑战月份 'YYYY-MM' */
  @Column({ type: 'varchar', length: 7, comment: '挑战月份 YYYY-MM' })
  month: string;

  /** 打卡"日"（1-31，含补签） */
  @Column({ type: 'int', comment: '打卡日 1-31' })
  day: number;

  /** 是否补签：0 当日打卡 / 1 补签（补签本身无奖励，仅计入累计次数） */
  @Column({ name: 'is_makeup', type: 'tinyint', default: 0, comment: '是否补签 0/1' })
  isMakeup: number;

  /** 补签操作日期 'YYYY-MM-DD'（每天限 1 次补签的判定依据；当日打卡为 null） */
  @Column({ name: 'makeup_date', type: 'varchar', length: 10, nullable: true, comment: '补签操作日期 YYYY-MM-DD' })
  makeupDate: string | null;

  @CreateDateColumn({ name: 'create_time', comment: '打卡时间' })
  createTime: Date;
}

/**
 * 打卡奖励领取记录（档位达标后用户手动领取，领取即发放赠金）
 */
@Entity('checkin_claims')
@Index('uk_checkin_claims', ['userId', 'month', 'tierId'], { unique: true })
@Index('idx_checkin_claims_user', ['userId'])
export class CheckinClaimEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '用户ID' })
  userId: number;

  /** 挑战月份 'YYYY-MM' */
  @Column({ type: 'varchar', length: 7, comment: '挑战月份 YYYY-MM' })
  month: string;

  /** 奖励档位 checkin-7 / checkin-14 / checkin-25 / checkin-full */
  @Column({ name: 'tier_id', type: 'varchar', length: 50, comment: '奖励档位ID' })
  tierId: string;

  /** 实发奖励金额（USD，领取时锁定档位配置） */
  @Column({ type: 'decimal', precision: 18, scale: 2, comment: '实发奖励 USD' })
  reward: number;

  @CreateDateColumn({ name: 'claimed_time', comment: '领取时间' })
  claimedTime: Date;
}
