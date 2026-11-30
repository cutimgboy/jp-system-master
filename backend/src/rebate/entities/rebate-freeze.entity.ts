import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

/**
 * 邀请人返佣风控冻结记录
 * 存在记录即冻结：冻结期间「交易返佣审核」中该邀请人的单据禁止审核通过与发放
 */
@Entity('rebate_freezes')
@Index('uk_rebate_freezes_inviter', ['inviterId'], { unique: true })
export class RebateFreezeEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'inviter_id', type: 'int', comment: '被冻结的邀请人用户ID' })
  inviterId: number;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: '冻结原因' })
  reason: string | null;

  @Column({ name: 'frozen_by', type: 'int', nullable: true, comment: '操作人ID' })
  frozenBy: number | null;

  @CreateDateColumn({ name: 'frozen_at', comment: '冻结时间' })
  frozenAt: Date;
}
