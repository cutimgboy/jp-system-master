import { Controller, Get, Post, Body, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WithdrawalService } from './withdrawal.service';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { CreateWithdrawalDto } from './dto/create-withdrawal.dto';

@ApiTags('出金申请')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('withdraw')
export class WithdrawalController {
  constructor(private readonly withdrawalService: WithdrawalService) {}

  /**
   * 创建出金申请（冻结资金 → 进入出金审核，契约：POST /withdraw）
   */
  @Post()
  @ApiOperation({ summary: '创建出金申请' })
  async createWithdrawal(@CurrentUser() user, @Body() data: CreateWithdrawalDto) {
    try {
      const record = await this.withdrawalService.create(user.id, data);
      return {
        data: record,
        code: 0,
        msg: '提交成功',
      };
    } catch (error) {
      // 错误码化（方案 §5.3）：保留 code/params，前端按用户语言渲染 error.<code>
      const payload = (error as { response?: unknown })?.response;
      if (payload && typeof payload === 'object' && typeof (payload as { code?: unknown }).code === 'string') {
        const { code, message, params } = payload as {
          code: string;
          message?: string;
          params?: Record<string, unknown>;
        };
        return {
          data: null,
          code: 1,
          msg: message || '提交失败',
          errorCode: code,
          params,
        };
      }
      return {
        data: null,
        code: 1,
        msg: error?.message || '提交失败',
      };
    }
  }

  /**
   * 获取当前用户的出金记录（契约：GET /withdraw/list），按时间倒序
   */
  @Get('list')
  @ApiOperation({ summary: '获取用户的出金记录' })
  async getWithdrawalList(@CurrentUser() user) {
    try {
      const records = await this.withdrawalService.findByUserId(user.id);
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

  /**
   * 获取出金详情（契约：GET /withdraw/:id），仅本人记录可见
   */
  @Get(':id')
  @ApiOperation({ summary: '获取出金详情' })
  async getWithdrawalDetail(@Param('id') id: number, @CurrentUser() user) {
    try {
      const record = await this.withdrawalService.findDetailForUser(id, user.id);
      if (!record) {
        return {
          data: null,
          code: 1,
          msg: '记录不存在',
        };
      }
      return {
        data: record,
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
}
