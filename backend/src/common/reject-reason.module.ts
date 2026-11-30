import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FundRejectReasonEntity } from './funds-reject-reason.entity';
import { RejectReasonService } from './reject-reason.service';
import { AdminRejectReasonsController } from './admin-reject-reasons.controller';

/**
 * 驳回原因字典模块：
 * - 提供字典 CRUD（admin/reject-reasons）供后台维护
 * - 导出 RejectReasonService 供各审核控制器做 reason 动态校验（DB 优先、静态兜底）
 */
@Module({
  imports: [TypeOrmModule.forFeature([FundRejectReasonEntity])],
  controllers: [AdminRejectReasonsController],
  providers: [RejectReasonService],
  exports: [RejectReasonService],
})
export class RejectReasonModule {}
