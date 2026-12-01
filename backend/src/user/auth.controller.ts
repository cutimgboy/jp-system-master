import { Controller, Post, Body, Get, UseGuards, Req, Res, HttpException, HttpStatus } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './services/auth.service';
import { SmsService } from './services/sms.service';
import { EmailService } from './services/email.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { UserLoginLogEntity } from './entities/user-login-log.entity';
import { SendSmsDto } from './dto/send-sms.dto';
import { SmsLoginDto } from './dto/sms-login.dto';
import { SendEmailDto } from './dto/send-email.dto';
import { EmailLoginDto } from './dto/email-login.dto';
import { CheckPhoneLoginMethodDto } from './dto/check-phone-login-method.dto';
import { PhonePasswordLoginDto } from './dto/phone-password-login.dto';
import { CheckEmailLoginMethodDto } from './dto/check-email-login-method.dto';
import { EmailPasswordLoginDto } from './dto/email-password-login.dto';
import { AdminLoginDto } from './dto/admin-login.dto';
import { Public } from './decorators/public.decorator';
import { ConfigService } from '@nestjs/config';
import { normalizeArabicDigits } from '../common/normalize-digits';
import { RedisService } from '../redis/redis.service';

/** 同账号验证码发送冷却（秒） */
const CODE_SEND_COOLDOWN_SECONDS = 60;
/** 同 IP 每小时验证码发送上限 */
const CODE_SEND_IP_HOURLY_LIMIT = 20;

@ApiTags('认证')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly smsService: SmsService,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    @InjectRepository(UserLoginLogEntity)
    private readonly loginLogRepository: Repository<UserLoginLogEntity>,
  ) {}

  /**
   * 验证码发送防刷：同账号 60 秒冷却 + 同 IP 每小时 20 次上限。
   * 在发送逻辑之前执行，避免被脚本批量刷短信/邮件。
   */
  private async assertCodeSendRateLimit(scope: 'sms' | 'email', account: string, req: { ip?: string }) {
    const ip = String(req?.ip || 'unknown');
    const ipKey = `auth:code:ip:${scope}:${ip}`;
    const ipCount = await this.redisService.incr(ipKey);
    if (ipCount === 1) {
      await this.redisService.expire(ipKey, 3600);
    }
    if (ipCount > CODE_SEND_IP_HOURLY_LIMIT) {
      throw new HttpException(
        { code: 'CODE_SEND_IP_LIMITED', message: '验证码请求过于频繁，请稍后再试' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const accountKey = `auth:code:cooldown:${scope}:${account.slice(0, 60)}`;
    const allowed = await this.redisService.setNx(accountKey, '1', CODE_SEND_COOLDOWN_SECONDS);
    if (!allowed) {
      throw new HttpException(
        { code: 'CODE_SEND_TOO_FREQUENT', message: '验证码已发送，请 60 秒后再试' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** 记录登录日志（安全页展示用），失败不阻塞登录主流程 */
  private async recordLoginLog(
    userId: number,
    channel: string,
    req: { ip?: string; headers?: Record<string, string>; body?: { deviceId?: string } },
    remark = '',
  ) {
    try {
      const ua = String(req?.headers?.['user-agent'] ?? '').slice(0, 250);
      await this.loginLogRepository.insert({
        userId,
        channel,
        ip: String(req?.ip ?? '').slice(0, 60) || '-',
        userAgent: ua || '-',
        deviceId: String(req?.body?.deviceId ?? '').slice(0, 120) || '-',
        result: 1,
        remark,
      });
    } catch {
      // 日志记录失败不影响登录
    }
  }

  private shouldExposeVerificationCode() {
    const configured = this.configService.get<string>('EXPOSE_VERIFICATION_CODE');

    if (configured !== undefined) {
      return configured === 'true';
    }

    return this.configService.get('NODE_ENV') !== 'production';
  }

  @Public()
  @Post('send-sms')
  @ApiOperation({ summary: '发送短信验证码' })
  @ApiResponse({ status: 200, description: '发送成功' })
  async sendSms(@Body() sendSmsDto: SendSmsDto, @Req() req) {
    const phone = normalizeArabicDigits(sendSmsDto.phone);
    await this.assertCodeSendRateLimit('sms', phone, req);
    // 阿文数字（٠-٩）归一化兜底（方案 §3.1）
    const code = await this.smsService.sendSms(phone, sendSmsDto.scene);
    return {
      message: '验证码已发送',
      data: this.shouldExposeVerificationCode() ? { code } : null,
    };
  }

  @Public()
  @Post('check-phone-login-method')
  @ApiOperation({ summary: '检查手机号登录方式' })
  @ApiResponse({ status: 200, description: '检查成功' })
  async checkPhoneLoginMethod(@Body() dto: CheckPhoneLoginMethodDto) {
    const result = await this.authService.checkPhoneLoginMethod(normalizeArabicDigits(dto.phone));
    return {
      message: '检查成功',
      data: result,
    };
  }

  @Public()
  @Post('check-email-login-method')
  @ApiOperation({ summary: '检查邮箱登录方式' })
  @ApiResponse({ status: 200, description: '检查成功' })
  async checkEmailLoginMethod(@Body() dto: CheckEmailLoginMethodDto) {
    const result = await this.authService.checkEmailLoginMethod(dto.email);
    return {
      message: '检查成功',
      data: result,
    };
  }

  @Public()
  @Post('login')
  @ApiOperation({ summary: '用户名密码登录' })
  @ApiResponse({ status: 200, description: '登录成功' })
  async login(@Body() body: AdminLoginDto, @Req() req) {
    const result = await this.authService.login(body.username, body.password);
    await this.recordLoginLog(result.userInfo?.id, '账号密码', req);
    return result;
  }

  @Public()
  @Post('admin-login')
  @ApiOperation({ summary: '后台员工登录（RBAC 独立账户体系 admin_accounts）' })
  @ApiResponse({ status: 200, description: '登录成功' })
  async adminLogin(@Body() body: AdminLoginDto) {
    // 返回 { access_token, userInfo: { id:'staff:{id}', staffId, username, name, role:'admin', roleKey, permissions } }
    return this.authService.adminLogin(body.username, body.password);
  }

  @Post('refresh-token')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '刷新登录令牌（30 天滑动续期，APP 启动时静默调用）' })
  @ApiResponse({ status: 200, description: '刷新成功' })
  async refreshToken(@CurrentUser() user) {
    const result = await this.authService.refreshToken(user);
    return {
      message: '刷新成功',
      data: result,
    };
  }

  @Public()
  @Post('phone-password-login')
  @ApiOperation({ summary: '手机号密码登录' })
  @ApiResponse({ status: 200, description: '登录成功' })
  async phonePasswordLogin(@Body() dto: PhonePasswordLoginDto, @Req() req) {
    const result = await this.authService.phonePasswordLogin(dto.phone, dto.password);
    await this.recordLoginLog(result.userInfo?.id, '手机号密码', req);
    return {
      message: '登录成功',
      data: result,
    };
  }

  @Public()
  @Post('sms-login')
  @ApiOperation({ summary: '短信验证码登录' })
  @ApiResponse({ status: 200, description: '登录成功' })
  async smsLogin(@Body() smsLoginDto: SmsLoginDto, @Req() req) {
    const result = await this.authService.smsLogin(
      normalizeArabicDigits(smsLoginDto.phone),
      normalizeArabicDigits(smsLoginDto.code),
      smsLoginDto.language,
      smsLoginDto.phoneCode,
    );
    await this.recordLoginLog(result.userInfo?.id, '短信验证码', req);
    return {
      message: '登录成功',
      data: result,
    };
  }

  @Public()
  @Post('email-password-login')
  @ApiOperation({ summary: '邮箱密码登录' })
  @ApiResponse({ status: 200, description: '登录成功' })
  async emailPasswordLogin(@Body() dto: EmailPasswordLoginDto, @Req() req) {
    const result = await this.authService.emailPasswordLogin(dto.email, dto.password);
    await this.recordLoginLog(result.userInfo?.id, '邮箱密码', req);
    return {
      message: '登录成功',
      data: result,
    };
  }

  @Public()
  @Post('send-email')
  @ApiOperation({ summary: '发送邮箱验证码' })
  @ApiResponse({ status: 200, description: '发送成功' })
  async sendEmail(@Body() sendEmailDto: SendEmailDto, @Req() req) {
    const email = String(sendEmailDto.email || '').trim().toLowerCase();
    await this.assertCodeSendRateLimit('email', email, req);
    const code = await this.emailService.sendEmail(sendEmailDto.email, sendEmailDto.scene);
    return {
      message: '验证码已发送',
      data: this.shouldExposeVerificationCode() ? { code } : null,
    };
  }

  @Public()
  @Post('email-login')
  @ApiOperation({ summary: '邮箱验证码登录' })
  @ApiResponse({ status: 200, description: '登录成功' })
  async emailLogin(@Body() emailLoginDto: EmailLoginDto, @Req() req) {
    const result = await this.authService.emailLogin(
      emailLoginDto.email,
      emailLoginDto.code,
      emailLoginDto.language,
    );
    await this.recordLoginLog(result.userInfo?.id, '邮箱验证码', req);
    return {
      message: '登录成功',
      data: result,
    };
  }

  @Public()
  @Get('google')
  @UseGuards(AuthGuard('google'))
  @ApiOperation({ summary: 'Google 登录' })
  @ApiResponse({ status: 302, description: '重定向到 Google 授权页面' })
  async googleLogin() {
    // 此方法会自动重定向到 Google 授权页面
  }

  private oauthCallbackRedirectUrl(token: string): string {
    // H5 承接页（/auth/callback）：读 token → 写本地 → 同步账号语言 → 进入开户流程
    const frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:5173';
    return `${frontendUrl}/auth/callback?token=${encodeURIComponent(token)}`;
  }

  @Public()
  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  @ApiOperation({ summary: 'Google 登录回调' })
  @ApiResponse({ status: 200, description: '登录成功' })
  async googleCallback(@Req() req, @Res() res) {
    const result = req.user;
    // 重定向到前端承接页，携带 token
    return res.redirect(this.oauthCallbackRedirectUrl(result.token));
  }

  @Public()
  @Get('facebook')
  @UseGuards(AuthGuard('facebook'))
  @ApiOperation({ summary: 'Facebook 登录' })
  @ApiResponse({ status: 302, description: '重定向到 Facebook 授权页面' })
  async facebookLogin() {
    // 此方法会自动重定向到 Facebook 授权页面
  }

  @Public()
  @Get('facebook/callback')
  @UseGuards(AuthGuard('facebook'))
  @ApiOperation({ summary: 'Facebook 登录回调' })
  @ApiResponse({ status: 200, description: '登录成功' })
  async facebookCallback(@Req() req, @Res() res) {
    const result = req.user;
    // 重定向到前端承接页，携带 token
    return res.redirect(this.oauthCallbackRedirectUrl(result.token));
  }
}
