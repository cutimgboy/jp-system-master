import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * 出金审核 DTO（契约：POST /admin/reviews/withdrawals/:id/reject）
 */
export class ReviewWithdrawalDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
