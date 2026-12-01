import { Controller, Get, Put, Post, Body, Param, Query, UseGuards, NotFoundException, BadRequestException, ParseIntPipe } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual, In } from 'typeorm';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { UserEntity } from '../user/entities/user.entity';
import { UserAccountOpenEntity } from '../user/entities/user-account-open.entity';
import { PushTemplateEntity } from './entities/push-template.entity';
import { PushRecordEntity } from './entities/push-record.entity';
import { ScheduledBroadcastEntity } from './entities/scheduled-broadcast.entity';
import { NotificationService, BroadcastAudience } from './notification.service';
import { BroadcastQueueService } from './broadcast-queue.service';
import { APP_LANGUAGES } from '../common/app-languages';
import { WEB_JUMP_LABEL, isValidWebJumpPage } from './notification-jump';

/** 推送模板多语言集合（与 APP 全量 18 语一致，英语为兜底语言；my/ph 等旧无效码不再收） */
const SUPPORTED_LANGS = [...APP_LANGUAGES];

/** APP 跳转页面中文标注（与 admin 端 JUMP_PAGE_OPTIONS 保持一致） */
export const JUMP_PAGE_LABEL: Record<string, string> = {
  home: 'APP 首页（启动默认页）',
  market: '行情列表',
  trade: '交易下单页（品种详情，可配 jumpParams.code 定位品种）',
  orders: '持仓与订单页',
  assets: '我的资产（资金记录）',
  deposit: '充值页',
  withdraw: '提现页',
  invite: '邀请返佣（推广中心）',
  newbie: '新手任务中心',
  challenge: '交易进阶挑战',
  checkin: '每日签到',
  kyc: '实名认证',
  'profile/security': '账户与安全（修改密码）',
};

/** 人群类型中文描述（scheduled 列表展示用） */
const AUDIENCE_TYPE_TEXT: Record<string, string> = {
  all: '全部注册用户',
  demo: '模拟交易用户（未入金）',
  deposited: '入金用户',
  real_traders: '真实交易用户',
  country: '国家/地区用户',
  custom: '自定义用户',
};

const toWebJumpLabel = (value: string | null | undefined): string | null => {
  if (!value) return null;
  if (value === 'none') return '不跳转（仅查看消息）';
  return WEB_JUMP_LABEL[value] ?? value;
};

const toDto = (template: PushTemplateEntity) => ({
  id: template.id,
  templateCode: template.templateCode,
  sceneGroup: template.sceneGroup,
  triggerType: template.triggerType || 'auto',
  nameCn: template.nameCn,
  nameVi: template.nameVi,
  titleI18n: safeParse(template.titleI18n),
  bodyI18n: safeParse(template.bodyI18n),
  jumpPage: template.jumpPage,
  jumpPageLabel: JUMP_PAGE_LABEL[template.jumpPage] ?? template.jumpPage,
  jumpPageWeb: template.jumpPageWeb,
  jumpPageWebLabel: toWebJumpLabel(template.jumpPageWeb),
  jumpParams: template.jumpParams ? safeParse(template.jumpParams) : null,
  variables: template.variables ? safeParse(template.variables) : [],
  channelSwitch: safeParse(template.channelSwitch),
  isEnabled: Boolean(template.isEnabled),
  freqPerDay: template.freqPerDay,
  updateTime: template.updateTime,
});

/**
 * 列表摘要：剔除体积大头（18 语标题/正文全文 titleI18n/bodyI18n 与 jumpParams），
 * 仅保留三语标题预览；响应体积从 ~183KB 降至 ~20KB。
 * 编辑弹窗与群发多语言预览需要全量文案时，用 GET /admin/notifications/templates/:code 按需取详情。
 */
const toSummary = (template: PushTemplateEntity) => {
  const titleI18n = safeParse<Record<string, string>>(template.titleI18n);
  const fallbackTitle = titleI18n?.en ?? titleI18n?.['zh-CN'] ?? '';
  return {
    id: template.id,
    templateCode: template.templateCode,
    sceneGroup: template.sceneGroup,
    triggerType: template.triggerType || 'auto',
    nameCn: template.nameCn,
    nameVi: template.nameVi,
    titlePreview: {
      'zh-CN': titleI18n?.['zh-CN'] ?? fallbackTitle,
      en: titleI18n?.en ?? fallbackTitle,
      vi: titleI18n?.vi ?? fallbackTitle,
    },
    jumpPage: template.jumpPage,
    jumpPageLabel: JUMP_PAGE_LABEL[template.jumpPage] ?? template.jumpPage,
    jumpPageWeb: template.jumpPageWeb,
    jumpPageWebLabel: toWebJumpLabel(template.jumpPageWeb),
    variables: template.variables ? safeParse(template.variables) : [],
    channelSwitch: safeParse(template.channelSwitch),
    isEnabled: Boolean(template.isEnabled),
    freqPerDay: template.freqPerDay,
    updateTime: template.updateTime,
  };
};

function safeParse<T = unknown>(text: string | null | undefined): T {
  try {
    return (JSON.parse(text || 'null') ?? null) as T;
  } catch {
    return null as T;
  }
}

/**
 * 管理端消息管理（APP 推送）：
 * - 推送模板：多语言编辑 / 启停 / 频控 / 通道开关
 * - 发送记录：筛选 / 统计
 * - 测试发送 / 运营群发
 */
@Controller('admin/notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class NotificationAdminController {
  constructor(
    @InjectRepository(PushTemplateEntity)
    private readonly templateRepository: Repository<PushTemplateEntity>,
    @InjectRepository(PushRecordEntity)
    private readonly recordRepository: Repository<PushRecordEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(UserAccountOpenEntity)
    private readonly accountOpenRepository: Repository<UserAccountOpenEntity>,
    @InjectRepository(ScheduledBroadcastEntity)
    private readonly scheduledRepository: Repository<ScheduledBroadcastEntity>,
    private readonly notificationService: NotificationService,
    private readonly broadcastQueue: BroadcastQueueService,
  ) {}

  /** 模板列表：GET /admin/notifications/templates?triggerType=auto|manual&sceneGroup=xxx[&detail=1] */
  @Get('templates')
  async listTemplates(@Query() query: Record<string, string>) {
    const where: Record<string, string> = {};
    if (query.triggerType) where.triggerType = query.triggerType;
    if (query.sceneGroup) where.sceneGroup = query.sceneGroup;
    const templates = await this.templateRepository.find({ where, order: { id: 'ASC' } });
    // 默认返回摘要；detail=1 兼容返回全量（含 18 语标题/正文）
    const items = query.detail === '1' ? templates.map(toDto) : templates.map(toSummary);
    return { code: 0, msg: '请求成功', data: items };
  }

  /**
   * 新建人工群发模板：POST /admin/notifications/templates
   * body: { templateCode, nameCn, nameVi?, titleI18n, bodyI18n, jumpPage?, variables?, freqPerDay?, channelSwitch?, isEnabled? }
   * 人工模板固定 triggerType='manual'、sceneGroup='manual'，仅运营群发可用
   */
  @Post('templates')
  async createTemplate(@Body() body: Record<string, unknown>) {
    const code = String(body.templateCode ?? '').trim();
    if (!/^[a-zA-Z][a-zA-Z0-9_]{1,62}$/.test(code)) {
      throw new BadRequestException('模板编码须为 2~63 位字母开头（可含数字/下划线）');
    }
    const exists = await this.templateRepository.findOne({ where: { templateCode: code } });
    if (exists) throw new BadRequestException(`模板编码 ${code} 已存在`);

    const nameCn = String(body.nameCn ?? '').trim();
    if (!nameCn) throw new BadRequestException('模板名称（中文）必填');

    const titleI18n = this.validateI18n(body.titleI18n);
    if (!titleI18n.en) {
      throw new BadRequestException('推送标题（英语）必填，其他语言未填写时将使用英语内容');
    }
    const bodyI18n = this.validateI18n(body.bodyI18n);
    if (!bodyI18n.en) {
      throw new BadRequestException('推送内容（英语）必填，其他语言未填写时将使用英语内容');
    }

    let freqPerDay = 0;
    if (body.freqPerDay !== undefined) {
      const value = Number(body.freqPerDay);
      if (!Number.isInteger(value) || value < 0 || value > 100) {
        throw new BadRequestException('每日频控须为 0 ~ 100 的整数（0 = 不限）');
      }
      freqPerDay = value;
    }

    const jumpPageWeb = String(body.jumpPageWeb ?? '').trim();
    if (!isValidWebJumpPage(jumpPageWeb)) {
      throw new BadRequestException('Web 端跳转页面不正确');
    }

    const template = this.templateRepository.create({
      templateCode: code,
      sceneGroup: 'manual',
      triggerType: 'manual',
      nameCn: nameCn.slice(0, 100),
      nameVi: String(body.nameVi ?? nameCn).slice(0, 100),
      titleI18n: JSON.stringify(titleI18n),
      bodyI18n: JSON.stringify(bodyI18n),
      jumpPage: String(body.jumpPage || 'home').slice(0, 50),
      jumpPageWeb: jumpPageWeb || null,
      jumpParams:
        body.jumpParams && typeof body.jumpParams === 'object' && Object.keys(body.jumpParams).length
          ? JSON.stringify(body.jumpParams)
          : null,
      variables: Array.isArray(body.variables) && body.variables.length ? JSON.stringify(body.variables) : null,
      channelSwitch: JSON.stringify(
        body.channelSwitch && typeof body.channelSwitch === 'object' ? body.channelSwitch : { push: true, inbox: true },
      ),
      isEnabled: body.isEnabled === false ? 0 : 1,
      freqPerDay,
    });
    const saved = await this.templateRepository.save(template);
    return { code: 0, msg: '请求成功', data: toDto(saved) };
  }

  /** 删除人工群发模板：DELETE /admin/notifications/templates/:code（系统自动模板不可删除） */
  @Post('templates/:code/delete')
  async deleteTemplate(@Param('code') code: string) {
    const template = await this.templateRepository.findOne({ where: { templateCode: code } });
    if (!template) throw new NotFoundException('推送模板不存在');
    if ((template.triggerType || 'auto') !== 'manual') {
      throw new BadRequestException('系统自动推送模板不可删除，仅可编辑或停用');
    }
    await this.templateRepository.remove(template);
    return { code: 0, msg: '请求成功', data: { deleted: code } };
  }

  /** 模板详情：GET /admin/notifications/templates/:code */
  @Get('templates/:code')
  async getTemplate(@Param('code') code: string) {
    const template = await this.templateRepository.findOne({ where: { templateCode: code } });
    if (!template) throw new NotFoundException('推送模板不存在');
    return { code: 0, msg: '请求成功', data: toDto(template) };
  }

  /**
   * 更新模板（多语言文案/跳转/启停/频控/通道）：
   * PUT /admin/notifications/templates/:code
   * body: { titleI18n?, bodyI18n?, jumpPage?, jumpParams?, isEnabled?, freqPerDay?, channelSwitch?, nameCn?, nameVi? }
   */
  @Put('templates/:code')
  async updateTemplate(@Param('code') code: string, @Body() body: Record<string, unknown>) {
    const template = await this.templateRepository.findOne({ where: { templateCode: code } });
    if (!template) throw new NotFoundException('推送模板不存在');

    if (body.titleI18n !== undefined) {
      const titleI18n = this.validateI18n(body.titleI18n);
      if (!titleI18n.en) {
        throw new BadRequestException('推送标题（英语）必填，其他语言未填写时将使用英语内容');
      }
      template.titleI18n = JSON.stringify(titleI18n);
    }
    if (body.bodyI18n !== undefined) {
      const i18n = this.validateI18n(body.bodyI18n);
      if (!i18n.en) {
        throw new BadRequestException('推送内容（英语）必填，其他语言未填写时将使用英语内容');
      }
      template.bodyI18n = JSON.stringify(i18n);
    }
    if (body.jumpPage !== undefined) template.jumpPage = String(body.jumpPage || 'home').slice(0, 50);
    if (body.jumpPageWeb !== undefined) {
      const jumpPageWeb = String(body.jumpPageWeb ?? '').trim();
      if (!isValidWebJumpPage(jumpPageWeb)) {
        throw new BadRequestException('Web 端跳转页面不正确');
      }
      template.jumpPageWeb = jumpPageWeb || null;
    }
    if (body.jumpParams !== undefined) {
      template.jumpParams =
        body.jumpParams && typeof body.jumpParams === 'object' && Object.keys(body.jumpParams).length
          ? JSON.stringify(body.jumpParams)
          : null;
    }
    if (body.isEnabled !== undefined) template.isEnabled = body.isEnabled ? 1 : 0;
    if (body.freqPerDay !== undefined) {
      const value = Number(body.freqPerDay);
      if (!Number.isInteger(value) || value < 0 || value > 100) {
        throw new BadRequestException('每日频控须为 0 ~ 100 的整数（0 = 不限）');
      }
      template.freqPerDay = value;
    }
    if (body.channelSwitch !== undefined) {
      template.channelSwitch = JSON.stringify(body.channelSwitch);
    }
    if (body.nameCn !== undefined) template.nameCn = String(body.nameCn).slice(0, 100);
    if (body.nameVi !== undefined) template.nameVi = String(body.nameVi).slice(0, 100);

    const saved = await this.templateRepository.save(template);
    return { code: 0, msg: '请求成功', data: toDto(saved) };
  }

  /**
   * 发送记录列表：GET /admin/notifications/records
   * query: sceneGroup / templateCode / status / userId / start / end / page / pageSize
   */
  @Get('records')
  async listRecords(@Query() query: Record<string, string>) {
    const page = Math.max(Number(query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(query.pageSize) || 20, 1), 100);
    const qb = this.recordRepository.createQueryBuilder('r');

    if (query.sceneGroup) qb.andWhere('r.sceneGroup = :sceneGroup', { sceneGroup: query.sceneGroup });
    if (query.templateCode) qb.andWhere('r.templateCode = :templateCode', { templateCode: query.templateCode });
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    if (query.triggerType) qb.andWhere('r.triggerType = :triggerType', { triggerType: query.triggerType });
    if (query.userId) qb.andWhere('r.userId = :userId', { userId: Number(query.userId) });
    if (query.start) qb.andWhere('r.createTime >= :start', { start: `${query.start} 00:00:00` });
    if (query.end) qb.andWhere('r.createTime <= :end', { end: `${query.end} 23:59:59` });

    qb.orderBy('r.createTime', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [rows, total] = await qb.getManyAndCount();

    // 关联用户昵称
    const userIds = [...new Set(rows.map((row) => row.userId))];
    let nicknameById = new Map<number, string>();
    if (userIds.length) {
      const idList = userIds.length > 500 ? userIds.slice(0, 500) : userIds;
      const users = await this.userRepository.find({ where: { id: In(idList) } });
      nicknameById = new Map(users.map((user) => [user.id, user.nickname ?? `用户${user.id}`]));
    }

    return {
      code: 0,
      msg: '请求成功',
      data: {
        total,
        page,
        pageSize,
        items: rows.map((row) => ({
          id: row.id,
          userId: row.userId,
          nickname: nicknameById.get(row.userId) ?? `用户${row.userId}`,
          templateCode: row.templateCode,
          sceneGroup: row.sceneGroup,
          title: row.title,
          body: row.body,
          language: row.language,
          jumpPage: row.jumpPage,
          triggerType: row.triggerType,
          relatedNo: row.relatedNo,
          status: row.status,
          failReason: row.failReason,
          readAt: row.readAt,
          createTime: row.createTime,
        })),
      },
    };
  }

  /**
   * 人工单发站内信（admin 用户详情-发送站内信）：POST /admin/notifications/users/:id/messages
   * body: { title, content, jumpPage?, jumpParams? }
   * 落 push_records(triggerType=manual) + user_messages，APP 消息中心必达
   */
  @Post('users/:id/messages')
  async sendUserMessage(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      title?: string;
      content?: string;
      jumpPage?: string;
      jumpPageWeb?: string;
      jumpParams?: Record<string, unknown>;
    },
  ) {
    const title = String(body.title ?? '').trim();
    const content = String(body.content ?? '').trim();
    if (!title) throw new BadRequestException('标题必填');
    if (title.length > 100) throw new BadRequestException('标题不能超过 100 字');
    if (!content) throw new BadRequestException('内容必填');
    if (content.length > 1000) throw new BadRequestException('内容不能超过 1000 字');
    const jumpPage = String(body.jumpPage || 'home').trim();
    if (!JUMP_PAGE_LABEL[jumpPage]) throw new BadRequestException('跳转页面不正确');
    const jumpPageWeb = String(body.jumpPageWeb ?? '').trim();
    if (!isValidWebJumpPage(jumpPageWeb)) throw new BadRequestException('Web 端跳转页面不正确');
    // 交易下单页须配置定位品种
    let jumpParams: Record<string, unknown> | null = null;
    if (jumpPage === 'trade') {
      const code = String((body.jumpParams as { code?: string } | undefined)?.code ?? '').trim().toUpperCase();
      if (!/^[A-Z0-9]{2,20}$/.test(code)) {
        throw new BadRequestException('跳转品种代码须为 2~20 位字母/数字（如 BTC、ETH）');
      }
      jumpParams = { code };
    }
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    const data = await this.notificationService.sendDirectMessage({
      userId: id,
      title,
      content,
      jumpPage,
      jumpPageWeb: jumpPageWeb || null,
      jumpParams,
    });
    return { code: 0, msg: '发送成功', data };
  }

  /** 发送统计：GET /admin/notifications/records/stats */
  @Get('records/stats')
  async recordStats() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const [todaySent, todayFailed, totalSent] = await Promise.all([
      this.recordRepository.count({ where: { createTime: MoreThanOrEqual(startOfDay), status: 'sent' } }),
      this.recordRepository.count({ where: { createTime: MoreThanOrEqual(startOfDay), status: 'failed' } }),
      this.recordRepository.count(),
    ]);
    // 今日已读口径：当日发送且 readAt 非空
    const todayRead = await this.recordRepository
      .createQueryBuilder('r')
      .where('r.createTime >= :start', { start: startOfDay })
      .andWhere('r.readAt IS NOT NULL')
      .getCount();
    return {
      code: 0,
      msg: '请求成功',
      data: {
        todaySent,
        todayRead,
        todayFailed,
        totalSent,
        readRate: todaySent > 0 ? Math.round((todayRead / todaySent) * 100) : 0,
      },
    };
  }

  /** 测试发送：POST /admin/notifications/test-send {templateCode, userId, vars?, language?} */
  @Post('test-send')
  async testSend(@Body() body: { templateCode?: string; userId?: number; vars?: Record<string, string>; language?: string }) {
    if (!body.templateCode) throw new BadRequestException('templateCode 必填');
    if (!body.userId) throw new BadRequestException('测试用户 userId 必填');
    const template = await this.templateRepository.findOne({ where: { templateCode: body.templateCode } });
    if (!template) throw new NotFoundException('推送模板不存在');

    // 用模板变量说明生成默认测试值
    const variables = safeParse<Array<{ key: string; desc: string }>>(template.variables) ?? [];
    const defaultVars: Record<string, string> = {};
    for (const item of variables) {
      if (item.key === 'reason') defaultVars[item.key] = '测试原因';
      else defaultVars[item.key] = '100';
    }
    const vars = { ...defaultVars, ...(body.vars ?? {}) };

    // 语言覆盖：临时改用户语言不合适 → 直接渲染指定语言发送（通过 vars 不影响，走 push 后手动覆盖标题）
    const sent = await this.notificationService.push({
      userIds: [Number(body.userId)],
      templateCode: body.templateCode,
      vars,
      triggerType: 'test',
      bizKey: `test:${body.templateCode}:${Date.now()}`,
    });
    return { code: 0, msg: '请求成功', data: { sent, language: body.language ?? null } };
  }

  /**
   * 运营群发：POST /admin/notifications/broadcast
   * body: { templateCode, language?, audience: {type, country?, userIds?}, scheduleTime? }
   * - scheduleTime 为未来时间（晚于当前 1 分钟以上）→ 创建定时任务，返回 { scheduled: true, id }
   * - 否则立即发送，返回 { sent }
   */
  @Post('broadcast')
  async broadcast(@Body() body: {
    templateCode?: string;
    vars?: Record<string, string>;
    language?: string;
    audience?: { type?: string; country?: string; userIds?: number[] };
    scheduleTime?: string;
  }) {
    if (!body.templateCode) throw new BadRequestException('templateCode 必填');
    const template = await this.templateRepository.findOne({ where: { templateCode: body.templateCode } });
    if (!template) throw new NotFoundException('推送模板不存在');
    if (!template.isEnabled) throw new BadRequestException('模板已停用，请先启用');
    // 运营群发仅允许人工群发模板（系统自动模板由业务节点触发，不开放群发）
    if ((template.triggerType || 'auto') !== 'manual') {
      throw new BadRequestException('系统自动推送模板不支持运营群发，请先在推送模板页新建人工模板');
    }
    const audience = this.validateAudience(body.audience);
    const language = body.language && body.language !== 'all' ? body.language : undefined;

    // 定时发送：校验时间并创建任务（快照模板三语 title/body，到点由 NotificationJobsService 执行）
    if (body.scheduleTime) {
      const scheduleTime = new Date(body.scheduleTime);
      if (Number.isNaN(scheduleTime.getTime())) throw new BadRequestException('定时发送时间格式不正确');
      if (scheduleTime.getTime() <= Date.now() + 60_000) {
        throw new BadRequestException('定时发送时间须晚于当前时间 1 分钟以上');
      }
      const audienceParam = this.audienceParamOf(audience);
      const record = await this.scheduledRepository.save(
        this.scheduledRepository.create({
          templateCode: template.templateCode,
          titleI18n: template.titleI18n,
          bodyI18n: template.bodyI18n,
          audienceType: audience.type,
          audienceParam,
          language: body.language || 'all',
          scheduleTime,
          status: 'pending',
        }),
      );
      return { code: 0, msg: '请求成功', data: { scheduled: true, id: record.id } };
    }

    const vars = { ...this.notificationService.buildBroadcastVars(template), ...(body.vars ?? {}) };
    // 立即群发改为异步入队：worker 分批发送，接口立即返回（大人群不再同步阻塞）
    const jobId = await this.broadcastQueue.enqueue({
      templateCode: body.templateCode,
      vars,
      language: body.language,
      audience,
    });
    return { code: 0, msg: '请求成功', data: { queued: true, jobId } };
  }

  /** 定时群发任务列表：GET /admin/notifications/scheduled?status=pending|sent|cancelled|failed */
  @Get('scheduled')
  async listScheduled(@Query() query: Record<string, string>) {
    const qb = this.scheduledRepository.createQueryBuilder('s');
    if (query.status) qb.andWhere('s.status = :status', { status: query.status });
    // 待发送在最前（按计划时间升序），其余按计划时间倒序
    qb.addOrderBy('CASE WHEN s.status = \'pending\' THEN 0 ELSE 1 END', 'ASC')
      .addOrderBy('s.scheduleTime', 'DESC')
      .take(200);
    const rows = await qb.getMany();

    // 关联模板名称
    const codes = [...new Set(rows.map((row) => row.templateCode))];
    const templates = codes.length ? await this.templateRepository.find({ where: { templateCode: In(codes) } }) : [];
    const nameByCode = new Map(templates.map((item) => [item.templateCode, item.nameCn]));

    return {
      code: 0,
      msg: '请求成功',
      data: {
        items: rows.map((row) => {
          const param = safeParse<{ country?: string; userIds?: number[] }>(row.audienceParam);
          return {
            id: row.id,
            templateCode: row.templateCode,
            templateName: nameByCode.get(row.templateCode) ?? row.templateCode,
            title: safeParse<Record<string, string>>(row.titleI18n)?.['zh-CN'] ?? '',
            audienceType: row.audienceType,
            audienceText: this.audienceTextOf(row.audienceType, param),
            language: row.language,
            scheduleTime: row.scheduleTime,
            status: row.status,
            sentCount: row.sentCount,
            failReason: row.failReason,
            createTime: row.createTime,
          };
        }),
      },
    };
  }

  /** 撤回定时群发任务：POST /admin/notifications/scheduled/:id/cancel（仅 pending 可撤回） */
  @Post('scheduled/:id/cancel')
  async cancelScheduled(@Param('id') id: string) {
    const row = await this.scheduledRepository.findOne({ where: { id: Number(id) } });
    if (!row) throw new NotFoundException('定时任务不存在');
    if (row.status !== 'pending') throw new BadRequestException('仅待发送任务可撤回');
    row.status = 'cancelled';
    await this.scheduledRepository.save(row);
    return { code: 0, msg: '请求成功', data: { cancelled: true, id: row.id } };
  }

  /** 人群人数预览：POST /admin/notifications/audience-count {audience, language?} */
  @Post('audience-count')
  async audienceCount(@Body() body: { audience?: { type?: string; country?: string; userIds?: number[] }; language?: string }) {
    const audience = this.validateAudience(body.audience);
    // COUNT 聚合预览：不再把全量用户 ID 读进内存（500 万用户量级防 OOM）
    const count = await this.notificationService.countAudience(audience, body.language);
    return { code: 0, msg: '请求成功', data: { count } };
  }

  /** 可选国家/地区列表：GET /admin/notifications/audience-countries（取自开户资料去重） */
  @Get('audience-countries')
  async audienceCountries() {
    const rows = await this.accountOpenRepository
      .createQueryBuilder('o')
      .select('DISTINCT o.country', 'country')
      .where('o.country IS NOT NULL')
      .andWhere("o.country != ''")
      .orderBy('o.country', 'ASC')
      .getRawMany<{ country: string }>();
    return { code: 0, msg: '请求成功', data: rows.map((row) => row.country) };
  }

  /** 人群参数校验与归一化 */
  private validateAudience(input?: { type?: string; country?: string; userIds?: number[] }): BroadcastAudience {
    const type = String(input?.type ?? '');
    const validTypes: Array<BroadcastAudience['type']> = ['all', 'demo', 'deposited', 'real_traders', 'country', 'custom'];
    if (!validTypes.includes(type as BroadcastAudience['type'])) {
      throw new BadRequestException('发送人群类型不正确');
    }
    if (type === 'country') {
      const country = String(input?.country ?? '').trim();
      if (!country) throw new BadRequestException('请选择国家/地区');
      return { type, country };
    }
    if (type === 'custom') {
      const userIds = [...new Set((Array.isArray(input?.userIds) ? input.userIds : []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
      if (!userIds.length) throw new BadRequestException('请提供至少一个有效用户 ID');
      return { type, userIds };
    }
    return { type: type as BroadcastAudience['type'] };
  }

  /** 定时任务人群参数 JSON（超长拒绝，audienceParam 上限 500 字符） */
  private audienceParamOf(audience: BroadcastAudience): string | null {
    if (audience.type === 'country') return JSON.stringify({ country: audience.country });
    if (audience.type === 'custom') {
      const json = JSON.stringify({ userIds: audience.userIds });
      if (json.length > 490) {
        throw new BadRequestException('自定义用户数量过多，定时发送暂不支持（可改用立即发送或拆分人群）');
      }
      return json;
    }
    return null;
  }

  /** 人群描述文本（scheduled 列表展示） */
  private audienceTextOf(type: string, param: { country?: string; userIds?: number[] } | null): string {
    const base = AUDIENCE_TYPE_TEXT[type] ?? type;
    if (type === 'country' && param?.country) return `${base}：${param.country}`;
    if (type === 'custom' && Array.isArray(param?.userIds)) return `${base}（${param.userIds.length} 人）`;
    return base;
  }

  /**
   * 多语言文案校验：仅接受 SUPPORTED_LANGS 语种并 trim；
   * 英语为兜底语言——其余语种未填写时以英语内容补齐，保证任意语言都能取到文案
   */
  private validateI18n(value: unknown): Record<string, string> {
    if (!value || typeof value !== 'object') throw new BadRequestException('多语言文案格式不正确');
    const input: Record<string, string> = {};
    const supportedLangs: readonly string[] = SUPPORTED_LANGS;
    for (const [lang, text] of Object.entries(value as Record<string, unknown>)) {
      if (!supportedLangs.includes(lang)) continue;
      input[lang] = String(text ?? '').trim();
    }
    const fallback = input.en ?? '';
    const result: Record<string, string> = {};
    for (const lang of SUPPORTED_LANGS) result[lang] = input[lang] || fallback;
    return result;
  }
}
