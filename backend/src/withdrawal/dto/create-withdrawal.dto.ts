import { IsIn, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * 创建出金申请 DTO（契约：POST /withdraw）
 */
export class CreateWithdrawalDto {
  @Type(() => Number)
  @IsNumber({}, { message: '金额必须为数字' })
  @Min(0.01, { message: '出金金额必须大于0' })
  amount: number;

  @IsIn(['demo', 'real'], { message: '账户类型不正确' })
  accountType: 'demo' | 'real';

  /** 用户银行卡ID：传入时服务端按 id+登录用户解析真实卡号（OCT 原卡退回依赖，前端仅传脱敏列表中的 id） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  bankCardId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  userBankName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  userAccountName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  userAccountNumber?: string;
}
