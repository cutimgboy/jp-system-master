import { Controller, Get, Post, Param, Query, Body, HttpException, HttpStatus, Sse, MessageEvent, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiQuery } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { QuoteService } from './quote.service';
import { StockTickData } from './entities/stock-tick.entity';
import { MarketHolidayEntity } from '../admin/entities/market-holiday.entity';
import { Observable } from 'rxjs';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { TestPriceCalculationDto } from './dto/test-price-calculation.dto';

/**
 * 行情数据控制器
 * 提供 HTTP API 接口供客户端轮询获取股票行情数据
 */
@ApiTags('行情数据')
@Controller('api/quote')
export class QuoteController {
  constructor(
    private readonly quoteService: QuoteService,
    @InjectRepository(MarketHolidayEntity)
    private readonly marketHolidayRepository: Repository<MarketHolidayEntity>,
  ) {}

  /**
   * 获取订阅的股票列表
   */
  @Get('symbols')
  @ApiOperation({ summary: '获取订阅的股票列表' })
  @ApiResponse({
    status: 200,
    description: '成功获取股票列表',
    schema: {
      type: 'object',
      properties: {
        symbols: {
          type: 'array',
          items: { type: 'string' },
          description: '股票代码列表'
        }
      }
    }
  })
  async getStockSymbols() {
    try {
      const symbols = await this.quoteService.getSubscribedSymbols();
      return {
        symbols,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException('获取股票列表失败', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 获取所有股票实时行情数据
   */
  @Get('realtime')
  @ApiOperation({ summary: '获取所有股票实时行情数据' })
  @ApiResponse({
    status: 200,
    description: '成功获取股票实时行情数据',
    schema: {
      type: 'object',
      properties: {
        codeList: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              code: { type: 'string', description: '股票代码' },
              buy_price: { type: 'number', description: '买入价格' },
              sale_price: { type: 'number', description: '卖出价格' }
            }
          }
        }
      }
    }
  })
  async getAllRealtimeQuotes() {
    try {
      return await this.quoteService.getAllRealtimeQuotes();
    } catch (error) {
      throw new HttpException('获取实时行情数据失败', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 获取指定股票的实时行情数据
   */
  @Get('realtime/:code')
  @ApiOperation({ summary: '获取指定股票的实时行情数据' })
  @ApiParam({ 
    name: 'code', 
    description: '股票代码，如: AAPL.US' 
  })
  @ApiResponse({ 
    status: 200, 
    description: '成功获取股票实时行情数据',
    schema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: '股票代码' },
        buy_price: { type: 'number', description: '买入价格' },
        sale_price: { type: 'number', description: '卖出价格' }
      }
    }
  })
  async getRealtimeQuote(@Param('code') code: string) {
    try {
      if (!code) {
        throw new HttpException('股票代码不能为空', HttpStatus.BAD_REQUEST);
      }

      return await this.quoteService.getRealtimeQuote(code);
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException('获取股票实时行情数据失败', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 行情页情绪指数：全部品种近 30 分钟买卖占比
   * 数据来自 tick 链路的分钟滚动分桶（纯内存），不查询数据库
   */
  @Get('sentiment')
  @ApiOperation({ summary: '获取全部品种的买卖盘情绪（看涨/看跌比例）' })
  async getAllQuoteSentiment() {
    return this.quoteService.getAllQuoteSentiment();
  }

  /**
   * 买卖盘情绪（APP 看涨/看跌比例条数据源）
   * 基于今日成交记录按交易方向聚合委托量：
   * 买一占比 = 买方向委托量 / (买方向委托量 + 卖方向委托量)
   */
  @Get('sentiment/:code')
  @ApiOperation({ summary: '获取指定品种的买卖盘情绪（看涨/看跌比例）' })
  @ApiParam({
    name: 'code',
    description: '品种代码，如: BTCUSD / AAPL.US'
  })
  @ApiResponse({
    status: 200,
    description: '成功获取买卖盘情绪数据',
    schema: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        hasData: { type: 'boolean', description: '今日是否已有成交数据' },
        buyVolume: { type: 'number', description: '买方向委托量合计' },
        sellVolume: { type: 'number', description: '卖方向委托量合计' },
        buyRatio: { type: 'number', description: '买一占比（%）' },
        sellRatio: { type: 'number', description: '卖一占比（%）' },
        latestPrice: { type: 'number', description: '今日最近一笔成交价' },
        latestTime: { type: 'string', nullable: true, description: '最近成交时间 ISO' }
      }
    }
  })
  async getQuoteSentiment(@Param('code') code: string) {
    try {
      if (!code) {
        throw new HttpException('品种代码不能为空', HttpStatus.BAD_REQUEST);
      }
      return await this.quoteService.getQuoteSentiment(code);
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException('获取买卖盘情绪失败', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 获取历史 K 线快照
   */
  @Get('kline/:code')
  @ApiOperation({ summary: '获取历史 K 线快照' })
  @ApiParam({
    name: 'code',
    description: '股票代码，如: AAPL.US'
  })
  @ApiQuery({
    name: 'interval',
    required: false,
    description: 'K 线周期，支持 1s/5s/15s/1m/5m/15m/1h/1d，默认 1s'
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '返回条数，默认 300，最多 1200'
  })
  @ApiQuery({
    name: 'end_time',
    required: false,
    description: '分页游标：unix 秒/毫秒时间戳，返回 bucket_time 早于该值的 limit 根（取上一页最左一根的时间戳）'
  })
  async getKlineSnapshot(
    @Param('code') code: string,
    @Query('interval') interval: string = '1s',
    @Query('limit') limit: string = '300',
    @Query('end_time') endTime?: string,
  ) {
    try {
      if (!code) {
        throw new HttpException('股票代码不能为空', HttpStatus.BAD_REQUEST);
      }

      return await this.quoteService.getKlineSnapshot(code, interval, limit, endTime);
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException('获取K线数据失败', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 获取所有订阅的股票行情数据（兼容旧接口）
   */
  @Get()
  @ApiOperation({ summary: '获取所有订阅的股票行情数据（兼容旧接口）' })
  @ApiResponse({ 
    status: 200, 
    description: '成功获取股票行情数据',
    schema: {
      type: 'object',
      properties: {
        data: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              code: { type: 'string', description: '股票代码' },
              price: { type: 'string', description: '最新价格' },
              volume: { type: 'string', description: '成交量' },
              tick_time: { type: 'string', description: '时间戳' },
              timestamp: { type: 'string', description: '缓存时间' }
            }
          }
        },
        total: { type: 'number', description: '股票数量' }
      }
    }
  })
  async getAllQuotes() {
    try {
      // 重定向到新的实时行情接口
      return await this.quoteService.getAllRealtimeQuotes();
    } catch (error) {
      throw new HttpException('获取行情数据失败', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 获取连接状态信息
   */
  @Get('status/connection')
  @ApiOperation({ summary: '获取 WebSocket 连接状态' })
  @ApiResponse({ 
    status: 200, 
    description: '成功获取连接状态信息' 
  })
  async getConnectionStatus() {
    try {
      const status = this.quoteService.getConnectionStatus();
      const subscribedSymbols = this.quoteService.getSubscribedSymbols();

      return {
        connectionStatus: status,
        subscribedSymbols,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException('获取连接状态失败', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 获取缓存统计信息
   */
  @Get('status/cache')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: '获取 Redis 缓存统计信息' })
  @ApiResponse({ 
    status: 200, 
    description: '成功获取缓存统计信息' 
  })
  async getCacheStats() {
    try {
      const stats = await this.quoteService.getCacheStats();
      return {
        success: true,
        data: stats,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException('获取缓存统计信息失败', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 清理过期缓存
   */
  @Post('maintenance/clean-cache')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: '清理过期的缓存数据' })
  @ApiResponse({ 
    status: 200, 
    description: '成功清理过期缓存' 
  })
  async cleanExpiredCache() {
    try {
      const deletedCount = await this.quoteService.cleanExpiredCache();
      return {
        success: true,
        message: `成功清理 ${deletedCount} 个过期缓存项`,
        deletedCount,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException('清理过期缓存失败', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 测试价格计算逻辑
   */
  @Post('test/price-calculation')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: '测试价格计算逻辑' })
  @ApiResponse({
    status: 200,
    description: '成功测试价格计算'
  })
  async testPriceCalculation(@Body() body: TestPriceCalculationDto) {
    try {
      const result = await this.quoteService.testPriceCalculation(body.code, body.price);
      return {
        success: true,
        data: result,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException('测试价格计算失败', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * SSE 多品种行情推送（行情列表 / 自选页）
   * 一次连接推送所有品种的 tick（1 秒节流批量下发），替代前端轮询全量快照
   */
  @Sse('stream/quotes/all')
  @ApiOperation({ summary: 'SSE 多品种行情推送' })
  @ApiResponse({
    status: 200,
    description: '成功建立 SSE 连接',
  })
  streamAllQuotes(): Observable<MessageEvent> {
    return this.quoteService.streamAllQuotes();
  }

  /**
   * SSE 实时行情推送
   * 客户端通过此接口订阅实时 K 线数据
   */
  @Sse('stream/:code')
  @ApiOperation({ summary: 'SSE 实时行情推送' })
  @ApiParam({
    name: 'code',
    description: '股票代码，如: AAPL.US'
  })
  @ApiResponse({
    status: 200,
    description: '成功建立 SSE 连接'
  })
  streamQuote(@Param('code') code: string): Observable<MessageEvent> {
    return this.quoteService.streamQuote(code);
  }
}

/**
 * APP 公开交易日历控制器
 * GET /api/market/holidays — 前端 tradingConfig.fetchHolidays 消费
 */
@ApiTags('行情数据')
@Controller('api/market')
export class MarketCalendarController {
  constructor(
    @InjectRepository(MarketHolidayEntity)
    private readonly marketHolidayRepository: Repository<MarketHolidayEntity>,
  ) {}

  /**
   * 获取交易日历（节假日/临时休市）
   * 返回结构：{ date: 'YYYY-MM-DD', name?: string, symbols: 'all' | string[] }
   * 日期口径：后台按北京时间（GMT+8）自然日配置；前端将每个 date 换算为
   * 北京时间 00:00–24:00 的真实时刻区间后再按用户本地时区判定/展示。
   * 进行中/已配置假期按起止日期展开为逐日条目（单条上限 366 天，防止脏数据撑爆响应）
   */
  @Get('holidays')
  @ApiOperation({ summary: '获取交易日历（节假日/临时休市，逐日展开）' })
  async getHolidays() {
    const rows = await this.marketHolidayRepository.find({
      where: [{ status: 'active' }, { status: 'scheduled' }],
      order: { dateStart: 'DESC' },
    });

    const holidays: Array<{ date: string; name?: string; symbols: 'all' | string[] }> = [];
    const MS_PER_DAY = 24 * 3600 * 1000;
    for (const row of rows) {
      const symbols: 'all' | string[] = row.scope === 'all' ? 'all' : (Array.isArray(row.symbols) ? row.symbols : 'all');
      const start = new Date(`${row.dateStart}T00:00:00Z`).getTime();
      const endDate = row.dateEnd || row.dateStart;
      const end = new Date(`${endDate}T00:00:00Z`).getTime();
      if (!Number.isFinite(start) || !Number.isFinite(end)) {
        continue;
      }
      const days = Math.min(Math.max(Math.round((end - start) / MS_PER_DAY), 0), 366);
      for (let offset = 0; offset <= days; offset += 1) {
        const date = new Date(start + offset * MS_PER_DAY).toISOString().slice(0, 10);
        holidays.push({ date, name: row.name, symbols });
      }
    }
    return { code: 0, msg: '请求成功', data: holidays };
  }
}
