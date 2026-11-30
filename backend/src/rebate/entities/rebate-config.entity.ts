import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 客损返佣比例配置
 * userId 为 NULL 的一行 = 全局默认比例；其余为邀请人单独配置（优先于全局）
 */
@Entity('rebate_configs')
@Index('uk_rebate_configs_user', ['userId'], { unique: true })
export class RebateConfigEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', nullable: true, comment: '邀请人用户ID，NULL=全局默认比例' })
  userId: number | null;

  @Column({ name: 'rate', type: 'decimal', precision: 5, scale: 2, comment: '客损返佣比例（%）' })
  rate: number;

  @CreateDateColumn({ name: 'create_time', comment: '创建时间' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time', comment: '更新时间' })
  updateTime: Date;
}
