import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RedisService } from '../../redis/redis.service';
import { EmailRecordEntity } from '../entities/email-record.entity';

/** 脱敏内容摘要（验证码本体绝不落库/不落日志） */
const EMAIL_CONTENT_MASKED = '【JPM】邮箱验证码 ***，10 分钟内有效，请勿泄露给他人。';
const EMAIL_CHANNEL = '内置邮件通道';

@Injectable()
export class EmailService {
  constructor(
    private redisService: RedisService,
    private configService: ConfigService,
    @InjectRepository(EmailRecordEntity)
    private readonly emailRecordRepository: Repository<EmailRecordEntity>,
  ) {}

  private getFixedCode(): string | null {
    const enabled = this.configService.get<string>('ENABLE_FIXED_EMAIL_CODE', 'true');

    if (enabled !== 'true') {
      return null;
    }

    return this.configService.get<string>('FIXED_EMAIL_CODE', '123456');
  }

  /**
   * 生成6位随机验证码
   */
  private generateCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * 发送邮箱验证码（发送成功与失败均落一条 email_records 记录，记录动作不阻塞主流程）
   * @param email 邮箱地址
   * @param scene 业务场景：register/bindEmail/withdrawVerify 等
   */
  async sendEmail(email: string, scene = 'register'): Promise<string> {
    try {
      const code = await this.doSendEmail(email);
      void this.recordSendResult(email, scene, 1, null);
      return code;
    } catch (error) {
      void this.recordSendResult(email, scene, 0, error?.['message'] ?? String(error));
      throw error;
    }
  }

  private async doSendEmail(email: string): Promise<string> {
    const fixedCode = this.getFixedCode();

    if (fixedCode) {
      return fixedCode;
    }

    // 检查是否频繁发送
    const cacheKey = `email:${email}`;
    const existingCode = await this.redisService.get(cacheKey);

    if (existingCode) {
      throw new BadRequestException({
        code: 'EMAIL_CODE_TOO_FREQUENT',
        message: '验证码已发送，请稍后再试',
      });
    }

    // 生成验证码
    const code = this.generateCode();

    // TODO: 接入真实邮件服务商。不要在生产日志中暴露验证码。
    // await this.sendEmailToProvider(email, code);

    // 将验证码存入缓存，有效期5分钟（300秒）
    await this.redisService.set(cacheKey, code, 300);
    return code;
  }

  /**
   * 落邮件发送记录（try-catch 包裹，任何失败仅静默，绝不阻塞发送/登录主流程）
   */
  private async recordSendResult(email: string, scene: string, status: number, failReason: string | null): Promise<void> {
    try {
      await this.emailRecordRepository.insert({
        userId: null,
        email: email.slice(0, 128),
        scene: (scene || 'register').slice(0, 32),
        content: EMAIL_CONTENT_MASKED,
        channel: EMAIL_CHANNEL,
        status,
        failReason: failReason ? String(failReason).slice(0, 250) : null,
      });
    } catch {
      // 发送记录落库失败不影响主流程
    }
  }

  /**
   * 验证邮箱验证码
   * @param email 邮箱地址
   * @param code 验证码
   */
  async verifyEmail(email: string, code: string): Promise<boolean> {
    const fixedCode = this.getFixedCode();

    if (fixedCode && code === fixedCode) {
      return true;
    }

    const cacheKey = `email:${email}`;
    const cachedCode = await this.redisService.get(cacheKey);

    if (!cachedCode) {
      throw new BadRequestException({ code: 'EMAIL_CODE_EXPIRED', message: '验证码已过期或不存在' });
    }

    if (cachedCode !== code) {
      throw new BadRequestException({ code: 'EMAIL_CODE_INVALID', message: '验证码错误' });
    }

    // 验证成功后删除验证码
    await this.redisService.del(cacheKey);
    return true;
  }

  async assertEmailCode(email: string, code: string): Promise<boolean> {
    const fixedCode = this.getFixedCode();

    if (fixedCode && code === fixedCode) {
      return true;
    }

    const cacheKey = `email:${email}`;
    const cachedCode = await this.redisService.get(cacheKey);

    if (!cachedCode) {
      throw new BadRequestException({ code: 'EMAIL_CODE_EXPIRED', message: '验证码已过期或不存在' });
    }

    if (cachedCode !== code) {
      throw new BadRequestException({ code: 'EMAIL_CODE_INVALID', message: '验证码错误' });
    }

    return true;
  }

  /**
   * 调用第三方邮件服务商发送邮件（示例）
   * 实际使用时需要替换为真实的邮件服务商SDK
   */
  private async sendEmailToProvider(email: string, code: string): Promise<void> {
    // 示例：使用 Nodemailer
    // const transporter = nodemailer.createTransport({
    //   host: 'smtp.example.com',
    //   port: 587,
    //   secure: false,
    //   auth: {
    //     user: 'your-email@example.com',
    //     pass: 'your-password'
    //   }
    // });
    //
    // await transporter.sendMail({
    //   from: '"Your App" <noreply@example.com>',
    //   to: email,
    //   subject: '登录验证码',
    //   html: `<p>您的验证码是：<strong>${code}</strong>，有效期5分钟。</p>`
    // });
  }
}
