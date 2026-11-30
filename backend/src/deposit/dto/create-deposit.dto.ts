import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateDepositDto {
  @Type(() => Number)
  @IsNumber({}, { message: '金额必须为数字' })
  @Min(0.01, { message: '金额必须大于0' })
  amount: number;

  /** 用户银行卡ID：传入时服务端按 id+登录用户解析真实卡号（前端列表已脱敏，不回传明文卡号） */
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

  @IsString()
  @MaxLength(100)
  systemBankName: string;

  @IsString()
  @MaxLength(100)
  systemAccountName: string;

  @IsString()
  @MaxLength(50)
  systemAccountNumber: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  receiptImages?: string[];
}
