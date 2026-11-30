import { Controller, Get, Post, Put, Delete, Body, Param, ParseIntPipe, Req, UseGuards } from '@nestjs/common';
import { CountryConfigService } from './services/country-config.service';
import { CreateCountryConfigDto, UpdateCountryConfigDto, UpdateSortOrderDto } from './dto/country-config.dto';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';

/**
 * APP 公开接口：开户国家/币种/额度配置
 * - GET api/config/countries：支持开户的国家列表（开户下拉、持仓页币种切换、出入金最低额度）
 * - GET api/config/countries/:code：单个国家（含未开放），用于开户时校验「暂不支持该国家地区开户」
 */
@Controller('api/config/countries')
export class CountryConfigController {
  constructor(private readonly service: CountryConfigService) {}

  /** 支持开户的国家列表（supported=1，按 displayOrder 排序） */
  @Get()
  async listSupported() {
    return await this.service.findSupported();
  }

  /**
   * 按请求 IP 自动匹配开户国家/电话区号（登录页默认区号）
   * 注意：路由需在 :code 之前注册，避免 'detect' 被当作国家代码
   */
  @Get('detect')
  async detect(@Req() req: { headers: Record<string, string | string[] | undefined>; ip?: string; socket?: { remoteAddress?: string } }) {
    return await this.service.detectByRequest(req);
  }

  /** 单个国家配置（无论是否开放，含 supported 标记） */
  @Get(':code')
  async getByCode(@Param('code') code: string) {
    return await this.service.findByCode(code);
  }
}

/**
 * 管理后台：前端数据配置-开户国家配置
 */
@Controller('api/admin/frontend-config/countries')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminCountryConfigController {
  constructor(private readonly service: CountryConfigService) {}

  /** 全量配置列表（含未开放国家） */
  @Get()
  async list() {
    return await this.service.findAll();
  }

  @Post()
  async create(@Body() dto: CreateCountryConfigDto) {
    return await this.service.create(dto);
  }

  @Put('sort-order')
  async updateSortOrder(@Body() dto: UpdateSortOrderDto) {
    await this.service.updateSortOrder(dto.items);
    return { success: true };
  }

  @Put(':id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCountryConfigDto) {
    return await this.service.update(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.service.remove(id);
    return { success: true };
  }
}
