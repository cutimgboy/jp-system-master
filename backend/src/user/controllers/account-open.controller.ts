import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { Roles } from '../decorators/roles.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { AccountOpenService } from '../services/account-open.service';
import { BonusService } from '../services/bonus.service';
import { ApprovalService } from '../services/approval.service';
import { RejectReasonService } from '../../common/reject-reason.service';
import { RedisService } from '../../redis/redis.service';
import { DataSource } from 'typeorm';
import { clientIpOf } from '../../common/request-ip';
import { BonusSource } from '../entities/bonus-flow-record.entity';
import type { AccountOpenSaveBody } from '../services/account-open.service';

@Controller('user/account-open')
@UseGuards(JwtAuthGuard)
export class AccountOpenController {
  constructor(private readonly accountOpenService: AccountOpenService) {}

  /** 读取当前用户开户草稿/状态 */
  @Get()
  async detail(@CurrentUser() user) {
    const record = await this.accountOpenService.getForUser(user.id);
    return {
      data: record,
      code: 0,
      msg: '请求成功',
    };
  }

  /** 每步自动保存草稿（step + data 部分字段，upsert 合并） */
  @Post()
  async save(@CurrentUser() user, @Body() body: AccountOpenSaveBody) {
    const record = await this.accountOpenService.save(user.id, body);
    return {
      data: record,
      code: 0,
      msg: '保存成功',
    };
  }

  /** 当前用户登录日志（设置页-登录日志） */
  @Get('login-logs')
  async myLoginLogs(@CurrentUser() user, @Query('limit') limit?: string) {
    const records = await this.accountOpenService.listLoginLogs(user.id, limit ? Number(limit) : undefined);
    return {
      data: records,
      code: 0,
      msg: '请求成功',
    };
  }
}

@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminAccountOpenController {
  constructor(
    private readonly accountOpenService: AccountOpenService,
    private readonly bonusService: BonusService,
    private readonly approvalService: ApprovalService,
    private readonly rejectReasonService: RejectReasonService,
    private readonly redis: RedisService,
    private readonly dataSource: DataSource,
  ) {}

  /** 操作人身份归一化：staff JWT（staffId 数字）/ legacy 管理员（users.id 数字）统一为数字操作人 ID */
  private operatorOf(admin: any): { id?: number; name: string } {
    const id =
      typeof admin?.staffId === 'number'
        ? admin.staffId
        : typeof admin?.id === 'number'
          ? admin.id
          : undefined;
    const name = admin?.name || admin?.nickname || admin?.username || `管理员${id ?? ''}`;
    return { id, name };
  }

  /** 用户列表（分页/搜索/状态筛选） */
  @Get()
  async list(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('kycStatus') kycStatus?: string,
  ) {
    const parse = (value?: string) => {
      if (value === undefined || value === '' || value === 'all') return undefined;
      const num = Number(value);
      return Number.isNaN(num) ? undefined : num;
    };
    const data = await this.accountOpenService.listUsers({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      search,
      status: parse(status),
      kycStatus: parse(kycStatus),
    });
    return {
      data,
      code: 0,
      msg: '请求成功',
    };
  }

  /** 用户全量 CSV 导出（服务端流式）：GET /admin/users/export?search=&status=&kycStatus= */
  @Get('export')
  async exportCsv(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('kycStatus') kycStatus?: string,
    @Res() res?: Response,
  ) {
    const parse = (value?: string) => {
      if (value === undefined || value === '' || value === 'all') return undefined;
      const num = Number(value);
      return Number.isNaN(num) ? undefined : num;
    };
    await this.accountOpenService.exportUsersCsvStream(
      { search, status: parse(status), kycStatus: parse(kycStatus) },
      res as Response,
    );
  }

  /** 用户详情（含开户信息） */
  @Get(':id')
  async detail(@Param('id', ParseIntPipe) id: number) {
    const record = await this.accountOpenService.getUserDetail(id);
    return {
      data: record,
      code: 0,
      msg: '请求成功',
    };
  }

  /** 下级邀请列表（该用户邀请的好友） */
  @Get(':id/invitees')
  async invitees(@Param('id', ParseIntPipe) id: number) {
    const records = await this.accountOpenService.listInvitees(id);
    return {
      data: records,
      code: 0,
      msg: '请求成功',
    };
  }

  /** 启用/禁用账户（契约：POST /admin/users/:id/status { status, reason, reasonKey }），原因落操作日志；reasonKey 供 APP 登录报错多语言展示 */
  @Post(':id/status')
  async updateStatus(
    @CurrentUser() admin,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { status: number; reason?: string; reasonKey?: string },
  ) {
    if (body.status !== 0 && body.status !== 1) {
      throw new BadRequestException('无效的账户状态');
    }
    if (body.status === 0 && !body.reasonKey?.trim()) {
      throw new BadRequestException('禁用原因必填，请从预设选项中选择');
    }
    const record = await this.accountOpenService.updateStatus(
      id,
      body.status,
      body.reason,
      body.reasonKey,
      this.operatorOf(admin),
    );
    // 主动失效用户会话缓存：封禁立即生效（不等 60s TTL）
    await this.redis.del(`sess:user:${id}`);
    return {
      data: record,
      code: 0,
      msg: body.status === 1 ? '账号已启用' : '账号已禁用',
    };
  }

  /**
   * 高危操作：设置/解除「禁止出入金」限制（契约：POST /admin/users/:id/deposit-ban { enabled, reasonKey, reason }）
   * 生效后 APP 存入资金页提交入金被拦截，报错按 reasonKey 多语言展示；变更落操作日志
   */
  @Post(':id/deposit-ban')
  async setDepositBan(
    @CurrentUser() admin,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { enabled: boolean; reason?: string; reasonKey?: string },
  ) {
    if (typeof body.enabled !== 'boolean') {
      throw new BadRequestException('无效的操作类型');
    }
    if (body.enabled && !body.reasonKey?.trim()) {
      throw new BadRequestException('限制原因必填，请从预设选项中选择');
    }
    const record = await this.accountOpenService.setDepositBan(
      id,
      body.enabled,
      body.reason,
      body.reasonKey,
      this.operatorOf(admin),
    );
    return {
      data: record,
      code: 0,
      msg: body.enabled ? '已禁止出入金' : '已解除出入金限制',
    };
  }

  /**
   * 高危操作：设置/解除「禁止交易」限制（契约：POST /admin/users/:id/trade-ban { enabled, reasonKey, reason }）
   * 仅限定真实账户的交易限制（模拟账户不受影响）；生效后 APP 真实账户下单被拦截，报错按 reasonKey 多语言展示；变更落操作日志
   */
  @Post(':id/trade-ban')
  async setTradeBan(
    @CurrentUser() admin,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { enabled: boolean; reason?: string; reasonKey?: string },
  ) {
    if (typeof body.enabled !== 'boolean') {
      throw new BadRequestException('无效的操作类型');
    }
    if (body.enabled && !body.reasonKey?.trim()) {
      throw new BadRequestException('限制原因必填，请从预设选项中选择');
    }
    const record = await this.accountOpenService.setTradeBan(
      id,
      body.enabled,
      body.reason,
      body.reasonKey,
      this.operatorOf(admin),
    );
    return {
      data: record,
      code: 0,
      msg: body.enabled ? '已禁止交易（仅真实账户）' : '已解除交易限制',
    };
  }

  /** 用户操作日志（敏感操作审计：状态变更/审核/调账等，不可删改） */
  @Get(':id/audit-logs')
  async auditLogs(@Param('id', ParseIntPipe) id: number, @Query('limit') limit?: string) {
    const records = await this.accountOpenService.listAuditLogs(id, limit ? Number(limit) : undefined);
    return {
      data: records,
      code: 0,
      msg: '请求成功',
    };
  }

  @Get(':id/login-logs')
  async loginLogs(@Param('id', ParseIntPipe) id: number, @Query('limit') limit?: string) {
    const records = await this.accountOpenService.listLoginLogs(id, limit ? Number(limit) : undefined);
    return {
      data: records,
      code: 0,
      msg: '请求成功',
    };
  }

  /** 资料编辑（昵称/头像；后台修改后 APP 端 /user/info 同源生效），变更落操作日志 */
  @Put(':id/profile')
  async updateProfile(
    @CurrentUser() admin,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { nickname?: string; avatar?: string },
  ) {
    if (body.nickname === undefined && body.avatar === undefined) {
      throw new BadRequestException('无变更内容');
    }
    const record = await this.accountOpenService.updateProfile(id, body, this.operatorOf(admin));
    return {
      data: record,
      code: 0,
      msg: '资料已更新',
    };
  }

  /** 运营备注/标签（契约：PUT /admin/users/:id/remark { tags, note }），变更落操作日志 */
  @Put(':id/remark')
  async updateRemark(
    @CurrentUser() admin,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { tags: string[]; note: string },
  ) {
    const record = await this.accountOpenService.updateRemark(id, body, this.operatorOf(admin));
    return {
      data: record,
      code: 0,
      msg: '运营备注已更新',
    };
  }

  /** KYC 审核：action = approve | reject */
  @Post(':id/identity-review')
  async identityReview(
    @CurrentUser() admin,
    @Param('id', ParseIntPipe) id: number,
    @Req() req,
    @Body() body: { action: 'approve' | 'reject'; remark?: string },
  ) {
    if (body.action !== 'approve' && body.action !== 'reject') {
      throw new BadRequestException('无效的审核操作');
    }
    // 拒绝原因必须来自字典（后台维护的启用键，DB 优先静态兜底），保证多语言翻译可命中
    if (body.action === 'reject' && body.remark?.trim() && !(await this.rejectReasonService.enabledKeys('kyc_identity')).has(body.remark.trim())) {
      throw new BadRequestException('无效的拒绝原因，请从预设选项中选择');
    }
    const record = await this.accountOpenService.reviewIdentity(id, body.action, body.remark);
    const operator = this.operatorOf(admin);
    await this.accountOpenService.recordOperation(
      id,
      operator,
      '实名审核',
      body.action === 'approve' ? '实名认证审核通过' : `实名认证审核拒绝（原因：${body.remark?.trim() || '资料不符合要求'}）`,
      { ip: clientIpOf(req) },
    );
    return {
      data: record,
      code: 0,
      msg: body.action === 'approve' ? '实名认证已通过' : '实名认证已拒绝',
    };
  }

  /** 地址验证审核：action = approve | reject */
  @Post(':id/address-review')
  async addressReview(
    @CurrentUser() admin,
    @Param('id', ParseIntPipe) id: number,
    @Req() req,
    @Body() body: { action: 'approve' | 'reject'; remark?: string },
  ) {
    if (body.action !== 'approve' && body.action !== 'reject') {
      throw new BadRequestException('无效的审核操作');
    }
    // 拒绝原因必须来自字典（后台维护的启用键，DB 优先静态兜底），保证多语言翻译可命中
    if (body.action === 'reject' && body.remark?.trim() && !(await this.rejectReasonService.enabledKeys('kyc_address')).has(body.remark.trim())) {
      throw new BadRequestException('无效的拒绝原因，请从预设选项中选择');
    }
    const record = await this.accountOpenService.reviewAddress(id, body.action, body.remark);
    const operator = this.operatorOf(admin);
    await this.accountOpenService.recordOperation(
      id,
      operator,
      '地址审核',
      body.action === 'approve' ? '地址验证审核通过' : `地址验证审核拒绝（原因：${body.remark?.trim() || '资料不符合要求'}）`,
      { ip: clientIpOf(req) },
    );
    return {
      data: record,
      code: 0,
      msg: body.action === 'approve' ? '地址验证已通过' : '地址验证已拒绝',
    };
  }

  /** 赠金明细台账（全部状态）+ 任务已达成未领取的奖励合计（pendingClaim，台账尚未写入） */
  @Get(':id/bonus-records')
  async bonusRecords(@Param('id', ParseIntPipe) id: number) {
    const records = await this.bonusService.listRecords(id, { creditedOnly: false });
    // 任务达成（newbie_task_claims.status=claimable）但用户未点击领取：此时赠金台账还没有记录，
    // 需从任务领取表汇总，管理后台「待领取赠金」卡片才能与 APP 端任务列表口径一致
    const pendingRows = (await this.dataSource.query(
      'SELECT COALESCE(SUM(reward), 0) AS total FROM newbie_task_claims WHERE user_id = ? AND status = ?',
      [id, 'claimable'],
    )) as Array<{ total: string | number }>;
    return {
      data: { records, pendingClaim: Number(pendingRows[0]?.total ?? 0) },
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 高危资金操作：人工调账 / 入金补录 / 赠金发放 / 赠金扣减 —— 提交二级审批单（不直接执行）。
   * 审批人在「审核管理-二级审批」通过后由 ApprovalService 执行原操作（落库 + 台账留痕 + 解锁判断）。
   * body: { kind: 'balance'|'deposit_backfill'|'bonus_grant'|'bonus_deduct', amount, reason,
   *         reasonKey?, source?, entryMode?: 'direct'|'pending' }
   */
  @Post(':id/adjustments')
  async adjustments(
    @CurrentUser() admin,
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      kind: 'balance' | 'deposit_backfill' | 'bonus_grant' | 'bonus_deduct';
      amount: number;
      reason?: string;
      /** 操作原因标识（人工发放/扣减）：APP 按语言翻译展示 */
      reasonKey?: string;
      source?: BonusSource;
      entryMode?: 'direct' | 'pending';
    },
  ) {
    if (!body?.kind || !['balance', 'deposit_backfill', 'bonus_grant', 'bonus_deduct'].includes(body.kind)) {
      throw new BadRequestException('无效的操作类型');
    }
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount === 0) {
      throw new BadRequestException('金额不能为 0');
    }
    if ((body.kind === 'deposit_backfill' || body.kind === 'bonus_grant' || body.kind === 'bonus_deduct') && amount <= 0) {
      throw new BadRequestException('该操作金额必须大于 0');
    }
    const operator = this.operatorOf(admin);
    const record = await this.approvalService.create({
      kind: body.kind,
      userId: id,
      amount,
      reason: body.reason?.trim() || undefined,
      reasonKey: body.reasonKey,
      source: body.source,
      entryMode: body.entryMode,
      applicant: operator,
    });

    return {
      data: { approvalId: record.id, status: record.status },
      code: 0,
      msg: '已提交二级审批，审批通过后自动执行',
    };
  }
}

/**
 * 审计日志检索（契约：GET /admin/audit-logs?orderNo=&userId=&action=&limit=）：
 * 敏感审核操作（身份/地址/入金/出金审核、二级审批等）统一落 user_operation_logs，
 * 支持按业务单号完整追溯每次审核的操作人、时间、IP、动作与审核意见。
 */
@Controller('admin/audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminAuditLogController {
  constructor(private readonly accountOpenService: AccountOpenService) {}

  @Get()
  async search(
    @Query('orderNo') orderNo?: string,
    @Query('userId') userId?: string,
    @Query('action') action?: string,
    @Query('limit') limit?: string,
  ) {
    const data = await this.accountOpenService.listAuditLogsFiltered({
      orderNo,
      userId: userId ? Number(userId) : undefined,
      action,
      limit: limit ? Number(limit) : undefined,
    });
    return {
      data,
      code: 0,
      msg: '请求成功',
    };
  }
}
