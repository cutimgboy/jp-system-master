import {
  Injectable,
  BadRequestException,
  ConflictException,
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
  OrderType,
  OrderStatus,
  OrderResult,
  AccountType,
  OrderPlatform,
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
import { SettlementPriceService } from '../../market/state/settlement-price.service';
import { StalePriceError } from '../../market/state/stale-price.error';

const MAX_USER_ORDER_LIMIT = 100;
const MAX_ADMIN_ORDER_LIMIT = 100;
const AUTO_CLOSE_BATCH_SIZE = 100;
/** stale_pending 订单重试节奏（5s / 15s / 45s），三次仍失败转人工 */
const SETTLE_RETRY_DELAYS_MS = [5000, 15000, 45000];
/** 结算重试队列（Redis ZSET：member=orderId，score=下次重试时间戳） */
const SETTLE_RETRY_QUEUE_KEY = 'settle:retry:queue';

/** 条件单：触发价与最新价允许的最大偏离（20%，可由品种 extra_config.triggerDeviation 覆盖） */
const CONDITIONAL_MAX_DEVIATION = 0.2;
/** 条件单：限价单默认有效期（小时） */
const CONDITIONAL_DEFAULT_EXPIRE_HOURS = 24;
/** 条件单：限价单最长有效期（7 天） */
const CONDITIONAL_MAX_EXPIRE_HOURS = 24 * 7;
/** 条件单：单账号单品种最多待触发条数 */
const CONDITIONAL_MAX_PER_SYMBOL = 20;
/** 条件单：单次扫描批量 */
const CONDITIONAL_SCAN_BATCH = 100;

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
  @Max(86400)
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

  /** 订单类型：缺省 market（旧客户端不传，行为与现状一致） */
  @IsOptional()
  @IsEnum(OrderType)
  orderType?: OrderType;

  /** 限价单触发价（orderType=limit 必填） */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  triggerPrice?: number;

  /** 时间单触发时刻（orderType=time 必填：ISO 字符串或 unix 秒，按分钟整分触发） */
  @IsOptional()
  triggerTime?: string | number;

  /** 下单交易平台：web=Web 端；缺省/其他值按 APP 端处理（旧客户端不传，行为不变） */
  @IsOptional()
  @IsEnum(OrderPlatform)
  platform?: OrderPlatform;
}

/**
 * 交易订单服务
 */
@Injectable()
export class TradeOrderService {
  private readonly logger = new Logger(TradeOrderService.name);
  private autoCloseJobRunning = false;
  private conditionalTriggerRunning = false;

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
    private readonly settlementPrice: SettlementPriceService,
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
   * 同一品种存在待触发条件单时禁止再下单（市价单与新的条件单都拦截）：
   * 待触发单已占用该品种的持仓名额与冻结资金，前端会以下单面板的待触发卡片替换看涨/看跌按钮。
   */
  private async ensureNoPendingConditional(
    userId: number,
    accountType: AccountType,
    stockCode: string,
  ): Promise<void> {
    const pendingOrder = await this.orderRepository.findOne({
      where: {
        userId,
        accountType,
        stockCode,
        status: OrderStatus.TRIGGER_PENDING,
      },
    });

    if (pendingOrder) {
      throw new BadRequestException('该品种已有待触发条件单，请先撤单或等待触发后再下单');
    }
  }

  /**
   * 创建交易订单（开仓）
   */
  async createOrder(
    userId: number,
    dto: CreateOrderDto,
    headerPlatform?: string,
  ): Promise<TradeOrderEntity> {
    // 金额校验：按后台品种交易配置（trading_settings.min_investment/max_investment）动态判断
    await this.validateAmountAgainstSettings(dto.stockCode, dto.investmentAmount);

    // 休市校验：命中后台交易日历（market_holiday）配置的休市日时禁止下单
    await this.ensureMarketOpen(dto.stockCode);

    // 验证交易时长（15 秒–24 小时防呆；具体可选档位以后台品种配置 duration_options 为准）
    if (dto.durationSeconds < 15 || dto.durationSeconds > 86400) {
      throw new BadRequestException('交易时长必须在15秒到24小时之间');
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
    await this.ensureNoPendingConditional(userId, accountType, dto.stockCode);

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

    // duration_options 配置了可选到期时长时，下单时长必须命中配置档位（未配置保持 15 秒–24 小时防呆）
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

    // S0：行情 stale 期间拒绝开仓，避免用户在一个已经停更的价格上开单
    try {
      await this.settlementPrice.assertTradable(dto.stockCode);
    } catch (error) {
      if (error instanceof StalePriceError) {
        throw new BadRequestException('该品种行情中断，暂不可下单，请稍后重试');
      }
      throw error;
    }

    // 获取当前价格
    const currentPrice = await this.getCurrentPrice(dto.stockCode);
    if (!currentPrice) {
      throw new BadRequestException('无法获取当前价格');
    }

    // 条件单校验（限价/定时）：市价单跳过，保持旧客户端行为完全不变
    const orderType = dto.orderType ?? OrderType.MARKET;
    let triggerPrice: number | null = null;
    let triggerTime: Date | null = null;
    let expireAt: Date | null = null;

    if (orderType !== OrderType.MARKET) {
      await this.ensureConditionalQuota(userId, accountType, dto.stockCode);
    }
    if (orderType === OrderType.LIMIT) {
      const price = Number(dto.triggerPrice);
      if (!Number.isFinite(price) || price <= 0) {
        throw new BadRequestException('请输入有效的触发价');
      }
      const deviation = Math.abs(price - currentPrice) / currentPrice;
      const maxDeviation = this.resolveMaxDeviation(extra);
      if (deviation > maxDeviation) {
        throw new BadRequestException('触发价偏离当前价过大');
      }
      if (dto.tradeType === TradeType.BULL && price < currentPrice) {
        throw new BadRequestException('看涨触发价不能低于当前价');
      }
      if (dto.tradeType === TradeType.BEAR && price > currentPrice) {
        throw new BadRequestException('看跌触发价不能高于当前价');
      }
      triggerPrice = price;
      const expireHours = this.resolveLimitExpireHours(extra);
      expireAt = new Date(Date.now() + expireHours * 3600 * 1000);
    }
    if (orderType === OrderType.TIME) {
      const rawTs = this.parseTriggerTime(dto.triggerTime);
      const nowMs = Date.now();
      // 分钟级：按所选分钟的整分（:00 秒）触发
      const minuteTs = Math.floor(rawTs / 60000) * 60000;
      if (!Number.isFinite(rawTs) || minuteTs <= nowMs) {
        throw new BadRequestException('触发时间需晚于当前时间');
      }
      if (minuteTs > nowMs + 24 * 3600 * 1000) {
        throw new BadRequestException('触发时间不能超过当前时间 24 小时');
      }
      triggerTime = new Date(minuteTs);
      // 时间单兜底有效期：触发时刻 + 24h（正常在整分即触发，仅异常时兜底过期）
      expireAt = new Date(minuteTs + 24 * 3600 * 1000);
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
    const isMarket = orderType === OrderType.MARKET;
    const now = new Date();
    const order = new TradeOrderEntity();
    order.userId = userId;
    order.accountType = accountType;
    order.platform = this.resolveOrderPlatform(dto, headerPlatform);
    order.stockCode = dto.stockCode;
    order.stockName = dto.stockName || dto.stockCode;
    order.tradeType = dto.tradeType;
    order.orderType = orderType;
    order.triggerPrice = triggerPrice;
    order.triggerTime = triggerTime;
    order.expireAt = expireAt;
    order.triggeredAt = null;
    order.cancelReason = null;
    order.cancelledAt = null;
    order.failReason = null;
    // 市价单创建即开仓；条件单先进入待触发，资金创建时即冻结
    order.status = isMarket ? OrderStatus.OPEN : OrderStatus.TRIGGER_PENDING;
    order.result = OrderResult.PENDING;
    order.investmentAmount = dto.investmentAmount;
    order.fundSource = fundSplit.fundSource;
    order.realCashPortion = fundSplit.realCashPortion;
    order.bonusPortion = fundSplit.bonusPortion;
    order.bonusDeducted = 0;
    // 赔率以服务端解析为准（基础赔率 payout_rate + extra_config.payoutTiers 分档），
    // 不采信客户端提交的 profitRate（旧逻辑直接落库客户端值，后台分档配置因此失效）
    order.profitRate = resolveProfitRate(setting, dto.investmentAmount);
    order.openPrice = isMarket ? currentPrice : null;
    order.openRate = openRate;
    order.profitLoss = 0;
    order.durationSeconds = dto.durationSeconds;
    order.openTime = isMarket ? now : null;
    // 开仓点K线时间（行情源口径）：客户端在下单瞬间记录的 K 线点时间，服务端时钟 openTime 与行情源时间
    // 可能存在秒级偏差，导致切页/刷新后开仓标识因 ±2s 匹配失败而消失；持久化该值用于精确恢复。
    // 条件单在触发瞬间由服务端写入。
    order.entryChartTime = isMarket && dto.entryChartTime != null ? Math.floor(dto.entryChartTime) : null;
    order.expectedCloseTime = isMarket ? new Date(now.getTime() + dto.durationSeconds * 1000) : null;

    // 订单号：TR+yyyymmdd+8位随机，查库重试确保唯一
    order.orderNo = await generateUniqueBusinessNo('TR', async (no) => {
      const exists = await this.orderRepository.findOne({ where: { orderNo: no } });
      return Boolean(exists);
    });

    const savedOrder = await this.orderRepository.save(order);

    // 注：市价开仓不再记录「开仓冻结」流水——资金流水只保留出入金与结算后的交易盈亏（盈利/亏损）。
    // 条件单例外：创建即占用资金但尚未形成持仓，写一条「条件单冻结」流水便于用户/后台追溯；
    // 状态随订单生命周期迁移（撤单/过期/失败 → unfrozen，触发成功 → 备注改为已转持仓）。
    if (!isMarket) {
      try {
        await this.accountService.recordFlow({
          userId,
          accountType,
          flowType: FundFlowType.CONDITIONAL_FREEZE,
          direction: FundFlowDirection.OUT,
          amount: Number(dto.investmentAmount),
          relatedNo: savedOrder.orderNo ?? `ORD${savedOrder.id}`,
          status: 'frozen',
          remark: `${dto.stockCode} 条件单冻结（${orderType === OrderType.LIMIT ? '限价' : '定时'}）`,
        });
      } catch (flowError) {
        this.logger.warn(`条件单冻结流水记录失败: ${flowError?.message}`);
      }
    }

    this.logger.log(
      `订单创建成功: ID=${savedOrder.id}, 用户=${userId}, 账户类型=${accountType}, 股票=${dto.stockCode}, 类型=${dto.tradeType}, 订单类型=${orderType}, 金额=${dto.investmentAmount}`,
    );

    // T1：建仓成功推送（仅市价单；条件单在触发成功时推送）
    if (isMarket) {
      void this.notificationService.pushTradeOpened(savedOrder);
    }

    return savedOrder;
  }

  // ── 条件单（限价/定时） ──

  /**
   * 下单端口解析：请求体显式值 > 客户端统一请求头 X-Client-Platform > unknown。
   * 不再静默把缺失端口归类为 APP——旧前端（未上报）下单会被标记 unknown，
   * 后台展示「未知」，避免 Web 单被误标为 APP 端。
   */
  private resolveOrderPlatform(dto: CreateOrderDto, headerPlatform?: string): OrderPlatform {
    if (dto.platform === OrderPlatform.WEB || dto.platform === OrderPlatform.APP) {
      return dto.platform;
    }
    const header = (headerPlatform || '').trim().toLowerCase();
    if (header === OrderPlatform.WEB) return OrderPlatform.WEB;
    if (header === OrderPlatform.APP) return OrderPlatform.APP;
    return OrderPlatform.UNKNOWN;
  }

  /** 触发价最大偏离：默认 20%，可由品种 extra_config.triggerDeviation（0–1）覆盖 */
  private resolveMaxDeviation(extra: Record<string, unknown>): number {
    const configured = Number(extra['triggerDeviation']);
    return Number.isFinite(configured) && configured > 0 && configured <= 1
      ? configured
      : CONDITIONAL_MAX_DEVIATION;
  }

  /** 限价单有效期：默认 24h，品种 extra_config.limitExpireHours 可覆盖（1–168h） */
  private resolveLimitExpireHours(extra: Record<string, unknown>): number {
    const configured = Number(extra['limitExpireHours']);
    if (!Number.isFinite(configured) || configured <= 0) {
      return CONDITIONAL_DEFAULT_EXPIRE_HOURS;
    }
    return Math.min(CONDITIONAL_MAX_EXPIRE_HOURS, Math.max(1, configured));
  }

  /** 触发时刻解析：unix 秒 / 毫秒 / ISO 字符串 → 毫秒时间戳（非法返回 NaN） */
  private parseTriggerTime(value?: string | number): number {
    if (value === null || value === undefined || value === '') return NaN;
    if (typeof value === 'number') {
      return value > 1e12 ? value : value * 1000;
    }
    const trimmed = String(value).trim();
    const asNumber = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(asNumber)) {
      return asNumber > 1e12 ? asNumber : asNumber * 1000;
    }
    return new Date(trimmed).getTime();
  }

  /** 条件单数量上限：单账号 + 品种待触发 ≤ 20 */
  private async ensureConditionalQuota(
    userId: number,
    accountType: AccountType,
    stockCode: string,
  ): Promise<void> {
    const count = await this.orderRepository.count({
      where: { userId, accountType, stockCode, status: OrderStatus.TRIGGER_PENDING },
    });
    if (count >= CONDITIONAL_MAX_PER_SYMBOL) {
      throw new BadRequestException('条件单数量已达上限，请先撤销部分订单');
    }
  }

  /**
   * 撤单（用户/管理员）：仅 trigger_pending 可撤；状态条件更新保证与触发任务并发时只有一方成功。
   */
  async cancelConditionalOrder(
    orderId: number,
    userId: number | undefined,
    cancelReason: 'user' | 'admin' = 'user',
    operator?: string,
  ): Promise<TradeOrderEntity> {
    const where = userId ? { id: orderId, userId } : { id: orderId };
    const order = await this.orderRepository.findOne({ where });
    if (!order) {
      throw new NotFoundException('订单不存在');
    }
    if (order.status !== OrderStatus.TRIGGER_PENDING) {
      throw new ConflictException('订单状态已变化，请刷新后重试');
    }

    const now = new Date();
    const claim = await this.orderRepository
      .createQueryBuilder()
      .update()
      .set({
        status: OrderStatus.CANCELLED,
        cancelReason,
        cancelledAt: now,
      })
      .where('id = :id AND status = :status', { id: order.id, status: OrderStatus.TRIGGER_PENDING })
      .execute();
    if (claim.affected !== 1) {
      throw new ConflictException('订单状态已变化，请刷新后重试');
    }

    await this.releaseConditionalFunds(order, 'cancelled').catch((error) =>
      this.logger.error(`条件单解冻失败: ID=${order.id}, ${error?.message}`),
    );

    const saved = (await this.orderRepository.findOne({ where: { id: order.id } })) ?? order;
    this.logger.log(
      `条件单撤单成功: ID=${order.id}, 操作人=${cancelReason === 'admin' ? operator || 'admin' : 'user'}`,
    );
    void this.notificationService.pushConditionalClosed(saved, 'cancelled');
    return saved;
  }

  /**
   * 条件单资金全额解冻（真实出资 + 赠金出资），并把创建时写入的「条件单冻结」流水置为已解冻。
   * 单条流水口径（与出金申请一致）：不额外记「解冻」流水，避免后台流入/流出合计双计。
   */
  private async releaseConditionalFunds(
    order: TradeOrderEntity,
    reason: 'cancelled' | 'expired' | 'failed',
  ): Promise<void> {
    await this.accountService.unfreezeForOrder(
      order.userId,
      Number(order.realCashPortion ?? order.investmentAmount),
      Number(order.bonusPortion ?? 0),
      order.accountType,
    );
    const reasonText = reason === 'cancelled' ? '已撤单' : reason === 'expired' ? '已过期' : '触发失败';
    try {
      await this.accountService.updateFlowStatus(
        order.orderNo ?? `ORD${order.id}`,
        'unfrozen',
        `${order.stockCode} 条件单解冻（${reasonText}）`,
      );
    } catch (flowError) {
      this.logger.warn(`条件单解冻流水更新失败: ${order.orderNo}, ${flowError?.message}`);
    }
  }

  /** 用户待触发条件单（K 线标记 / 列表分组） */
  async getUserConditionalOrders(
    userId: number,
    accountType: AccountType = AccountType.DEMO,
    stockCode?: string,
  ): Promise<TradeOrderEntity[]> {
    const where: Record<string, unknown> = {
      userId,
      accountType,
      status: OrderStatus.TRIGGER_PENDING,
    };
    if (stockCode) where.stockCode = stockCode;
    return this.orderRepository.find({
      where,
      order: { createdAt: 'DESC' },
    });
  }

  /** 用户待触发条件单数量（dashboard 角标） */
  async countUserConditionalOrders(
    userId: number,
    accountType: AccountType = AccountType.DEMO,
  ): Promise<number> {
    return this.orderRepository.count({
      where: { userId, accountType, status: OrderStatus.TRIGGER_PENDING },
    });
  }

  /**
   * 条件单触发任务：每秒扫描（进程内防重入 + Redis 分布式锁，多实例只触发一次）。
   * 时间单：trigger_time <= now 即触发；限价单：按最新价比较触发价。
   */
  @Cron(CronExpression.EVERY_SECOND)
  async processConditionalOrders(): Promise<void> {
    if (this.conditionalTriggerRunning) {
      return;
    }
    const lockKey = 'cron:trade-order:conditional';
    if (!(await this.redisService.acquireLock(lockKey, 10))) {
      return;
    }
    this.conditionalTriggerRunning = true;

    try {
      const now = new Date();
      const timeOrders = await this.orderRepository
        .createQueryBuilder('order')
        .where('order.status = :status', { status: OrderStatus.TRIGGER_PENDING })
        .andWhere('order.orderType = :orderType', { orderType: OrderType.TIME })
        .andWhere('order.triggerTime <= :now', { now })
        .orderBy('order.triggerTime', 'ASC')
        .take(CONDITIONAL_SCAN_BATCH)
        .getMany();

      if (timeOrders.length > 0) {
        for (const order of timeOrders) {
          await this.tryTriggerConditional(order);
        }
      }

      const limitOrders = await this.orderRepository
        .createQueryBuilder('order')
        .where('order.status = :status', { status: OrderStatus.TRIGGER_PENDING })
        .andWhere('order.orderType = :orderType', { orderType: OrderType.LIMIT })
        .orderBy('order.createdAt', 'ASC')
        .take(CONDITIONAL_SCAN_BATCH)
        .getMany();

      if (limitOrders.length > 0) {
        const priceCache = new Map<string, number | null>();
        for (const order of limitOrders) {
          let price = priceCache.get(order.stockCode);
          if (price === undefined) {
            price = await this.getCurrentPrice(order.stockCode);
            priceCache.set(order.stockCode, price);
          }
          if (price === null) continue;
          const triggerPrice = Number(order.triggerPrice);
          if (!Number.isFinite(triggerPrice) || triggerPrice <= 0) continue;
          const hit =
            order.tradeType === TradeType.BULL
              ? price >= triggerPrice
              : price <= triggerPrice;
          if (!hit) continue;
          await this.tryTriggerConditional(order, price);
        }
      }
    } catch (error) {
      this.logger.error(`条件单触发任务异常: ${error?.message}`);
    } finally {
      this.conditionalTriggerRunning = false;
      await this.redisService.releaseLock(lockKey);
    }
  }

  /**
   * 单个条件单触发：复核品种/禁交易/休市/行情新鲜/无同品种持仓 → 原子状态迁移 → 推送。
   * 休市/行情 stale/已有持仓：本轮跳过，保持待触发，下一轮继续；品种下架/禁交易：转失败并解冻。
   */
  private async tryTriggerConditional(
    order: TradeOrderEntity,
    knownPrice?: number | null,
  ): Promise<void> {
    const price = knownPrice ?? (await this.getCurrentPrice(order.stockCode));
    if (price === null) return;

    // 品种下架 → 触发失败
    const product = await this.productRepository.findOne({
      where: { code: order.stockCode },
      select: ['id', 'code', 'isActive'],
    });
    if (!product || !product.isActive) {
      await this.failConditionalOrder(order, 'product_inactive');
      return;
    }

    // 真实账户禁交易 → 触发失败（与下单口径一致，模拟账户不受影响）
    if (order.accountType === AccountType.REAL) {
      const user = await this.dataSource.getRepository(UserEntity).findOne({ where: { id: order.userId } });
      if (user && Number(user.tradeBanStatus) === 1) {
        await this.failConditionalOrder(order, 'trade_banned');
        return;
      }
    }

    // 休市：跳过本轮，保持待触发
    try {
      await this.ensureMarketOpen(order.stockCode);
    } catch {
      return;
    }

    // 行情 stale：跳过本轮，恢复后自动触发（PRD AC-30）
    try {
      await this.settlementPrice.assertTradable(order.stockCode);
    } catch (error) {
      if (error instanceof StalePriceError) return;
      throw error;
    }

    // 同品种已有进行中持仓：顺延重试，避免并发开出两笔
    const existing = await this.orderRepository.findOne({
      where: {
        userId: order.userId,
        accountType: order.accountType,
        stockCode: order.stockCode,
        status: OrderStatus.OPEN,
      },
    });
    if (existing) return;

    const now = new Date();
    // 成交价 = 触发瞬间最新价；条件更新确保与撤单并发时只成功一次
    const claim = await this.orderRepository
      .createQueryBuilder()
      .update()
      .set({
        status: OrderStatus.OPEN,
        openPrice: price,
        openTime: now,
        triggeredAt: now,
        expectedCloseTime: new Date(now.getTime() + Number(order.durationSeconds) * 1000),
        entryChartTime: Math.floor(now.getTime() / 1000),
        settleStatus: 'pending',
      })
      .where('id = :id AND status = :status', { id: order.id, status: OrderStatus.TRIGGER_PENDING })
      .execute();
    if (claim.affected !== 1) {
      // 已被用户撤单或其他实例处理
      return;
    }

    const saved = await this.orderRepository.findOne({ where: { id: order.id } });
    if (!saved) return;
    // 冻结流水补充「已触发」说明：资金仍为占用（转为持仓冻结），状态不迁移为解冻
    try {
      await this.accountService.updateFlowStatus(
        saved.orderNo ?? `ORD${saved.id}`,
        'frozen',
        `${saved.stockCode} 条件单已触发，资金转为持仓冻结`,
      );
    } catch (flowError) {
      this.logger.warn(`条件单触发流水更新失败: ${saved.orderNo}, ${flowError?.message}`);
    }
    this.logger.log(
      `条件单触发成功: ID=${order.id}, 类型=${order.orderType}, 股票=${order.stockCode}, 开仓价=${price}`,
    );
    // 触发即开仓：复用建仓推送（真实账户）
    void this.notificationService.pushTradeOpened(saved);
  }

  /** 触发失败：原子迁移到 failed → 全额解冻 → 推送 */
  private async failConditionalOrder(order: TradeOrderEntity, reason: string): Promise<void> {
    const claim = await this.orderRepository
      .createQueryBuilder()
      .update()
      .set({
        status: OrderStatus.FAILED,
        failReason: reason,
        cancelledAt: new Date(),
      })
      .where('id = :id AND status = :status', { id: order.id, status: OrderStatus.TRIGGER_PENDING })
      .execute();
    if (claim.affected !== 1) return;

    await this.releaseConditionalFunds(order, 'failed').catch((error) =>
      this.logger.error(`条件单失败解冻失败: ID=${order.id}, ${error?.message}`),
    );
    this.logger.warn(`条件单触发失败: ID=${order.id}, 原因=${reason}`);
    const saved = (await this.orderRepository.findOne({ where: { id: order.id } })) ?? order;
    void this.notificationService.pushConditionalClosed(saved, 'failed');
  }

  /**
   * 条件单过期任务：每 10 秒扫描 expire_at <= now 的待触发单 → expired + 全额解冻 + 推送。
   * 时间单正常在整分触发，expire_at 仅作异常兜底（trigger_time + 24h）。
   */
  @Cron(CronExpression.EVERY_10_SECONDS)
  async autoExpireConditionalOrders(): Promise<void> {
    const lockKey = 'cron:trade-order:conditional-expire';
    if (!(await this.redisService.acquireLock(lockKey, 20))) {
      return;
    }
    try {
      const now = new Date();
      const expired = await this.orderRepository
        .createQueryBuilder('order')
        .where('order.status = :status', { status: OrderStatus.TRIGGER_PENDING })
        .andWhere('order.expireAt IS NOT NULL')
        .andWhere('order.expireAt <= :now', { now })
        .orderBy('order.expireAt', 'ASC')
        .take(CONDITIONAL_SCAN_BATCH)
        .getMany();

      for (const order of expired) {
        const claim = await this.orderRepository
          .createQueryBuilder()
          .update()
          .set({
            status: OrderStatus.EXPIRED,
            cancelReason: 'expired',
            cancelledAt: new Date(),
          })
          .where('id = :id AND status = :status', { id: order.id, status: OrderStatus.TRIGGER_PENDING })
          .execute();
        if (claim.affected !== 1) continue;

        await this.releaseConditionalFunds(order, 'expired').catch((error) =>
          this.logger.error(`条件单过期解冻失败: ID=${order.id}, ${error?.message}`),
        );
        this.logger.log(`条件单已过期: ID=${order.id}`);
        const saved = (await this.orderRepository.findOne({ where: { id: order.id } })) ?? order;
        void this.notificationService.pushConditionalClosed(saved, 'expired');
      }
    } catch (error) {
      this.logger.error(`条件单过期任务异常: ${error?.message}`);
    } finally {
      await this.redisService.releaseLock(lockKey);
    }
  }

  /**
   * 平仓订单
   */
  async closeOrder(orderId: number, userId: number): Promise<TradeOrderEntity> {
    try {
      return await this.closeOrderInternal(orderId, userId, false);
    } catch (error) {
      // 行情中断时给用户明确提示，而不是 500
      if (error instanceof StalePriceError) {
        throw new BadRequestException('该品种行情中断，暂时无法平仓，请稍后重试');
      }
      throw error;
    }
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

    // 获取平仓价格（人工结算使用管理员核定价格，自动结算取权威行情价）
    // 严格模式：只认 tick_state 中 live 且 3 秒内接收的价格；不满足则抛 StalePriceError（不是 5xx）
    const settlement =
      closePriceOverride === undefined ? await this.resolveSettlementQuote(order) : null;
    const closePrice = closePriceOverride ?? settlement?.price;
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

      // 结算取价留痕：记录本次结算用的是哪一任采集者的哪条原始价格
      if (settlement) {
        order.settleStatus = 'settled';
        order.settleReason = null;
        order.settlePriceRaw = settlement.priceRaw;
        order.settleEpoch = settlement.epoch;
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
    filters?: {
      status?: OrderStatus;
      symbol?: string;
      startTime?: Date;
      endTime?: Date;
      tradeType?: 'bull' | 'bear';
      pnl?: 'win' | 'loss';
    },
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
    if (filters?.status) {
      query.andWhere('order.status = :status', { status: filters.status });
    } else {
      // 用户端历史列表默认排除「待触发 / 持仓中」：两类分别由待触发区与持仓列表承载，
      // 避免「加载更多」分页把它们混入已结算历史造成重复展示
      query.andWhere('order.status NOT IN (:...excludedStatuses)', {
        excludedStatuses: [OrderStatus.TRIGGER_PENDING, OrderStatus.OPEN],
      });
    }
    if (filters?.symbol) {
      query.andWhere('(order.stockCode LIKE :symbol OR order.stockName LIKE :symbol)', {
        symbol: `%${filters.symbol}%`,
      });
    }
    if (filters?.startTime && !Number.isNaN(filters.startTime.getTime())) {
      query.andWhere('order.createdAt >= :startTime', { startTime: filters.startTime });
    }
    if (filters?.endTime && !Number.isNaN(filters.endTime.getTime())) {
      query.andWhere('order.createdAt <= :endTime', { endTime: filters.endTime });
    }
    if (filters?.tradeType) {
      query.andWhere('order.tradeType = :tradeType', { tradeType: filters.tradeType });
    }
    if (filters?.pnl === 'win') {
      query.andWhere('order.profitLoss > 0');
    } else if (filters?.pnl === 'loss') {
      query.andWhere('order.profitLoss < 0');
    }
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
    /** 已开仓订单数（open + closed），与「今日交易笔数」「胜率」同口径 */
    totalOrders: number;
    /** 待触发条件单数（限价/定时），与 totalOrders 拆开展示 */
    conditionalOrders: number;
    openOrders: number;
    closedOrders: number;
    winOrders: number;
    lossOrders: number;
    winRate: number;
    totalProfit: number;
    totalLoss: number;
    netProfit: number;
    todayProfitLoss: number;
    /** 按品种类型聚合的订单占比（用于交易品种类型分析） */
    typeBreakdown: Array<{ type: string; orders: number; netProfit: number }>;
  }> {
    // 「今日」按用户所选国家时区的交易日（本地 00:00–24:00）计算，跨过 24:00 归入下一交易日
    const { start, end } = await this.getUserTradingDayRange(userId);

    const raw = await this.orderRepository
      .createQueryBuilder('order')
      .select(
        'SUM(CASE WHEN order.status IN (:...openedStatuses) THEN 1 ELSE 0 END)',
        'totalOrders',
      )
      .addSelect(
        'SUM(CASE WHEN order.status = :pendingStatus THEN 1 ELSE 0 END)',
        'conditionalOrders',
      )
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
        // 总订单数只统计已开仓（open/closed）：待触发条件单由 conditionalCount 单独展示，
        // 与「今日交易笔数」「胜率」等口径保持一致
        openedStatuses: [OrderStatus.OPEN, OrderStatus.CLOSED],
        pendingStatus: OrderStatus.TRIGGER_PENDING,
        openStatus: OrderStatus.OPEN,
        closedStatus: OrderStatus.CLOSED,
        winResult: OrderResult.WIN,
        lossResult: OrderResult.LOSS,
        dayStart: start,
        dayEnd: end,
      })
      .getRawOne();

    const totalOrders = Number(raw?.totalOrders || 0);
    const conditionalOrders = Number(raw?.conditionalOrders || 0);
    const openOrders = Number(raw?.openOrders || 0);
    const closedOrders = Number(raw?.closedOrders || 0);
    const winOrders = Number(raw?.winOrders || 0);
    const lossOrders = Number(raw?.lossOrders || 0);
    const winRate = closedOrders > 0 ? (winOrders / closedOrders) * 100 : 0;
    const totalProfit = Number(raw?.totalProfit || 0);
    const totalLoss = Math.abs(Number(raw?.totalLoss || 0));

    const netProfit = totalProfit - totalLoss;
    const todayProfitLoss = Number(raw?.todayProfitLoss || 0);

    // 按品种聚合订单量，再映射到后台品种类型（股票/指数/商品/Crypto/外汇）
    const codeRows = await this.orderRepository
      .createQueryBuilder('order')
      .select('order.stockCode', 'code')
      .addSelect('COUNT(*)', 'orders')
      .addSelect(
        'SUM(CASE WHEN order.status = :closedStatus THEN order.profitLoss ELSE 0 END)',
        'netProfit',
      )
      .where('order.userId = :userId', { userId })
      .andWhere('order.accountType = :accountType', { accountType })
      // 品种占比与 totalOrders 同口径：只统计已开仓（open/closed），待触发条件单不计入
      .andWhere('order.status IN (:...openedStatuses)', {
        openedStatuses: [OrderStatus.OPEN, OrderStatus.CLOSED],
      })
      .groupBy('order.stockCode')
      .setParameters({ closedStatus: OrderStatus.CLOSED })
      .getRawMany<{ code: string; orders: string; netProfit: string }>();

    const codes = codeRows.map((row) => row.code).filter(Boolean);
    const products = codes.length
      ? await this.productRepository.find({ where: { code: In(codes) }, select: ['code', 'type'] })
      : [];
    const typeByCode = new Map(products.map((product) => [product.code, product.type]));
    const buckets = new Map<string, { type: string; orders: number; netProfit: number }>();
    codeRows.forEach((row) => {
      const type = typeByCode.get(row.code) || '其他';
      const bucket = buckets.get(type) ?? { type, orders: 0, netProfit: 0 };
      bucket.orders += Number(row.orders || 0);
      bucket.netProfit += Number(row.netProfit || 0);
      buckets.set(type, bucket);
    });
    const typeBreakdown = [...buckets.values()].sort((a, b) => b.orders - a.orders);

    return {
      totalOrders,
      conditionalOrders,
      openOrders,
      closedOrders,
      winOrders,
      lossOrders,
      winRate: Math.round(winRate * 100) / 100,
      totalProfit,
      totalLoss,
      netProfit,
      todayProfitLoss,
      typeBreakdown,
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

      // 查找所有到期的订单（stale_pending 由结算重试队列接管，避免每秒重复入队）
      const expiredOrders = await this.orderRepository
        .createQueryBuilder('order')
        .where('order.status = :status', { status: OrderStatus.OPEN })
        .andWhere('order.expectedCloseTime <= :now', { now })
        .andWhere('order.settleStatus <> :stalePending', { stalePending: 'stale_pending' })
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
          // 严格模式下行情 stale：订单挂起并进入重试队列，不计入「断链未结算」告警
          if (error instanceof StalePriceError && this.settlementPrice.isStrict()) {
            await this.markStalePending(order, error.reason);
            continue;
          }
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
   * 行情 stale 导致无法结算：订单挂起 + 入重试队列（不产生盈亏、不抛 5xx）
   */
  private async markStalePending(order: TradeOrderEntity, reason: string): Promise<void> {
    await this.orderRepository.update(order.id, {
      settleStatus: 'stale_pending',
      settleReason: reason,
    });
    await this.enqueueSettleRetry(order.id, 0);
    this.logger.warn(`订单行情 stale 挂起: ID=${order.id}, 代码=${order.stockCode}, 原因=${reason}`);
  }

  private settleAttemptKey(orderId: number): string {
    return `settle:retry:attempt:${orderId}`;
  }

  private async enqueueSettleRetry(orderId: number, attempt: number): Promise<void> {
    const delay = SETTLE_RETRY_DELAYS_MS[Math.min(attempt, SETTLE_RETRY_DELAYS_MS.length - 1)];
    await this.redisService.set(this.settleAttemptKey(orderId), String(attempt), 3600);
    await this.redisService
      .getClient()
      .zadd(SETTLE_RETRY_QUEUE_KEY, Date.now() + delay, String(orderId));
  }

  private async cleanupSettleRetry(orderId: number): Promise<void> {
    await this.redisService.getClient().zrem(SETTLE_RETRY_QUEUE_KEY, String(orderId));
    await this.redisService.del(this.settleAttemptKey(orderId));
  }

  /**
   * 定时任务：stale_pending 订单重试结算
   * 5s / 15s / 45s 三次仍拿不到有效行情 → settle_status=manual 并 P0 告警，转入人工结算
   */
  @Cron(CronExpression.EVERY_5_SECONDS)
  async processSettleRetries(): Promise<void> {
    const lockKey = 'cron:trade-order:settle-retry';
    if (!(await this.redisService.acquireLock(lockKey, 30))) {
      return;
    }

    try {
      const client = this.redisService.getClient();
      const due = await client.zrangebyscore(SETTLE_RETRY_QUEUE_KEY, '-inf', Date.now(), 'LIMIT', 0, 50);
      if (!due.length) {
        return;
      }

      for (const idStr of due) {
        const orderId = Number(idStr);
        await client.zrem(SETTLE_RETRY_QUEUE_KEY, idStr);

        const order = await this.orderRepository.findOne({ where: { id: orderId } });
        if (!order || order.status !== OrderStatus.OPEN) {
          await this.cleanupSettleRetry(orderId);
          continue;
        }

        const attempt = Number(await this.redisService.get(this.settleAttemptKey(orderId))) || 0;
        try {
          await this.closeOrderInternal(orderId);
          await this.cleanupSettleRetry(orderId);
          this.logger.log(`stale_pending 订单重试结算成功: ID=${orderId}，第 ${attempt + 1} 次`);
        } catch (error) {
          const reason = error instanceof StalePriceError ? error.reason : 'error';
          const next = attempt + 1;
          if (next >= SETTLE_RETRY_DELAYS_MS.length) {
            await this.orderRepository.update(orderId, {
              settleStatus: 'manual',
              settleReason: reason,
            });
            await this.cleanupSettleRetry(orderId);
            void this.staffAlert.emit({
              module: 'orders',
              eventType: 'orders.stale',
              level: 'P0',
              title: '订单转人工结算',
              summary: `订单 ${order.orderNo || orderId} 连续 ${next} 次重试仍无法取得有效行情（${reason}），已转人工结算`,
              payload: {
                orderId,
                orderNo: order.orderNo,
                stockCode: order.stockCode,
                reason,
                attempts: next,
              },
              dedupKey: `orders:settle-manual:${orderId}`,
              deepLink: '/order-management',
              occurredAt: new Date(),
              mentionRoles: [],
            });
          } else {
            await this.enqueueSettleRetry(orderId, next);
          }
        }
      }
    } catch (error) {
      this.logger.error(`结算重试任务失败: ${error.message}`);
    } finally {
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
    orderType?: OrderType,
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

    if (orderType) {
      query.andWhere('order.orderType = :orderType', { orderType });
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
    /** 已开仓订单数（open + closed）：与用户统计同口径，不含待触发/已撤销/已失效 */
    totalOrders: number;
    /** 待触发条件单数（限价/定时） */
    conditionalOrders: number;
    openOrders: number;
    winOrders: number;
    lossOrders: number;
    totalProfit: number;
    totalLoss: number;
  }> {
    const query = this.orderRepository
      .createQueryBuilder('order')
      .select(
        'SUM(CASE WHEN order.status IN (:...openedStatuses) THEN 1 ELSE 0 END)',
        'totalOrders',
      )
      .addSelect(
        'SUM(CASE WHEN order.status = :pendingStatus THEN 1 ELSE 0 END)',
        'conditionalOrders',
      )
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
        openedStatuses: [OrderStatus.OPEN, OrderStatus.CLOSED],
        pendingStatus: OrderStatus.TRIGGER_PENDING,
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
      conditionalOrders: Number(raw?.conditionalOrders || 0),
      openOrders: Number(raw?.openOrders || 0),
      winOrders: Number(raw?.winOrders || 0),
      lossOrders: Number(raw?.lossOrders || 0),
      totalProfit: Number(raw?.totalProfit || 0),
      totalLoss: Math.abs(Number(raw?.totalLoss || 0)),
    };
  }

  /**
   * 结算取价（S0）：严格模式走行情权威状态表，非严格模式保留旧 Redis 展示缓存路径
   */
  private async resolveSettlementQuote(order: TradeOrderEntity): Promise<{
    price: number;
    priceRaw: string;
    epoch: number | null;
  }> {
    const expiryMs = order.expectedCloseTime
      ? new Date(order.expectedCloseTime).getTime()
      : Date.now();

    if (this.settlementPrice.isStrict()) {
      const quote = await this.settlementPrice.resolve(order.stockCode, expiryMs);
      return { price: quote.price, priceRaw: quote.priceRaw, epoch: quote.epoch };
    }

    // 旧行为：读 Redis 展示缓存（展示停更时可能取到旧价，因此仅作为回滚开关）
    const legacyPrice = await this.getCurrentPrice(order.stockCode);
    if (!legacyPrice) {
      throw new StalePriceError(order.stockCode, 'missing');
    }
    return { price: legacyPrice, priceRaw: String(legacyPrice), epoch: null };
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
