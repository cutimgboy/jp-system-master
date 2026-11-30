import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  CreateDateColumn,
} from 'typeorm';

/**
 * 用户操作日志（管理后台敏感操作审计）
 * 记录管理员针对用户的账户状态变更、实名/地址审核、资金调账等操作，
 * 不可删除、不可修改，用于合规审计与责任追溯。
 */
@Entity('user_operation_logs')
@Index(['userId', 'createTime'])
export class UserOperationLogEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '被操作的用户 ID' })
  userId: number;

  @Column({ name: 'operator_id', type: 'int', nullable: true, comment: '操作管理员 ID（系统操作为空）' })
  operatorId: number | null;

  @Column({ name: 'operator_name', type: 'varchar', length: 64, comment: '操作人名称快照' })
  operatorName: string;

  @Column({ type: 'varchar', length: 64, comment: '动作（账户状态变更/实名审核/资金调账等）' })
  action: string;

  @Column({ type: 'varchar', length: 255, comment: '操作详情（含原因/金额等）' })
  detail: string;

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '关联业务单号（入金 DP…/出金 WD…，按单号审计追溯）' })
  orderNo: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '操作人来源 IP（x-forwarded-for 首段，兜底 socket 地址）' })
  ip: string | null;

  @CreateDateColumn({ name: 'create_time', comment: '操作时间' })
  createTime: Date;
}
