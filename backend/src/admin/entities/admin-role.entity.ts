import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

/**
 * 后台角色实体（RBAC 独立账户体系）
 * 一行 = 一个后台角色：key 为角色键（业务主键），permissions 为权限字符串数组
 */
@Entity('admin_roles')
export class AdminRoleEntity {
  @PrimaryColumn({ type: 'varchar', length: 32, name: 'key', comment: '角色键，如 super_admin/finance/risk/ops/cs/viewer' })
  key: string;

  @Column({ type: 'varchar', length: 64, comment: '角色名称' })
  name: string;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '角色描述' })
  description: string | null;

  @Column({ type: 'json', comment: '权限列表，如 ["users:read","users:write"]；超级管理员为 ["*"]' })
  permissions: string[];

  @Column({ type: 'tinyint', default: 0, comment: '是否内置角色：1-内置（不可删除），0-自定义' })
  builtin: number;

  @CreateDateColumn({ type: 'timestamp', name: 'create_time', comment: '创建时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'update_time', comment: '更新时间' })
  updateTime: Date;
}
