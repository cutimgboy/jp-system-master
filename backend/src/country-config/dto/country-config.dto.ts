import { IsString, IsInt, IsNumber, IsArray, IsOptional, IsIn, IsObject, Min, Max, MaxLength, Matches } from 'class-validator';

const DISPLAY_CURRENCIES = ['USD', 'USDT'];

/** 新增国家配置 DTO */
export class CreateCountryConfigDto {
  @IsString()
  @Matches(/^[A-Z]{2}$/, { message: 'countryCode 必须为 2 位大写 ISO 国家代码' })
  countryCode: string;

  @IsString()
  @MaxLength(64)
  countryNameZh: string;

  @IsString()
  @MaxLength(64)
  countryNameEn: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  flagLogo?: string;

  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'currencyCode 必须为 3 位大写币种代码，如 VND' })
  currencyCode: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+\d{1,7}$/, { message: 'dialCode 需为国际电话区号格式，如 +84' })
  dialCode?: string;

  @IsOptional()
  @IsIn([0, 1])
  supported?: number;

  @IsOptional()
  @IsIn([...DISPLAY_CURRENCIES], { message: 'defaultDisplayCurrency 仅支持 USD/USDT/本币代码' })
  @IsString()
  defaultDisplayCurrency?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  switchableCurrencies?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(8)
  displayDecimals?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  investmentStep?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minDepositUsd?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minWithdrawUsd?: number;

  @IsOptional()
  @IsIn([0, 1])
  requireNationalityMatch?: number;

  @IsOptional()
  @IsIn([0, 1])
  identityReviewAuto?: number;

  @IsOptional()
  @IsIn([0, 1])
  addressReviewAuto?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  serviceAgentName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  serviceAgentAvatar?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  serviceGreeting?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  serviceGreetingEn?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  serviceGuideQuestions?: string[];

  @IsOptional()
  @IsObject()
  serviceGreetingI18n?: Record<string, string>;

  @IsOptional()
  @IsObject()
  serviceGuideQuestionsI18n?: Record<string, string[]>;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: string;
}

/** 更新国家配置 DTO（全字段可选） */
export class UpdateCountryConfigDto {
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{2}$/, { message: 'countryCode 必须为 2 位大写 ISO 国家代码' })
  countryCode?: string;

  @IsOptional()
  @IsIn([0, 1])
  supported?: number;

  @IsOptional()
  @IsString()
  @Matches(/^\+\d{1,7}$/, { message: 'dialCode 需为国际电话区号格式，如 +84' })
  dialCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  countryNameZh?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  countryNameEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  flagLogo?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currencyCode?: string;

  @IsOptional()
  @IsString()
  defaultDisplayCurrency?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  switchableCurrencies?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(8)
  displayDecimals?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  investmentStep?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minDepositUsd?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minWithdrawUsd?: number;

  @IsOptional()
  @IsIn([0, 1])
  requireNationalityMatch?: number;

  @IsOptional()
  @IsIn([0, 1])
  identityReviewAuto?: number;

  @IsOptional()
  @IsIn([0, 1])
  addressReviewAuto?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  serviceAgentName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  serviceAgentAvatar?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  serviceGreeting?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  serviceGreetingEn?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  serviceGuideQuestions?: string[];

  @IsOptional()
  @IsObject()
  serviceGreetingI18n?: Record<string, string>;

  @IsOptional()
  @IsObject()
  serviceGuideQuestionsI18n?: Record<string, string[]>;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: string;
}

/** 批量更新排序 */
export class UpdateSortOrderDto {
  @IsArray()
  items: { id: number; displayOrder: number }[];
}
