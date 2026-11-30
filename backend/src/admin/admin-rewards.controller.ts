import { BadRequestException, Body, Controller, Get, Param, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { AdminRewardsService } from './admin-rewards.service';

const ok = (data: unknown, msg = '获取成功') => ({ data, code: 0, msg });

/**
 * 管理端：统一奖励台账 / 活动运行时配置
 */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminRewardsController {
  constructor(private readonly adminRewardsService: AdminRewardsService) {}

  /** 统一奖励台账：新手/挑战/打卡/邀请/开户奖励发放记录合并（时间倒序，?limit= 截断） */
  @Get('rewards/ledger')
  async rewardLedger(@Query('limit') limit?: string) {
    const data = await this.adminRewardsService.getRewardLedger(limit ? Number(limit) : 200);
    return ok(data);
  }

  /** 活动运行时配置聚合：key ∈ newbie/challenge/checkin/invite/rebate */
  @Get('campaigns/runtime/:key')
  async campaignRuntime(@Param('key') key: string) {
    return ok(await this.adminRewardsService.getCampaignRuntime(key));
  }

  /** 活动启停：key ∈ newbie/challenge/checkin（invite/rebate 无启停配置，返回 400 明确提示） */
  @Put('campaigns/:key')
  async toggleCampaign(@Param('key') key: string, @Body() body: { enabled?: boolean }) {
    const enabled = body?.enabled;
    if (typeof enabled !== 'boolean') {
      throw new BadRequestException('缺少 enabled 布尔参数');
    }
    const updated = await this.adminRewardsService.setCampaignEnabled(key, enabled);
    if (!updated) {
      throw new BadRequestException(`活动 ${key} 暂不支持启停配置`);
    }
    return ok(updated, enabled ? '活动已启用' : '活动已停用');
  }
}
