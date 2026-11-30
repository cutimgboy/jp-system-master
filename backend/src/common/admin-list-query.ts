import { Between, In } from 'typeorm';
import { DataSource } from 'typeorm';
import { UserAccountOpenEntity } from '../user/entities/user-account-open.entity';

/** 审核列表通用筛选参数：时间范围（提交时间）+ 用户国籍 */
export interface AdminListQuery {
  startTime?: string; // yyyy-MM-dd 或完整 ISO，含当天起点
  endTime?: string; // yyyy-MM-dd，含当天末尾 23:59:59.999
  country?: string; // 用户国籍（user_account_open.nationality 等值匹配）
}

/** createTime 范围条件（空入参返回 {} 不参与 where） */
export function createTimeRangeFilter(startTime?: string, endTime?: string): Record<string, any> {
  if (!startTime?.trim() && !endTime?.trim()) return {};
  const parseStart = (value: string) => (value.includes('T') ? new Date(value) : new Date(`${value}T00:00:00`));
  const parseEnd = (value: string) => (value.includes('T') ? new Date(value) : new Date(`${value}T23:59:59.999`));
  const start = startTime?.trim() ? parseStart(startTime.trim()) : new Date(0);
  const end = endTime?.trim() ? parseEnd(endTime.trim()) : new Date('9999-12-31T23:59:59.999');
  return { createTime: Between(start, end) };
}

/** 按国籍取用户 ID 集合；未传国籍返回 null（不筛选）；无匹配用户返回空数组（调用方据此短路返回空集） */
export async function userIdsByNationality(dataSource: DataSource, country?: string): Promise<number[] | null> {
  const value = country?.trim();
  if (!value) return null;
  const rows = await dataSource.getRepository(UserAccountOpenEntity).find({
    where: { nationality: value },
    select: ['userId'],
  });
  return rows.map((row) => row.userId);
}

/** 组合 where：时间范围 + 国籍（userId In）；国籍无匹配时返回 null 表示空结果 */
export async function buildAdminListWhere(
  dataSource: DataSource,
  query: AdminListQuery | undefined,
  base: Record<string, any> = {},
): Promise<Record<string, any> | null> {
  const where: Record<string, any> = { ...base, ...createTimeRangeFilter(query?.startTime, query?.endTime) };
  const userIds = await userIdsByNationality(dataSource, query?.country);
  if (userIds !== null) {
    if (userIds.length === 0) return null;
    where.userId = In(userIds);
  }
  return where;
}
