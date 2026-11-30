import { Controller, Get, Put, Post, Patch, Body, Query, UseGuards, BadRequestException, Logger } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { UserService } from './services/user.service';
import { SmsService } from './services/sms.service';
import { EmailService } from './services/email.service';
import { CountryConfigService } from '../country-config/services/country-config.service';
import { AccountOpenService } from './services/account-open.service';
import { RedisService } from '../redis/redis.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { SetupPasswordDto } from './dto/setup-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UserEntity } from './entities/user.entity';
import { UserAccountOpenEntity } from './entities/user-account-open.entity';
import { normalizeUserLanguage } from '../common/app-languages';

@ApiTags('用户')
@Controller('user')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class UserController {
  private readonly logger = new Logger('UserContactAudit');

  constructor(
    private readonly userService: UserService,
    private readonly smsService: SmsService,
    private readonly emailService: EmailService,
    private readonly countryConfigService: CountryConfigService,
    private readonly accountOpenService: AccountOpenService,
    private readonly redis: RedisService,
    @InjectRepository(UserAccountOpenEntity)
    private readonly openRepository: Repository<UserAccountOpenEntity>,
  ) {}

  /** 手机号脱敏：保留前 3 后 4 */
  private maskPhone(phone?: string | null): string {
    if (!phone) return '∅';
    return phone.length > 7 ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : '***';
  }

  /** 邮箱脱敏：保留账号前 2 位 + 域名 */
  private maskEmail(email?: string | null): string {
    if (!email) return '∅';
    const [name, domain] = email.split('@');
    return `${name.slice(0, 2)}***@${domain ?? '***'}`;
  }

  private toUserInfo(user) {
    if (!user) {
      return null;
    }

    // 会话缓存快照不含 password 明文，仅带 hasPassword 布尔态：
    // 优先取快照值（Redis 60s 窗口内仍准确），DB 实体回退按 password 判定
    const hasPassword = typeof user.hasPassword === 'boolean' ? user.hasPassword : Boolean(user.password);

    return {
      id: user.id,
      phone: user.phone,
      email: user.email,
      nickname: user.nickname,
      avatar: user.avatar,
      language: user.language,
      registerChannel: user.registerChannel,
      status: user.status,
      createTime: user.createTime,
      hasPassword,
      requiresPasswordSetup: !hasPassword,
    };
  }

  @Get('info')
  @ApiOperation({ summary: '获取当前用户信息' })
  @ApiResponse({ status: 200, description: '获取成功' })
  async getUserInfo(@CurrentUser() user) {
    return {
      data: await this.buildUserInfo(user),
      code: 0,
      msg: '请求成功',
    };
  }

  /** H5 切换语言时同步账号语言（后台用户详情「语言」字段联动） */
  @Patch('language')
  @ApiOperation({ summary: '更新账号语言' })
  async updateLanguage(@CurrentUser() user: UserEntity, @Body() body: { language: string }) {
    const language = normalizeUserLanguage(body?.language);
    await this.userService.update(user.id, { language });
    return {
      data: { language },
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 用户信息聚合：基础字段 + 开户资料派生字段（居住国家/KYC 状态/默认展示币种），
   * 供 APP 个人信息页展示，与后台用户详情-开户信息管理同源
   */
  private async buildUserInfo(user: UserEntity) {
    const base = this.toUserInfo(user);
    if (!base) return null;
    const open = await this.openRepository.findOne({ where: { userId: user.id } });
    const country = open?.country || null;
    // 开户门禁：与登录接口同源（AccountOpenService.getAccountOpenGate），
    // 身份验证之前的步骤全部完成 → 'app'；否则 'account-open'（前端跳转开户流程续步）
    let accountOpenGate: 'app' | 'account-open' = 'account-open';
    try {
      accountOpenGate = (await this.accountOpenService.getAccountOpenGate(user.id)).accountOpenGate;
    } catch {
      // 计算失败保持 'account-open'（保守回退）
    }
    // 基础货币取该国家开户配置的默认展示币种（兼容存量资料：国家可能存名称而非代码）
    let baseCurrency: string | null = null;
    if (country) {
      try {
        const byCode = await this.countryConfigService.findByCode(country);
        if (byCode?.defaultDisplayCurrency) {
          baseCurrency = byCode.defaultDisplayCurrency;
        }
      } catch {
        // ignore，走名称兜底
      }
      if (!baseCurrency) {
        try {
          const supported = await this.countryConfigService.findSupported();
          const byName = (supported || []).find(item =>
            item.countryCode?.toUpperCase() === country.toUpperCase()
            || item.countryNameZh === country
            || item.countryNameEn?.toLowerCase() === country.toLowerCase());
          if (byName?.defaultDisplayCurrency) {
            baseCurrency = byName.defaultDisplayCurrency;
          }
        } catch {
          // 国家未配置时保持 null，前端回退演示值
        }
      }
    }
    return {
      ...base,
      country,
      accountOpenGate,
      kycStatus: open ? open.kycStatus : -1,
      kycRemark: open?.kycRemark ?? null,
      addressStatus: open ? open.addressStatus : -1,
      addressRemark: open?.addressRemark ?? null,
      baseCurrency,
    };
  }

  /** 我的专属邀请码 + 邀请链接 + 我邀请的好友列表 */
  @Get('invite/info')
  @ApiOperation({ summary: '获取我的邀请码与邀请记录' })
  async getInviteInfo(@CurrentUser() user: UserEntity) {
    const inviteCode = await this.userService.ensureInviteCode(user);
    const friends = await this.userService.findInvitees(user.id);
    const inviteLink = `https://www.jpmtrading.com/r/${inviteCode}`;
    return {
      data: {
        inviteCode,
        inviteLink,
        inviteeCount: friends.length,
        friends: friends.map((friend) => ({
          id: friend.id,
          nickname: friend.nickname,
          status: friend.status,
          createTime: friend.createTime,
        })),
      },
      code: 0,
      msg: '请求成功',
    };
  }

  /** 注册填写邀请码时的实时校验（不落库，仅校验） */
  @Get('invite/check')
  @ApiOperation({ summary: '校验邀请码是否有效' })
  async checkInviteCode(@CurrentUser() user: UserEntity, @Query('code') code?: string) {
    const normalized = (code || '').trim().toUpperCase();
    if (!normalized) {
      return { data: { valid: false, message: '请输入邀请码' }, code: 0, msg: '请求成功' };
    }
    // 邀请关系一次性绑定：已绑定过邀请人则不允许再填（与 bindInviter 规则一致）
    if (user.inviterId) {
      return { data: { valid: false, message: '已绑定过邀请人，无法重复绑定' }, code: 0, msg: '请求成功' };
    }
    const inviter = await this.userService.findByInviteCode(normalized);
    if (!inviter) {
      return { data: { valid: false, message: '邀请码无效，请核对后重试' }, code: 0, msg: '请求成功' };
    }
    if (inviter.id === user.id) {
      return { data: { valid: false, message: '不能填写自己的邀请码' }, code: 0, msg: '请求成功' };
    }
    return {
      data: { valid: true, message: '邀请码有效', inviterNickname: inviter.nickname },
      code: 0,
      msg: '请求成功',
    };
  }

  @Put('info')
  @ApiOperation({ summary: '更新当前用户信息' })
  @ApiResponse({ status: 200, description: '更新成功' })
  async updateUserInfo(
    @CurrentUser() user,
    @Body() updateData: { phone?: string; email?: string; nickname?: string; avatar?: string },
  ) {
    try {
      const updatedUser = await this.userService.update(user.id, {
        nickname: updateData.nickname,
        avatar: updateData.avatar,
      });
      if (!updatedUser) {
        return {
          data: null,
          code: 1,
          msg: '用户不存在',
        };
      }
      // 主动失效会话缓存：头像/昵称更新后 refreshUser 立即读到新值，
      // 避免 60s 快照窗口内 APP 各处（社区排名栏/分享卡）仍展示旧头像
      await this.redis.del(`sess:user:${user.id}`);
      return {
        data: await this.buildUserInfo(updatedUser),
        code: 0,
        msg: '更新成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: '更新失败',
      };
    }
  }

  @Post('phone/bind')
  @ApiOperation({ summary: '绑定或更换手机号' })
  @ApiResponse({ status: 200, description: '绑定成功' })
  async bindPhone(
    @CurrentUser() user,
    @Body()
    body: {
      currentPhoneCode?: string;
      currentEmailCode?: string;
      newPhone: string;
      newPhoneCode: string;
    },
  ) {
    // 通用国际手机号校验：6-15 位纯数字（国家级精确格式由客户端按所选区号校验）
    if (!body.newPhone || !/^\d{6,15}$/.test(body.newPhone)) {
      throw new BadRequestException({ code: 'PHONE_FORMAT_INVALID', message: '手机号格式不正确' });
    }

    if (!body.newPhoneCode) {
      throw new BadRequestException({ code: 'BIND_PHONE_CODE_REQUIRED', message: '请输入新手机号验证码' });
    }

    if (await this.userService.isPhoneTaken(body.newPhone, user.id)) {
      throw new BadRequestException({ code: 'PHONE_ALREADY_BOUND', message: '该手机号已被绑定' });
    }

    if (user.phone) {
      if (!body.currentPhoneCode) {
        throw new BadRequestException({ code: 'CURRENT_PHONE_CODE_REQUIRED', message: '请输入当前手机号验证码' });
      }
      await this.smsService.verifySms(user.phone, body.currentPhoneCode);
    } else {
      if (!user.email) {
        throw new BadRequestException({ code: 'EMAIL_NOT_BOUND_FOR_PHONE', message: '当前账户未绑定邮箱，无法完成手机号绑定校验' });
      }
      if (!body.currentEmailCode) {
        throw new BadRequestException({ code: 'CURRENT_EMAIL_CODE_REQUIRED', message: '请输入当前邮箱验证码' });
      }
      await this.emailService.verifyEmail(user.email, body.currentEmailCode);
    }

    await this.smsService.verifySms(body.newPhone, body.newPhoneCode);
    const updatedUser = await this.userService.update(user.id, { phone: body.newPhone });
    // 主动失效会话缓存：否则 /user/info 在 60s 快照窗口内仍返回旧的 phone（个人信息页显示「未绑定」）
    await this.redis.del(`sess:user:${user.id}`);

    // 换绑审计：记录操作者/时间/请求ID/脱敏变更，任何核心凭据变更都可追溯
    this.logger.log(
      `CONTACT_REBIND requestId=${randomUUID()} operator=user:${user.id} field=phone ` +
      `old=${this.maskPhone(user.phone)} new=${this.maskPhone(body.newPhone)} ` +
      `at=${new Date().toISOString()}`,
    );

    return {
      data: this.toUserInfo(updatedUser),
      code: 0,
      msg: user.phone ? '手机号更换成功' : '手机号绑定成功',
    };
  }

  @Post('phone/verify-current')
  @ApiOperation({ summary: '校验当前手机号或邮箱验证码' })
  @ApiResponse({ status: 200, description: '校验成功' })
  async verifyCurrentForPhoneBind(
    @CurrentUser() user,
    @Body() body: { currentPhoneCode?: string; currentEmailCode?: string },
  ) {
    if (user.phone) {
      if (!body.currentPhoneCode) {
        throw new BadRequestException({ code: 'CURRENT_PHONE_CODE_REQUIRED', message: '请输入当前手机号验证码' });
      }
      await this.smsService.assertSmsCode(user.phone, body.currentPhoneCode);
    } else {
      if (!user.email) {
        throw new BadRequestException({ code: 'EMAIL_NOT_BOUND_FOR_PHONE', message: '当前账户未绑定邮箱，无法完成手机号绑定校验' });
      }
      if (!body.currentEmailCode) {
        throw new BadRequestException({ code: 'CURRENT_EMAIL_CODE_REQUIRED', message: '请输入当前邮箱验证码' });
      }
      await this.emailService.assertEmailCode(user.email, body.currentEmailCode);
    }

    return {
      data: { verified: true },
      code: 0,
      msg: '校验成功',
    };
  }

  @Post('email/bind')
  @ApiOperation({ summary: '绑定或更换邮箱' })
  @ApiResponse({ status: 200, description: '绑定成功' })
  async bindEmail(
    @CurrentUser() user,
    @Body()
    body: {
      currentEmailCode?: string;
      currentPhoneCode?: string;
      newEmail: string;
      newEmailCode: string;
    },
  ) {
    if (!body.newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.newEmail)) {
      throw new BadRequestException({ code: 'EMAIL_FORMAT_INVALID', message: '邮箱格式不正确' });
    }

    if (!body.newEmailCode) {
      throw new BadRequestException({ code: 'BIND_EMAIL_CODE_REQUIRED', message: '请输入新邮箱验证码' });
    }

    if (await this.userService.isEmailTaken(body.newEmail, user.id)) {
      throw new BadRequestException({ code: 'EMAIL_ALREADY_BOUND', message: '该邮箱已被绑定' });
    }

    if (user.email) {
      if (!body.currentEmailCode) {
        throw new BadRequestException({ code: 'CURRENT_EMAIL_CODE_REQUIRED', message: '请输入当前邮箱验证码' });
      }
      await this.emailService.verifyEmail(user.email, body.currentEmailCode);
    } else {
      if (!user.phone) {
        throw new BadRequestException({ code: 'PHONE_NOT_BOUND_FOR_EMAIL', message: '当前账户未绑定手机号，无法完成邮箱绑定校验' });
      }
      if (!body.currentPhoneCode) {
        throw new BadRequestException({ code: 'CURRENT_PHONE_CODE_REQUIRED', message: '请输入当前手机号验证码' });
      }
      await this.smsService.verifySms(user.phone, body.currentPhoneCode);
    }

    await this.emailService.verifyEmail(body.newEmail, body.newEmailCode);
    const updatedUser = await this.userService.update(user.id, { email: body.newEmail });
    // 主动失效会话缓存：否则 /user/info 在 60s 快照窗口内仍返回旧的 email
    await this.redis.del(`sess:user:${user.id}`);

    // 换绑审计：记录操作者/时间/请求ID/脱敏变更，任何核心凭据变更都可追溯
    this.logger.log(
      `CONTACT_REBIND requestId=${randomUUID()} operator=user:${user.id} field=email ` +
      `old=${this.maskEmail(user.email)} new=${this.maskEmail(body.newEmail)} ` +
      `at=${new Date().toISOString()}`,
    );

    return {
      data: this.toUserInfo(updatedUser),
      code: 0,
      msg: user.email ? '邮箱更换成功' : '邮箱绑定成功',
    };
  }

  @Post('email/verify-current')
  @ApiOperation({ summary: '校验当前邮箱或手机号验证码' })
  @ApiResponse({ status: 200, description: '校验成功' })
  async verifyCurrentForEmailBind(
    @CurrentUser() user,
    @Body() body: { currentEmailCode?: string; currentPhoneCode?: string },
  ) {
    if (user.email) {
      if (!body.currentEmailCode) {
        throw new BadRequestException({ code: 'CURRENT_EMAIL_CODE_REQUIRED', message: '请输入当前邮箱验证码' });
      }
      await this.emailService.assertEmailCode(user.email, body.currentEmailCode);
    } else {
      if (!user.phone) {
        throw new BadRequestException({ code: 'PHONE_NOT_BOUND_FOR_EMAIL', message: '当前账户未绑定手机号，无法完成邮箱绑定校验' });
      }
      if (!body.currentPhoneCode) {
        throw new BadRequestException({ code: 'CURRENT_PHONE_CODE_REQUIRED', message: '请输入当前手机号验证码' });
      }
      await this.smsService.assertSmsCode(user.phone, body.currentPhoneCode);
    }

    return {
      data: { verified: true },
      code: 0,
      msg: '校验成功',
    };
  }

  @Put('password/setup')
  @ApiOperation({ summary: '首次设置登录密码' })
  @ApiResponse({ status: 200, description: '设置成功' })
  async setupPassword(@CurrentUser() user, @Body() body: SetupPasswordDto) {
    // 快照优先：会话缓存窗口内 hasPassword 仍准确（快照不含 password 明文）
    const hasPassword = typeof user.hasPassword === 'boolean' ? user.hasPassword : Boolean(user.password);
    if (hasPassword) {
      throw new BadRequestException({ code: 'PASSWORD_ALREADY_SET', message: '您已设置登录密码，无需重复设置' });
    }

    const updatedUser = await this.userService.setupPassword(user.id, body.password);
    if (!updatedUser) {
      throw new BadRequestException('用户不存在');
    }

    // 主动失效会话缓存：前端 refreshUser 立即拿到 hasPassword=true，
    // 避免 60s 缓存窗口内路由守卫误判 requiresPasswordSetup 锁死 /setup-password
    await this.redis.del(`sess:user:${user.id}`);

    return {
      data: this.toUserInfo(updatedUser),
      code: 0,
      msg: '密码设置成功',
    };
  }

  @Put('password/change')
  @ApiOperation({ summary: '修改登录密码' })
  @ApiResponse({ status: 200, description: '修改成功' })
  async changePassword(@CurrentUser() user, @Body() body: ChangePasswordDto) {
    // 快照优先：会话缓存窗口内 hasPassword 仍准确（快照不含 password 明文）
    const hasPassword = typeof user.hasPassword === 'boolean' ? user.hasPassword : Boolean(user.password);
    if (!hasPassword) {
      throw new BadRequestException({ code: 'PASSWORD_NOT_SET', message: '当前账户尚未设置登录密码，请先完成首次密码设置' });
    }

    // 缓存窗口内 user 可能缺 password 明文：回源 DB 实体校验旧密码
    const dbUser = user.password ? user : await this.userService.findById(user.id);
    const isCurrentPasswordValid = await this.userService.verifyPassword(dbUser, body.currentPassword);
    if (!isCurrentPasswordValid) {
      throw new BadRequestException({ code: 'OLD_PASSWORD_INCORRECT', message: '旧密码错误' });
    }

    const isSamePassword = await this.userService.verifyPassword(dbUser, body.newPassword);
    if (isSamePassword) {
      throw new BadRequestException({ code: 'PASSWORD_SAME_AS_OLD', message: '新密码不能与旧密码相同' });
    }

    const updatedUser = await this.userService.changePassword(user.id, body.newPassword);
    if (!updatedUser) {
      throw new BadRequestException('用户不存在');
    }

    // 主动失效会话缓存：/user/info 密码态与下次旧密码校验立即同源
    await this.redis.del(`sess:user:${user.id}`);

    return {
      data: this.toUserInfo(updatedUser),
      code: 0,
      msg: '密码修改成功',
    };
  }
}
