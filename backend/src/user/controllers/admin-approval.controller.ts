import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { Roles } from '../decorators/roles.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ApprovalService } from '../services/approval.service';
import { clientIpOf } from '../../common/request-ip';

/** 操作人身份归一化（与 account-open.controller operatorOf 同口径）：staff JWT / legacy 管理员统一数字 ID */
function operatorOf(admin: any): { id?: number; name: string } {
  const id =
    typeof admin?.staffId === 'number'
      ? admin.staffId
      : typeof admin?.id === 'number'
        ? admin.id
        : undefined;
  const name = admin?.name || admin?.nickname || admin?.username || `管理员${id ?? ''}`;
  return { id, name };
}

/**
 * 二级审批（审核管理-二级审批）：
 * 高危资金操作（人工调账/入金补录/赠金发放/赠金扣减）提交后的审批入口，通过后才真正执行。
 */
@Controller('admin/approvals')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminApprovalController {
  constructor(private readonly approvalService: ApprovalService) {}

  /** 审批单列表（分页 + 状态/类型筛选） */
  @Get()
  async list(
    @Query('status') status?: string,
    @Query('kind') kind?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const data = await this.approvalService.list({
      status,
      kind,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    return {
      data,
      code: 0,
      msg: '请求成功',
    };
  }

  /** 审批通过（立即执行原高危操作） */
  @Post(':id/approve')
  async approve(
    @CurrentUser() admin,
    @Param('id', ParseIntPipe) id: number,
    @Req() req,
    @Body() body: { remark?: string },
  ) {
    const record = await this.approvalService.approve(id, operatorOf(admin), body?.remark, clientIpOf(req));
    return {
      data: record,
      code: 0,
      msg: '审批通过，操作已执行',
    };
  }

  /** 审批驳回（不执行任何资金操作） */
  @Post(':id/reject')
  async reject(
    @CurrentUser() admin,
    @Param('id', ParseIntPipe) id: number,
    @Req() req,
    @Body() body: { remark?: string },
  ) {
    const record = await this.approvalService.reject(id, operatorOf(admin), body?.remark, clientIpOf(req));
    return {
      data: record,
      code: 0,
      msg: '审批已驳回',
    };
  }
}
