import { Controller, Get, Post, Put, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { DepositService } from './services/deposit.service';
import { AccountOpenService } from '../user/services/account-open.service';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { CreateDepositDto } from './dto/create-deposit.dto';
import { resolveReviewerId } from '../common/reviewer-id';
import type { OperatorUser } from '../common/reviewer-id';
import { clientIpOf } from '../common/request-ip';
import { UserEntity } from '../user/entities/user.entity';
import { ReviewDepositDto } from './dto/review-deposit.dto';
import { DepositActionDto } from './dto/deposit-action.dto';

/** 关联用户脱敏：响应不携带密码哈希等敏感字段 */
function stripUser<T extends { user?: { password?: unknown } | null } | null>(record: T): T {
  if (record?.user) delete record.user.password;
  return record;
}

@ApiTags('入金记录')
@Controller('deposit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class DepositController {
  constructor(
    private readonly depositService: DepositService,
    private readonly accountOpenService: AccountOpenService,
  ) {}

  @Post()
  @ApiOperation({ summary: '创建入金记录' })
  @ApiResponse({ status: 200, description: '创建成功' })
  async createDeposit(
    @CurrentUser() user: UserEntity,
    @Body() data: CreateDepositDto,
  ) {
    try {
      const deposit = await this.depositService.create({
        userId: user.id,
        ...data,
      });
      return {
        data: deposit,
        code: 0,
        msg: '提交成功',
      };
    } catch (error) {
      // 业务附加字段透传（账户限制等：reasonKey 供 APP 按用户语言翻译报错，errorCode 供错误码化文案）
      const detail =
        error?.getResponse && typeof error.getResponse?.() === 'object' ? error.getResponse() : null;
      return {
        data: null,
        code: 1,
        msg: error?.message || '提交失败',
        ...(detail?.reasonKey ? { reasonKey: detail.reasonKey } : {}),
        ...(detail?.reason ? { reason: detail.reason } : {}),
        ...(detail?.code ? { errorCode: detail.code } : {}),
      };
    }
  }

  @Get('list')
  @ApiOperation({ summary: '获取用户的入金记录' })
  @ApiResponse({ status: 200, description: '获取成功' })
  async getUserDeposits(@CurrentUser() user) {
    try {
      const deposits = await this.depositService.findByUserId(user.id);
      return {
        data: deposits,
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

  @Get('all')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: '获取所有入金记录（后台管理）' })
  @ApiResponse({ status: 200, description: '获取成功' })
  async getAllDeposits(
    @Query('status') status?: number,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('startTime') startTime?: string,
    @Query('endTime') endTime?: string,
    @Query('country') country?: string,
  ) {
    try {
      const deposits = await this.depositService.findAll(status, page ? Number(page) : 1, limit ? Number(limit) : 50, { startTime, endTime, country });
      return {
        data: deposits,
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

  @Get('acquiring-records')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: '收单网关视角入金记录（入金审核页）' })
  async getAcquiringRecords(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('status') status?: string,
    @Query('startTime') startTime?: string,
    @Query('endTime') endTime?: string,
    @Query('country') country?: string,
  ) {
    try {
      const result = await this.depositService.findAcquiringRecords(page, limit, status, { startTime, endTime, country });
      return { data: result, code: 0, msg: '获取成功' };
    } catch (error) {
      return { data: null, code: 1, msg: error?.message || '获取失败' };
    }
  }

  @Get(':id')
  @ApiOperation({ summary: '获取入金记录详情' })
  @ApiResponse({ status: 200, description: '获取成功' })
  async getDeposit(@Param('id') id: number, @CurrentUser() user) {
    try {
      const deposit = await this.depositService.findById(id);
      if (!deposit || (user.role !== 'admin' && deposit.userId !== user.id)) {
        return {
          data: null,
          code: 1,
          msg: '记录不存在',
        };
      }
      return {
        data: stripUser(deposit),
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

  @Post(':id/actions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: '入金动作：makeup 补账 / refund 退款 / chargeback 拒付' })
  async handleDepositAction(
    @Param('id') id: number,
    @CurrentUser() user: OperatorUser,
    @Body() data: DepositActionDto,
  ) {
    try {
      const updated = await this.depositService.handleAction(
        id,
        data.action,
        data.reason,
        resolveReviewerId(user),
      );
      return { data: stripUser(updated), code: 0, msg: '操作成功' };
    } catch (error) {
      return { data: null, code: 1, msg: error?.message || '操作失败' };
    }
  }

  @Put(':id/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: '审核入金记录' })
  @ApiResponse({ status: 200, description: '审核成功' })
  async reviewDeposit(
    @Param('id') id: number,
    @CurrentUser() user: OperatorUser,
    @Req() req,
    @Body() data: ReviewDepositDto,
  ) {
    try {
      const deposit = await this.depositService.findById(id);
      if (!deposit) {
        return {
          data: null,
          code: 1,
          msg: '记录不存在',
        };
      }
      // 驳回原因：字典键命中 → APP 端按用户语言渲染；自定义文案未命中字典 → 按原文展示（用例 AUD-008 口径）
      const updatedDeposit = await this.depositService.review(id, {
        status: data.status,
        remark: data.remark,
        // 员工 JWT id 为 'staff:<n>' 字符串，reviewerId 列为 int，须解析为员工数字主键
        reviewerId: resolveReviewerId(user),
      });
      // 审计日志：入金审核动作（操作人/时间/IP/意见/单号，按单号完整追溯）
      const operatorId = resolveReviewerId(user);
      const operatorName = (user as any)?.name || (user as any)?.nickname || (user as any)?.username || `管理员${operatorId}`;
      await this.accountOpenService.recordOperation(
        deposit.userId,
        { id: operatorId, name: operatorName },
        '入金审核',
        data.status === 1
          ? `入金审核通过（入账）：金额 ${Number(updatedDeposit?.amount ?? deposit.amount)} USD${data.remark?.trim() ? `，备注：${data.remark.trim()}` : ''}`
          : `入金审核驳回（不入账）：金额 ${Number(updatedDeposit?.amount ?? deposit.amount)} USD，原因：${data.remark?.trim() || '未填写'}`,
        { orderNo: deposit.orderNo, ip: clientIpOf(req) },
      );
      return {
        data: stripUser(updatedDeposit),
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
