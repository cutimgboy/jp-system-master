import { Controller, Get, Post, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RebateService } from './rebate.service';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';

const ok = (data: unknown, msg = '请求成功') => ({ data, code: 0, msg });

/**
 * APP 用户端-邀请好友奖励
 * 邀请奖励运行时 + 档位奖励领取（领取后赠金入账并留痕资金流水）
 */
@ApiTags('用户-邀请好友')
@Controller('user/invite')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class RebateUserController {
  constructor(private readonly rebateService: RebateService) {}

  /** 邀请奖励运行时：好友档位进度/可领取 + 奖励汇总 + 返佣汇总 */
  @Get('rewards')
  @ApiOperation({ summary: '我的邀请奖励运行时（好友进度 + 汇总）' })
  async rewards(@CurrentUser() user) {
    return ok(await this.rebateService.getInviteRewardsRuntime(user.id));
  }

  /** 领取指定好友的指定档位奖励：{ friendId, level } */
  @Post('claim')
  @ApiOperation({ summary: '领取邀请好友档位奖励（赠金入账）' })
  async claim(@CurrentUser() user, @Body() body: { friendId: number; level: number }) {
    const result = await this.rebateService.claimInviteReward(
      user.id,
      Number(body?.friendId),
      Number(body?.level),
    );
    return ok(result, result.message);
  }
}
