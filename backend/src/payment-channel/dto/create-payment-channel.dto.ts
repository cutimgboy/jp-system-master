import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * 新增出入金渠道 DTO（契约：POST /admin/payment-channels）
 */
export class CreatePaymentChannelDto {
  @IsIn(['deposit', 'withdraw'], { message: '渠道类型只能是 deposit 或 withdraw' })
  type: 'deposit' | 'withdraw';

  @IsString()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  region?: string;

  @IsString()
  @MaxLength(100)
  provider: string;

  @IsString()
  @MaxLength(100)
  merchantId: string;

  @Type(() => Number)
  @IsNumber({}, { message: '手续费率必须为数字' })
  @Min(0, { message: '手续费率不能小于0' })
  @Max(100, { message: '手续费率不能大于100' })
  feeRate: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: '固定手续费必须为数字' })
  @Min(0, { message: '固定手续费不能小于0' })
  feeFixedUsd?: number | null;

  @Type(() => Number)
  @IsNumber({}, { message: '单笔限额必须为数字' })
  @Min(0.01, { message: '单笔限额必须大于0' })
  perTxLimit: number;

  @Type(() => Number)
  @IsNumber({}, { message: '日累计限额必须为数字' })
  @Min(0.01, { message: '日累计限额必须大于0' })
  dailyLimit: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  currencies?: string[];

  @IsOptional()
  @IsBoolean()
  threeDs?: boolean;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** 平台收款账户信息（入金渠道展示给用户的打款账户，缺省取收单机构/商户号） */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  systemBankName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  systemAccountName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  systemAccountNumber?: string;
}
