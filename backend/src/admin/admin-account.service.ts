import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { AdminAccountEntity } from './entities/admin-account.entity';
import { AdminRoleEntity } from './entities/admin-role.entity';
import { RedisService } from '../redis/redis.service';

const BUILTIN_ADMIN_USERNAME = 'admin';

/** 账户脱敏形状（永不携带密码哈希） */
export interface SafeAdminAccount {
  id: number;
  username: string;
  name: string;
  roleKey: string;
  roleName: string | null;
  status: number;
  remark: string | null;
  lastLoginTime: Date | null;
  createTime: Date;
  updateTime: Date;
}

/**
 * 后台账户/角色管理服务（RBAC 账户体系）
 * 端点自身的访问控制由全局 PermissionsGuard 映射 system:read / system:write 校验
 */
@Injectable()
export class AdminAccountService {
  constructor(
    @InjectRepository(AdminAccountEntity)
    private readonly accountRepository: Repository<AdminAccountEntity>,
    @InjectRepository(AdminRoleEntity)
    private readonly roleRepository: Repository<AdminRoleEntity>,
    private readonly redis: RedisService,
  ) {}

  /** 当前登录员工信息（staff 附角色名；旧 users 表管理员返回其权限标记） */
  async getMe(user: Record<string, any>) {
    if (!user?.staffId) {
      return {
        staffId: null,
        username: user?.username ?? null,
        name: user?.username ?? null,
        roleKey: null,
        roleName: null,
        permissions: Array.isArray(user?.permissions) ? user.permissions : [],
      };
    }
    const role = await this.roleRepository.findOne({ where: { key: user.roleKey } });
    return {
      id: user.id,
      staffId: user.staffId,
      username: user.username,
      name: user.name,
      roleKey: user.roleKey,
      roleName: role?.name ?? null,
      permissions: Array.isArray(user.permissions) ? user.permissions : [],
    };
  }

  /** 账户列表（不含密码，附角色名） */
  async listAccounts(): Promise<SafeAdminAccount[]> {
    const [accounts, roles] = await Promise.all([
      this.accountRepository.find({ order: { id: 'ASC' } }),
      this.roleRepository.find(),
    ]);
    const roleNameMap = new Map(roles.map((role) => [role.key, role.name]));
    return accounts.map((account) => this.toSafeAccount(account, roleNameMap.get(account.roleKey) ?? null));
  }

  /** 创建后台账户（用户名唯一） */
  async createAccount(input: {
    username: string;
    name: string;
    password: string;
    roleKey: string;
    remark?: string;
  }): Promise<SafeAdminAccount> {
    const username = input.username?.trim();
    if (!username) {
      throw new BadRequestException('用户名不能为空');
    }
    if (!input.name?.trim()) {
      throw new BadRequestException('姓名不能为空');
    }
    if (!input.password || input.password.length < 6) {
      throw new BadRequestException('密码长度至少 6 位');
    }
    const exists = await this.accountRepository.findOne({ where: { username } });
    if (exists) {
      throw new BadRequestException('用户名已存在');
    }
    await this.ensureRoleExists(input.roleKey);

    const account = await this.accountRepository.save(
      this.accountRepository.create({
        username,
        name: input.name.trim(),
        password: await bcrypt.hash(input.password, 10),
        roleKey: input.roleKey,
        status: 1,
        remark: input.remark?.trim() || null,
      }),
    );
    // 同名账号被删除后重建时，Redis 里可能残留旧账号的失败计数/锁定态，
    // 会让新账号首次登录直接提示「账号已锁定」，创建成功后显式清理
    await this.clearLoginLock(username);
    return this.toSafeAccount(account);
  }

  /** 更新后台账户（改密码可选） */
  async updateAccount(
    id: number,
    input: { name?: string; roleKey?: string; status?: number; remark?: string; password?: string },
  ): Promise<SafeAdminAccount> {
    const account = await this.accountRepository.findOne({ where: { id } });
    if (!account) {
      throw new NotFoundException('账号不存在');
    }
    if (input.roleKey !== undefined) {
      await this.ensureRoleExists(input.roleKey);
      account.roleKey = input.roleKey;
    }
    if (input.name !== undefined) {
      if (!input.name.trim()) {
        throw new BadRequestException('姓名不能为空');
      }
      account.name = input.name.trim();
    }
    if (input.status !== undefined) {
      account.status = input.status ? 1 : 0;
    }
    if (input.remark !== undefined) {
      account.remark = input.remark?.trim() || null;
    }
    if (input.password) {
      if (input.password.length < 6) {
        throw new BadRequestException('密码长度至少 6 位');
      }
      account.password = await bcrypt.hash(input.password, 10);
    }
    const updated = await this.accountRepository.save(account);
    // 管理员重置密码或重新启用账号后，清除失败计数与 10 分钟锁定，
    // 否则员工即便拿到新密码仍会因旧锁定态继续登录失败
    if (input.password || input.status === 1) {
      await this.clearLoginLock(account.username);
    }
    return this.toSafeAccount(updated);
  }

  /**
   * 当前登录员工自助修改密码（安全校验原密码，不依赖 system:write 模块权限）
   */
  async changeMyPassword(
    user: Record<string, any>,
    input: { oldPassword?: string; newPassword?: string },
  ): Promise<{ id: number }> {
    const staffId = Number(user?.staffId);
    if (!Number.isFinite(staffId) || staffId <= 0) {
      throw new ForbiddenException('当前账户不支持自助修改密码');
    }
    const account = await this.accountRepository.findOne({ where: { id: staffId } });
    if (!account) {
      throw new NotFoundException('账号不存在');
    }
    if (account.status !== 1) {
      throw new ForbiddenException('账号已被禁用，无法修改密码');
    }
    if (!input.oldPassword) {
      throw new BadRequestException('请输入原密码');
    }
    if (!input.newPassword || input.newPassword.length < 6 || input.newPassword.length > 64) {
      throw new BadRequestException('新密码长度须为 6-64 位');
    }
    if (input.newPassword === input.oldPassword) {
      throw new BadRequestException('新密码不能与原密码相同');
    }
    // 安全校验：原密码必须与当前哈希匹配，防止盗用登录态改密
    const oldMatched = await bcrypt.compare(input.oldPassword, account.password);
    if (!oldMatched) {
      throw new BadRequestException('原密码不正确');
    }
    account.password = await bcrypt.hash(input.newPassword, 10);
    await this.accountRepository.save(account);
    return { id: account.id };
  }

  /** 删除后台账户（禁止删除内置 admin 与当前登录账号自己） */
  async deleteAccount(id: number, currentStaffId?: number): Promise<{ id: number }> {
    const account = await this.accountRepository.findOne({ where: { id } });
    if (!account) {
      throw new NotFoundException('账号不存在');
    }
    if (account.username === BUILTIN_ADMIN_USERNAME) {
      throw new BadRequestException('内置管理员账号不可删除');
    }
    if (currentStaffId !== undefined && currentStaffId === account.id) {
      throw new BadRequestException('不能删除当前登录账号');
    }
    await this.accountRepository.remove(account);
    return { id };
  }

  /** 角色列表（含每个角色绑定的账号数） */
  async listRoles() {
    const [roles, counts] = await Promise.all([
      this.roleRepository.find({ order: { key: 'ASC' } }),
      this.accountRepository
        .createQueryBuilder('account')
        .select('account.roleKey', 'roleKey')
        .addSelect('COUNT(*)', 'count')
        .groupBy('account.roleKey')
        .getRawMany<{ roleKey: string; count: string }>(),
    ]);
    const countMap = new Map(counts.map((row) => [row.roleKey, Number(row.count)]));
    return roles.map((role) => ({
      ...role,
      accountCount: countMap.get(role.key) ?? 0,
    }));
  }

  /** 创建自定义角色 */
  async createRole(input: { key: string; name: string; description?: string; permissions: string[] }) {
    const key = input.key?.trim();
    if (!key || key.length > 32) {
      throw new BadRequestException('角色键不能为空且不超过 32 位');
    }
    if (!input.name?.trim()) {
      throw new BadRequestException('角色名称不能为空');
    }
    const exists = await this.roleRepository.findOne({ where: { key } });
    if (exists) {
      throw new BadRequestException('角色键已存在');
    }
    await this.roleRepository.insert(
      this.roleRepository.create({
        key,
        name: input.name.trim(),
        description: input.description?.trim() || null,
        permissions: this.normalizePermissions(input.permissions),
        builtin: 0,
      }),
    );
    return this.roleRepository.findOne({ where: { key } });
  }

  /** 更新角色（内置角色可改名称/描述/权限，不可删除） */
  async updateRole(key: string, input: { name?: string; description?: string; permissions?: string[] }) {
    const role = await this.roleRepository.findOne({ where: { key } });
    if (!role) {
      throw new NotFoundException('角色不存在');
    }
    if (input.name !== undefined) {
      if (!input.name.trim()) {
        throw new BadRequestException('角色名称不能为空');
      }
      role.name = input.name.trim();
    }
    if (input.description !== undefined) {
      role.description = input.description?.trim() || null;
    }
    if (input.permissions !== undefined) {
      role.permissions = this.normalizePermissions(input.permissions);
    }
    await this.roleRepository.save(role);
    return this.roleRepository.findOne({ where: { key } });
  }

  /** 删除角色（内置角色或仍有账号绑定时拒绝） */
  async deleteRole(key: string): Promise<{ key: string }> {
    const role = await this.roleRepository.findOne({ where: { key } });
    if (!role) {
      throw new NotFoundException('角色不存在');
    }
    if (role.builtin === 1) {
      throw new BadRequestException('内置角色不可删除');
    }
    const boundCount = await this.accountRepository.count({ where: { roleKey: key } });
    if (boundCount > 0) {
      throw new BadRequestException('仍有账号绑定该角色，不可删除');
    }
    await this.roleRepository.remove(role);
    return { key };
  }

  private async ensureRoleExists(roleKey: string) {
    if (!roleKey) {
      throw new BadRequestException('角色键不能为空');
    }
    const role = await this.roleRepository.findOne({ where: { key: roleKey } });
    if (!role) {
      throw new BadRequestException('角色不存在');
    }
  }

  /**
   * 清除登录失败计数与锁定态（键与 AuthService.adminLogin 保持一致：login:fail/login:lock + 用户名）
   * Redis 异常不影响账号创建/更新主流程
   */
  private async clearLoginLock(username: string): Promise<void> {
    if (!username) return;
    try {
      await Promise.all([
        this.redis.del(`login:fail:${username}`),
        this.redis.del(`login:lock:${username}`),
      ]);
    } catch {
      // 忽略：锁定态最多 10 分钟后自然过期
    }
  }

  private normalizePermissions(permissions: unknown): string[] {
    if (!Array.isArray(permissions)) {
      throw new BadRequestException('permissions 必须为字符串数组');
    }
    return permissions.map((item) => String(item).trim()).filter(Boolean);
  }

  private toSafeAccount(account: AdminAccountEntity, roleName?: string | null): SafeAdminAccount {
    return {
      id: account.id,
      username: account.username,
      name: account.name,
      roleKey: account.roleKey,
      roleName: roleName ?? null,
      status: account.status,
      remark: account.remark,
      lastLoginTime: account.lastLoginTime,
      createTime: account.createTime,
      updateTime: account.updateTime,
    };
  }
}
