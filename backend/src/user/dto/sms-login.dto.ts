import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, Length } from 'class-validator';
import { APP_LANGUAGES } from '../../common/app-languages';
import { normalizeArabicDigits } from '../../common/normalize-digits';

export class SmsLoginDto {
  @ApiProperty({ description: '手机号', example: '13800138000' })
  @IsNotEmpty({ message: '手机号不能为空' })
  @IsString()
  @Matches(/^\d{6,15}$/, { message: '手机号格式不正确' })
  @Transform(({ value }) => (typeof value === 'string' ? normalizeArabicDigits(value).trim() : value))
  phone: string;

  @ApiProperty({ description: '验证码', example: '123456' })
  @IsNotEmpty({ message: '验证码不能为空' })
  @IsString()
  @Length(6, 6, { message: '验证码长度必须为6位' })
  @Transform(({ value }) => (typeof value === 'string' ? normalizeArabicDigits(value).trim() : value))
  code: string;

  @ApiProperty({ description: '登录页所选国际区号（如 +886，注册门禁按区号精确校验）', example: '+886', required: false })
  @IsOptional()
  @IsString()
  @Matches(/^\+\d{1,6}$/, { message: '区号格式不正确' })
  @Transform(({ value }) => (typeof value === 'string' ? normalizeArabicDigits(value).trim() : value))
  phoneCode?: string;

  @ApiProperty({ description: '账号语言（仅首次注册写入）', example: 'vi', required: false })
  @IsOptional()
  @IsIn(APP_LANGUAGES)
  language?: string;

  @ApiProperty({ description: '客户端设备ID（登录日志留痕）', required: false })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  deviceId?: string;
}
