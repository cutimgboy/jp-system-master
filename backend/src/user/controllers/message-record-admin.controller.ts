import { Controller, Get, Post, Param, ParseIntPipe, NotFoundException, Query, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { Roles } from '../decorators/roles.decorator';
import { SmsRecordEntity } from '../entities/sms-record.entity';
import { EmailRecordEntity } from '../entities/email-record.entity';
import { SmsService } from '../services/sms.service';
import { EmailService } from '../services/email.service';

const ok = (data: unknown, msg = '请求成功') => ({ data, code: 0, msg });

/** 时间统一格式化为 YYYY-MM-DD HH:mm:ss（与后台列表展示口径一致） */
const formatTime = (value: Date | null | undefined): string => {
  if (!value) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
};

/**
 * 管理端消息管理（短信 / 邮件发送记录）
 * 数据来源 sms_records / email_records（验证码发送流水，成功与失败均落库）。
 * 仅读最近 N 条（默认 200，上限 500），前端再做场景/状态筛选。
 */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class MessageRecordAdminController {
  constructor(
    @InjectRepository(SmsRecordEntity)
    private readonly smsRecordRepository: Repository<SmsRecordEntity>,
    @InjectRepository(EmailRecordEntity)
    private readonly emailRecordRepository: Repository<EmailRecordEntity>,
    private readonly smsService: SmsService,
    private readonly emailService: EmailService,
  ) {}

  /** 短信发送记录：GET /admin/sms-records?limit=200 */
  @Get('sms-records')
  async listSmsRecords(@Query('limit') limit?: string) {
    const take = Math.min(Math.max(Number(limit) || 200, 1), 500);
    const rows = await this.smsRecordRepository.find({ order: { createTime: 'DESC' }, take });
    return ok(
      rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        phone: row.phone,
        scene: row.scene,
        content: row.content,
        channel: row.channel,
        status: row.status,
        failReason: row.failReason,
        createTime: formatTime(row.createTime),
      })),
    );
  }

  /** 邮件发送记录：GET /admin/email-records?limit=200 */
  @Get('email-records')
  async listEmailRecords(@Query('limit') limit?: string) {
    const take = Math.min(Math.max(Number(limit) || 200, 1), 500);
    const rows = await this.emailRecordRepository.find({ order: { createTime: 'DESC' }, take });
    return ok(
      rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        email: row.email,
        scene: row.scene,
        content: row.content,
        channel: row.channel,
        status: row.status,
        failReason: row.failReason,
        createTime: formatTime(row.createTime),
      })),
    );
  }

  /**
   * 重发短信验证码：POST /admin/sms-records/:id/resend
   * 按原记录手机号/场景重新触发一次发送（独立计费口径：新发送按一次正常短信计费，不与原记录合并）；
   * 发送流水由服务异步落库，前端重发后刷新列表即可看到新记录。
   */
  @Post('sms-records/:id/resend')
  async resendSms(@Param('id', ParseIntPipe) id: number) {
    const row = await this.smsRecordRepository.findOne({ where: { id } });
    if (!row) throw new NotFoundException('短信发送记录不存在');
    await this.smsService.sendSms(row.phone, row.scene);
    return ok({ resent: true, sourceId: row.id, phone: row.phone, scene: row.scene });
  }

  /**
   * 重发邮件验证码：POST /admin/email-records/:id/resend
   * 按原记录邮箱/场景重新触发一次发送（独立计费口径：新发送按一次正常邮件计费，不与原记录合并）；
   * 发送流水由服务异步落库，前端重发后刷新列表即可看到新记录。
   */
  @Post('email-records/:id/resend')
  async resendEmail(@Param('id', ParseIntPipe) id: number) {
    const row = await this.emailRecordRepository.findOne({ where: { id } });
    if (!row) throw new NotFoundException('邮件发送记录不存在');
    await this.emailService.sendEmail(row.email, row.scene);
    return ok({ resent: true, sourceId: row.id, email: row.email, scene: row.scene });
  }
}
