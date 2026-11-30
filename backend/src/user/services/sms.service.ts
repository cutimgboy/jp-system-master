import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RedisService } from '../../redis/redis.service';
import { SmsRecordEntity } from '../entities/sms-record.entity';

/** 脱敏模板内容摘要（验证码本体绝不落库/不落日志） */
const SMS_CONTENT_MASKED = '【JPM】验证码 ***，10 分钟内有效，请勿泄露给他人。';
const SMS_CHANNEL = '内置短信通道';

@Injectable()
export class SmsService {
  constructor(
    private redisService: RedisService,
    private configService: ConfigService,
    @InjectRepository(SmsRecordEntity)
    private readonly smsRecordRepository: Repository<SmsRecordEntity>,
  ) {}

  private getFixedCode(): string | null {
    const enabled = this.configService.get<string>('ENABLE_FIXED_SMS_CODE', 'true');

    if (enabled !== 'true') {
      return null;
    }

    return this.configService.get<string>('FIXED_SMS_CODE', '123456');
  }

  /**
   * 生成6位随机验证码
   */
  private generateCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * 发送短信验证码（发送成功与失败均落一条 sms_records 记录，记录动作不阻塞主流程）
   * @param phone 手机号
   * @param scene 验证码场景：register/login/withdraw/bindPhone/resetPwd/changePwd
   */
  async sendSms(phone: string, scene = 'login'): Promise<string> {
    try {
      const code = await this.doSendSms(phone);
      void this.recordSendResult(phone, scene, 1, null);
      return code;
    } catch (error) {
      void this.recordSendResult(phone, scene, 0, error?.['message'] ?? String(error));
      throw error;
    }
  }

  private async doSendSms(phone: string): Promise<string> {
    const fixedCode = this.getFixedCode();

    if (fixedCode) {
      return fixedCode;
    }

    const cacheKey = `sms:${phone}`;
    const existingCode = await this.redisService.get(cacheKey);

    if (existingCode) {
      throw new BadRequestException({
        code: 'SMS_CODE_TOO_FREQUENT',
        message: '验证码已发送，请稍后再试',
      });
    }

    const code = this.generateCode();

    // TODO: 接入真实短信服务商。不要在接口响应或生产日志中暴露验证码。
    // await this.sendSmsToProvider(phone, code);

    await this.redisService.set(cacheKey, code, 300);
    return code;
  }

  /**
   * 落短信发送记录（try-catch 包裹，任何失败仅静默，绝不阻塞发送/登录主流程）
   */
  private async recordSendResult(phone: string, scene: string, status: number, failReason: string | null): Promise<void> {
    try {
      await this.smsRecordRepository.insert({
        userId: null,
        phone: phone.slice(0, 32),
        scene: (scene || 'login').slice(0, 32),
        content: SMS_CONTENT_MASKED,
        channel: SMS_CHANNEL,
        status,
        failReason: failReason ? String(failReason).slice(0, 250) : null,
      });
    } catch {
      // 发送记录落库失败不影响主流程
    }
  }

  /**
   * 验证短信验证码
   * @param phone 手机号
   * @param code 验证码
   */
  async verifySms(phone: string, code: string): Promise<boolean> {
    const fixedCode = this.getFixedCode();

    if (fixedCode && code === fixedCode) {
      return true;
    }

    const cacheKey = `sms:${phone}`;
    const cachedCode = await this.redisService.get(cacheKey);

    if (!cachedCode) {
      throw new BadRequestException({ code: 'SMS_CODE_EXPIRED', message: '验证码已过期或不存在' });
    }

    if (cachedCode !== code) {
      throw new BadRequestException({ code: 'SMS_CODE_INVALID', message: '验证码错误' });
    }

    // 验证成功后删除验证码
    await this.redisService.del(cacheKey);
    return true;
  }

  async assertSmsCode(phone: string, code: string): Promise<boolean> {
    const fixedCode = this.getFixedCode();

    if (fixedCode && code === fixedCode) {
      return true;
    }

    const cacheKey = `sms:${phone}`;
    const cachedCode = await this.redisService.get(cacheKey);

    if (!cachedCode) {
      throw new BadRequestException({ code: 'SMS_CODE_EXPIRED', message: '验证码已过期或不存在' });
    }

    if (cachedCode !== code) {
      throw new BadRequestException({ code: 'SMS_CODE_INVALID', message: '验证码错误' });
    }

    return true;
  }

  /**
   * 调用第三方短信服务商发送短信（示例）
   * 实际使用时需要替换为真实的短信服务商SDK
   */
  private async sendSmsToProvider(phone: string, code: string): Promise<void> {
    // 示例：阿里云短信服务
    // const client = new AliSmsClient(config);
    // await client.sendSms({
    //   phoneNumbers: phone,
    //   signName: '您的签名',
    //   templateCode: 'SMS_123456',
    //   templateParam: JSON.stringify({ code })
    // });
  }
}
