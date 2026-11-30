import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, Matches, Length } from 'class-validator';

export class PhonePasswordLoginDto {
  @ApiProperty({ description: '手机号', example: '13800138000' })
  @IsNotEmpty({ message: '手机号不能为空' })
  @IsString()
  @Matches(/^\d{6,15}$/, { message: '手机号格式不正确' })
  phone: string;

  @ApiProperty({ description: '登录密码', example: 'Passw0rd!' })
  @IsNotEmpty({ message: '密码不能为空' })
  @IsString()
  password: string;

  @ApiProperty({ description: '客户端设备ID（登录日志留痕）', required: false })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  deviceId?: string;
}
