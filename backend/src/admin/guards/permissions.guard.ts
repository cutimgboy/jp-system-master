import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../../user/services/auth.service';
import { hasAdminPermission, isSelfAccountPath, resolveModuleKey, stripApiPrefix } from '../permission.constant';

/**
 * 后台细粒度权限守卫（APP_GUARD 全局注册）：
 * NestJS 全局守卫先于控制器级 JwtAuthGuard 执行，因此对 /admin 路径自行校验 JWT
 * （复用 AuthService.validateToken，staff 账号停用/角色被删时兜底 401）。
 * - @Public 与非 /admin 路径直接放行，不影响前端 APP 既有鉴权行为；
 * - 旧 users 表管理员（permissions 含 '*'）与 super_admin 全放行；
 * - staff 账号按「路径模块 + HTTP 方法」校验：GET 需 :read（有 :write 视为含 read），写操作需 :write；
 * - /upload 等非 /admin 路径不受影响；/admin/service/** 归 service 模块。
 * 路径→模块映射见 permission.constant.ts 的 resolveModuleKey（RolesGuard 共用）。
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>('isPublic', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const path = this.getRequestPath(request);
    if (!(path === '/admin' || path.startsWith('/admin/'))) {
      return true; // 仅对 /admin/** 生效
    }

    // 全局守卫先于控制器 JwtAuthGuard 执行时 request.user 尚未写入：自行解析校验
    let user = request.user;
    if (!user) {
      const authorization = request.headers?.authorization;
      if (!authorization) {
        throw new UnauthorizedException('未登录或登录已过期');
      }
      user = await this.authService.resolveUserFromAuthorization(authorization);
    }

    // 旧 users 表管理员（permissions 含 '*'）与 super_admin 全放行
    if (Array.isArray(user?.permissions) && user.permissions.includes('*')) {
      return true;
    }
    if (!user?.staffId) {
      if (user?.role === 'admin') {
        return true;
      }
      throw new ForbiddenException('没有权限访问该资源');
    }

    // 自助账户路径（获取自己信息/自助修改密码）：仅需登录态（服务端校验原密码），不要求 system 模块权限
    if (isSelfAccountPath(path, String(request.method ?? 'GET'))) {
      return true;
    }

    const moduleKey = resolveModuleKey(path);
    const method = String(request.method ?? 'GET').toUpperCase();
    const needWrite = !['GET', 'HEAD', 'OPTIONS'].includes(method);
    if (hasAdminPermission(user.permissions, moduleKey, needWrite)) {
      return true;
    }
    throw new ForbiddenException('没有权限访问该资源');
  }

  /** 取请求路径并剥掉 /api 前缀（部分控制器路由自带 api/ 前缀） */
  private getRequestPath(request: Record<string, any>): string {
    return stripApiPrefix(request.originalUrl || request.url || '');
  }
}
