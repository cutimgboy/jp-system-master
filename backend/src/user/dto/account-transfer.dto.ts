import { IsEnum, IsNumber, IsOptional, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { AccountType } from '../entities/user-account.entity';

export class AccountTransferDto {
  @Type(() => Number)
  @IsNumber({}, { message: '金额必须为数字' })
  @Min(0.01, { message: '金额必须大于0' })
  amount: number;

  @IsOptional()
  @IsEnum(AccountType, { message: '账户类型不正确' })
  accountType?: AccountType;

  /** 目标用户数字 ID（admin 测试用；不传默认操作本人账户，员工账号必须显式指定） */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: '目标用户ID必须为数字' })
  userId?: number;
}
