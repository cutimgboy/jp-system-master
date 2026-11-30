import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * 编辑出入金渠道 DTO（契约：PUT /admin/payment-channels/:id）
 * 地区/类型/卡组织绑定后不可修改，仅允许更新配置项
 */
export class UpdatePaymentChannelDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  provider?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  merchantId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: '手续费率必须为数字' })
  @Min(0, { message: '手续费率不能小于0' })
  @Max(100, { message: '手续费率不能大于100' })
  feeRate?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: '固定手续费必须为数字' })
  @Min(0, { message: '固定手续费不能小于0' })
  feeFixedUsd?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: '单笔限额必须为数字' })
  @Min(0.01, { message: '单笔限额必须大于0' })
  perTxLimit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: '日累计限额必须为数字' })
  @Min(0.01, { message: '日累计限额必须大于0' })
  dailyLimit?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  currencies?: string[];

  @IsOptional()
  @IsBoolean()
  threeDs?: boolean;

  /** 平台收款账户信息（入金渠道展示给用户的打款账户，null 表示该渠道不展示收款账户） */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  systemBankName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  systemAccountName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  systemAccountNumber?: string | null;
}
