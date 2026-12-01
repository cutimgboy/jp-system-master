import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { UserService } from './user.service';
import { SmsService } from './sms.service';
import { EmailService } from './email.service';
import { AccountOpenService } from './account-open.service';
import { CountryConfigService } from '../../country-config/services/country-config.service';
import { TrackService } from '../../track/track.service';
import { UserEntity } from '../entities/user.entity';
import { AdminAccountEntity } from '../../admin/entities/admin-account.entity';
import { AdminRoleEntity } from '../../admin/entities/admin-role.entity';
import { RedisService } from '../../redis/redis.service';
import * as bcrypt from 'bcrypt';

/** 后台员工（staff）用户形状：JWT payload 与 validateToken 返回共用 */
export interface StaffAdminUser {
  id: string;
  staffId: number;
  username: string;
  name: string;
  role: string;
  roleKey: string;
  permissions: string[];
}

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UserService,
    private readonly smsService: SmsService,
    private readonly emailService: EmailService,
    private readonly jwtService: JwtService,
    private readonly accountOpenService: AccountOpenService,
    private readonly countryConfigService: CountryConfigService,
    private readonly trackService: TrackService,
    @InjectRepository(AdminAccountEntity)
    private readonly adminAccountRepository: Repository<AdminAccountEntity>,
    @InjectRepository(AdminRoleEntity)
    private readonly adminRoleRepository: Repository<AdminRoleEntity>,
    private readonly redis: RedisService,
  ) {}

  /**
   * 禁用用户登录拦截（所有登录方式统一）：
   * 报错体附带 reasonKey（预设多语言标识，APP 端按用户语言翻译）与 reason（中文文案兜底）。
   */
  private disabledError(user: UserEntity): UnauthorizedException {
    return new UnauthorizedException({
      message: '用户已被禁用',
      reasonKey: user.disableReasonKey ?? undefined,
      reason: user.disableReason ?? undefined,
    });
  }

  /**
   * 登录 userInfo 附带开户门禁字段（country + accountOpenGate）：
   * 'app' → 身份验证之前的开户步骤已全部完成，登录后直接进入 APP；
   * 'account-open' → 跳转开户流程页（页面按草稿续步）。
   * 旧逻辑仅凭 country 判断，导致只剩身份/地址验证未完成的用户每次登录都被拉回开户流程。
   */
  private async withAccountOpenGate<T extends Record<string, unknown>>(
    userInfo: T,
    userId: number,
  ): Promise<T & { country: string | null; accountOpenGate: 'app' | 'account-open' }> {
    try {
      const gate = await this.accountOpenService.getAccountOpenGate(userId);
      return { ...userInfo, country: gate.country, accountOpenGate: gate.accountOpenGate };
    } catch {
      // 门禁计算失败时保守回退：进开户流程
      return { ...userInfo, country: null, accountOpenGate: 'account-open' };
    }
  }

  /**
   * 用户名密码登录（管理员）
   * @param username 用户名
   * @param password 密码
   */
  async login(username: string, password: string) {
    // 查找用户
    const user = await this.userService.findByUsername(username);
    if (!user) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    // 验证密码
    if (!user.password) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    // 验证用户状态
    const isValid = await this.userService.validateUserStatus(user);
    if (!isValid) {
      throw this.disabledError(user);
    }

    // 生成JWT令牌
    const token = await this.generateToken(user);

    return {
      access_token: token,
      userInfo: {
        id: user.id,
        username: user.username,
        role: user.role,
      },
    };
  }

  /**
   * 后台员工登录（RBAC 独立账户体系：admin_accounts + admin_roles，与 users 表分离）
   * 签发的 JWT payload：{ sub:'staff:{id}', staffId, username, name, role:'admin', roleKey, permissions }
   * 安全基线：同一用户名连续 5 次密码错误 → 锁定 10 分钟（Redis 分布式态，多实例共享；登录成功即清零）
   * @param username 用户名
   * @param password 密码
   */
  private static readonly ADMIN_LOGIN_MAX_ATTEMPTS = 5;
  private static readonly ADMIN_LOGIN_LOCK_SECONDS = 10 * 60;
  private static readonly STAFF_SESSION_TTL_SECONDS = 30;
  private static readonly USER_SESSION_TTL_SECONDS = 60;

  async adminLogin(username: string, password: string) {
    // 用户名归一化：创建账号时已 trim，登录侧同样 trim，避免首尾空格导致「用户名或密码错误」
    const normalizedUsername = String(username ?? '').trim();
    // Redis 分布式锁定态：多实例部署下锁定计数共享，绕过单实例内存限制的暴力破解路径
    const lockKey = `login:lock:${normalizedUsername}`;
    const failKey = `login:fail:${normalizedUsername}`;
    const lockedTtl = await this.redis.ttl(lockKey);
    if (lockedTtl > 0) {
      throw new UnauthorizedException(
        `密码连续错误过多，账号已临时锁定，请约 ${Math.max(Math.ceil(lockedTtl / 60), 1)} 分钟后再试`,
      );
    }
    const account = await this.adminAccountRepository.findOne({ where: { username: normalizedUsername } });
    if (!account) {
      throw new UnauthorizedException('用户名或密码错误');
    }
    if (account.status !== 1) {
      throw new UnauthorizedException('账号已被禁用');
    }
    const isPasswordValid = await bcrypt.compare(password, account.password);
    if (!isPasswordValid) {
      const count = await this.redis.incr(failKey);
      if (count === 1) {
        // 计数窗口 10 分钟：窗口内累计（与锁定时长一致）
        await this.redis.expire(failKey, AuthService.ADMIN_LOGIN_LOCK_SECONDS);
      }
      if (count >= AuthService.ADMIN_LOGIN_MAX_ATTEMPTS) {
        await this.redis.set(lockKey, String(count), AuthService.ADMIN_LOGIN_LOCK_SECONDS);
        await this.redis.del(failKey);
        throw new UnauthorizedException(`密码连续错误 ${count} 次，账号已锁定 10 分钟`);
      }
      throw new UnauthorizedException('用户名或密码错误');
    }

    await this.redis.del(failKey);
    await this.redis.del(lockKey);
    const role = await this.adminRoleRepository.findOne({ where: { key: account.roleKey } });
    if (!role) {
      throw new UnauthorizedException('账号角色不存在，请联系管理员');
    }

    const staffUser = this.buildStaffUser(account, role);
    try {
      await this.adminAccountRepository.update(account.id, { lastLoginTime: new Date() });
    } catch {
      // 登录时间更新失败不影响登录
    }

    const token = await this.signStaffToken(staffUser);
    return {
      access_token: token,
      userInfo: staffUser,
    };
  }

  /** 组装 staff 用户对象（登录 userInfo / validateToken 返回共用此形状） */
  private buildStaffUser(account: AdminAccountEntity, role: AdminRoleEntity): StaffAdminUser {
    return {
      id: `staff:${account.id}`,
      staffId: account.id,
      username: account.username,
      name: account.name,
      role: 'admin',
      roleKey: account.roleKey,
      permissions: Array.isArray(role.permissions) ? role.permissions : [],
    };
  }

  /** 签发 staff JWT（permissions 原样存入 payload） */
  private signStaffToken(staffUser: StaffAdminUser): string {
    return this.jwtService.sign({
      sub: staffUser.id,
      staffId: staffUser.staffId,
      username: staffUser.username,
      name: staffUser.name,
      role: staffUser.role,
      roleKey: staffUser.roleKey,
      permissions: staffUser.permissions,
    });
  }

  /**
   * 从 Authorization 头解析并校验用户身份。
   * 供全局 PermissionsGuard 在控制器级 JwtAuthGuard 之前使用：
   * 无 token 返回 null；token 非法/过期、staff 账号被停用或角色被删时抛 401。
   */
  async resolveUserFromAuthorization(authorization?: string) {
    const token = String(authorization ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return null;
    }
    const payload = await this.jwtService.verifyAsync(token).catch(() => {
      throw new UnauthorizedException('认证失败');
    });
    return this.validateToken(payload);
  }

  /**
   * 检查手机号登录方式
   * 已设置密码则走密码登录，否则走验证码登录。
   */
  async checkPhoneLoginMethod(phone: string) {
    const user = await this.userService.findByPhone(phone);
    const hasPassword = Boolean(user?.password);

    return {
      phone,
      userExists: Boolean(user),
      hasPassword,
      loginMethod: hasPassword ? 'password' : 'sms',
    };
  }

  /**
   * 检查邮箱登录方式
   * 已设置密码则走密码登录，否则走验证码登录。
   */
  async checkEmailLoginMethod(email: string) {
    const user = await this.userService.findByEmail(email);
    const hasPassword = Boolean(user?.password);

    return {
      email,
      userExists: Boolean(user),
      hasPassword,
      loginMethod: hasPassword ? 'password' : 'sms',
    };
  }

  /**
   * 手机号密码登录
   * @param phone 手机号
   * @param password 密码
   */
  async phonePasswordLogin(phone: string, password: string) {
    const user = await this.userService.findByPhone(phone);
    if (!user) {
      throw new UnauthorizedException({ code: 'PHONE_PASSWORD_INVALID', message: '手机号或密码错误' });
    }

    if (!user.password) {
      throw new UnauthorizedException({ code: 'PHONE_PASSWORD_NOT_SET', message: '该手机号未设置登录密码，请使用验证码登录' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException({ code: 'PHONE_PASSWORD_INVALID', message: '手机号或密码错误' });
    }

    const isValid = await this.userService.validateUserStatus(user);
    if (!isValid) {
      throw this.disabledError(user);
    }

    const token = await this.generateToken(user);

    return {
      token,
      userInfo: await this.withAccountOpenGate(
        {
          id: user.id,
          phone: user.phone,
          nickname: user.nickname,
          avatar: user.avatar,
          hasPassword: true,
          requiresPasswordSetup: false,
        },
        user.id,
      ),
    };
  }

  /**
   * 邮箱密码登录
   * @param email 邮箱地址
   * @param password 密码
   */
  async emailPasswordLogin(email: string, password: string) {
    const user = await this.userService.findByEmail(email);
    if (!user) {
      throw new UnauthorizedException({ code: 'EMAIL_PASSWORD_INVALID', message: '邮箱或密码错误' });
    }

    if (!user.password) {
      throw new UnauthorizedException({ code: 'EMAIL_PASSWORD_NOT_SET', message: '该邮箱未设置登录密码，请使用验证码登录' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException({ code: 'EMAIL_PASSWORD_INVALID', message: '邮箱或密码错误' });
    }

    const isValid = await this.userService.validateUserStatus(user);
    if (!isValid) {
      throw this.disabledError(user);
    }

    const token = await this.generateToken(user);

    return {
      token,
      userInfo: await this.withAccountOpenGate(
        {
          id: user.id,
          email: user.email,
          nickname: user.nickname,
          avatar: user.avatar,
          language: user.language,
          registerChannel: user.registerChannel,
          hasPassword: true,
          requiresPasswordSetup: false,
        },
        user.id,
      ),
    };
  }

  /**
   * 短信验证码登录
   * @param phone 手机号（登录页输入的本地号码，不含国际区号）
   * @param code 验证码
   * @param phoneCode 登录页所选国际区号（如 +886）；新注册国家校验按区号精确匹配
   */
  async smsLogin(phone: string, code: string, language?: string, phoneCode?: string) {
    // 新注册前置校验：手机号国际区号必须命中开户国家配置（拦截 +999 等非常规号段/配置外国家注册）；
    // 存量用户登录不受影响。前端显式带区号（精确），未带时回退号段前缀推断（旧客户端兼容）
    const existingUser = await this.userService.findByPhone(phone);
    if (!existingUser) {
      await this.countryConfigService.assertPhoneDialCodeSupported(phone, phoneCode);
    }

    // 验证短信验证码
    await this.smsService.verifySms(phone, code);

    // 查找或创建用户（language 仅首次注册写入，后续登录不覆盖）
    let user = existingUser;
    if (!user) {
      user = await this.userService.create(phone, language);
      // register_success：注册成功（服务端口径，转化漏斗第二级）
      void this.trackService.trackServer('register_success', user.id, {
        method: 'sms',
        language: user.language ?? language ?? '',
      });
    }

    // 验证用户状态
    const isValid = await this.userService.validateUserStatus(user);
    if (!isValid) {
      throw this.disabledError(user);
    }

    // 生成JWT令牌
    const token = await this.generateToken(user);

    return {
      token,
      userInfo: await this.withAccountOpenGate(
        {
          id: user.id,
          phone: user.phone,
          nickname: user.nickname,
          avatar: user.avatar,
          language: user.language,
          registerChannel: user.registerChannel,
          hasPassword: Boolean(user.password),
          requiresPasswordSetup: !user.password,
        },
        user.id,
      ),
    };
  }

  /**
   * 生成JWT令牌
   */
  private async generateToken(user: UserEntity): Promise<string> {
    const payload = {
      sub: user.id,
      phone: user.phone,
    };
    return this.jwtService.sign(payload);
  }

  /**
   * 刷新登录令牌：为当前已认证用户签发全新有效期的令牌，
   * 配合 APP 启动时静默调用，实现 30 天滑动续期（持续使用则持续有效）
   */
  async refreshToken(user: UserEntity | StaffAdminUser): Promise<{ token: string }> {
    // 后台员工（staff）：按原 payload 形状续签（角色有效性在下次请求时由 validateToken 兜底校验）
    if ((user as StaffAdminUser).staffId) {
      return { token: await this.signStaffToken(user as StaffAdminUser) };
    }
    const token = await this.generateToken(user as UserEntity);
    return { token };
  }

  /**
   * 邮箱验证码登录
   * @param email 邮箱地址
   * @param code 验证码
   */
  async emailLogin(email: string, code: string, language?: string) {
    // 验证邮箱验证码
    await this.emailService.verifyEmail(email, code);

    // 查找或创建用户（language 仅首次注册写入，后续登录不覆盖）
    let user = await this.userService.findByEmail(email);
    if (!user) {
      user = await this.userService.createByEmail(email, language);
      // register_success：注册成功（服务端口径，转化漏斗第二级）
      void this.trackService.trackServer('register_success', user.id, {
        method: 'email',
        language: user.language ?? language ?? '',
      });
    }

    // 验证用户状态
    const isValid = await this.userService.validateUserStatus(user);
    if (!isValid) {
      throw this.disabledError(user);
    }

    // 生成JWT令牌
    const token = await this.generateToken(user);

    return {
      token,
      userInfo: await this.withAccountOpenGate(
        {
          id: user.id,
          email: user.email,
          nickname: user.nickname,
          avatar: user.avatar,
          language: user.language,
          registerChannel: user.registerChannel,
          hasPassword: Boolean(user.password),
          requiresPasswordSetup: !user.password,
        },
        user.id,
      ),
    };
  }

  /**
   * 验证第三方登录（Google/Facebook）
   */
  async validateOAuthLogin(data: {
    provider: 'google' | 'facebook';
    providerId: string;
    email?: string;
    nickname: string;
    avatar?: string;
    language?: string;
  }) {
    // 根据第三方平台 ID 查找用户
    let user: UserEntity | null = null;
    
    if (data.provider === 'google') {
      user = await this.userService.findByGoogleId(data.providerId);
    } else if (data.provider === 'facebook') {
      user = await this.userService.findByFacebookId(data.providerId);
    }

    // 如果用户不存在，创建新用户
    if (!user) {
      user = await this.userService.createByOAuth(data);
      // register_success：注册成功（服务端口径，转化漏斗第二级）
      void this.trackService.trackServer('register_success', user.id, {
        method: data.provider,
        language: user.language ?? data.language ?? '',
      });
    }
    // 验证用户状态
    const isValid = await this.userService.validateUserStatus(user);
    if (!isValid) {
      throw this.disabledError(user);
    }

    // 生成 JWT 令牌
    const token = await this.generateToken(user);

    return {
      token,
      userInfo: await this.withAccountOpenGate(
        {
          id: user.id,
          email: user.email ?? undefined,
          nickname: user.nickname ?? undefined,
          avatar: user.avatar ?? undefined,
        },
        user.id,
      ),
    };
  }

  /**
   * 验证JWT令牌
   * - payload 含 staffId → 后台员工：校验 admin_accounts 状态与角色有效性（角色被删/账号停用 → 401）
   * - 否则走旧 users 逻辑，并在返回用户上补 permissions（旧管理员为 ['*']，普通用户为 []）
   *
   * 500 万用户量级优化（Redis 会话缓存，替代每请求 1-2 次 DB 查询）：
   * - 员工：缓存完整 StaffAdminUser，TTL 30s；账号/角色变更时 bump `sess:staff:ver` 版本号整体失效（权限变更即时生效）
   * - 用户：缓存核心字段快照（不含 password），TTL 60s；仅 status=1 时写入，管理端封禁/解禁时主动失效
   */
  async validateToken(payload: any): Promise<UserEntity | StaffAdminUser> {
    if (payload?.staffId) {
      const ver = (await this.redis.get('sess:staff:ver')) ?? '0';
      const cacheKey = `sess:staff:v${ver}:${payload.staffId}`;
      const cached = await this.redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as StaffAdminUser;
      }
      const account = await this.adminAccountRepository.findOne({ where: { id: payload.staffId } });
      if (!account || account.status !== 1) {
        throw new UnauthorizedException('员工账号不存在或已停用');
      }
      const role = await this.adminRoleRepository.findOne({ where: { key: account.roleKey } });
      if (!role) {
        throw new UnauthorizedException('账号角色不存在或已被删除');
      }
      const staffUser = this.buildStaffUser(account, role);
      await this.redis.set(cacheKey, JSON.stringify(staffUser), AuthService.STAFF_SESSION_TTL_SECONDS);
      return staffUser;
    }

    const userId = Number(payload.sub);
    if (!Number.isFinite(userId)) {
      throw new UnauthorizedException('用户不存在');
    }
    const userCacheKey = `sess:user:${userId}`;
    const cachedUser = await this.redis.get(userCacheKey);
    if (cachedUser) {
      // 快照重组：仅命中缓存（status=1 时写入），Date 字段经 JSON 还原为 ISO 字符串
      return Object.assign(Object.create(UserEntity.prototype), JSON.parse(cachedUser)) as UserEntity;
    }

    const user = await this.userService.findById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('用户不存在');
    }

    const isValid = await this.userService.validateUserStatus(user);
    if (!isValid) {
      throw this.disabledError(user);
    }

    (user as any).permissions = user.role === 'admin' ? ['*'] : [];

    // 会话快照：核心身份字段（不含 password 等敏感/大字段，密码态以 hasPassword 布尔值随行），
    // 60s TTL，封禁时管理端主动失效；设置/修改密码后由 controller 主动失效
    const snapshot = {
      id: user.id,
      username: user.username,
      phone: user.phone,
      email: user.email,
      nickname: user.nickname,
      // avatar 随快照下发（上限 512KB，TTL 60s）：快照缺该字段会导致 /user/info
      // 与登录响应内 avatar 间歇性为 undefined，APP 头像时有时无
      avatar: user.avatar,
      role: user.role,
      status: user.status,
      language: user.language,
      inviterId: user.inviterId,
      inviteCode: user.inviteCode,
      registerChannel: user.registerChannel,
      hasPassword: Boolean(user.password),
      createTime: user.createTime,
      disableReasonKey: user.disableReasonKey,
      disableReason: user.disableReason,
      permissions: (user as any).permissions,
    };
    await this.redis.set(userCacheKey, JSON.stringify(snapshot), AuthService.USER_SESSION_TTL_SECONDS);
    return user;
  }
}
