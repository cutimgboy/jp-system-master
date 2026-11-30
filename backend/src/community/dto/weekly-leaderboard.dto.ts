import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/** 榜单类型（胜率 / 盈利 / 金额），与前后端约定的 boardKey 一致 */
export const WEEKLY_BOARD_KEYS = ['winrate', 'profit', 'amount'] as const;

/** 单条榜单条目（与 admin 导入的 entries 字段、前端 App 展示字段一致） */
export class WeeklyLeaderboardEntryDto {
  @IsInt()
  @Min(1)
  rank: number;

  @IsInt()
  @Min(0)
  userId: number;

  @IsString()
  nickname: string;

  @IsString()
  nationality: string;

  @IsInt()
  @Min(0)
  trades: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  winRate: number;

  @IsNumber()
  profitUsd: number;

  @IsNumber()
  @Min(0)
  amountUsd: number;

  @IsOptional()
  @IsBoolean()
  maskName?: boolean;
}

/**
 * 导入某周某榜单的一个日终快照请求体
 * POST /api/admin/frontend-config/leaderboards/import-daily
 * 按 (week, board, date) 幂等覆盖：已存在同键快照时整体替换 entries。
 */
export class ImportDailySnapshotDto {
  /** 周标签，如 2026-W45 */
  @Matches(/^\d{4}-W\d{2}$/, { message: 'week 需为 ISO 周标签格式，如 2026-W45' })
  week: string;

  /** 榜单类型：winrate | profit | amount */
  @IsIn([...WEEKLY_BOARD_KEYS])
  board: string;

  /** 快照日期（YYYY-MM-DD，应为该周内日期） */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date 需为 YYYY-MM-DD 格式' })
  date: string;

  /** 当日全量榜单条目 */
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WeeklyLeaderboardEntryDto)
  entries: WeeklyLeaderboardEntryDto[];
}
