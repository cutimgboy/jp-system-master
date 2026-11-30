import {
  Controller,
  Get,
  Put,
  Post,
  Body,
  Param,
  Query,
  Request,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { RebateService } from './rebate.service';
import { RejectReasonService } from '../common/reject-reason.service';
import { resolveReviewerId, OperatorUser } from '../common/reviewer-id';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';

const ok = (data: unknown, msg = '获取成功') => ({ data, code: 0, msg });

/**
 * 交易返佣 / 邀请好友奖励 管理端接口
 * 全部以 users.inviterId 邀请关系（邀请码绑定）为口径串联数据
 */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class RebateAdminController {
  constructor(
    private readonly rebateService: RebateService,
    private readonly rejectReasonService: RejectReasonService,
  ) {}

  // ── 返佣结算单（活动管理-交易返佣奖励）──

  /** 结算单列表（奖励明细 / 周报统计口径），返回数组对齐前端契约 */
  @Get('rebates')
  async listRebates(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('week') week?: string,
    @Query('status') status?: string,
  ) {
    const { records } = await this.rebateService.listRecords({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      week,
      status: status != null && status !== 'all' ? Number(status) : undefined,
    });
    return ok(records);
  }

  /** 返佣汇总（资产总览-累计返佣额度卡片口径）：已发放合计 + 待发放合计 */
  @Get('rebates/summary')
  async getSummary() {
    return ok(await this.rebateService.getRebateSummary());
  }

  /** 活动数据分析（活动数据 Tab）：结算规模/金额状态拆分/结算效率/周趋势/TOP 邀请人 */
  @Get('rebates/analytics')
  async rebateAnalytics() {
    return ok(await this.rebateService.getRebateCampaignAnalytics());
  }

  /** 比例配置：全局默认 + 邀请人单独覆盖 */
  @Get('rebates/config')
  async getConfig() {
    return ok(await this.rebateService.getConfig());
  }

  /** 保存比例配置：{ rate } 全局 / { userId, rate } 单独配置 */
  @Put('rebates/config')
  async saveConfig(@Body() body: { rate: number; userId?: number | null }) {
    const config = await this.rebateService.saveConfig(body);
    return ok(config, '保存成功');
  }

  /** 手动生成指定周（周一为起点，默认上一周）结算单（幂等） */
  @Post('rebates/generate')
  async generate(@Body() body: { weekStart?: string }) {
    const result = await this.rebateService.generateWeeklySettlements(body?.weekStart);
    return ok(result, `已生成 ${result.created} 张 ${result.weekLabel} 周结算单`);
  }

  /** 风控冻结邀请人列表 */
  @Get('rebates/frozen')
  async listFrozen() {
    return ok(await this.rebateService.listFrozen());
  }

  /** 冻结/解除冻结：{ inviterId, frozen, reason? } */
  @Post('rebates/freeze')
  async setFrozen(
    @Request() req,
    @Body() body: { inviterId: number; frozen: boolean; reason?: string },
  ) {
    const result = await this.rebateService.setFrozen(
      Number(body.inviterId),
      Boolean(body.frozen),
      req.user?.id,
      body.reason,
    );
    return ok(result, body.frozen ? '已冻结该邀请人的返佣发放' : '已解除冻结');
  }

  /** 结算单明细：被邀请人本周返佣额度 + 已平仓订单 */
  @Get('rebates/:id/detail')
  async recordDetail(@Param('id') id: string) {
    return ok(await this.rebateService.getRecordDetail(Number(id)));
  }

  // ── 返佣审核（审核管理-交易返佣审核）──

  /** 审核列表（与结算单列表同形状） */
  @Get('reviews/rebates')
  async listForReview(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('week') week?: string,
    @Query('status') status?: string,
  ) {
    const { records } = await this.rebateService.listForReview({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      week,
      status: status != null && status !== 'all' ? Number(status) : undefined,
    });
    return ok(records);
  }

  @Post('reviews/rebates/:id/approve')
  async approve(@Request() req: { user?: OperatorUser }, @Param('id') id: string) {
    // 员工 JWT id 为 'staff:<n>' 字符串，reviewerId 列为 int，须解析为员工数字主键
    const record = await this.rebateService.reviewRecord(Number(id), 'approve', resolveReviewerId(req.user));
    return ok(record, '已通过审核，待财务发放');
  }

  @Post('reviews/rebates/:id/reject')
  async reject(@Request() req: { user?: OperatorUser }, @Param('id') id: string, @Body() body: { reason?: string }) {
    // 拒绝原因必须来自字典（后台维护的启用键，DB 优先静态兜底），保证多语言翻译可命中
    if (body?.reason?.trim() && !(await this.rejectReasonService.enabledKeys('rebate')).has(body.reason.trim())) {
      throw new BadRequestException('无效的拒绝原因，请从预设选项中选择');
    }
    const record = await this.rebateService.reviewRecord(Number(id), 'reject', resolveReviewerId(req.user), body?.reason);
    return ok(record, '已拒绝，金额不计入返佣统计');
  }

  @Post('reviews/rebates/:id/paid')
  async paid(@Request() req: { user?: OperatorUser }, @Param('id') id: string) {
    const record = await this.rebateService.reviewRecord(Number(id), 'paid', resolveReviewerId(req.user));
    return ok(record, '已确认发放（活动奖励入金形式）');
  }

  @Post('reviews/rebates/:id/reverse')
  async reverse(@Request() req: { user?: OperatorUser }, @Param('id') id: string, @Body() body: { reason?: string }) {
    const record = await this.rebateService.reviewRecord(Number(id), 'reverse', resolveReviewerId(req.user), body?.reason);
    return ok(record, '已冲正，冲正金额不计入发放统计');
  }

  // ── 邀请好友奖励活动（活动管理-邀请好友奖励）──

  /** 活动总览：配置 + 参与邀请人 + 档位奖励明细 */
  @Get('campaigns/invite')
  async inviteCampaign() {
    return ok(await this.rebateService.getInviteCampaign());
  }

  /** 活动数据分析（活动数据 Tab）：裂变规模/成本 ROI/转化漏斗/档位统计/日趋势/TOP 邀请人 */
  @Get('campaigns/invite/analytics')
  async inviteAnalytics() {
    return ok(await this.rebateService.getInviteCampaignAnalytics());
  }

  /** 可疑邀请风控链路（同IP / 同设备 / 证件重复，基于邀请关系 + 登录日志 + 实名记录真实数据计算） */
  @Get('campaigns/invite/risk')
  async inviteRisk() {
    return ok(await this.rebateService.getInviteRisk());
  }

  /** 档位奖励金额配置：{ level, reward } */
  @Put('campaigns/invite/config')
  async saveLevelReward(@Body() body: { level: number; reward: number }) {
    const levelRewards = await this.rebateService.saveLevelReward(Number(body?.level), Number(body?.reward));
    return ok(levelRewards, '保存成功');
  }
}

/** 用户详情-邀请好友列表（MockInviteFriend 形状） */
@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminInviteFriendsController {
  constructor(private readonly rebateService: RebateService) {}

  @Get(':id/invite-friends')
  async inviteFriends(@Param('id') id: string) {
    return ok(await this.rebateService.listInviteFriends(Number(id)));
  }
}
