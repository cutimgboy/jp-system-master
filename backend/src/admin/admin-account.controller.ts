import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { AdminAccountService } from './admin-account.service';
import { RedisService } from '../redis/redis.service';

/**
 * 后台账户/角色管理控制器（RBAC 账户体系）
 * 细粒度权限由全局 PermissionsGuard 按路径映射校验（/admin/accounts|roles → system 模块）：
 * GET 需 system:read，POST/PUT/DELETE 需 system:write
 */
@ApiTags('后台-账户与角色管理')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminAccountController {
  constructor(
    private readonly adminAccountService: AdminAccountService,
    private readonly redis: RedisService,
  ) {}

  /** 员工会话缓存版本号 bump：账号/角色变更后所有员工旧会话缓存失效，权限变更即时生效 */
  private async bumpStaffSessionVersion(): Promise<void> {
    await this.redis.incr('sess:staff:ver');
  }

  /** 当前登录员工信息 */
  @Get('accounts/me')
  @ApiOperation({ summary: '获取当前登录员工信息' })
  async getMe(@CurrentUser() user) {
    return {
      data: await this.adminAccountService.getMe(user),
      code: 0,
      msg: '请求成功',
    };
  }

  /** 当前登录员工自助修改密码（校验原密码） */
  @Post('accounts/me/change-password')
  @ApiOperation({ summary: '当前登录员工自助修改登录密码（需校验原密码）' })
  async changeMyPassword(
    @CurrentUser() user,
    @Body() body: { oldPassword?: string; newPassword?: string },
  ) {
    return {
      data: await this.adminAccountService.changeMyPassword(user, {
        oldPassword: body?.oldPassword,
        newPassword: body?.newPassword,
      }),
      code: 0,
      msg: '登录密码已更新',
    };
  }

  /** 账户列表（不含密码，附角色名） */
  @Get('accounts')
  @ApiOperation({ summary: '后台账户列表' })
  async listAccounts() {
    return {
      data: await this.adminAccountService.listAccounts(),
      code: 0,
      msg: '请求成功',
    };
  }

  /** 创建后台账户 */
  @Post('accounts')
  @ApiOperation({ summary: '创建后台账户' })
  async createAccount(
    @Body()
    body: {
      username?: string;
      name?: string;
      password?: string;
      roleKey?: string;
      remark?: string;
    },
  ) {
    return {
      data: await this.adminAccountService.createAccount({
        username: body.username ?? '',
        name: body.name ?? '',
        password: body.password ?? '',
        roleKey: body.roleKey ?? '',
        remark: body.remark,
      }),
      code: 0,
      msg: '创建成功',
    };
  }

  /** 更新后台账户（改密码可选） */
  @Put('accounts/:id')
  @ApiOperation({ summary: '更新后台账户' })
  async updateAccount(
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      roleKey?: string;
      status?: number;
      remark?: string;
      password?: string;
    },
  ) {
    const result = {
      data: await this.adminAccountService.updateAccount(parseInt(id, 10), body),
      code: 0,
      msg: '更新成功',
    };
    // 状态/角色/密码变更后失效员工会话缓存（停用账号 30s 缓存窗口内也不放行）
    await this.bumpStaffSessionVersion();
    return result;
  }

  /** 删除后台账户（内置 admin 与自己不可删） */
  @Delete('accounts/:id')
  @ApiOperation({ summary: '删除后台账户' })
  async deleteAccount(@Param('id') id: string, @CurrentUser() user) {
    const staffId = Number(user?.staffId);
    const result = {
      data: await this.adminAccountService.deleteAccount(
        parseInt(id, 10),
        Number.isFinite(staffId) ? staffId : undefined,
      ),
      code: 0,
      msg: '删除成功',
    };
    await this.bumpStaffSessionVersion();
    return result;
  }

  /** 角色列表（含 accountCount） */
  @Get('roles')
  @ApiOperation({ summary: '后台角色列表' })
  async listRoles() {
    return {
      data: await this.adminAccountService.listRoles(),
      code: 0,
      msg: '请求成功',
    };
  }

  /** 创建角色 */
  @Post('roles')
  @ApiOperation({ summary: '创建后台角色' })
  async createRole(
    @Body()
    body: {
      key?: string;
      name?: string;
      description?: string;
      permissions?: string[];
    },
  ) {
    return {
      data: await this.adminAccountService.createRole({
        key: body.key ?? '',
        name: body.name ?? '',
        description: body.description,
        permissions: body.permissions ?? [],
      }),
      code: 0,
      msg: '创建成功',
    };
  }

  /** 更新角色（按角色键） */
  @Put('roles/:key')
  @ApiOperation({ summary: '更新后台角色' })
  async updateRole(
    @Param('key') key: string,
    @Body() body: { name?: string; description?: string; permissions?: string[] },
  ) {
    const result = {
      data: await this.adminAccountService.updateRole(key, body),
      code: 0,
      msg: '更新成功',
    };
    // 权限变更后 bump 员工会话版本：所有持该角色的员工旧缓存失效，变更即时生效
    await this.bumpStaffSessionVersion();
    return result;
  }

  /** 删除角色（内置角色或仍有账号绑定则 400） */
  @Delete('roles/:key')
  @ApiOperation({ summary: '删除后台角色' })
  async deleteRole(@Param('key') key: string) {
    const result = {
      data: await this.adminAccountService.deleteRole(key),
      code: 0,
      msg: '删除成功',
    };
    await this.bumpStaffSessionVersion();
    return result;
  }
}
