import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, Length } from 'class-validator';
import { APP_LANGUAGES } from '../../common/app-languages';

export class EmailLoginDto {
  @ApiProperty({ description: '邮箱地址', example: 'user@example.com' })
  @IsNotEmpty({ message: '邮箱不能为空' })
  @IsEmail({}, { message: '邮箱格式不正确' })
  email: string;

  @ApiProperty({ description: '验证码', example: '123456' })
  @IsNotEmpty({ message: '验证码不能为空' })
  @IsString()
  @Length(6, 6, { message: '验证码长度必须为6位' })
  code: string;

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
