import { BadRequestException } from '@nestjs/common';
import { StaffAdminUser } from '../user/services/auth.service';
import { UserEntity } from '../user/entities/user.entity';

/** 后台操作人身份联合类型：员工（id 为 'staff:<n>' 字符串）或旧版 users 表管理员（id 为数字） */
export type OperatorUser = StaffAdminUser | UserEntity;

/**
 * 解析后台审核人数字 ID（写入 int 类型 reviewerId 列用）。
 * 后台员工 JWT 的 id 是字符串 'staff:<staffId>'，直接落库会报
 * Incorrect integer value: 'staff:x' for column 'reviewerId'；
 * 优先取 staffId（员工数字主键），兼容旧版管理员用户（id 为数字）。
 */
export function resolveReviewerId(user: Record<string, any> | null | undefined): number {
  const staffId = Number(user?.staffId);
  if (Number.isFinite(staffId)) {
    return staffId;
  }
  return Number(user?.id);
}

/**
 * 运行时兜底：审核人 ID 必须为有限数字才允许写入 int 列，
 * 非法时抛明确业务错误（替代 MySQL 底层的 Incorrect integer value 报错）。
 */
export function assertReviewerId(id: unknown, action = '审核'): number {
  const num = Number(id);
  if (!Number.isFinite(num) || num <= 0) {
    throw new BadRequestException(`${action}人身份无效，无法记录操作人，请使用后台员工账号重试`);
  }
  return num;
}
