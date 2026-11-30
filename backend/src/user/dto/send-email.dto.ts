import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsIn, IsNotEmpty, IsOptional } from 'class-validator';

export class SendEmailDto {
  @ApiProperty({ description: '邮箱地址', example: 'user@example.com' })
  @IsNotEmpty({ message: '邮箱不能为空' })
  @IsEmail({}, { message: '邮箱格式不正确' })
  email: string;

  @ApiProperty({
    description: '业务场景（可选，默认 register）',
    example: 'register',
    required: false,
    enum: ['register', 'bindEmail', 'withdrawVerify'],
  })
  @IsOptional()
  @IsIn(['register', 'bindEmail', 'withdrawVerify'], { message: '业务场景不正确' })
  scene?: string;
}
