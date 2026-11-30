import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { LeaderboardService } from './services/leaderboard.service';
import { CommunitySettingsService } from './services/community-settings.service';
import { WeeklyLeaderboardService } from './services/weekly-leaderboard.service';
import { CreateLeaderboardDto } from './dto/create-leaderboard.dto';
import { UpdateLeaderboardDto } from './dto/update-leaderboard.dto';
import { ImportDailySnapshotDto } from './dto/weekly-leaderboard.dto';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';

@Controller('api/community')
export class CommunityController {
  constructor(
    private readonly leaderboardService: LeaderboardService,
    private readonly settingsService: CommunitySettingsService,
    private readonly weeklyLeaderboardService: WeeklyLeaderboardService,
  ) {}

  /**
   * 获取排行榜数据（公开接口）
   */
  @Get('leaderboard')
  async getLeaderboard() {
    return await this.leaderboardService.findAll();
  }

  /**
   * 获取本周交易榜单（公开接口，前端 App「社区-本周交易榜」专用）：
   * 返回周榜单数组（week × 三榜单 winrate/profit/amount × 日终快照），
   * 结构与 admin/src/mock/leaderboards.ts 约定同构，供前端按 startDate 定位当前周、按日期取最近一份快照。
   */
  @Get('weekly-board')
  async getWeeklyBoard() {
    return await this.weeklyLeaderboardService.getWeekLeaderboards();
  }

  /**
   * 获取社区设置（公开接口）
   */
  @Get('settings')
  async getSettings() {
    return await this.settingsService.getAll();
  }
}

@Controller('api/admin/community')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminCommunityController {
  constructor(
    private readonly leaderboardService: LeaderboardService,
    private readonly settingsService: CommunitySettingsService,
  ) {}

  /**
   * 获取所有排行榜数据
   */
  @Get('leaderboard')
  async getAllLeaderboard() {
    return await this.leaderboardService.findAll();
  }

  /**
   * 创建排行榜记录
   */
  @Post('leaderboard')
  async createLeaderboard(@Body() createDto: CreateLeaderboardDto) {
    return await this.leaderboardService.create(createDto);
  }

  /**
   * 批量更新排序
   */
  @Put('leaderboard/sort-order')
  async updateSortOrder(@Body() items: { id: number; sortOrder: number }[]) {
    await this.leaderboardService.updateSortOrder(items);
    return { success: true };
  }

  /**
   * 更新排行榜记录
   */
  @Put('leaderboard/:id')
  async updateLeaderboard(
    @Param('id') id: string,
    @Body() updateDto: UpdateLeaderboardDto,
  ) {
    return await this.leaderboardService.update(+id, updateDto);
  }

  /**
   * 删除排行榜记录
   */
  @Delete('leaderboard/:id')
  async deleteLeaderboard(@Param('id') id: string) {
    await this.leaderboardService.remove(+id);
    return { success: true };
  }

  /**
   * 更新社区设置
   */
  @Put('settings')
  async updateSettings(@Body() settings: { date: string; participants: number; baseDate?: string; baseParticipants?: number }) {
    return await this.settingsService.updateSettings(settings);
  }
}

/**
 * 后台管理端-前端数据配置-本周交易榜单配置
 * 对应 admin/src/pages/frontend-config/LeaderboardConfig.tsx：
 * - GET  /api/admin/frontend-config/leaderboards           按周聚合查询（与 admin mock/leaderboards.ts 同构）
 * - POST /api/admin/frontend-config/leaderboards/import-daily  导入/覆盖某周某榜单的一个日终快照（幂等）
 */
@Controller('api/admin/frontend-config')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminFrontendConfigLeaderboardController {
  constructor(private readonly weeklyLeaderboardService: WeeklyLeaderboardService) {}

  /**
   * 按周聚合查询周榜单配置（week/rangeText/startDate/status/participants/boards.{winrate,profit,amount}.daily[]），
   * status 由当天日期与该周起止日期推算。
   */
  @Get('leaderboards')
  async getLeaderboards() {
    return await this.weeklyLeaderboardService.getWeekLeaderboards();
  }

  /**
   * 导入某周某榜单的一个日终快照，请求体 { week, board, date, entries[] }，
   * 按 (week, board, date) 幂等覆盖，返回 { imported: n }（由全局拦截器包装为 code/data/msg）。
   */
  @Post('leaderboards/import-daily')
  async importDaily(@Body() dto: ImportDailySnapshotDto) {
    return await this.weeklyLeaderboardService.importDailySnapshot(dto);
  }

  /**
   * 新增未来周（基于现有最大周次顺延一周，重复创建返回明确错误），
   * 返回 { week, startDate, rangeText }。
   */
  @Post('leaderboards/weeks')
  async createNextWeek() {
    return await this.weeklyLeaderboardService.createNextWeek();
  }
}
