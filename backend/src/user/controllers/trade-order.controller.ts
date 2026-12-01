import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Headers,
  UseGuards,
  Request,
} from '@nestjs/common';
import { TradeOrderService, CreateOrderDto } from '../services/trade-order.service';
import { AccountService } from '../services/account.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { OrderStatus } from '../entities/trade-order.entity';
import { AccountType } from '../entities/user-account.entity';
import { RewardSettingService } from '../../reward/services/reward-setting.service';

/**
 * 交易订单控制器
 */
@Controller('trade')
@UseGuards(JwtAuthGuard)
export class TradeOrderController {
  constructor(
    private readonly tradeOrderService: TradeOrderService,
    private readonly accountService: AccountService,
    private readonly rewardSettingService: RewardSettingService,
  ) {}

  /**
   * 创建交易订单（开仓）
   */
  @Post('order')
  async createOrder(
    @Request() req,
    @Body() dto: CreateOrderDto,
    // 客户端统一注入的下单端口（web / app），用于请求体未显式上报时兜底识别
    @Headers('x-client-platform') clientPlatform?: string,
  ) {
    const userId = req.user.id;
    const order = await this.tradeOrderService.createOrder(userId, dto, clientPlatform);
    return {
      data: order,
      code: 0,
      msg: '订单创建成功',
    };
  }

  /**
   * 撤销待触发条件单（限价/定时）：仅本人、仅 trigger_pending，并发冲突返回 409
   */
  @Post('order/:id/cancel')
  async cancelConditionalOrder(@Request() req, @Param('id') orderId: number) {
    const userId = req.user.id;
    const order = await this.tradeOrderService.cancelConditionalOrder(Number(orderId), userId, 'user');
    return {
      data: order,
      code: 0,
      msg: '条件单已撤销',
    };
  }

  /**
   * 获取待触发条件单列表（K 线标记 / 持仓页待触发分组）
   */
  @Get('conditional-orders')
  async getConditionalOrders(
    @Request() req,
    @Query('accountType') accountType?: string,
    @Query('stockCode') stockCode?: string,
  ) {
    const userId = req.user.id;
    const type = accountType === 'real' ? AccountType.REAL : AccountType.DEMO;
    const orders = await this.tradeOrderService.getUserConditionalOrders(
      userId,
      type,
      stockCode?.trim() || undefined,
    );
    return {
      data: orders,
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 平仓订单
   */
  @Post('order/:id/close')
  async closeOrder(@Request() req, @Param('id') orderId: number) {
    const userId = req.user.id;
    const order = await this.tradeOrderService.closeOrder(orderId, userId);
    return {
      data: order,
      code: 0,
      msg: '订单平仓成功',
    };
  }

  /**
   * 获取用户订单列表
   */
  @Get('orders')
  async getUserOrders(
    @Request() req,
    @Query('status') status?: OrderStatus,
    @Query('limit') limit?: number,
    @Query('accountType') accountType?: string,
  ) {
    const userId = req.user.id;
    const type = accountType === 'real' ? AccountType.REAL : AccountType.DEMO;
    const orders = await this.tradeOrderService.getUserOrders(
      userId,
      status,
      limit ? parseInt(limit.toString()) : 50,
      type,
    );
    return {
      data: orders,
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 获取用户订单列表（分页）：持仓页「加载更多」按页拉取，每页默认 50 条
   */
  @Get('orders/page')
  async getUserOrdersPaged(
    @Request() req,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('accountType') accountType?: string,
    @Query('status') status?: string,
    @Query('symbol') symbol?: string,
    @Query('startTime') startTime?: string,
    @Query('endTime') endTime?: string,
    @Query('tradeType') tradeType?: string,
    @Query('pnl') pnl?: string,
  ) {
    const userId = req.user.id;
    const type = accountType === 'real' ? AccountType.REAL : AccountType.DEMO;
    const result = await this.tradeOrderService.getUserOrdersPaged(
      userId,
      page ? parseInt(page.toString()) : 1,
      limit ? parseInt(limit.toString()) : 50,
      type,
      {
        status: Object.values(OrderStatus).includes(status as OrderStatus) ? (status as OrderStatus) : undefined,
        symbol: symbol?.trim() || undefined,
        startTime: startTime ? new Date(startTime) : undefined,
        endTime: endTime ? new Date(endTime) : undefined,
        tradeType: tradeType === 'bull' || tradeType === 'bear' ? tradeType : undefined,
        pnl: pnl === 'win' || pnl === 'loss' ? pnl : undefined,
      },
    );
    return {
      data: result,
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 获取用户当前持仓
   */
  @Get('orders/open')
  async getUserOpenOrders(@Request() req, @Query('accountType') accountType?: string) {
    const userId = req.user.id;
    const type = accountType === 'real' ? AccountType.REAL : AccountType.DEMO;
    const orders = await this.tradeOrderService.getUserOpenOrders(userId, type);
    return {
      data: orders,
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 获取订单详情
   */
  @Get('order/:id')
  async getOrderById(@Request() req, @Param('id') orderId: number) {
    const userId = req.user.id;
    const order = await this.tradeOrderService.getOrderById(orderId, userId);
    return {
      data: order,
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 标记结算结果已确认（点击「重新交易」）：持久化确认态，刷新/切页后不再回滚为旧的「重新交易」
   */
  @Post('order/:id/acknowledge')
  async acknowledgeOrder(@Request() req, @Param('id') orderId: number) {
    const userId = req.user.id;
    const order = await this.tradeOrderService.acknowledgeResult(orderId, userId);
    return {
      data: order,
      code: 0,
      msg: '确认成功',
    };
  }

  /**
   * 获取用户交易统计
   */
  @Get('stats')
  async getUserStats(@Request() req, @Query('accountType') accountType?: string) {
    const userId = req.user.id;
    const type = accountType === 'real' ? AccountType.REAL : AccountType.DEMO;
    const stats = await this.tradeOrderService.getUserStats(userId, type);
    return {
      data: stats,
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 获取持仓页摘要数据，减少前端高频轮询时的请求数量
   */
  @Get('dashboard')
  async getDashboard(@Request() req, @Query('accountType') accountType?: string) {
    const userId = req.user.id;
    const currentType =
      accountType === 'real' ? AccountType.REAL : AccountType.DEMO;
    const otherType =
      currentType === AccountType.REAL ? AccountType.DEMO : AccountType.REAL;

    const [
      stats,
      currentBalance,
      otherBalance,
      rewardSetting,
      openOrders,
      historyOrders,
      historyTotal,
      todayPnl,
      conditionalCount,
    ] = await Promise.all([
      this.tradeOrderService.getUserStats(userId, currentType),
      this.accountService.getBalance(userId, currentType),
      this.accountService.getBalance(userId, otherType),
      this.rewardSettingService.getByAccountType(currentType),
      this.tradeOrderService.getUserOpenOrders(userId, currentType),
      this.tradeOrderService.getUserOrders(
        userId,
        OrderStatus.CLOSED,
        50,
        currentType,
      ),
      this.tradeOrderService.countUserOrders(userId, OrderStatus.CLOSED, currentType),
      // 今日盈亏（真实/模拟）：按用户国家时区交易日统计，供持仓页资产卡片展示
      this.tradeOrderService.getTodayPnl(userId),
      // 待触发条件单数量（持仓页 Tab 角标）
      this.tradeOrderService.countUserConditionalOrders(userId, currentType),
    ]);

    return {
      stats,
      todayPnl,
      balances: {
        current: currentBalance,
        demo:
          currentType === AccountType.DEMO ? currentBalance : otherBalance,
        real:
          currentType === AccountType.REAL ? currentBalance : otherBalance,
      },
      reward: {
        rewardAmount: rewardSetting?.rewardAmount || 0,
        isActive: rewardSetting?.isActive || 0,
      },
      openOrders,
      historyOrders,
      historyTotal,
      conditionalCount,
      serverTime: new Date().toISOString(),
    };
  }
}
