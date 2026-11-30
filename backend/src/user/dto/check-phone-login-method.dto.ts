import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches } from 'class-validator';
import { normalizeArabicDigits } from '../../common/normalize-digits';

export class CheckPhoneLoginMethodDto {
  @ApiProperty({ description: '手机号', example: '13800138000' })
  @IsNotEmpty({ message: '手机号不能为空' })
  @IsString()
  @Matches(/^\d{6,15}$/, { message: '手机号格式不正确' })
  @Transform(({ value }) => (typeof value === 'string' ? normalizeArabicDigits(value).trim() : value))
  phone: string;
}
