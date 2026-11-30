import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { TradeOrderService } from '../user/services/trade-order.service';
import { OrderStatus } from '../user/entities/trade-order.entity';
import { AccountType } from '../user/entities/user-account.entity';

/**
 * 管理员订单控制器
 */
@Controller('admin/orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminOrderController {
  constructor(private readonly tradeOrderService: TradeOrderService) {}

  /**
   * 获取所有订单列表（分页，支持 userId 过滤）
   */
  @Get()
  async getAllOrders(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('status') status?: OrderStatus,
    @Query('accountType') accountType?: string,
    @Query('search') search?: string,
    @Query('userId') userId?: string,
  ) {
    const pageNum = page ? parseInt(page.toString()) : 1;
    const pageSize = limit ? parseInt(limit.toString()) : 20;
    const type = accountType === 'demo' ? AccountType.DEMO : accountType === 'real' ? AccountType.REAL : undefined;
    const uid = userId ? parseInt(userId.toString()) : undefined;

    const result = await this.tradeOrderService.getAllOrdersWithPagination(
      pageNum,
      pageSize,
      status,
      type,
      search,
      uid && !isNaN(uid) ? uid : undefined,
    );

    return {
      data: result,
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 人工结算（行情断链超时等场景）：按核定结算价确认盈亏，事务内同步调整用户资产
   */
  @Post(':id/manual-settle')
  async manualSettle(
    @Param('id') orderId: string,
    @CurrentUser() admin,
    @Body() body: { closePrice?: number | string; remark?: string },
  ) {
    const id = parseInt(orderId);
    const closePrice = Number(body?.closePrice);
    const operator = admin?.username || admin?.nickname || admin?.name || 'admin';
    const order = await this.tradeOrderService.manualSettle(
      id,
      closePrice,
      body?.remark?.trim() || undefined,
      operator,
    );
    return {
      data: order,
      code: 0,
      msg: '人工结算成功',
    };
  }

  /**
   * 获取订单统计信息
   */
  @Get('stats')
  async getOrderStats(@Query('accountType') accountType?: string) {
    const type = accountType === 'demo' ? AccountType.DEMO : accountType === 'real' ? AccountType.REAL : undefined;
    const stats = await this.tradeOrderService.getGlobalStats(type);
    return {
      data: stats,
      code: 0,
      msg: '请求成功',
    };
  }
}
