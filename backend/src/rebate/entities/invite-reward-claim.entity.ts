import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 邀请好友档位奖励领取记录
 * 好友达成档位（入金 + 有效交易条件）后邀请人手动领取，一次领取落一条
 */
@Entity('invite_reward_claims')
@Index('uk_invite_reward_claims', ['userId', 'level'], { unique: true })
export class InviteRewardClaimEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '邀请人用户ID（领取人）' })
  userId: number;

  @Column({ name: 'friend_id', type: 'int', comment: '达成该档位的好友用户ID' })
  friendId: number;

  @Column({ type: 'tinyint', comment: '奖励档位：1/2/3' })
  level: number;

  @Column({
    name: 'amount',
    type: 'decimal',
    precision: 18,
    scale: 2,
    comment: '领取的奖励金额（USD）',
  })
  amount: number;

  @CreateDateColumn({ name: 'create_time', comment: '领取时间' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time', comment: '更新时间' })
  updateTime: Date;
}
