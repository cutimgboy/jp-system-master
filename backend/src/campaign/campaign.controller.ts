import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { NewbieService } from './newbie.service';
import { CheckinService } from './checkin.service';
import { ChallengeService } from './challenge.service';
import type { ChallengePeriodType } from './entities/challenge-task-claim.entity';

/** APP 端：新手启航计划（任务列表 / 领取奖励） */
@Controller('user/newbie')
@UseGuards(JwtAuthGuard)
export class NewbieController {
  constructor(private readonly newbieService: NewbieService) {}

  @Get('tasks')
  async runtime(@CurrentUser() user) {
    const data = await this.newbieService.getRuntime(user.id);
    return { data, code: 0, msg: '请求成功' };
  }

  @Post('tasks/:id/claim')
  async claim(@CurrentUser() user, @Param('id') taskId: string) {
    const data = await this.newbieService.claim(user.id, taskId);
    return { data, code: 0, msg: '领取成功，奖励已发放到您的账户' };
  }
}

/** APP 端：互动行为上报（新手互动任务真实校验依据） */
@Controller('user/interactions')
@UseGuards(JwtAuthGuard)
export class InteractionReportController {
  constructor(private readonly newbieService: NewbieService) {}

  /** POST /user/interactions/report { eventType, refId? }：幂等，重复上报返回 recorded=false */
  @Post('report')
  async report(
    @CurrentUser() user,
    @Body() body: { eventType?: string; refId?: string },
  ) {
    const data = await this.newbieService.reportInteraction(
      user.id,
      String(body?.eventType ?? ''),
      body?.refId,
    );
    return { data, code: 0, msg: '请求成功' };
  }
}

/** 管理端：活动管理-新手启航计划 */
@Controller('admin/campaigns/newbie')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class NewbieAdminController {
  constructor(private readonly newbieService: NewbieService) {}

  /** 总览：配置 + 任务 + 参与用户 + 奖励明细 */
  @Get()
  async overview() {
    const data = await this.newbieService.getAdminOverview();
    return { data, code: 0, msg: '请求成功' };
  }

  /** 活动数据分析（指标卡/漏斗/任务达成/日趋势/国别分布），实时聚合 */
  @Get('analytics')
  async analytics() {
    const data = await this.newbieService.getAdminAnalytics();
    return { data, code: 0, msg: '请求成功' };
  }

  /** 启停活动 body: { enabled: boolean } */
  @Put()
  async toggle(@Body() body: { enabled?: boolean }) {
    if (typeof body?.enabled !== 'boolean') {
      await this.newbieService.getAdminOverview();
      return { data: { enabled: await this.newbieService.isEnabled() }, code: 0, msg: '无变更' };
    }
    await this.newbieService.setEnabled(body.enabled);
    return { data: { enabled: body.enabled }, code: 0, msg: body.enabled ? '活动已启用' : '活动已停用' };
  }

  /** 调整任务奖励 body: { reward: number } */
  @Put('tasks/:id')
  async saveTaskReward(@Param('id') taskId: string, @Body() body: { reward?: number }) {
    const reward = await this.newbieService.saveTaskReward(taskId, Number(body?.reward));
    return { data: { taskId, reward }, code: 0, msg: '任务奖励已更新' };
  }
}

/** APP 端：交易进阶挑战（周/月双周期任务 / 领取奖励） */
@Controller('user/challenge')
@UseGuards(JwtAuthGuard)
export class ChallengeController {
  constructor(private readonly challengeService: ChallengeService) {}

  /** 运行时：解锁状态 + 周/月任务进度 + 倒计时 + 领取汇总 */
  @Get('tasks')
  async runtime(@CurrentUser() user) {
    const data = await this.challengeService.getRuntime(user.id);
    return { data, code: 0, msg: '请求成功' };
  }

  /** 领取任务奖励 period: week | month */
  @Post('tasks/:period/:id/claim')
  async claim(@CurrentUser() user, @Param('period') period: ChallengePeriodType, @Param('id') taskId: string) {
    const data = await this.challengeService.claim(user.id, period, taskId);
    return { data, code: 0, msg: '领取成功，奖励已发放到您的账户' };
  }
}

/** 管理端：活动管理-交易进阶挑战 */
@Controller('admin/campaigns/challenge')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class ChallengeAdminController {
  constructor(private readonly challengeService: ChallengeService) {}

  /** 总览：配置 + 任务 + 参与用户 + 奖励明细 */
  @Get()
  async overview() {
    const data = await this.challengeService.getAdminOverview();
    return { data, code: 0, msg: '请求成功' };
  }

  /** 活动数据分析：参与规模 / 领取与过期作废 / 任务类型偏好 / 周/月周期趋势 / TOP 用户 */
  @Get('analytics')
  async analytics() {
    const data = await this.challengeService.getAdminAnalytics();
    return { data, code: 0, msg: '请求成功' };
  }

  /** 启停活动 body: { enabled: boolean } */
  @Put()
  async toggle(@Body() body: { enabled?: boolean }) {
    if (typeof body?.enabled !== 'boolean') {
      return { data: { enabled: await this.challengeService.isEnabled() }, code: 0, msg: '无变更' };
    }
    await this.challengeService.setEnabled(body.enabled);
    return { data: { enabled: body.enabled }, code: 0, msg: body.enabled ? '活动已启用' : '活动已停用' };
  }

  /** 调整每月总奖励池 body: { monthlyPool: number } */
  @Put('config/pool')
  async savePool(@Body() body: { monthlyPool?: number }) {
    const pool = await this.challengeService.saveMonthlyPool(Number(body?.monthlyPool));
    return { data: { monthlyPool: pool }, code: 0, msg: '奖励池已更新' };
  }

  /** 调整任务奖励 body: { reward: number } period: week | month */
  @Put('tasks/:period/:id')
  async saveTaskReward(
    @Param('period') period: ChallengePeriodType,
    @Param('id') taskId: string,
    @Body() body: { reward?: number },
  ) {
    const reward = await this.challengeService.saveTaskReward(period, taskId, Number(body?.reward));
    return { data: { taskId, reward }, code: 0, msg: '任务奖励已更新' };
  }
}

/** APP 端：本月交易打卡挑战（运行时 / 打卡 / 补签 / 领取档位奖励） */
@Controller('user/checkin')
@UseGuards(JwtAuthGuard)
export class CheckinController {
  constructor(private readonly checkinService: CheckinService) {}

  @Get('runtime')
  async runtime(@CurrentUser() user) {
    const data = await this.checkinService.getRuntime(user.id);
    return { data, code: 0, msg: '请求成功' };
  }

  @Post('checkin')
  async checkin(@CurrentUser() user) {
    const data = await this.checkinService.checkin(user.id);
    return { data, code: 0, msg: '打卡成功' };
  }

  /** 补签 body: { day: number }（本月已过去的未打卡日期） */
  @Post('makeup')
  async makeup(@CurrentUser() user, @Body() body: { day?: number }) {
    const data = await this.checkinService.makeup(user.id, Number(body?.day));
    return { data, code: 0, msg: '补签成功' };
  }

  @Post('rewards/:id/claim')
  async claimReward(@CurrentUser() user, @Param('id') tierId: string) {
    const data = await this.checkinService.claim(user.id, tierId);
    return { data, code: 0, msg: '领取成功，奖励已发放到您的账户' };
  }
}

/** 管理端：活动管理-本月交易打卡挑战 */
@Controller('admin/campaigns/checkin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class CheckinAdminController {
  constructor(private readonly checkinService: CheckinService) {}

  /** 总览：活动配置 + 档位奖励 + 参与用户 + 奖励明细 */
  @Get()
  async overview() {
    const data = await this.checkinService.getAdminOverview();
    return { data, code: 0, msg: '请求成功' };
  }

  /** 活动数据分析：参与规模 / 打卡与补签 / 档位达成与领取 / 每日趋势 / 跨月对比 */
  @Get('analytics')
  async analytics() {
    const data = await this.checkinService.getAdminAnalytics();
    return { data, code: 0, msg: '请求成功' };
  }

  /** 启停活动 body: { enabled: boolean } */
  @Put()
  async toggle(@Body() body: { enabled?: boolean }) {
    if (typeof body?.enabled !== 'boolean') {
      return { data: { enabled: await this.checkinService.isEnabled() }, code: 0, msg: '无变更' };
    }
    await this.checkinService.setEnabled(body.enabled);
    return { data: { enabled: body.enabled }, code: 0, msg: body.enabled ? '活动已启用' : '活动已停用' };
  }

  /** 调整档位奖励 body: { tierId, reward } */
  @Put('config')
  async saveTierReward(@Body() body: { tierId?: string; reward?: number }) {
    const reward = await this.checkinService.saveTierReward(String(body?.tierId ?? ''), Number(body?.reward));
    return { data: { tierId: body?.tierId, reward }, code: 0, msg: '档位奖励已更新' };
  }
}
