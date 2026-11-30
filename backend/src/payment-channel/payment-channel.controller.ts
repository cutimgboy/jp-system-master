import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaymentChannelService } from './payment-channel.service';

@ApiTags('出入金渠道')
@Controller('payment-channels')
export class PaymentChannelController {
  constructor(private readonly paymentChannelService: PaymentChannelService) {}

  /**
   * 用户侧：获取指定类型已启用的渠道列表
   * GET /payment-channels?type=deposit|withdraw
   */
  @Get()
  @ApiOperation({ summary: '获取已启用的出入金渠道列表' })
  async getChannels(@Query('type') type?: string, @Query('country') country?: string) {
    try {
      if (type !== 'deposit' && type !== 'withdraw') {
        return {
          data: [],
          code: 0,
          msg: '获取成功',
        };
      }
      // 用户侧仅下发已启用渠道；携带 country（开户国家码）时按渠道地区（region）过滤，
      // 国家已知但无匹配渠道时返回空数组（fail-closed），国家未知保持原口径
      const channels = await this.paymentChannelService.findEnabledByTypeForCountry(type, String(country || ''));
      return {
        data: channels,
        code: 0,
        msg: '获取成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: '获取失败',
      };
    }
  }
}
