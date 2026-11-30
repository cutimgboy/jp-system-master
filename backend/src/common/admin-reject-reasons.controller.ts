import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import type { OperatorUser } from './reviewer-id';
import { resolveReviewerId } from './reviewer-id';
import { REJECT_REASON_SCENES } from './reject-reason.service';
import { RejectReasonService } from './reject-reason.service';
import type { UpsertRejectReasonDto } from './reject-reason.service';

@ApiTags('审核驳回原因字典')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin/reject-reasons')
export class AdminRejectReasonsController {
  constructor(private readonly rejectReasonService: RejectReasonService) {}

  /** 字典列表（scene 可选；includeDisabled=false 时仅启用项，供审核下拉使用） */
  @Get()
  @ApiOperation({ summary: '驳回原因字典列表（按审核场景）' })
  async list(@Query('scene') scene?: string, @Query('includeDisabled') includeDisabled?: string) {
    try {
      const data = await this.rejectReasonService.list(scene?.trim() || undefined, includeDisabled !== 'false');
      return { data, code: 0, msg: '获取成功' };
    } catch (error) {
      return { data: null, code: 1, msg: error?.message || '获取失败' };
    }
  }

  /** 支持的审核场景枚举（供后台 tab 渲染） */
  @Get('scenes')
  @ApiOperation({ summary: '驳回原因审核场景枚举' })
  listScenes() {
    return { data: REJECT_REASON_SCENES, code: 0, msg: '获取成功' };
  }

  @Post()
  @ApiOperation({ summary: '新增驳回原因' })
  async create(@Body() dto: UpsertRejectReasonDto, @CurrentUser() user: OperatorUser) {
    try {
      const data = await this.rejectReasonService.create({ ...dto, updater: String(resolveReviewerId(user)) });
      return { data, code: 0, msg: '新增成功' };
    } catch (error) {
      return { data: null, code: 1, msg: error?.message || '新增失败' };
    }
  }

  @Put(':id')
  @ApiOperation({ summary: '编辑驳回原因（文案/多语言/启停/排序）' })
  async update(@Param('id') id: number, @Body() dto: UpsertRejectReasonDto, @CurrentUser() user: OperatorUser) {
    try {
      const data = await this.rejectReasonService.update(Number(id), dto, String(resolveReviewerId(user)));
      return { data, code: 0, msg: '更新成功' };
    } catch (error) {
      return { data: null, code: 1, msg: error?.message || '更新失败' };
    }
  }
}
