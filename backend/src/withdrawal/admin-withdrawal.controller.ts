import { Body, Controller, Get, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { resolveReviewerId } from '../common/reviewer-id';
import type { OperatorUser } from '../common/reviewer-id';
import { clientIpOf } from '../common/request-ip';
import { WithdrawalService } from './withdrawal.service';
import { AccountOpenService } from '../user/services/account-open.service';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { ReviewWithdrawalDto } from './dto/review-withdrawal.dto';

/** 关联用户脱敏：响应不携带密码哈希等敏感字段 */
function stripUser<T extends { user?: { password?: unknown } | null } | null>(record: T): T {
  if (record?.user) delete record.user.password;
  return record;
}

/** 操作人身份归一化（与 admin-approval.controller operatorOf 同口径）：staff JWT / legacy 管理员统一数字 ID */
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

@ApiTags('出金审核管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin/reviews/withdrawals')
export class AdminWithdrawalController {
  constructor(
    private readonly withdrawalService: WithdrawalService,
    private readonly accountOpenService: AccountOpenService,
  ) {}

  /**
   * 出金审核列表（契约：GET /admin/reviews/withdrawals?startTime=&endTime=&country=）
   */
  @Get()
  @ApiOperation({ summary: '获取出金审核列表' })
  async getWithdrawals(
    @Query('startTime') startTime?: string,
    @Query('endTime') endTime?: string,
    @Query('country') country?: string,
  ) {
    try {
      const records = await this.withdrawalService.findAllAdmin({ startTime, endTime, country });
      return {
        data: records,
        code: 0,
        msg: '获取成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: '获取失败',
      };
    }
  }

  /** 大额出金二级审批阈值配置（GET：threshold USD，0=关闭二级审批） */
  @Get('secondary-config')
  @ApiOperation({ summary: '获取大额出金二级审批阈值' })
  async getSecondaryConfig() {
    const data = await this.withdrawalService.getSecondaryConfig();
    return { data, code: 0, msg: '获取成功' };
  }

  /** 大额出金二级审批阈值配置（PUT { threshold }：0=关闭；变更不追溯已提交单据） */
  @Put('secondary-config')
  @ApiOperation({ summary: '更新大额出金二级审批阈值' })
  async updateSecondaryConfig(@CurrentUser() user: OperatorUser, @Body() body: { threshold: number }) {
    try {
      const data = await this.withdrawalService.updateSecondaryConfig(Number(body?.threshold), operatorOf(user));
      return { data, code: 0, msg: data.enabled ? '二级审批阈值已更新' : '二级审批已关闭' };
    } catch (error) {
      return { data: null, code: 1, msg: error?.message || '更新失败' };
    }
  }

  /**
   * 一审审核通过：普通单直接打款出账；大额单（超二级审批阈值）仅进入二审，生成大额出金二审审批单待复核
   * （契约：POST /admin/reviews/withdrawals/:id/approve）
   */
  @Post(':id/approve')
  @ApiOperation({ summary: '出金审核通过' })
  async approveWithdrawal(@Param('id') id: number, @CurrentUser() user: OperatorUser, @Req() req) {
    const operator = operatorOf(user);
    try {
      const record = await this.withdrawalService.approve(Number(id), resolveReviewerId(user), operator);
      if (!record) {
        return {
          data: null,
          code: 1,
          msg: '出金记录不存在',
        };
      }
      // 审计日志：出金审核动作（操作人/时间/IP/意见/单号可追溯）；大额单透出二审提示
      const secondaryPending = Boolean((record as any)?.secondaryPending);
      await this.accountOpenService.recordOperation(
        (record as any).userId,
        operator,
        '出金审核',
        secondaryPending
          ? `一审通过，进入大额出金二审：金额 ${Number((record as any).amount)} USD，资金保持冻结待二审复核`
          : `出金审核通过（已打款）：金额 ${Number((record as any).amount)} USD`,
        { orderNo: (record as any).orderNo, ip: clientIpOf(req) },
      );
      return {
        data: stripUser(record),
        code: 0,
        msg: secondaryPending ? '一审通过，已进入大额出金二审待办' : '审核成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: error?.message || '审核失败',
      };
    }
  }

  /**
   * 一审审核驳回（金额解冻退回账户余额，契约：POST /admin/reviews/withdrawals/:id/reject）
   */
  @Post(':id/reject')
  @ApiOperation({ summary: '出金审核驳回' })
  async rejectWithdrawal(
    @Param('id') id: number,
    @CurrentUser() user: OperatorUser,
    @Req() req,
    @Body() data: ReviewWithdrawalDto,
  ) {
    // 驳回原因：字典键命中 → APP 端按用户语言渲染；自定义文案未命中字典 → 按原文展示（用例 AUD-008 口径）
    const operator = operatorOf(user);
    try {
      const record = await this.withdrawalService.reject(Number(id), resolveReviewerId(user), data?.reason);
      if (!record) {
        return {
          data: null,
          code: 1,
          msg: '出金记录不存在',
        };
      }
      // 审计日志：一审驳回（流程终止 + 解冻），IP/单号留痕
      await this.accountOpenService.recordOperation(
        record.userId,
        operator,
        '出金审核',
        `出金审核驳回（流程终止并解冻）：金额 ${Number(record.amount)} USD${data?.reason ? `，原因：${data.reason}` : ''}`,
        { orderNo: record.orderNo, ip: clientIpOf(req) },
      );
      return {
        data: stripUser(record),
        code: 0,
        msg: '审核成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: error?.message || '审核失败',
      };
    }
  }
}
