import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  CreateDateColumn,
} from 'typeorm';

/**
 * 用户登录日志
 * 记录 APP / 后台的每次登录尝试（成功与失败），用于安全页展示与审计。
 */
@Entity('user_login_logs')
@Index(['userId', 'createTime'])
export class UserLoginLogEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '登录用户 ID' })
  userId: number;

  @Column({ type: 'varchar', length: 64, comment: '登录渠道（密码/短信/用户名密码等）' })
  channel: string;

  @Column({ type: 'varchar', length: 64, comment: '登录 IP' })
  ip: string;

  @Column({ name: 'user_agent', type: 'varchar', length: 255, comment: 'User-Agent' })
  userAgent: string;

  @Column({ name: 'device_id', type: 'varchar', length: 128, default: '-', comment: '客户端设备ID（APP/H5 本地持久化 UUID）' })
  deviceId: string;

  @Column({ type: 'tinyint', comment: '结果 1=成功 0=失败' })
  result: number;

  @Column({ type: 'varchar', length: 128, comment: '备注（失败原因等）' })
  remark: string;

  @CreateDateColumn({ name: 'create_time', comment: '登录时间' })
  createTime: Date;
}
