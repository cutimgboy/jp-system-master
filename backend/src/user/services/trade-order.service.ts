import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import {
  TradeOrderEntity,
  TradeType,
  OrderStatus,
  OrderResult,
  AccountType,
} from '../entities/trade-order.entity';
import { UserAccountEntity } from '../entities/user-account.entity';
import { UserEntity } from '../entities/user.entity';
import { AccountService } from './account.service';
import { BonusService } from './bonus.service';
import { RedisService } from '../../redis/redis.service';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ProductEntity } from '../../cfd/entities/product.entity';
import { TradingSettingsEntity } from '../../cfd/entities/trading-settings.entity';
import { ExchangeRateEntity } from '../../exchange-rate/entities/exchange-rate.entity';
import { UserAccountOpenEntity } from '../entities/user-account-open.entity';
import { CountryConfigEntity } from '../../country-config/entities/country-config.entity';
import { MarketHolidayEntity } from '../../admin/entities/market-holiday.entity';
import { FundFlowType, FundFlowDirection } from '../entities/fund-flow.entity';
import { NotificationService } from '../../notification/notification.service';
import { TrackService } from '../../track/track.service';
import { generateUniqueBusinessNo } from '../../common/order-no.util';
import { resolveTimezone, getTradingDayUtcRange } from '../../common/trading-day';
import { resolveProfitRate } from '../../common/payout-tiers.util';
import { StaffAlertService } from '../../alert/alert.service';

const MAX_USER_ORDER_LIMIT = 100;
const MAX_ADMIN_ORDER_LIMIT = 100;
const AUTO_CLOSE_BATCH_SIZE = 100;

/** 管理端订单：附加用户国家货币的本币换算信息（按 user_account_open.country → 国家配置 currencyCode → 汇率 链路解析） */
export type AdminOrderWithDisplayCurrency = TradeOrderEntity & {
  displayCurrency: string | null;
  displayRatePerUsd: number | null;
  displaySymbol: string | null;
  /** 下单用户国家（user_account_open.country 原值，admin 前端按各订单用户时区归「今日」用） */
  userCountry: string | null;
};

/**
 * 创建订单DTO
 */
export class CreateOrderDto {
  @IsString()
  @MaxLength(20)
  stockCode: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  stockName?: string;

  @IsEnum(TradeType)
  tradeType: TradeType;

  @Type(() => Number)
  @IsNumber()
  // 仅做基础防呆（>0）；单笔最低/最高投资金额按品种交易配置（trading_settings）动态校验
  @Min(1)
  investmentAmount: number;

  @Type(() => Number)
  @IsNumber()
  @Min(15)
  @Max(300)
  durationSeconds: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  profitRate?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  accountId?: number; // 改为使用 accountId

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  entryChartTime?: number; // 开仓点K线时间（unix秒，行情源口径），用于切页/刷新后精确恢复开仓标识

  @IsOptional()
  @IsEnum(AccountType)
  accountType?: AccountType; // 保留用于向后兼容，但会被验证
}

/**
 * 交易订单服务
 */
@Injectable()
export class TradeOrderService {
  private readonly logger = new Logger(TradeOrderService.name);
  private autoCloseJobRunning = false;

  constructor(
    @InjectRepository(TradeOrderEntity)
    private orderRepository: Repository<TradeOrderEntity>,
    @InjectRepository(ProductEntity)
    private productRepository: Repository<ProductEntity>,
    private accountService: AccountService,
    private bonusService: BonusService,
    private redisService: RedisService,
    private dataSource: DataSource,
    private notificationService: NotificationService,
    private trackService: TrackService,
    private readonly staffAlert: StaffAlertService,
  ) {}

  private getUserAccountRepository(): Repository<UserAccountEntity> {
    return this.dataSource.getRepository(UserAccountEntity);
  }

  private async findOwnedAccountById(
    userId: number,
    accountId: number,
  ): Promise<UserAccountEntity> {
    const account = await this.getUserAccountRepository().findOne({
      where: { id: accountId, userId },
    });

    if (!account) {
      throw new BadRequestException('账户不存在或无权访问');
    }

    return account;
  }

  private async findOwnedAccountByType(
    userId: number,
    accountType: AccountType,
  ): Promise<UserAccountEntity> {
    const account = await this.getUserAccountRepository().findOne({
      where: { userId, accountType },
    });

    if (!account) {
      throw new BadRequestException('账户不存在或无权访问');
    }

    return account;
  }

  private async resolveOrderAccountType(
    userId: number,
    dto: CreateOrderDto,
  ): Promise<AccountType> {
    if (dto.accountId) {
      const account = await this.findOwnedAccountById(userId, dto.accountId);
      return account.accountType;
    }

    if (dto.accountType) {
      const account = await this.findOwnedAccountByType(userId, dto.accountType);
      return account.accountType;
    }

    return AccountType.DEMO;
  }

  /**
   * 金额校验（与前端交易详情页同源同口径）：
   * 单笔最低/最高投资金额取后台品种交易配置 trading_settings（USD 基准），
   * 平台账户一律 USD 单币种记账，订单金额（USD）与配置直接比较，不再经 VND 汇率换算
   */
  private async validateAmountAgainstSettings(stockCode: string, amountUsd: number): Promise<void> {
    const setting = await this.dataSource.getRepository(TradingSettingsEntity).findOne({
      where: { code: stockCode },
    });
    const minUsd = Number(setting?.minInvestment ?? 1);
    const maxUsd = Number(setting?.maxInvestment ?? 0); // 0 = 未配置不限

    if (amountUsd < minUsd) {
      throw new BadRequestException(
        `根据监管合规要求，单笔交易最低起投金额为${minUsd} USD，请调整金额后重新下单。`,
      );
    }
    if (maxUsd > 0) {
      if (amountUsd > maxUsd) {
        throw new BadRequestException(
          `超出该品种单笔最大投资金额（${maxUsd} USD），请调整金额后重新下单。`,
        );
      }
    }
  }

  /**
   * 休市校验（与后台「行情管理-交易日历」market_holiday 配置同源）：
   * 命中全部品种或当前品种的休市日（dateStart≤今日≤dateEnd；临时休市恢复前 dateEnd 为空=持续生效，
   * status=ended 已恢复不拦截）时禁止下单。此前仅前端禁用交易入口，服务端不校验，休市日仍可直接调接口下单。
   */
  private async ensureMarketOpen(stockCode: string): Promise<void> {
    const rows = await this.dataSource
      .getRepository(MarketHolidayEntity)
      .find({ where: [{ status: 'active' }, { status: 'scheduled' }] });
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const todayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const hit = rows.find((row) => {
      if (!row.dateStart || row.dateStart > todayKey) return false;
      if (row.dateEnd && row.dateEnd < todayKey) return false;
      return row.scope === 'all' || (Array.isArray(row.symbols) && row.symbols.includes(stockCode));
    });
    if (hit) {
      throw new BadRequestException(`今日为节假日休市（${hit.name}），暂停交易，请休市结束后再下单。`);
    }
  }

  private async ensureNoOpenOrder(
    userId: number,
    accountType: AccountType,
    stockCode: string,
  ): Promise<void> {
    const existingOrder = await this.orderRepository.findOne({
      where: {
        userId,
        accountType,
        stockCode,
        status: OrderStatus.OPEN,
      },
    });

    if (existingOrder) {
      throw new BadRequestException(
        '该品种已有进行中的交易，请等待当前交易完成后再创建新订单',
      );
    }
  }

  /**
   * 创建交易订单（开仓）
   */
  async createOrder(
    userId: number,
    dto: CreateOrderDto,
  ): Promise<TradeOrderEntity> {
    // 金额校验：按后台品种交易配置（trading_settings.min_investment/max_investment）动态判断
    await this.validateAmountAgainstSettings(dto.stockCode, dto.investmentAmount);

    // 休市校验：命中后台交易日历（market_holiday）配置的休市日时禁止下单
    await this.ensureMarketOpen(dto.stockCode);

    // 验证交易时长（15-300 秒：前端时长档位含 15 秒超短单，口径与 trading-config expiryOptions 一致）
    if (dto.durationSeconds < 15 || dto.durationSeconds > 300) {
      throw new BadRequestException('交易时长必须在15秒到300秒之间');
    }

    const accountType = await this.resolveOrderAccountType(userId, dto);

    // 账户限制拦截：后台「禁止交易」仅限定真实账户（模拟账户不受影响），reasonKey 供 APP 按用户语言翻译报错
    if (accountType === AccountType.REAL) {
      const banUser = await this.dataSource.getRepository(UserEntity).findOne({ where: { id: userId } });
      if (banUser && Number(banUser.tradeBanStatus) === 1) {
        throw new BadRequestException({
          code: 'TRADE_BANNED',
          message: '您的账户已被限制交易，暂时无法下单，如有疑问请联系在线客服。',
          reasonKey: banUser.tradeBanReasonKey ?? undefined,
          reason: banUser.tradeBanReason ?? undefined,
        });
      }
    }

    await this.ensureNoOpenOrder(userId, accountType, dto.stockCode);

    // 品种上架校验：已下架品种（isActive=false）禁止新开仓，存量持仓结算不受影响
    const orderedProduct = await this.productRepository.findOne({
      where: { code: dto.stockCode },
      select: ['id', 'code', 'isActive'],
    });
    if (!orderedProduct || !orderedProduct.isActive) {
      throw new BadRequestException('该品种已下架，暂不支持交易');
    }

    // 品种交易设置（服务端权威口径）：赔率分档 / 模拟账户开关 / 赠金开关 / 到期时长档位
    const setting = await this.dataSource
      .getRepository(TradingSettingsEntity)
      .findOne({ where: { code: dto.stockCode } });
    let extra: Record<string, unknown> = {};
    try {
      extra = JSON.parse(setting?.extraConfig || '') ?? {};
    } catch {
      extra = {};
    }

    // extra_config.allowDemo=false：该品种禁止模拟账户下单
    if (accountType === AccountType.DEMO && extra['allowDemo'] === false) {
      throw new BadRequestException('该品种暂不支持模拟账户交易');
    }

    // duration_options 配置了可选到期时长时，下单时长必须命中配置档位（未配置保持 15-300 秒防呆）
    let durationOptions: number[] = [];
    try {
      const parsed = JSON.parse(setting?.durationOptions || '');
      if (Array.isArray(parsed)) {
        durationOptions = parsed.map(Number).filter((n) => Number.isFinite(n) && n > 0);
      }
    } catch {
      durationOptions = [];
    }
    if (durationOptions.length > 0 && !durationOptions.includes(dto.durationSeconds)) {
      throw new BadRequestException('交易时长不在该品种可选范围内');
    }

    // 获取当前价格
    const currentPrice = await this.getCurrentPrice(dto.stockCode);
    if (!currentPrice) {
      throw new BadRequestException('无法获取当前价格');
    }

    // 记录下单时刻 USD/记账币种汇率（真实账户按记账币种，模拟账户 USD 固定 1）
    const openRate = accountType === AccountType.REAL ? await this.getAccountOpenRate() : 1;

    // 冻结资金：固定比例拆分出资（赠金 ≤ 本金 80%、真实 ≥ 20%，赠金不足时由真实补足）；
    // extra_config.allowBonus=false 时该品种禁止赠金出资（全真实资金冻结）
    const fundSplit = await this.accountService.freezeForOrder(
      userId,
      dto.investmentAmount,
      accountType,
      extra['allowBonus'] !== false,
    );

    // 开仓冻结后可取金额下降：同步赠金抵押状态，超出上限的已解锁赠金降级回待解锁（真实账户）
    if (accountType === AccountType.REAL) {
      try {
        await this.bonusService.tryUnlockBonus(userId, {
          demoteRemark: '开仓冻结后可取金额下降，赠金退回待解锁',
          remark: '可取金额达标自动解锁',
        });
      } catch (syncError) {
        // 同步失败不影响下单主流程
      }
    }

    // 创建订单
    const order = new TradeOrderEntity();
    order.userId = userId;
    order.accountType = accountType;
    order.stockCode = dto.stockCode;
    order.stockName = dto.stockName || dto.stockCode;
    order.tradeType = dto.tradeType;
    order.status = OrderStatus.OPEN;
    order.result = OrderResult.PENDING;
    order.investmentAmount = dto.investmentAmount;
    order.fundSource = fundSplit.fundSource;
    order.realCashPortion = fundSplit.realCashPortion;
    order.bonusPortion = fundSplit.bonusPortion;
    order.bonusDeducted = 0;
    // 赔率以服务端解析为准（基础赔率 payout_rate + extra_config.payoutTiers 分档），
    // 不采信客户端提交的 profitRate（旧逻辑直接落库客户端值，后台分档配置因此失效）
    order.profitRate = resolveProfitRate(setting, dto.investmentAmount);
    order.openPrice = currentPrice;
    order.openRate = openRate;
    order.profitLoss = 0;
    order.durationSeconds = dto.durationSeconds;
    order.openTime = new Date();
    // 开仓点K线时间（行情源口径）：客户端在下单瞬间记录的 K 线点时间，服务端时钟 openTime 与行情源时间
    // 可能存在秒级偏差，导致切页/刷新后开仓标识因 ±2s 匹配失败而消失；持久化该值用于精确恢复
    order.entryChartTime = dto.entryChartTime != null ? Math.floor(dto.entryChartTime) : null;
    order.expectedCloseTime = new Date(Date.now() + dto.durationSeconds * 1000);

    // 订单号：TR+yyyymmdd+8位随机，查库重试确保唯一
    order.orderNo = await generateUniqueBusinessNo('TR', async (no) => {
      const exists = await this.orderRepository.findOne({ where: { orderNo: no } });
      return Boolean(exists);
    });

    const savedOrder = await this.orderRepository.save(order);

    // 注：开仓不再记录「开仓冻结」流水——资金流水只保留出入金与结算后的交易盈亏（盈利/亏损）

    this.logger.log(
      `订单创建成功: ID=${savedOrder.id}, 用户=${userId}, 账户类型=${accountType}, 股票=${dto.stockCode}, 类型=${dto.tradeType}, 金额=${dto.investmentAmount}`,
    );

    // T1：建仓成功推送（真实账户）
    void this.notificationService.pushTradeOpened(savedOrder);

    return savedOrder;
  }

  /**
   * 平仓订单
   */
  async closeOrder(orderId: number, userId: number): Promise<TradeOrderEntity> {
    return this.closeOrderInternal(orderId, userId, false);
  }

  private async closeOrderInternal(
    orderId: number,
    userId?: number,
    allowBeforeExpiry: boolean = true,
    closePriceOverride?: number,
    remark?: string,
  ): Promise<TradeOrderEntity> {
    const where = userId ? { id: orderId, userId } : { id: orderId };
    const order = await this.orderRepository.findOne({ where });

    if (!order) {
      throw new NotFoundException('订单不存在');
    }

    if (order.status === OrderStatus.CLOSED) {
      return order;
    }

    if (order.status !== OrderStatus.OPEN) {
      throw new BadRequestException('订单状态不正确');
    }

    if (
      !allowBeforeExpiry &&
      order.expectedCloseTime &&
      new Date(order.expectedCloseTime).getTime() > Date.now()
    ) {
      throw new BadRequestException('订单尚未到期，请等待倒计时结束');
    }

    // 获取平仓价格（人工结算使用管理员核定价格，自动结算取行情价）
    const closePrice = closePriceOverride ?? (await this.getCurrentPrice(order.stockCode));
    if (!closePrice) {
      throw new BadRequestException('无法获取平仓价格');
    }

    const settled = await this.dataSource.transaction(async (manager) => {
      // 幂等占位：仅当订单仍为 open 时才允许进入结算（并发重复平仓时影响行数为 0，直接跳过），
      // 避免同一订单被重复扣减真实余额与赠金（曾导致赠金台账重复扣减、账面为负）
      const claim = await manager
        .getRepository(TradeOrderEntity)
        .createQueryBuilder()
        .update()
        .set({ status: OrderStatus.CLOSED })
        .where('id = :id AND status = :status', { id: order.id, status: OrderStatus.OPEN })
        .execute();
      if (!claim.affected) {
        this.logger.warn(`订单平仓跳过: ID=${orderId}，已被并发请求完成结算`);
        return null;
      }

      // 更新订单信息
      order.closePrice = closePrice;
      order.closeTime = new Date();
      order.status = OrderStatus.CLOSED;

      // 判断盈亏
      const isDraw = order.isDraw();
      const isWin = order.isWin();

      if (isDraw) {
        order.result = OrderResult.DRAW;
      } else if (isWin) {
        order.result = OrderResult.WIN;
      } else {
        order.result = OrderResult.LOSS;
      }

      order.profitLoss = order.calculateProfitLoss();

      // 人工结算留痕：标记与核定说明（管理后台同步展示）
      if (closePriceOverride !== undefined) {
        order.manualSettled = true;
        order.remark = remark || '人工结算';
      }

      // 出资拆分：存量订单（拆分字段为 NULL）回退为全额真实出资，行为不变
      const realPortion = Number(order.realCashPortion ?? order.investmentAmount);
      const bonusPortion = Number(order.bonusPortion ?? 0);

      // 结算资金
      if (isDraw) {
        // 持平：解冻本金（余额与赠金均不变）
        await this.accountService.settleDrawOrder(
          order.userId,
          realPortion,
          order.accountType,
          bonusPortion,
        );
      } else if (isWin) {
        // 盈利：解冻本金 + 利润（赠金不解冻扣减，bonusUnlocked 不变）
        await this.accountService.settleProfitOrder(
          order.userId,
          realPortion,
          order.getExpectedProfit(),
          order.accountType,
          bonusPortion,
        );
      } else {
        // 亏损：扣减真实出资部分，赠金出资部分按比例扣减并写赠金台账
        await this.accountService.settleLossOrder(
          order.userId,
          realPortion,
          order.accountType,
          bonusPortion,
          order.id,
        );
        order.bonusDeducted = bonusPortion;
      }

      const savedOrder = await manager.save(order);

      this.logger.log(
        `订单平仓: ID=${orderId}, 结果=${order.result}, 盈亏=${order.profitLoss}`,
      );

      return savedOrder;
    });

    // 并发重复平仓：订单已被其他请求结算完毕，不重复处理资金流水/赠金同步/推送
    if (!settled) {
      const latest = await this.orderRepository.findOne({ where: { id: orderId } });
      return latest ?? order;
    }

    // 记录结算流水（事务提交后，保证 balanceAfter 为最终值）
    try {
      const relatedNo = settled.orderNo ?? `ORD${orderId}`;
      const flowBase = {
        userId: settled.userId,
        accountType: settled.accountType as AccountType,
        relatedNo,
      };
      if (settled.result === OrderResult.WIN) {
        await this.accountService.recordFlow({
          ...flowBase,
          flowType: FundFlowType.TRADE_WIN,
          direction: FundFlowDirection.IN,
          amount: Number(settled.profitLoss),
          remark: `${settled.stockCode} 交易盈利`,
        });
      } else if (settled.result === OrderResult.LOSS) {
        // 流水只记真实余额变动：亏损金额 = 真实出资部分（赠金扣减走 bonus flow，不入 fund_flows）
        await this.accountService.recordFlow({
          ...flowBase,
          flowType: FundFlowType.TRADE_LOSS,
          direction: FundFlowDirection.OUT,
          amount: Number(settled.realCashPortion ?? settled.investmentAmount),
          remark: `${settled.stockCode} 交易亏损`,
        });
      } else {
        // 持平结算：本金解冻返还，余额不变，不再记录流水
        this.logger.log(`订单持平结算: ORD${orderId}，余额无变动`);
      }
    } catch (flowError) {
      this.logger.warn(`结算流水记录失败: ORD${orderId}, ${flowError?.message}`);
    }

    // 结算后可取金额变化（亏损下降/盈利回升）：同步赠金抵押状态（真实账户）
    if (settled.accountType === AccountType.REAL) {
      try {
        await this.bonusService.tryUnlockBonus(settled.userId, {
          demoteRemark: '交易亏损后可取金额下降，赠金退回待解锁',
          remark: '交易盈利后可取金额达标自动解锁',
        });
      } catch (syncError) {
        // 同步失败不影响结算主流程
      }
    }

    // T2/T3 结算结果 + T5 首笔真实交易 + I1/I3 邀请里程碑（异步，不阻塞结算）
    void this.notificationService.pushTradeSettled(settled);

    // trade_settled：订单到期结算（服务端口径），同步推进生命周期 demo_traded / real_traded
    void this.trackService.trackServer('trade_settled', settled.userId, {
      symbol: settled.stockCode,
      result: settled.result,
      profit_loss: Number(settled.profitLoss),
      account_type: settled.accountType,
      order_no: settled.orderNo,
    });

    return settled;
  }

  /**
   * 管理员：人工结算（行情断链超时等场景，按管理员核定价格结算并同步调整用户资产）
   */
  async manualSettle(
    orderId: number,
    closePrice: number,
    remark?: string,
    operator?: string,
  ): Promise<TradeOrderEntity> {
    if (!Number.isFinite(closePrice) || closePrice <= 0) {
      throw new BadRequestException('结算价必须为大于 0 的数字');
    }

    const order = await this.orderRepository.findOne({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException('订单不存在');
    }
    if (order.status === OrderStatus.CLOSED) {
      throw new BadRequestException('订单已结算，请勿重复操作');
    }

    const saved = await this.closeOrderInternal(
      orderId,
      undefined,
      true,
      closePrice,
      remark,
    );

    this.logger.log(
      `人工结算: 订单ID=${orderId}, 操作人=${operator || 'admin'}, 结算价=${closePrice}, 结果=${saved.result}, 盈亏=${saved.profitLoss}, 备注=${remark || '-'}`,
    );

    // 后台事件通知：断链订单人工结算成功（P1，按订单幂等去重）
    void this.staffAlert.emit({
      module: 'orders',
      eventType: 'orders.manual-settle',
      level: 'P1',
      title: '断链订单手动结算',
      summary: `订单 ${saved.orderNo ?? `#${orderId}`} 已人工结算：结算价 ${closePrice}，盈亏 ${Number(saved.profitLoss)} USD`,
      payload: {
        orderId,
        userId: saved.userId,
        settlePrice: closePrice,
        pnl: Number(saved.profitLoss),
        operator: operator || 'admin',
      },
      dedupKey: `orders:manual-settle:${orderId}`,
      deepLink: '/order-management',
      occurredAt: new Date(),
    });

    return saved;
  }

  /**
   * 获取用户订单列表
   */
  async getUserOrders(
    userId: number,
    status?: OrderStatus,
    limit: number = 50,
    accountType: AccountType = AccountType.DEMO,
  ): Promise<TradeOrderEntity[]> {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), MAX_USER_ORDER_LIMIT);
    const query = this.orderRepository
      .createQueryBuilder('order')
      .where('order.userId = :userId', { userId })
      .andWhere('order.accountType = :accountType', { accountType })
      .orderBy('order.createdAt', 'DESC')
      .take(safeLimit);

    if (status) {
      query.andWhere('order.status = :status', { status });
    }

    return await query.getMany();
  }

  /**
   * 获取用户订单列表（分页）：返回当前页数据与总条数，供持仓页分页加载
   */
  async getUserOrdersPaged(
    userId: number,
    page: number = 1,
    limit: number = 50,
    accountType: AccountType = AccountType.DEMO,
  ): Promise<{ items: TradeOrderEntity[]; total: number; page: number; limit: number }> {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), MAX_USER_ORDER_LIMIT);
    const safePage = Math.max(Number(page) || 1, 1);
    const query = this.orderRepository
      .createQueryBuilder('order')
      .where('order.userId = :userId', { userId })
      .andWhere('order.accountType = :accountType', { accountType })
      .orderBy('order.createdAt', 'DESC')
      .skip((safePage - 1) * safeLimit)
      .take(safeLimit);
    const [items, total] = await query.getManyAndCount();
    return { items, total, page: safePage, limit: safeLimit };
  }

  /**
   * 统计用户已结算订单总数（持仓页分页总数）
   */
  async countUserOrders(
    userId: number,
    status: OrderStatus,
    accountType: AccountType = AccountType.DEMO,
  ): Promise<number> {
    return await this.orderRepository.count({
      where: { userId, status, accountType },
    });
  }

  /**
   * 获取用户当前持仓
   */
  async getUserOpenOrders(userId: number, accountType: AccountType = AccountType.DEMO): Promise<TradeOrderEntity[]> {
    return await this.orderRepository.find({
      where: {
        userId,
        accountType,
        status: OrderStatus.OPEN,
      },
      order: {
        openTime: 'DESC',
      },
    });
  }

  /**
   * 获取订单详情
   */
  async getOrderById(orderId: number, userId: number): Promise<TradeOrderEntity> {
    const order = await this.orderRepository.findOne({
      where: { id: orderId, userId },
    });

    if (!order) {
      throw new NotFoundException('订单不存在');
    }

    return order;
  }

  /**
   * 标记结算结果已确认（用户点击「重新交易」时调用）。
   * 持久化 resultAcknowledgedAt，使交易页切页/刷新后不再把该结算单回显为旧的「重新交易」态；
   * 幂等：重复确认直接返回，非已结算订单不可确认。
   */
  async acknowledgeResult(orderId: number, userId: number): Promise<TradeOrderEntity> {
    const order = await this.orderRepository.findOne({ where: { id: orderId, userId } });
    if (!order) {
      throw new NotFoundException('订单不存在');
    }
    if (order.status !== OrderStatus.CLOSED) {
      throw new BadRequestException('订单尚未结算，无法确认');
    }
    if (!order.resultAcknowledgedAt) {
      order.resultAcknowledgedAt = new Date();
      await this.orderRepository.save(order);
    }
    return order;
  }

  /** 用户国家 → 当日交易日的 UTC 区间（用户时区 00:00–24:00，未知国家回退 UTC） */
  private async getUserTradingDayRange(userId: number): Promise<{ start: Date; end: Date }> {
    const open = await this.dataSource
      .getRepository(UserAccountOpenEntity)
      .findOne({ where: { userId }, select: ['country'] });
    return getTradingDayUtcRange(resolveTimezone(open?.country));
  }

  /**
   * 获取用户交易统计
   */
  async getUserStats(userId: number, accountType: AccountType = AccountType.DEMO): Promise<{
    totalOrders: number;
    openOrders: number;
    closedOrders: number;
    winOrders: number;
    lossOrders: number;
    winRate: number;
    totalProfit: number;
    totalLoss: number;
    netProfit: number;
    todayProfitLoss: number;
  }> {
    // 「今日」按用户所选国家时区的交易日（本地 00:00–24:00）计算，跨过 24:00 归入下一交易日
    const { start, end } = await this.getUserTradingDayRange(userId);

    const raw = await this.orderRepository
      .createQueryBuilder('order')
      .select('COUNT(*)', 'totalOrders')
      .addSelect(
        'SUM(CASE WHEN order.status = :openStatus THEN 1 ELSE 0 END)',
        'openOrders',
      )
      .addSelect(
        'SUM(CASE WHEN order.status = :closedStatus THEN 1 ELSE 0 END)',
        'closedOrders',
      )
      .addSelect(
        'SUM(CASE WHEN order.result = :winResult THEN 1 ELSE 0 END)',
        'winOrders',
      )
      .addSelect(
        'SUM(CASE WHEN order.result = :lossResult THEN 1 ELSE 0 END)',
        'lossOrders',
      )
      .addSelect(
        'SUM(CASE WHEN order.result = :winResult THEN order.profitLoss ELSE 0 END)',
        'totalProfit',
      )
      .addSelect(
        'SUM(CASE WHEN order.result = :lossResult THEN order.profitLoss ELSE 0 END)',
        'totalLoss',
      )
      .addSelect(
        'SUM(CASE WHEN order.status = :closedStatus AND order.closeTime >= :dayStart AND order.closeTime < :dayEnd THEN order.profitLoss ELSE 0 END)',
        'todayProfitLoss',
      )
      .where('order.userId = :userId', { userId })
      .andWhere('order.accountType = :accountType', { accountType })
      .setParameters({
        openStatus: OrderStatus.OPEN,
        closedStatus: OrderStatus.CLOSED,
        winResult: OrderResult.WIN,
        lossResult: OrderResult.LOSS,
        dayStart: start,
        dayEnd: end,
      })
      .getRawOne();

    const totalOrders = Number(raw?.totalOrders || 0);
    const openOrders = Number(raw?.openOrders || 0);
    const closedOrders = Number(raw?.closedOrders || 0);
    const winOrders = Number(raw?.winOrders || 0);
    const lossOrders = Number(raw?.lossOrders || 0);
    const winRate = closedOrders > 0 ? (winOrders / closedOrders) * 100 : 0;
    const totalProfit = Number(raw?.totalProfit || 0);
    const totalLoss = Math.abs(Number(raw?.totalLoss || 0));

    const netProfit = totalProfit - totalLoss;
    const todayProfitLoss = Number(raw?.todayProfitLoss || 0);

    return {
      totalOrders,
      openOrders,
      closedOrders,
      winOrders,
      lossOrders,
      winRate: Math.round(winRate * 100) / 100,
      totalProfit,
      totalLoss,
      netProfit,
      todayProfitLoss,
    };
  }

  /**
   * 今日盈亏（真实 + 模拟）：按用户国家时区的交易日（本地 00:00–24:00）统计已平仓订单盈亏。
   * 取近 48h 已平仓订单（覆盖 ±14h 时区），JS 内按本地日窗口过滤求和。
   */
  async getTodayPnl(userId: number): Promise<{ real: number; demo: number }> {
    const { start, end } = await this.getUserTradingDayRange(userId);
    const since = new Date(Math.min(start.getTime(), end.getTime()) - 48 * 3600 * 1000);

    const rows = await this.orderRepository
      .createQueryBuilder('order')
      .select('order.accountType', 'accountType')
      .addSelect('order.closeTime', 'closeTime')
      .addSelect('order.profitLoss', 'profitLoss')
      .where('order.userId = :userId', { userId })
      .andWhere('order.status = :status', { status: OrderStatus.CLOSED })
      .andWhere('order.closeTime >= :since', { since })
      .getRawMany<{ accountType: string; closeTime: Date | string; profitLoss: string }>();

    let real = 0;
    let demo = 0;
    for (const row of rows) {
      const closeTime = new Date(row.closeTime);
      if (closeTime < start || closeTime >= end) continue;
      const pnl = Number(row.profitLoss || 0);
      if (row.accountType === AccountType.REAL) real += pnl;
      else demo += pnl;
    }
    return { real, demo };
  }

  /**
   * 定时任务：自动平仓到期订单
   * 每秒执行一次（进程内防重入 + Redis 分布式锁双保险：多实例部署下仅一台执行，防重复平仓）
   */
  @Cron(CronExpression.EVERY_SECOND)
  async autoCloseExpiredOrders(): Promise<void> {
    if (this.autoCloseJobRunning) {
      return;
    }
    const lockKey = 'cron:trade-order:auto-close';
    if (!(await this.redisService.acquireLock(lockKey, 10))) {
      return;
    }

    this.autoCloseJobRunning = true;

    try {
      const now = new Date();

      // 查找所有到期的订单
      const expiredOrders = await this.orderRepository
        .createQueryBuilder('order')
        .where('order.status = :status', { status: OrderStatus.OPEN })
        .andWhere('order.expectedCloseTime <= :now', { now })
        .orderBy('order.expectedCloseTime', 'ASC')
        .take(AUTO_CLOSE_BATCH_SIZE)
        .getMany();

      if (expiredOrders.length === 0) {
        return;
      }

      this.logger.log(`发现 ${expiredOrders.length} 个到期订单，开始自动平仓`);

      // 平仓失败的订单（行情断链等场景拿不到平仓价）即断链订单：聚合告警
      const failedOrders: TradeOrderEntity[] = [];
      let failedAmountTotal = 0;

      // 逐个平仓
      for (const order of expiredOrders) {
        try {
          await this.closeOrderInternal(order.id);
        } catch (error) {
          this.logger.error(
            `自动平仓失败: 订单ID=${order.id}, 错误=${error.message}`,
          );
          failedOrders.push(order);
          failedAmountTotal += Number(order.investmentAmount) || 0;
        }
      }

      // 后台事件通知：断链订单到期未结算（P0，按分钟桶去重，正常时无失败不告警）
      if (failedOrders.length > 0) {
        const now = new Date();
        const minuteBucket = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
        void this.staffAlert.emit({
          module: 'orders',
          eventType: 'orders.stale',
          level: 'P0',
          title: '断链订单到期未结算',
          summary: `${failedOrders.length} 个到期订单平仓失败未结算，合计投资金额 ${failedAmountTotal} USD`,
          payload: {
            count: failedOrders.length,
            amountTotal: failedAmountTotal,
            orderIds: failedOrders.slice(0, 20).map((o) => o.id),
          },
          dedupKey: `orders:stale:${minuteBucket}`,
          deepLink: '/order-management',
          occurredAt: new Date(),
          mentionRoles: [],
        });
      }
    } finally {
      this.autoCloseJobRunning = false;
      await this.redisService.releaseLock(lockKey);
    }
  }

  /**
   * 管理员：获取所有订单（分页，支持按用户过滤）
   */
  async getAllOrdersWithPagination(
    page: number = 1,
    limit: number = 20,
    status?: OrderStatus,
    accountType?: AccountType,
    search?: string,
    userId?: number,
  ): Promise<{
    orders: AdminOrderWithDisplayCurrency[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const safePage = Math.max(Number(page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), MAX_ADMIN_ORDER_LIMIT);
    const query = this.orderRepository
      .createQueryBuilder('order')
      .leftJoinAndSelect('order.user', 'user');

    // 根据账户类型筛选
    if (accountType) {
      query.andWhere('order.accountType = :accountType', { accountType });
    }
    // 如果不传 accountType，则查询所有账户类型的订单

    // 按用户过滤（用户详情-交易订单 Tab）
    if (userId) {
      query.andWhere('order.userId = :userId', { userId });
    }

    if (status) {
      query.andWhere('order.status = :status', { status });
    }

    if (search) {
      query.andWhere(
        '(order.id = :orderId OR order.userId = :userId OR order.stockCode LIKE :search)',
        {
          orderId: isNaN(Number(search)) ? 0 : Number(search),
          userId: isNaN(Number(search)) ? 0 : Number(search),
          search: `%${search}%`,
        },
      );
    }

    const total = await query.getCount();
    const orders = await query
      .orderBy('order.createdAt', 'DESC')
      .skip((safePage - 1) * safeLimit)
      .take(safeLimit)
      .getMany();

    const enrichedOrders = await this.enrichOrdersWithDisplayCurrency(orders);

    return {
      orders: enrichedOrders,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    };
  }

  /**
   * 管理端订单列表补充本币展示信息：按用户开户国家（user_account_open.country）映射
   * registration_country_config 的国家货币（currencyCode，如 VN → VND），
   * 再从 exchange_rates 取当前汇率。任一环节缺失时字段为 null；enrich 查询失败不阻断订单列表返回。
   */
  private async enrichOrdersWithDisplayCurrency(
    orders: TradeOrderEntity[],
  ): Promise<AdminOrderWithDisplayCurrency[]> {
    const enriched = orders.map(
      (order) =>
        Object.assign(order, {
          displayCurrency: null,
          displayRatePerUsd: null,
          displaySymbol: null,
          userCountry: null,
        }) as AdminOrderWithDisplayCurrency,
    );
    if (enriched.length === 0) return enriched;
    try {
      const manager = this.orderRepository.manager;
      const userIds = Array.from(
        new Set(enriched.map((order) => Number(order.userId)).filter((id) => Number.isFinite(id) && id > 0)),
      );
      if (userIds.length === 0) return enriched;

      // 1. 用户 → 国家（国家可能存代码或中/英文名，统一按国家配置三种键匹配）
      const opens = await manager
        .getRepository(UserAccountOpenEntity)
        .find({ where: { userId: In(userIds) } });
      const countryOfUser = new Map<number, string>();
      for (const open of opens) {
        const country = (open.country || '').trim();
        if (country && !countryOfUser.has(open.userId)) countryOfUser.set(open.userId, country);
      }
      // 每单附带用户国家（admin 资产总览按各订单用户时区归「今日」用）
      for (const order of enriched) {
        order.userCountry = countryOfUser.get(order.userId) ?? null;
      }
      const countries = Array.from(
        new Set(opens.map((item) => (item.country || '').trim()).filter(Boolean)),
      );
      if (countries.length === 0) return enriched;

      // 2. 国家 → 国家货币（registration_country_config.currencyCode，如 VN → VND）
      const configs = await manager.getRepository(CountryConfigEntity).find();
      const currencyOfCountry = new Map<string, string>();
      for (const cfg of configs) {
        if (!cfg.currencyCode) continue;
        const keys = [
          (cfg.countryCode || '').toUpperCase(),
          cfg.countryNameZh || '',
          (cfg.countryNameEn || '').toLowerCase(),
        ].filter(Boolean);
        for (const key of keys) currencyOfCountry.set(key, cfg.currencyCode);
      }
      const currencyOfOrderCountry = (country: string) =>
        currencyOfCountry.get(country.toUpperCase()) ||
        currencyOfCountry.get(country) ||
        currencyOfCountry.get(country.toLowerCase()) ||
        null;
      const currencyCodes = Array.from(
        new Set(countries.map((c) => currencyOfOrderCountry(c)).filter(Boolean) as string[]),
      );
      if (currencyCodes.length === 0) return enriched;

      // 3. 币种 → 汇率（仅启用币种）
      const rates = await manager
        .getRepository(ExchangeRateEntity)
        .find({ where: { currencyCode: In(currencyCodes), enabled: true } });
      const rateOfCode = new Map(rates.map((rate) => [rate.currencyCode.toUpperCase(), rate]));
      if (rateOfCode.size === 0) return enriched;

      for (const order of enriched) {
        const country = countryOfUser.get(order.userId);
        if (!country) continue;
        const code = currencyOfOrderCountry(country);
        if (!code) continue;
        const rate = rateOfCode.get(code.toUpperCase());
        if (!rate) continue;
        order.displayCurrency = code.toUpperCase();
        order.displayRatePerUsd = Number(rate.ratePerUsd);
        order.displaySymbol = rate.symbol || null;
      }
      return enriched;
    } catch {
      // enrich 失败时保持 null 字段，不影响订单列表主流程
      return enriched;
    }
  }

  /**
   * 管理员：获取全局统计
   */
  async getGlobalStats(accountType?: AccountType): Promise<{
    totalOrders: number;
    openOrders: number;
    winOrders: number;
    lossOrders: number;
    totalProfit: number;
    totalLoss: number;
  }> {
    const query = this.orderRepository
      .createQueryBuilder('order')
      .select('COUNT(*)', 'totalOrders')
      .addSelect(
        'SUM(CASE WHEN order.status = :openStatus THEN 1 ELSE 0 END)',
        'openOrders',
      )
      .addSelect(
        'SUM(CASE WHEN order.result = :winResult THEN 1 ELSE 0 END)',
        'winOrders',
      )
      .addSelect(
        'SUM(CASE WHEN order.result = :lossResult THEN 1 ELSE 0 END)',
        'lossOrders',
      )
      .addSelect(
        'SUM(CASE WHEN order.result = :winResult THEN order.profitLoss ELSE 0 END)',
        'totalProfit',
      )
      .addSelect(
        'SUM(CASE WHEN order.result = :lossResult THEN order.profitLoss ELSE 0 END)',
        'totalLoss',
      )
      .setParameters({
        openStatus: OrderStatus.OPEN,
        winResult: OrderResult.WIN,
        lossResult: OrderResult.LOSS,
      });

    if (accountType) {
      query.andWhere('order.accountType = :accountType', { accountType });
    }

    const raw = await query.getRawOne();

    return {
      totalOrders: Number(raw?.totalOrders || 0),
      openOrders: Number(raw?.openOrders || 0),
      winOrders: Number(raw?.winOrders || 0),
      lossOrders: Number(raw?.lossOrders || 0),
      totalProfit: Number(raw?.totalProfit || 0),
      totalLoss: Math.abs(Number(raw?.totalLoss || 0)),
    };
  }

  /**
   * 从Redis获取当前价格
   */
  private async getCurrentPrice(stockCode: string): Promise<number | null> {
    try {
      const resolvedCode = await this.resolveQuoteCode(stockCode);
      const cacheKey = `stock:quote:${resolvedCode}`;
      const data = await this.redisService.get(cacheKey);

      if (data) {
        const quote = JSON.parse(data);
        // 使用买入价作为开仓价格
        return quote.buy_price || quote.sale_price || null;
      }

      return null;
    } catch (error) {
      this.logger.error(`获取价格失败: ${stockCode}, ${error.message}`);
      return null;
    }
  }

  /**
   * 获取真实账户记账币种的 USD 汇率（1 USD 兑记账币种金额），取汇率管理中启用的币种配置
   */
  private async getAccountOpenRate(): Promise<number | null> {
    try {
      const rateRow = await this.dataSource
        .getRepository(ExchangeRateEntity)
        .findOne({ where: { currencyCode: 'VND', enabled: true } });
      const rate = Number(rateRow?.ratePerUsd);
      return Number.isFinite(rate) && rate > 0 ? rate : null;
    } catch (error) {
      this.logger.error(`获取汇率失败: ${error.message}`);
      return null;
    }
  }

  private async resolveQuoteCode(stockCode: string): Promise<string> {
    const trimmedCode = stockCode.trim();
    const product = await this.productRepository.findOne({
      where: [
        { code: trimmedCode, isActive: true },
        { tradeCode: trimmedCode, isActive: true },
      ],
    });

    if (product) {
      return product.code;
    }

    const upperCode = trimmedCode.toUpperCase();
    if (upperCode.endsWith('USDT') && upperCode.length > 4) {
      return upperCode.slice(0, -4);
    }

    if (trimmedCode.includes('.')) {
      return trimmedCode.split('.')[0].toUpperCase();
    }

    return trimmedCode;
  }
}
