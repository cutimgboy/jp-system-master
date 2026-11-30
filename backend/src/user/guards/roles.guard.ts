import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { hasAdminPermission, isSelfAccountPath, resolveModuleKey, stripApiPrefix } from '../../admin/permission.constant';

/**
 * @Roles 装饰器守卫。
 *
 * staff 账号的 JWT payload 中 role 恒为 'admin'（见 AuthService.buildStaffUser），
 * 不能作为鉴权依据——否则任何 roleKey（viewer/cs/finance…）都能通过 @Roles('admin')。
 * 因此对 staff 一律按「路径模块 + HTTP 方法」校验 RBAC 权限（与 PermissionsGuard
 * 共用 resolveModuleKey/hasAdminPermission）；非 /admin 前缀的管理端点按首段映射。
 * 仅旧 users 表 C 端管理员（role='admin'）继续按角色名放行。
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('没有权限访问该资源');
    }

    // 非 staff（旧 users 表账号）：维持原「角色名匹配」语义
    if (!user.staffId) {
      if (requiredRoles.includes(user.role)) {
        return true;
      }
      throw new ForbiddenException('没有权限访问该资源');
    }

    // staff：按 RBAC 模块权限校验（GET/HEAD/OPTIONS 需 :read，写操作需 :write）
    const path = stripApiPrefix(request.originalUrl || request.url || '');
    const method = String(request.method ?? 'GET').toUpperCase();
    // 自助账户路径（/me、自助改密）仅需登录态
    if (isSelfAccountPath(path, method)) {
      return true;
    }
    const moduleKey = resolveModuleKey(path);
    const needWrite = !['GET', 'HEAD', 'OPTIONS'].includes(method);

    if (hasAdminPermission(user.permissions, moduleKey, needWrite)) {
      return true;
    }
    throw new ForbiddenException('没有权限访问该资源');
  }
}
