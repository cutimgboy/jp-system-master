import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * 新增汇率币种 DTO（契约：POST /admin/exchange-rates）
 */
export class CreateExchangeRateDto {
  @IsString()
  @MinLength(2)
  @MaxLength(10)
  code: string;

  @IsString()
  @MaxLength(50)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  symbol?: string;

  @Type(() => Number)
  @IsNumber({}, { message: '汇率必须为数字' })
  @Min(0.000001, { message: '汇率必须大于 0' })
  ratePerUsd: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  sort?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

/**
 * 编辑汇率 DTO（契约：PUT /admin/exchange-rates/:code { ratePerUsd, reason }）
 * 页面约定：覆盖原因必填（写入变更留痕），汇率 6 位小数
 */
export class UpdateExchangeRateDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: '汇率必须为数字' })
  @Min(0.000001, { message: '汇率必须大于 0' })
  ratePerUsd?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  symbol?: string;

  @IsOptional()
  @IsIn(['active', 'fallback'])
  status?: 'active' | 'fallback';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  sort?: number;
}
