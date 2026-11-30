import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { AdminAlertEntity } from './entities/admin-alert.entity';
import { NotifySendLogEntity } from './entities/notify-send-log.entity';
import { NotifyDeadLetterEntity } from './entities/notify-dead-letter.entity';
import { NotifyConfigEntity } from './entities/notify-config.entity';
import { StaffAlertService } from './alert.service';
import { AlertConfigService } from './alert-config.service';
import { HeartbeatMonitorService } from './heartbeat-monitor.service';
import { AlertLevel } from './alert.types';

/**
 * 后台事件通知控制器（/admin/alerts，RBAC 默认映射 system 模块）：
 * GET 需 system:read，POST 需 system:write；test-emit 供本地联调验证链路
 */
@ApiTags('后台-事件通知')
@ApiBearerAuth()
@Controller('admin/alerts')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AlertController {
  constructor(
    @InjectRepository(AdminAlertEntity)
    private readonly alertRepository: Repository<AdminAlertEntity>,
    @InjectRepository(NotifySendLogEntity)
    private readonly sendLogRepository: Repository<NotifySendLogEntity>,
    @InjectRepository(NotifyDeadLetterEntity)
    private readonly deadLetterRepository: Repository<NotifyDeadLetterEntity>,
    private readonly staffAlerts: StaffAlertService,
    private readonly alertConfig: AlertConfigService,
    private readonly heartbeat: HeartbeatMonitorService,
  ) {}

  /** 告警事件列表（status/level/module 过滤，按 id 倒序，默认每页 50 条） */
  @Get()
  @ApiOperation({ summary: '后台告警事件列表（支持 status/level/module 过滤）' })
  async list(
    @Query('status') status?: string,
    @Query('level') level?: string,
    @Query('module') module?: string,
    @Query('page') page?: string,
  ) {
    const pageNum = Math.max(1, parseInt(page ?? '1', 10) || 1);
    const pageSize = 50;
    const qb = this.alertRepository.createQueryBuilder('a');
    if (status) qb.andWhere('a.status = :status', { status });
    if (level) qb.andWhere('a.level = :level', { level });
    if (module) qb.andWhere('a.module = :module', { module });
    qb.orderBy('a.id', 'DESC')
      .skip((pageNum - 1) * pageSize)
      .take(pageSize);
    const items = await qb.getMany();
    const total = await qb.getCount();
    return {
      data: { items, total, page: pageNum, pageSize },
      code: 0,
      msg: '请求成功',
    };
  }

  /** 单条告警的发送流水 + 死信记录 */
  @Get(':id/logs')
  @ApiOperation({ summary: '告警事件发送流水与死信明细' })
  async logs(@Param('id') id: string) {
    const alertId = parseInt(id, 10);
    const [sendLogs, deadLetters] = await Promise.all([
      this.sendLogRepository.find({ where: { alertId }, order: { id: 'DESC' } }),
      this.deadLetterRepository.find({ where: { alertId }, order: { id: 'DESC' } }),
    ]);
    return {
      data: { sendLogs, deadLetters },
      code: 0,
      msg: '请求成功',
    };
  }

  /** 通知配置列表（后台配置页，不走缓存） */
  @Get('config')
  @ApiOperation({ summary: '通知配置列表（notify_configs 全量）' })
  async getConfigs() {
    const items = await this.alertConfig.getAllConfigs();
    return { data: { items }, code: 0, msg: '请求成功' };
  }

  /** 写入通知配置（upsert 单键，写后立即失效内存缓存热生效） */
  @Put('config/:key')
  @ApiOperation({ summary: '更新通知配置（global/channels/routes/events/templates）' })
  async putConfig(
    @CurrentUser() admin: Record<string, unknown> | undefined,
    @Param('key') key: string,
    @Body() body: { value?: Record<string, unknown>; remark?: string },
  ) {
    if (!(AlertConfigService.WRITABLE_KEYS as readonly string[]).includes(key)) {
      return { data: null, code: 400, msg: `非法配置键: ${key}` };
    }
    if (!body?.value || typeof body.value !== 'object' || Array.isArray(body.value)) {
      return { data: null, code: 400, msg: 'value 必须是 JSON 对象' };
    }
    const updatedBy =
      (admin?.['staffName'] as string) ?? (admin?.['username'] as string) ?? (admin?.['name'] as string) ?? null;
    const row = await this.alertConfig.updateConfig(key, body.value, updatedBy, body.remark);
    return { data: row, code: 0, msg: '配置已保存并热生效' };
  }

  /** 心跳快照（注册表任务最后心跳与超期状态，E24 可视化） */
  @Get('heartbeat')
  @ApiOperation({ summary: '定时任务心跳快照' })
  async heartbeatSnapshot() {
    return { data: { items: await this.heartbeat.snapshot() }, code: 0, msg: '请求成功' };
  }

  /** 发送流水分页查询（alertId/channel/status 过滤） */
  @Get('send-logs')
  @ApiOperation({ summary: '发送流水列表（分页 + 过滤）' })
  async sendLogs(
    @Query('alertId') alertId?: string,
    @Query('channel') channel?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const pageNum = Math.max(1, parseInt(page ?? '1', 10) || 1);
    const size = Math.min(200, Math.max(1, parseInt(pageSize ?? '50', 10) || 50));
    const qb = this.sendLogRepository.createQueryBuilder('l');
    const parsedAlertId = parseInt(alertId ?? '', 10);
    if (Number.isFinite(parsedAlertId)) qb.andWhere('l.alertId = :alertId', { alertId: parsedAlertId });
    if (channel) qb.andWhere('l.channel = :channel', { channel });
    if (status) qb.andWhere('l.status = :status', { status });
    qb.orderBy('l.id', 'DESC').skip((pageNum - 1) * size).take(size);
    const items = await qb.getMany();
    const total = await qb.getCount();
    return { data: { items, total, page: pageNum, pageSize: size }, code: 0, msg: '请求成功' };
  }

  /** 死信列表（分页 + resolved/channel 过滤） */
  @Get('dead-letters')
  @ApiOperation({ summary: '死信列表（分页 + 过滤）' })
  async deadLetters(
    @Query('resolved') resolved?: string,
    @Query('channel') channel?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const pageNum = Math.max(1, parseInt(page ?? '1', 10) || 1);
    const size = Math.min(200, Math.max(1, parseInt(pageSize ?? '50', 10) || 50));
    const qb = this.deadLetterRepository.createQueryBuilder('d');
    if (resolved === 'true') qb.andWhere('d.resolvedAt IS NOT NULL');
    if (resolved === 'false') qb.andWhere('d.resolvedAt IS NULL');
    if (channel) qb.andWhere('d.channel = :channel', { channel });
    qb.orderBy('d.id', 'DESC').skip((pageNum - 1) * size).take(size);
    const items = await qb.getMany();
    const total = await qb.getCount();
    return { data: { items, total, page: pageNum, pageSize: size }, code: 0, msg: '请求成功' };
  }

  /** 死信结案（人工补发后写 resolved_at） */
  @Post('dead-letters/:id/resolve')
  @ApiOperation({ summary: '死信结案（写 resolved_at）' })
  async resolveDeadLetter(@Param('id', ParseIntPipe) id: number) {
    const row = await this.deadLetterRepository.findOne({ where: { id } });
    if (!row) return { data: null, code: 404, msg: '死信记录不存在' };
    if (row.resolvedAt) return { data: row, code: 0, msg: '该死信已结案' };
    row.resolvedAt = new Date();
    await this.deadLetterRepository.save(row);
    return { data: row, code: 0, msg: '死信已结案' };
  }

  /** 测试发送（dev 联调）：直接走 emit 全链路（normalize → 去重 → 落库 → 入队） */
  @Post('test-emit')
  @ApiOperation({ summary: '测试发送一条后台告警事件（联调用）' })
  async testEmit(
    @Body()
    body: {
      module?: string;
      eventType?: string;
      level?: AlertLevel;
      title?: string;
      summary?: string;
      payload?: Record<string, unknown>;
      dedupKey?: string;
      recoverOf?: string;
      needApproval?: boolean;
      mentionRoles?: string[];
    },
  ) {
    await this.staffAlerts.emit({
      module: body?.module ?? 'system',
      eventType: body?.eventType ?? 'test.event',
      level: body?.level ?? 'P1',
      title: body?.title ?? '测试告警',
      summary: body?.summary ?? '',
      payload: body?.payload ?? {},
      dedupKey: body?.dedupKey ?? body?.eventType ?? 'test.event',
      recoverOf: body?.recoverOf,
      occurredAt: new Date(),
      needApproval: body?.needApproval,
      mentionRoles: body?.mentionRoles,
    });
    return {
      data: { emitted: true },
      code: 0,
      msg: '请求成功',
    };
  }
}
