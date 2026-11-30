import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';
import { normalizeArabicDigits } from '../../common/normalize-digits';

export class SendSmsDto {
  @ApiProperty({ description: '手机号', example: '13800138000' })
  @IsNotEmpty({ message: '手机号不能为空' })
  @IsString()
  @Matches(/^\d{6,15}$/, { message: '手机号格式不正确' })
  @Transform(({ value }) => (typeof value === 'string' ? normalizeArabicDigits(value).trim() : value))
  phone: string;

  @ApiProperty({ description: '登录页所选国际区号（如 +886，随号段质量监控留痕）', example: '+886', required: false })
  @IsOptional()
  @IsString()
  @Matches(/^\+\d{1,6}$/, { message: '区号格式不正确' })
  @Transform(({ value }) => (typeof value === 'string' ? normalizeArabicDigits(value).trim() : value))
  phoneCode?: string;

  @ApiProperty({
    description: '验证码场景（可选，默认 login）',
    example: 'login',
    required: false,
    enum: ['register', 'login', 'withdraw', 'bindPhone', 'resetPwd', 'changePwd'],
  })
  @IsOptional()
  @IsIn(['register', 'login', 'withdraw', 'bindPhone', 'resetPwd', 'changePwd'], { message: '验证码场景不正确' })
  scene?: string;
}
