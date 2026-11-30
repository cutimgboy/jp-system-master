import { IsOptional, IsIn, IsString, Matches, MaxLength } from 'class-validator';

export class CreateBankCardDto {
  @IsString()
  @MaxLength(100)
  bankName: string;

  @IsString()
  @MaxLength(100)
  accountName: string;

  @IsString()
  @MaxLength(50)
  accountNumber: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  swiftCode?: string;

  @IsOptional()
  @IsString()
  @Matches(/^(0[1-9]|1[0-2])\/\d{2}$/, { message: '有效期格式应为 MM/YY' })
  expiry?: string;
}

export class UpdateBankCardDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  bankName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  accountName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  accountNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  swiftCode?: string;

  @IsOptional()
  @IsString()
  @Matches(/^(0[1-9]|1[0-2])\/\d{2}$/, { message: '有效期格式应为 MM/YY' })
  expiry?: string;

  @IsOptional()
  @IsIn([0, 1], { message: '状态仅支持 0-停用 / 1-正常' })
  status?: number;
}
