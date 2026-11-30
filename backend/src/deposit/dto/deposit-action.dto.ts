import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * 入金动作 DTO：makeup 补账 / refund 退款 / chargeback 拒付
 */
export class DepositActionDto {
  @IsIn(['makeup', 'refund', 'chargeback'], {
    message: 'action 必须是 makeup、refund 或 chargeback',
  })
  action: 'makeup' | 'refund' | 'chargeback';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
