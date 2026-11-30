import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

/**
 * 后台员工账户实体（RBAC 独立账户体系，与前端 users 表分离）
 * password 存 bcrypt 哈希；roleKey 关联 admin_roles.key
 */
@Entity('admin_accounts')
export class AdminAccountEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 50, unique: true, comment: '登录用户名' })
  username: string;

  @Column({ type: 'varchar', length: 255, comment: '密码（bcrypt 哈希）' })
  password: string;

  @Column({ type: 'varchar', length: 64, comment: '姓名' })
  name: string;

  @Column({ type: 'varchar', length: 32, name: 'role_key', comment: '角色键（admin_roles.key）' })
  roleKey: string;

  @Column({ type: 'tinyint', default: 1, comment: '状态：1-启用，0-停用' })
  status: number;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '备注' })
  remark: string | null;

  @Column({ type: 'datetime', nullable: true, name: 'last_login_time', comment: '最近登录时间' })
  lastLoginTime: Date | null;

  @CreateDateColumn({ type: 'timestamp', name: 'create_time', comment: '创建时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'update_time', comment: '更新时间' })
  updateTime: Date;
}
