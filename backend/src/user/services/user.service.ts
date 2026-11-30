import { Injectable, BadRequestException, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserEntity } from '../entities/user.entity';
import * as bcrypt from 'bcrypt';
import { NotificationService } from '../../notification/notification.service';
import { AccountService } from './account.service';
import { UserIdGeneratorService } from './user-id-generator.service';
import { normalizeUserLanguage } from '../../common/app-languages';

/** 邀请码字符集（去掉易混淆的 0/O/1/I） */
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

@Injectable()
export class UserService implements OnModuleInit {
  private readonly logger = new Logger(UserService.name);

  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    private readonly notificationService: NotificationService,
    private readonly accountService: AccountService,
    private readonly idGenerator: UserIdGeneratorService,
  ) {}

  /** 启动时为存量用户回补专属邀请码（幂等，失败不阻断启动） */
  async onModuleInit(): Promise<void> {
    try {
      const pending = await this.userRepository
        .createQueryBuilder('u')
        .where('u.inviteCode IS NULL')
        .getMany();
      for (const user of pending) {
        await this.ensureInviteCode(user);
      }
      if (pending.length) {
        this.logger.log(`已为 ${pending.length} 个存量用户生成专属邀请码`);
      }
    } catch (error) {
      this.logger.warn(`邀请码回补失败（可忽略）: ${error?.['message'] ?? error}`);
    }
  }

  /**
   * 根据手机号查找用户
   */
  async findByPhone(phone: string): Promise<UserEntity | null> {
    return await this.userRepository.findOne({ where: { phone } });
  }

  /**
   * 根据用户名查找用户
   */
  async findByUsername(username: string): Promise<UserEntity | null> {
    return await this.userRepository.findOne({ where: { username } });
  }

  /**
   * 根据邮箱查找用户
   */
  async findByEmail(email: string): Promise<UserEntity | null> {
    return await this.userRepository.findOne({ where: { email } });
  }

  /**
   * 根据 Google ID 查找用户
   */
  async findByGoogleId(googleId: string): Promise<UserEntity | null> {
    return await this.userRepository.findOne({ where: { googleId } });
  }

  /**
   * 根据 Facebook ID 查找用户
   */
  async findByFacebookId(facebookId: string): Promise<UserEntity | null> {
    return await this.userRepository.findOne({ where: { facebookId } });
  }

  /**
   * 根据 ID查找用户
   */
  async findById(id: number): Promise<UserEntity | null> {
    return await this.userRepository.findOne({ where: { id } });
  }

  /**
   * 根据邀请码查找用户（邀请关系绑定用）
   */
  async findByInviteCode(code: string): Promise<UserEntity | null> {
    return await this.userRepository.findOne({ where: { inviteCode: code.toUpperCase() } });
  }

  /** 随机 3 位邀请码后缀 */
  private randomSuffix(): string {
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)];
    }
    return suffix;
  }

  /**
   * 确保用户拥有专属邀请码（无则生成）。
   * 新规则：JPM + 6 位 base32 = 用户 ID 的确定性混淆映射（乘法散列 mod 2^30，与 6 位编码空间严格双射）：
   * - 零碰撞（uid 一一对应）、零冲突重试、零额外 DB 查询，支持千万级用户（上限 10.7 亿）
   * - 混淆后不暴露注册顺序（uid=10000001 不会生成规律前缀码）
   * - 旧格式码（JPM+3 随机 / base36 兜底）仍可正常用于绑定邀请（按 DB 查找，无需迁移）
   */
  async ensureInviteCode(user: UserEntity): Promise<string> {
    if (user.inviteCode) return user.inviteCode;
    const code = `JPM${encodeInviteSuffix(mixUserId(user.id))}`;
    try {
      await this.userRepository.update(user.id, { inviteCode: code });
      user.inviteCode = code;
      return code;
    } catch (error) {
      // 理论上不可能（双射唯一）；唯一索引冲突时退回随机生成，保证注册不被阻断
      if (!isDuplicateEntryError(error)) throw error;
      this.logger.warn(`邀请码确定性生成撞码（uid=${user.id}），退回随机: ${code}`);
    }
    for (let attempt = 0; attempt < 10; attempt++) {
      const randomCode = `JPM${this.randomSuffix()}`;
      const exists = await this.findByInviteCode(randomCode);
      if (exists) continue;
      await this.userRepository.update(user.id, { inviteCode: randomCode });
      user.inviteCode = randomCode;
      return randomCode;
    }
    // 极端冲突兜底：附带用户 ID 保证唯一
    const fallback = `JPM${user.id.toString(36).toUpperCase()}`;
    await this.userRepository.update(user.id, { inviteCode: fallback });
    user.inviteCode = fallback;
    return fallback;
  }

  /**
   * 绑定邀请关系（注册后填写邀请码时调用，一次性绑定不可更改）：
   * 校验邀请码存在、不能填自己的码、未重复绑定 → 写入 inviterId/invitedAt
   */
  async bindInviter(userId: number, code: string): Promise<{ inviter: UserEntity }> {
    const normalized = (code || '').trim().toUpperCase();
    if (!normalized) {
      throw new BadRequestException({ code: 'INVITE_CODE_REQUIRED', message: '请输入邀请码' });
    }
    const inviter = await this.findByInviteCode(normalized);
    if (!inviter) {
      throw new BadRequestException({ code: 'INVITE_CODE_INVALID', message: '邀请码无效，请核对后重试' });
    }
    if (inviter.id === userId) {
      throw new BadRequestException({ code: 'INVITE_CODE_SELF', message: '不能填写自己的邀请码' });
    }
    const me = await this.findById(userId);
    if (!me) {
      throw new BadRequestException('用户不存在');
    }
    if (me.inviterId) {
      throw new BadRequestException({ code: 'INVITE_ALREADY_BOUND', message: '已绑定过邀请人，无法重复绑定' });
    }
    await this.userRepository.update(userId, { inviterId: inviter.id, invitedAt: new Date() });
    return { inviter };
  }

  /** 查询某用户邀请的好友列表（按绑定时间倒序） */
  async findInvitees(userId: number): Promise<UserEntity[]> {
    return await this.userRepository.find({
      where: { inviterId: userId },
      order: { invitedAt: 'DESC' },
    });
  }

  /**
   * 注册赠金：模拟账户默认到账 50,000 USD（账户与到账流水事务内落库）。
   * 失败不阻断注册：登录仍可完成，demo 账户按同口径（50000）懒建兜底。
   */
  private async seedDemoAccountSafe(userId: number, role?: string): Promise<void> {
    if (role === 'admin') return; // 管理员账号无业务账户
    try {
      await this.accountService.seedDemoAccount(userId);
    } catch (error) {
      this.logger.warn(`注册模拟账户赠金初始化失败（uid=${userId}）: ${error?.['message'] ?? error}`);
    }
  }

  /**
   * 创建新用户（通过手机号）
   */
  async create(phone: string, language?: string): Promise<UserEntity> {
    const user = this.userRepository.create({
      // 显式分配业务 ID（千万级起步，不暴露真实用户量级）；MySQL 自增仅作兜底
      id: await this.idGenerator.nextUserId(),
      phone,
      nickname: null, // 未输入昵称则留空，不生成默认值
      status: 1,
      language: normalizeUserLanguage(language),
      registerChannel: 'phone',
    });
    const saved = await this.userRepository.save(user);
    await this.ensureInviteCode(saved);
    await this.seedDemoAccountSafe(saved.id, saved.role);
    // A1/N1：注册欢迎（含新手计划引导）
    void this.notificationService.pushRegisterWelcome(saved.id);
    return saved;
  }

  /**
   * 创建新用户（通过邮箱）
   */
  async createByEmail(email: string, language?: string): Promise<UserEntity> {
    const user = this.userRepository.create({
      id: await this.idGenerator.nextUserId(),
      email,
      phone: null, // 邮箱注册时手机号为空，后续可补充
      nickname: null, // 未输入昵称则留空，不生成默认值
      status: 1,
      language: normalizeUserLanguage(language),
      registerChannel: 'email',
    });
    const saved = await this.userRepository.save(user);
    await this.ensureInviteCode(saved);
    await this.seedDemoAccountSafe(saved.id, saved.role);
    void this.notificationService.pushRegisterWelcome(saved.id);
    return saved;
  }

  /**
   * 创建新用户（通过第三方登录）
   */
  async createByOAuth(data: {
    provider: 'google' | 'facebook';
    providerId: string;
    email?: string;
    nickname: string;
    avatar?: string;
    language?: string;
  }): Promise<UserEntity> {
    const user = this.userRepository.create({
      id: await this.idGenerator.nextUserId(),
      phone: null,
      email: data.email ?? null,
      nickname: data.nickname,
      avatar: data.avatar ?? null,
      googleId: data.provider === 'google' ? data.providerId : null,
      facebookId: data.provider === 'facebook' ? data.providerId : null,
      status: 1,
      language: normalizeUserLanguage(data.language),
      registerChannel: data.provider,
    });
    const saved = await this.userRepository.save(user);
    await this.ensureInviteCode(saved);
    await this.seedDemoAccountSafe(saved.id, saved.role);
    void this.notificationService.pushRegisterWelcome(saved.id);
    return saved;
  }

  /**
   * 更新用户信息
   * 手机号/邮箱属于核心账号凭据：任何更新路径都不允许将其置空（null/空串）。
   * 正常换绑必须走 user.controller 的 phone/bind、email/bind（双重验证码校验 + 非空校验）。
   * 这里作为应用层兜底直接剥离此类字段，防止调用方误传空值覆盖真实数据。
   */
  async update(id: number, data: Partial<UserEntity>): Promise<UserEntity | null> {
    const safeData = { ...data };
    for (const key of ['phone', 'email'] as const) {
      if (key in safeData && !safeData[key]) {
        this.logger.warn(
          `拦截对用户 ${id} ${key} 的置空更新（已剥离），调用方应走专用换绑接口`,
        );
        delete safeData[key];
      }
    }
    await this.userRepository.update(id, safeData);
    return await this.findById(id);
  }

  async isPhoneTaken(phone: string, excludeUserId?: number): Promise<boolean> {
    const existingUser = await this.findByPhone(phone);
    return Boolean(existingUser && existingUser.id !== excludeUserId);
  }

  async isEmailTaken(email: string, excludeUserId?: number): Promise<boolean> {
    const existingUser = await this.findByEmail(email);
    return Boolean(existingUser && existingUser.id !== excludeUserId);
  }

  /**
   * 设置登录密码
   */
  async setupPassword(id: number, password: string): Promise<UserEntity | null> {
    const hashedPassword = await bcrypt.hash(password, 10);
    await this.userRepository.update(id, { password: hashedPassword });
    return await this.findById(id);
  }

  /**
   * 校验用户密码
   */
  async verifyPassword(user: UserEntity, password: string): Promise<boolean> {
    if (!user.password) {
      return false;
    }

    return bcrypt.compare(password, user.password);
  }

  /**
   * 修改登录密码
   */
  async changePassword(id: number, newPassword: string): Promise<UserEntity | null> {
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await this.userRepository.update(id, { password: hashedPassword });
    // A2：密码修改成功安全提醒
    void this.notificationService.push({
      userIds: [id],
      templateCode: 'password_changed',
      bizKey: `password_changed:${id}:${Date.now()}`,
    });
    return this.findById(id);
  }

  /**
   * 验证用户状态
   */
  async validateUserStatus(user: UserEntity): Promise<boolean> {
    return user.status === 1;
  }
}

/** 邀请码确定性映射参数：编码空间 32^6 = 2^30 ≈ 10.7 亿（uid < 2^30 内与邀请码一一对应） */
const INVITE_MOD = 2 ** 30;
/** Knuth 乘法散列常数（黄金分割比例，奇数 → mod 2^30 下可逆且混淆均匀） */
const INVITE_MIX_MULTIPLIER = 2654435761;

/** 用户 ID 混淆：乘法散列 mod 2^30（uid < 2^30 时为双射，不同 uid 必得不同码）；BigInt 精确运算（uid*常数远超 2^53，double 会丢精度破坏双射） */
function mixUserId(id: number): number {
  return Number((BigInt(id) * BigInt(INVITE_MIX_MULTIPLIER)) % BigInt(INVITE_MOD));
}

/** base32 编码为 6 位邀请码后缀（INVITE_ALPHABET 32 字符，无易混淆 0/O/1/I） */
function encodeInviteSuffix(n: number): string {
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix = INVITE_ALPHABET[n % 32] + suffix;
    n = Math.floor(n / 32);
  }
  return suffix;
}

/** MySQL 唯一键冲突（含 TypeORM 包装层） */
function isDuplicateEntryError(err: unknown): boolean {
  const candidates = [err, (err as { driverError?: { code?: string } })?.driverError];
  return candidates.some((e) => (e as { code?: string })?.code === 'ER_DUP_ENTRY');
}
