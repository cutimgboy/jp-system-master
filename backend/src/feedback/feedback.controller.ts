import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { FeedbackService } from './feedback.service';

/**
 * APP 用户端：意见反馈
 * POST /user/feedback 提交反馈（内容 + 最多4张截图）
 * GET  /user/feedback/list 我的反馈列表（含官方回复）
 */
@ApiTags('意见反馈')
@ApiBearerAuth()
@Controller('user/feedback')
@UseGuards(JwtAuthGuard)
export class FeedbackController {
  constructor(private readonly feedbackService: FeedbackService) {}

  @Post()
  @ApiOperation({ summary: '提交意见反馈' })
  async create(
    @CurrentUser() user,
    @Body() body: { content?: string; images?: string[] },
  ) {
    try {
      const created = await this.feedbackService.create(user.id, body?.content || '', body?.images);
      return {
        data: { id: created.id, status: created.status },
        code: 0,
        msg: '提交成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: error?.message || '提交失败',
      };
    }
  }

  @Get('list')
  @ApiOperation({ summary: '我的反馈列表（含官方回复）' })
  async list(@CurrentUser() user) {
    try {
      const items = await this.feedbackService.listByUser(user.id);
      return {
        data: items,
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
 * 管理后台：意见反馈管理
 * GET /admin/feedback 分页列表；PUT /admin/feedback/:id/reply 官方回复；PUT /admin/feedback/:id/status 更新状态
 */
@ApiTags('意见反馈管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin/feedback')
export class AdminFeedbackController {
  constructor(private readonly feedbackService: FeedbackService) {}

  private resolveOperator(user: any): string {
    return user?.username || user?.nickname || `admin${user?.id ?? ''}`;
  }

  @Get()
  @ApiOperation({ summary: '反馈分页列表（可按状态/关键词/UID/提交时间筛选）' })
  async list(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: 'pending' | 'processing' | 'replied' | 'closed',
    @Query('search') search?: string,
    @Query('userId') userId?: string,
    @Query('dateStart') dateStart?: string,
    @Query('dateEnd') dateEnd?: string,
  ) {
    try {
      const result = await this.feedbackService.listForAdmin(
        Number(page) || 1,
        Number(limit) || 20,
        status || undefined,
        search || undefined,
        Number(userId) || undefined,
        dateStart || undefined,
        dateEnd || undefined,
      );
      return {
        data: result,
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

  @Get('stats')
  @ApiOperation({ summary: '反馈统计（各状态数量 + 今日新增）' })
  async stats() {
    try {
      const data = await this.feedbackService.statsForAdmin();
      return {
        data,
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

  @Put(':id/reply')
  @ApiOperation({ summary: '官方回复反馈（状态自动置为已回复）' })
  async reply(@Param('id') id: string, @CurrentUser() user, @Body() body: { content?: string }) {
    try {
      await this.feedbackService.reply(Number(id), body?.content || '', this.resolveOperator(user));
      return {
        data: null,
        code: 0,
        msg: '回复成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: error?.message || '回复失败',
      };
    }
  }

  @Put(':id/status')
  @ApiOperation({ summary: '更新处理状态' })
  async updateStatus(
    @Param('id') id: string,
    @Body() body: { status?: 'pending' | 'processing' | 'replied' | 'closed' },
  ) {
    try {
      await this.feedbackService.updateStatus(Number(id), body?.status);
      return {
        data: null,
        code: 0,
        msg: '更新成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: error?.message || '更新失败',
      };
    }
  }
}
