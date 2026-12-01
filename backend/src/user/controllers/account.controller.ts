import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { AccountService } from '../services/account.service';
import { BonusService } from '../services/bonus.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { AccountType } from '../entities/user-account.entity';
import { FundFlowType } from '../entities/fund-flow.entity';
import { RolesGuard } from '../guards/roles.guard';
import { Roles } from '../decorators/roles.decorator';
import { AccountTransferDto } from '../dto/account-transfer.dto';

/**
 * 账户管理控制器
 */
@Controller('account')
@UseGuards(JwtAuthGuard)
export class AccountController {
  constructor(
    private readonly accountService: AccountService,
    private readonly bonusService: BonusService,
  ) {}

  /**
   * 用户侧资产详情（含赠金四项口径与赠金上限）
   */
  @Get('asset-detail')
  async getAssetDetail(@Request() req, @Query('accountType') accountType?: string) {
    const userId = req.user.id;
    const type = accountType === 'demo' ? AccountType.DEMO : AccountType.REAL;
    return {
      data: await this.accountService.getAssetDetail(userId, type),
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 模拟资金重置：demo 可用余额补充至 50,000 USD（持仓页模拟资产卡「重置」入口，demo 可用 < 500 时前端展示）
   */
  @Post('demo-reset')
  async resetDemo(@Request() req) {
    const userId = req.user.id;
    return {
      data: await this.accountService.resetDemoAccount(userId),
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 用户侧赠金台账：只展示已入账（credited）与扣除（deduct）记录
   */
  @Get('bonus-records')
  async getBonusRecords(@Request() req, @Query('accountType') accountType?: string) {
    const userId = req.user.id;
    const type = accountType === 'demo' ? AccountType.DEMO : AccountType.REAL;
    const records = await this.bonusService.listRecords(userId, {
      creditedOnly: true,
      accountType: type,
    });
    return {
      data: records,
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 用户侧资金流水（按类型过滤）：资金记录页展示人工调账（adjust）与入金补录（deposit_makeup）等后台操作产生的记录，
   * 默认只返回这两类；reason_key 为操作原因标识，APP 按语言翻译展示
   */
  @Get('fund-flows')
  async getFundFlows(
    @Request() req,
    @Query('accountType') accountType?: string,
    @Query('types') types?: string,
    @Query('limit') limit?: string,
  ) {
    const userId = req.user.id;
    const type = accountType === 'demo' ? AccountType.DEMO : AccountType.REAL;
    const allowed = new Set<string>([
      FundFlowType.ADJUST,
      FundFlowType.DEPOSIT_MAKEUP,
      FundFlowType.DEPOSIT,
      FundFlowType.TRADE_WIN,
      FundFlowType.TRADE_LOSS,
      // 条件单冻结/解冻：限价/定时单创建即占用资金，APP 资金记录「交易」分类展示冻结状态
      FundFlowType.CONDITIONAL_FREEZE,
      // 活动类资金：邀请奖励（领取档位奖励现金入账）/ 交易返佣（发放，冲正为出账）
      FundFlowType.INVITE_REWARD,
      FundFlowType.REBATE,
    ]);
    const requested = (types || '')
      .split(',')
      .map((item) => item.trim())
      .filter((item) => allowed.has(item));
    const flowTypes = requested.length
      ? (requested as FundFlowType[])
      : [FundFlowType.ADJUST, FundFlowType.DEPOSIT_MAKEUP];
    const records = await this.accountService.listFlowsByTypes(
      userId,
      type,
      flowTypes,
      limit ? Number(limit) : 50,
    );
    return {
      data: records.map((record) => ({
        id: record.id,
        flowNo: record.flowNo,
        flowType: record.flowType,
        direction: record.direction,
        amount: Number(record.amount),
        balanceAfter: Number(record.balanceAfter),
        status: record.status,
        reasonKey: record.reasonKey,
        remark: record.remark,
        createTime: record.createdAt,
      })),
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 用户领取「待领取」赠金：入账进入待解锁，并按 20% 规则尝试自动解锁
   */
  @Post('bonus-records/:id/claim')
  async claimBonusRecord(@Request() req, @Param('id', ParseIntPipe) id: number) {
    const userId = req.user.id;
    const record = await this.bonusService.claimRecord(userId, id);
    return {
      data: record,
      code: 0,
      msg: '领取成功',
    };
  }

  /**
   * 获取用户所有账户列表
   */
  @Get('list')
  async getAccountList(@Request() req) {
    const userId = req.user.id;
    const accounts = await this.accountService.getUserAccounts(userId);
    return {
      data: accounts,
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 获取账户余额
   */
  @Get('balance')
  async getBalance(@Request() req, @Query('accountType') accountType?: string) {
    const userId = req.user.id;
    const type = accountType === 'real' ? AccountType.REAL : AccountType.DEMO;
    return {
      data: await this.accountService.getBalance(userId, type),
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 充值（测试用）
   */
  @Post('deposit')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async deposit(
    @Request() req,
    @Body() body: AccountTransferDto,
  ) {
    // 防护：目标用户必须为数字 ID（员工 JWT 的 id 是 'staff:<n>' 字符串，不能当作 C 端 userId 落库）
    const userId = Number(body.userId ?? req.user.id);
    if (!Number.isFinite(userId)) {
      throw new BadRequestException({ code: 'INVALID_TARGET_USER', message: '请传入目标用户的数字ID（body.userId）' });
    }
    const type = body.accountType || AccountType.DEMO;
    if (type === AccountType.REAL) {
      throw new BadRequestException({ code: 'REAL_ACCOUNT_DEPOSIT_FORBIDDEN', message: '真实账户充值必须走入金审核流程' });
    }
    await this.accountService.deposit(userId, body.amount, type);
    return {
      data: { message: '充值成功' },
      code: 0,
      msg: '请求成功',
    };
  }

  /**
   * 提现（测试用）
   */
  @Post('withdraw')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async withdraw(
    @Request() req,
    @Body() body: AccountTransferDto,
  ) {
    // 防护：目标用户必须为数字 ID（员工 JWT 的 id 是 'staff:<n>' 字符串，不能当作 C 端 userId 落库）
    const userId = Number(body.userId ?? req.user.id);
    if (!Number.isFinite(userId)) {
      throw new BadRequestException({ code: 'INVALID_TARGET_USER', message: '请传入目标用户的数字ID（body.userId）' });
    }
    const type = body.accountType || AccountType.DEMO;
    if (type === AccountType.REAL) {
      throw new BadRequestException({ code: 'REAL_ACCOUNT_WITHDRAW_FORBIDDEN', message: '真实账户提现必须走正式出金流程' });
    }
    await this.accountService.withdraw(userId, body.amount, type);
    return {
      data: { message: '提现成功' },
      code: 0,
      msg: '请求成功',
    };
  }
}
