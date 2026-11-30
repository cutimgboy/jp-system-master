import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { ExchangeRateService } from './exchange-rate.service';
import { CreateExchangeRateDto, UpdateExchangeRateDto } from './dto/exchange-rate.dto';

/**
 * APP 公开接口：汇率列表（1 USD 兑换该币种金额）
 * 前端币种切换按 code 匹配应用（契约：GET /api/exchange-rates）
 */
@ApiTags('汇率')
@Controller('api/exchange-rates')
export class ExchangeRateController {
  constructor(private readonly exchangeRateService: ExchangeRateService) {}

  /**
   * 已启用汇率列表（仅 enabled=1，按 sort 升序）
   */
  @Get()
  @ApiOperation({ summary: '获取已启用的汇率列表' })
  async getRates() {
    try {
      const rates = await this.exchangeRateService.findEnabledRates();
      return {
        data: rates,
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

/**
 * 管理后台：汇率管理页
 * 页面「目标接口」注释约定：GET/PUT /admin/exchange-rates、GET /admin/exchange-rates/:code/history
 */
@ApiTags('汇率管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin/exchange-rates')
export class AdminExchangeRateController {
  constructor(private readonly exchangeRateService: ExchangeRateService) {}

  private resolveOperator(user: any): string {
    return user?.username || user?.nickname || `admin${user?.id ?? ''}`;
  }

  /**
   * 汇率列表（契约：GET /admin/exchange-rates）
   */
  @Get()
  @ApiOperation({ summary: '获取全量汇率列表' })
  async getRates() {
    try {
      const rates = await this.exchangeRateService.findAllAdmin();
      return {
        data: rates,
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
   * 新增币种（契约：POST /admin/exchange-rates）
   */
  @Post()
  @ApiOperation({ summary: '新增汇率币种' })
  async createRate(@CurrentUser() user, @Body() data: CreateExchangeRateDto) {
    try {
      const created = await this.exchangeRateService.create(data, this.resolveOperator(user));
      return {
        data: created,
        code: 0,
        msg: '创建成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: error?.message || '创建失败',
      };
    }
  }

  /**
   * 启用/停用币种（契约：PUT /admin/exchange-rates/:code/toggle）
   */
  @Put(':code/toggle')
  @ApiOperation({ summary: '启用/停用汇率币种' })
  async toggleRate(@Param('code') code: string, @CurrentUser() user) {
    try {
      const updated = await this.exchangeRateService.toggle(code, this.resolveOperator(user));
      if (!updated) {
        return {
          data: null,
          code: 1,
          msg: '币种不存在',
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

  /**
   * 编辑汇率/配置（契约：PUT /admin/exchange-rates/:code { ratePerUsd, reason }）
   */
  @Put(':code')
  @ApiOperation({ summary: '编辑汇率（手动覆盖，需填写原因写入留痕）' })
  async updateRate(
    @Param('code') code: string,
    @CurrentUser() user,
    @Body() data: UpdateExchangeRateDto,
  ) {
    try {
      const updated = await this.exchangeRateService.update(code, data, this.resolveOperator(user));
      if (!updated) {
        return {
          data: null,
          code: 1,
          msg: '币种不存在',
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
   * 汇率变更历史（契约：GET /admin/exchange-rates/:code/history）
   */
  @Get(':code/history')
  @ApiOperation({ summary: '获取某币种汇率变更历史' })
  async getHistory(@Param('code') code: string) {
    try {
      const history = await this.exchangeRateService.findHistory(code);
      return {
        data: history,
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
