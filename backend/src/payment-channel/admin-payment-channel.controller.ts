import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { PaymentChannelService } from './payment-channel.service';
import { CreatePaymentChannelDto } from './dto/create-payment-channel.dto';
import { UpdatePaymentChannelDto } from './dto/update-payment-channel.dto';

@ApiTags('出入金渠道管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin/payment-channels')
export class AdminPaymentChannelController {
  constructor(private readonly paymentChannelService: PaymentChannelService) {}

  private resolveOperator(user: any): string {
    return user?.username || user?.nickname || `admin${user?.id ?? ''}`;
  }

  /**
   * 渠道列表 + 变更留痕（契约：GET /admin/payment-channels）
   */
  @Get()
  @ApiOperation({ summary: '获取渠道列表与变更留痕' })
  async getChannels(@CurrentUser() user) {
    try {
      const payload = await this.paymentChannelService.findAllAdmin();
      return {
        data: payload,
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

  /**
   * 新增渠道（契约：POST /admin/payment-channels）
   */
  @Post()
  @ApiOperation({ summary: '新增出入金渠道' })
  async createChannel(@CurrentUser() user, @Body() data: CreatePaymentChannelDto) {
    try {
      const created = await this.paymentChannelService.create(data, this.resolveOperator(user));
      return {
        data: created,
        code: 0,
        msg: '创建成功',
      };
    } catch (error) {
      // 业务校验错误（如商户号重复）透出具体原因，其余返回通用失败
      const msg = error instanceof BadRequestException ? error.message : '创建失败';
      return {
        data: null,
        code: 1,
        msg,
      };
    }
  }

  /**
   * 编辑渠道配置（契约：PUT /admin/payment-channels/:id）
   */
  @Put(':id')
  @ApiOperation({ summary: '编辑出入金渠道配置' })
  async updateChannel(
    @Param('id') id: number,
    @CurrentUser() user,
    @Body() data: UpdatePaymentChannelDto,
  ) {
    try {
      const updated = await this.paymentChannelService.update(
        Number(id),
        data,
        this.resolveOperator(user),
      );
      if (!updated) {
        return {
          data: null,
          code: 1,
          msg: '渠道不存在',
        };
      }
      return {
        data: updated,
        code: 0,
        msg: '保存成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: '保存失败',
      };
    }
  }

  /**
   * 启用/停用渠道（契约：PUT /admin/payment-channels/:id/toggle）
   */
  @Put(':id/toggle')
  @ApiOperation({ summary: '启用/停用出入金渠道' })
  async toggleChannel(@Param('id') id: number, @CurrentUser() user) {
    try {
      const updated = await this.paymentChannelService.toggle(
        Number(id),
        this.resolveOperator(user),
      );
      if (!updated) {
        return {
          data: null,
          code: 1,
          msg: '渠道不存在',
        };
      }
      return {
        data: updated,
        code: 0,
        msg: '操作成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: '操作失败',
      };
    }
  }
}
