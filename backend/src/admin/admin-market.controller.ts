import { Controller, Get, Post, Put, Delete, Param, Body, Query, NotFoundException, BadRequestException, Request, Logger } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, In, DataSource } from 'typeorm';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { getRequestIp } from '../common/request-context';
import { Roles } from '../user/decorators/roles.decorator';
import { UseGuards } from '@nestjs/common';
import { ProductEntity } from '../cfd/entities/product.entity';
import { TradingSettingsEntity } from '../cfd/entities/trading-settings.entity';
import { MarketHolidayEntity } from './entities/market-holiday.entity';
import { UserEntity } from '../user/entities/user.entity';
import { TradeOrderEntity } from '../user/entities/trade-order.entity';
import { UserOperationLogEntity } from '../user/entities/user-operation-log.entity';
import { StockTickEntity } from '../quote/entities/stock-tick.entity';
import { MarketPushConfigEntity } from '../quote/entities/market-push-config.entity';
import { buildDefaultPushConfig } from '../quote/market-push.defaults';
import { NotificationService } from '../notification/notification.service';
import { RedisService } from '../redis/redis.service';
import { defaultTradingHours, parseTradingWeek } from '../common/trading-hours.util';

const CATEGORY_MAP: Record<string, string> = {
  商品: 'commodity',
  外汇: 'forex',
  Crypto: 'crypto',
  指数: 'index',
  股票: 'stock',
};

/** 编辑页分类反向映射：category → products.type */
const CATEGORY_REVERSE_MAP: Record<string, string> = {
  commodity: '商品',
  forex: '外汇',
  crypto: 'Crypto',
  index: '指数',
  stock: '股票',
};

const DEFAULT_DURATION_OPTIONS = [15, 30, 60, 180, 300, 600, 900, 1800];

/** 管理后台品种信息页支持的语言列表（与 APP_LANGUAGES 18 语一致；菲律宾语沿用 description_ph 存储列，APP 端 fil→descriptionPh 已适配） */
const LANGS = ['en', 'vi', 'th', 'ms', 'id', 'fil', 'es', 'pt', 'ar', 'tr', 'ru', 'hi', 'ko', 'ja', 'bn', 'ur', 'zh-CN', 'zh-TW'];

const ALL_LANGS = LANGS;

/** 品种简介多语言键 → products 表存储列（description_*）映射；fil/ph 共用 description_ph 列 */
const INFO_LANG_FIELDS: Record<string, string> = {
  'zh-CN': 'descriptionCn',
  'zh-TW': 'descriptionTw',
  en: 'descriptionEn',
  vi: 'descriptionVn',
  th: 'descriptionTh',
  my: 'descriptionMy',
  ms: 'descriptionMs',
  id: 'descriptionId',
  fil: 'descriptionPh',
  ph: 'descriptionPh',
  es: 'descriptionEs',
  pt: 'descriptionPt',
  ar: 'descriptionAr',
  ru: 'descriptionRu',
  tr: 'descriptionTr',
  hi: 'descriptionHi',
  ko: 'descriptionKo',
  ja: 'descriptionJa',
  bn: 'descriptionBn',
  ur: 'descriptionUr',
};

function buildLangText(zh: string, en: string, vi: string): Record<string, string> {
  const fallback = zh || en;
  return {
    'zh-CN': zh || fallback,
    'zh-TW': zh || fallback,
    en: en || fallback,
    vi: vi || en || fallback,
    th: en || fallback,
    ms: en || fallback,
    id: en || fallback,
    fil: en || fallback,
    es: en || fallback,
    pt: en || fallback,
    ar: en || fallback,
    ru: en || fallback,
    tr: en || fallback,
    hi: en || fallback,
    ko: en || fallback,
    ja: en || fallback,
    bn: en || fallback,
    ur: en || fallback,
  };
}

/**
 * 品种简介多语言读取：优先各语言存储列，缺省回退英语列，再回退中文兜底文案。
 * 修复点：旧实现除 zh/vi 外全部回退中文，后台未翻译语言展示的是中文内容
 */
function buildInfoLangText(p: ProductEntity): Record<string, string> {
  const zhFallback =
    p.descriptionCn || `${p.nameCn}（${p.code}）价差合约，${p.market || ''}。`;
  // 非中文语言兜底：优先英文列，缺省用英文模板，最后才回退中文（避免阿语等用户看到中文）
  const enFallback = p.descriptionEn || `${p.nameEn || p.code} (${p.code}) CFD, ${p.market || ''}. Real-time quotes and fast settlement.`;
  const byLang: Record<string, string | null | undefined> = {
    'zh-CN': p.descriptionCn,
    'zh-TW': p.descriptionTw || p.descriptionCn,
    en: p.descriptionEn,
    vi: p.descriptionVn || p.descriptionEn,
    th: p.descriptionTh || p.descriptionEn,
    ms: p.descriptionMs || p.descriptionEn,
    id: p.descriptionId || p.descriptionEn,
    fil: p.descriptionPh || p.descriptionEn,
    es: p.descriptionEs || p.descriptionEn,
    pt: p.descriptionPt || p.descriptionEn,
    ar: p.descriptionAr || p.descriptionEn,
    ru: p.descriptionRu || p.descriptionEn,
    tr: p.descriptionTr || p.descriptionEn,
    hi: p.descriptionHi || p.descriptionEn,
    ko: p.descriptionKo || p.descriptionEn,
    ja: p.descriptionJa || p.descriptionEn,
    bn: p.descriptionBn || p.descriptionEn,
    ur: p.descriptionUr || p.descriptionEn,
  };
  return Object.fromEntries(
    ALL_LANGS.map((lang) => [
      lang,
      (byLang[lang] || '').trim() || (lang === 'zh-CN' || lang === 'zh-TW' ? zhFallback : enFallback),
    ]),
  );
}

function buildTdk(zh: string, en: string): Record<string, { title: string; description: string; keywords: string }> {
  const base = {
    title: `${zh}交易 | JPM Trading`,
    description: `${zh}（${en}）CFD 涨跌交易，实时报价，秒级结算。`,
    keywords: `${zh}, ${en}, CFD`,
  };
  return Object.fromEntries(ALL_LANGS.map((lang) => [lang, base]));
}

/**
 * 落库 TDK 与生成默认值按语言合并：旧数据（早期保存时无 tr 等语言键）缺失的语言/字段回退默认值，
 * 保证任何品种返回完整 ALL_LANGS 结构，避免前端 tdk[lang].title 读取 undefined 崩溃。
 */
function normalizeTdk(
  stored: Record<string, { title?: string; description?: string; keywords?: string }> | null | undefined,
  fallback: Record<string, { title: string; description: string; keywords: string }>,
): Record<string, { title: string; description: string; keywords: string }> {
  return Object.fromEntries(
    ALL_LANGS.map((lang) => {
      const item = stored?.[lang];
      return [
        lang,
        {
          title: item?.title ?? fallback[lang].title,
          description: item?.description ?? fallback[lang].description,
          keywords: item?.keywords ?? fallback[lang].keywords,
        },
      ];
    }),
  );
}

/** 从 trading_settings.extra_config JSON 中读取指定键（仅字符串值，无则返回 null） */
function extractExtraConfigValue(extraConfig: string | null | undefined, key: string): string | null {
  try {
    const parsed = JSON.parse(extraConfig || '');
    const value = (parsed as Record<string, unknown>)?.[key];
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/** 按品种类型生成管理后台展示用周交易时段结构（GMT+8 北京时间基准，后台保存配置优先） */
function buildTradingHours(type: string, storedJson?: string | null) {
  return parseTradingWeek(storedJson) ?? defaultTradingHours(type);
}

function formatDateTime(value?: Date | string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 时间格式化 HH:mm:ss（报价明细/成交记录表格用） */
function formatHms(value?: Date | string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 是否处于可交易状态：Crypto 恒可交易，其余按工作日（GMT+8 北京时间基准）判断 */
function isTradingOpen(type: string, now = new Date()): boolean {
  if (type === 'Crypto') return true;
  const day = now.getDay();
  return day >= 1 && day <= 5;
}

/** 支持的记账币种：USD + 开户国家配置（registration_country_config，supported=1）覆盖的全部本币 */
export const SUPPORTED_CURRENCIES = [
  'USD',
  'AED', 'ARS', 'AUD', 'BDT', 'BHD', 'BND', 'BRL', 'CAD', 'CHF', 'CLP', 'CNY', 'COP', 'CZK', 'DKK',
  'EGP', 'EUR', 'GBP', 'GHS', 'HKD', 'IDR', 'ILS', 'INR', 'JPY', 'KES', 'KHR', 'KWD', 'LAK', 'LKR',
  'MAD', 'MMK', 'MOP', 'MXN', 'MYR', 'NGN', 'NOK', 'NPR', 'NZD', 'OMR', 'PEN', 'PHP', 'PKR', 'PLN',
  'QAR', 'RON', 'SAR', 'SEK', 'SGD', 'THB', 'TRY', 'TWD', 'VND', 'ZAR',
] as const;

/** 各币种默认投资金额（≈5 USD 等值；APP 下单页按账户币种取默认下单金额，缺失时回退系统默认） */
export const DEFAULT_INVESTMENT_BY_CURRENCY: Record<string, number> = {
  USD: 5,
  AED: 18, ARS: 4000, AUD: 8, BDT: 600, BHD: 2, BND: 7, BRL: 30, CAD: 7, CHF: 4, CLP: 4800,
  CNY: 36, COP: 20000, CZK: 120, DKK: 35, EGP: 150, EUR: 5, GBP: 4, GHS: 75, HKD: 40, IDR: 90000,
  ILS: 18, INR: 450, JPY: 750, KES: 650, KHR: 20000, KWD: 2, LAK: 110000, LKR: 1500, MAD: 50,
  MMK: 10500, MOP: 40, MXN: 90, MYR: 22, NGN: 7500, NOK: 55, NPR: 700, NZD: 8, OMR: 2, PEN: 19,
  PHP: 300, PKR: 1400, PLN: 20, QAR: 18, RON: 23, SAR: 19, SEK: 55, SGD: 7, THB: 150, TRY: 175,
  TWD: 160, VND: 100000, ZAR: 90,
};

/** 解析各币种默认投资金额：extra_config 优先，缺币种回退全局默认 */
export function parseDefaultInvestment(extra: Record<string, unknown>): Record<string, number> {
  const saved = (extra['defaultInvestment'] ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    SUPPORTED_CURRENCIES.map((currency) => {
      const value = Number(saved[currency]);
      return [currency, Number.isFinite(value) && value > 0 ? value : DEFAULT_INVESTMENT_BY_CURRENCY[currency]];
    }),
  );
}

/** 扩展交易配置（extra_config JSON）解析：赔率分档 / 风控 / 截单 / 结算口径等 */
function parseExtraConfig(setting?: TradingSettingsEntity | null) {
  let extra: Record<string, unknown> = {};
  try {
    extra = JSON.parse(setting?.extraConfig || '') ?? {};
  } catch {
    extra = {};
  }
  const num = (key: string, fallback: number) => {
    const value = Number(extra[key]);
    return Number.isFinite(value) ? value : fallback;
  };
  return {
    payoutTiers: Array.isArray(extra['payoutTiers']) ? (extra['payoutTiers'] as Array<Record<string, unknown>>) : [],
    dailyLossLimit: num('dailyLossLimit', 0),
    platformNetExposureLimit: num('platformNetExposureLimit', 0),
    orderCutoffSeconds: num('orderCutoffSeconds', 5),
    quoteStaleSeconds: num('quoteStaleSeconds', 30),
    settlementPrice: extra['settlementPrice'] === 'close' ? ('close' as const) : ('last' as const),
    staleAlert: extra['staleAlert'] !== false,
    allowBonus: extra['allowBonus'] !== false,
    allowDemo: extra['allowDemo'] !== false,
    defaultInvestment: (extra['defaultInvestment'] ?? {}) as Record<string, unknown>,
    // 品种行情价格步长（触发价输入框 +/- 步进；0 = 按行情小数位自动）
    priceStep: num('priceStep', 0),
  };
}

/** 品种交易配置 DTO：以品种信息（products）为口径，交易设置为空时给默认值 */
function buildConfigDto(product: ProductEntity, setting?: TradingSettingsEntity | null) {
  const extra = parseExtraConfig(setting);
  let durationOptions = DEFAULT_DURATION_OPTIONS;
  try {
    const parsed = JSON.parse(setting?.durationOptions || '');
    if (Array.isArray(parsed) && parsed.length > 0) durationOptions = parsed;
  } catch {
    // 使用默认时长
  }
  const defaultDuration = Number(setting?.defaultDuration ?? 30);
  return {
    symbol: product.code,
    name: product.nameCn || product.nameEn || product.code,
    category: CATEGORY_MAP[product.type] || 'stock',
    enabled: Boolean(product.isActive),
    payoutRate: Number(setting?.payoutRate ?? 92) / 100,
    payoutTiers: extra.payoutTiers,
    riskParams: {
      userExposureLimit: Number(setting?.riskLimit ?? 3000),
      dailyLossLimit: extra.dailyLossLimit,
      platformNetExposureLimit: extra.platformNetExposureLimit,
    },
    effectiveMode: 'immediate' as const,
    updatedAt: formatDateTime(setting?.updatedAt),
    updatedBy: 'admin',
    durationOptions,
    minInvestment: Number(setting?.minInvestment ?? 1),
    maxInvestment: Number(setting?.maxInvestment ?? 5000),
    defaultDurationSeconds: durationOptions.includes(defaultDuration) ? defaultDuration : durationOptions[0],
    priceDecimals: Number(setting?.decimalPlaces ?? product.decimalPlaces ?? 2),
    priceStep: extra.priceStep,
    quoteSource: setting?.quoteSource || '模拟行情源',
    staleAlert: extra.staleAlert,
    quoteStaleSeconds: extra.quoteStaleSeconds,
    orderCutoffSeconds: extra.orderCutoffSeconds,
    settlementPrice: extra.settlementPrice,
    allowBonus: extra.allowBonus,
    allowDemo: extra.allowDemo,
    defaultInvestment: parseDefaultInvestment({ defaultInvestment: extra.defaultInvestment }),
    // 扩展字段：品种类型 / 交易时段（详情页展示用）
    type: product.type,
    tradingHoursText: product.tradingHours || setting?.tradingHours || '',
    fixedLeverage: Number(setting?.fixedLeverage ?? product.fixedLeverage ?? 0),
    bidSpread: Number(setting?.bidSpread ?? product.bidSpread ?? 0),
    askSpread: Number(setting?.askSpread ?? product.askSpread ?? 0),
  };
}

/** 交易配置变更摘要（操作日志 old/new 快照用，与前端变更记录展示口径一致） */
function configChangeSummary(dto: ReturnType<typeof buildConfigDto>): string {
  return `赔率 ${(dto.payoutRate * 100).toFixed(0)}% · 单笔 ${dto.minInvestment}~${dto.maxInvestment} USD · 敞口上限 ${dto.riskParams.userExposureLimit} USD`;
}

/** 日期字段（YYYY-MM-DD）格式校验 */
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 操作日志 operator_id 归一化：staff JWT 的 id 为 'staff:{n}' 字符串，legacy 管理员为数字 users.id；
 * operator_id 列为 int，取 'staff:' 后缀数字，无法解析时记 null（与 account-open.service 约定一致）
 */
function parseOperatorId(rawId: unknown): number | null {
  if (typeof rawId === 'number' && Number.isFinite(rawId)) return rawId;
  if (typeof rawId === 'string' && rawId.startsWith('staff:')) {
    const parsed = Number(rawId.slice('staff:'.length));
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/**
 * 管理员行情管理控制器：品种信息管理 / 品种交易配置 / 品种行情数据
 */
@Controller('admin/market')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminMarketController {
  private readonly logger = new Logger(AdminMarketController.name);

  constructor(
    @InjectRepository(ProductEntity)
    private readonly productRepository: Repository<ProductEntity>,
    @InjectRepository(TradingSettingsEntity)
    private readonly tradingSettingsRepository: Repository<TradingSettingsEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(TradeOrderEntity)
    private readonly tradeOrderRepository: Repository<TradeOrderEntity>,
    @InjectRepository(UserOperationLogEntity)
    private readonly operationLogRepository: Repository<UserOperationLogEntity>,
    @InjectRepository(StockTickEntity)
    private readonly stockTickRepository: Repository<StockTickEntity>,
    @InjectRepository(MarketHolidayEntity)
    private readonly marketHolidayRepository: Repository<MarketHolidayEntity>,
    @InjectRepository(MarketPushConfigEntity)
    private readonly marketPushConfigRepository: Repository<MarketPushConfigEntity>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly redisService: RedisService,
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * 品种信息管理列表
   * GET /admin/market/instruments
   */
  @Get('instruments')
  async getInstruments() {
    const [products, settings] = await Promise.all([
      this.productRepository.find({ order: { sortOrder: 'ASC' } }),
      this.tradingSettingsRepository.find(),
    ]);
    const settingsByCode = new Map(settings.map((s) => [s.code, s]));

    const instruments = products.map((p) => this.mapInstrument(p, settingsByCode.get(p.code)));

    return { code: 0, msg: '请求成功', data: instruments };
  }

  /**
   * 品种信息详情（品种信息管理编辑页）
   * GET /admin/market/instruments/:id
   */
  @Get('instruments/:id')
  async getInstrument(@Param('id') id: string) {
    const productId = Number(id);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new BadRequestException('品种 ID 不合法');
    }
    const product = await this.productRepository.findOne({ where: { id: productId } });
    if (!product) throw new NotFoundException('品种不存在');
    const setting = await this.tradingSettingsRepository.findOne({ where: { code: product.code } });
    return { code: 0, msg: '请求成功', data: this.mapInstrument(product, setting) };
  }

  /** 新增品种代码规则：1~20 位字母/数字（可含 . _ -） */
  private static readonly SYMBOL_REGEX = /^[A-Za-z0-9._-]{1,20}$/;

  /**
   * 新增品种（品种信息管理列表页「添加新品种」）
   * POST /admin/market/instruments
   * body: { symbol, category, nameZh, nameEn, nameVi?, basePrice?, decimalPlaces?, sortOrder? }
   * 事务内同步创建 products（品种信息）+ trading_settings（交易配置默认行，quoteSource 默认「模拟行情源」），
   * 保证品种交易配置与品种行情数据两页自动出现该品种，避免重复填写。
   */
  @Post('instruments')
  async createInstrument(@Request() req, @Body() body: Record<string, unknown>) {
    const symbol = typeof body['symbol'] === 'string' ? body['symbol'].trim().toUpperCase() : '';
    if (!AdminMarketController.SYMBOL_REGEX.test(symbol)) {
      throw new BadRequestException('品种代码须为 1~20 位字母/数字（可含 . _ -），保存后自动转大写');
    }
    const category = typeof body['category'] === 'string' ? body['category'] : '';
    const type = CATEGORY_REVERSE_MAP[category];
    if (!type) {
      throw new BadRequestException('请选择合法的品种分类');
    }
    const nameZh = typeof body['nameZh'] === 'string' ? body['nameZh'].trim() : '';
    if (!nameZh) throw new BadRequestException('请填写中文品种名称');
    const nameEn = typeof body['nameEn'] === 'string' ? body['nameEn'].trim() : '';
    if (!nameEn) throw new BadRequestException('请填写英文品种名称');
    const nameVi = typeof body['nameVi'] === 'string' ? body['nameVi'].trim() : '';
    const sortOrder = body['sortOrder'] != null && body['sortOrder'] !== '' ? Number(body['sortOrder']) : 0;
    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
      throw new BadRequestException('展示排序须为非负整数');
    }
    const decimalPlaces = body['decimalPlaces'] != null && body['decimalPlaces'] !== '' ? Number(body['decimalPlaces']) : 2;
    if (!Number.isInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 8) {
      throw new BadRequestException('品种小数位须为 0 ~ 8 的整数');
    }
    let basePrice: number | null = null;
    if (body['basePrice'] != null && body['basePrice'] !== '') {
      basePrice = Number(body['basePrice']);
      if (!Number.isFinite(basePrice) || basePrice <= 0) {
        throw new BadRequestException('基准价须为正数（模拟行情初始化用，可留空）');
      }
    }

    const dupProduct = await this.productRepository.findOne({ where: { code: symbol } });
    if (dupProduct) {
      throw new BadRequestException(`品种代码已存在（${symbol}）`);
    }
    const dupSetting = await this.tradingSettingsRepository.findOne({ where: { code: symbol } });
    if (dupSetting) {
      throw new BadRequestException(`交易配置中已存在同代码记录（${symbol}），请先联系技术排查`);
    }

    // 事务：两表同步落库，任一失败整体回滚，避免品种信息/交易配置出现半新增状态
    const product = await this.dataSource.transaction(async (manager) => {
      const newProduct = new ProductEntity();
      newProduct.orderNum = sortOrder;
      newProduct.type = type;
      newProduct.code = symbol;
      newProduct.tradeCode = symbol;
      newProduct.nameCn = nameZh;
      newProduct.nameEn = nameEn;
      if (nameVi) newProduct.nameVn = nameVi;
      newProduct.decimalPlaces = decimalPlaces;
      if (basePrice != null) newProduct.basePrice = basePrice;
      newProduct.sortOrder = sortOrder;
      newProduct.isActive = true;
      const savedProduct = await manager.save(newProduct);

      const newSetting = new TradingSettingsEntity();
      newSetting.orderNum = sortOrder;
      newSetting.type = type;
      newSetting.code = symbol;
      newSetting.nameCn = nameZh;
      newSetting.nameEn = nameEn;
      if (nameVi) newSetting.nameVn = nameVi;
      newSetting.decimalPlaces = decimalPlaces;
      newSetting.quoteSource = '模拟行情源';
      await manager.save(newSetting);
      return savedProduct;
    });

    // 新增品种操作日志（失败不阻断主流程）
    try {
      await this.operationLogRepository.save(
        this.operationLogRepository.create({
          userId: 0,
          operatorId: parseOperatorId(req?.user?.id),
          operatorName: req?.user?.username || req?.user?.nickname || 'admin',
          action: '品种新增',
          detail: JSON.stringify({ symbol, category, nameZh, nameEn }).slice(0, 255),
          ip: getRequestIp() || null,
        }),
      );
    } catch (error) {
      this.logger.error(`写入品种新增日志失败: symbol=${symbol}, ${error?.['message'] ?? error}`);
    }

    const setting = await this.tradingSettingsRepository.findOne({ where: { code: symbol } });
    return { code: 0, msg: '新增成功，已同步创建品种交易配置与行情数据记录', data: this.mapInstrument(product, setting) };
  }

  /**
   * 更新品种信息（品种信息管理编辑页保存）
   * PUT /admin/market/instruments/:id
   * body: { names?: {zh-CN,en,vi,...}, category?, sortOrder?, logo?: '/uploads/...', info?: {zh-CN,vi,...} }
   * 说明：TDK/FAQ/交易时段结构/Legend 图片为演示配置，无对应存储列，仅本地生效；Logo 支持在线维护
   */
  @Put('instruments/:id')
  async updateInstrument(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    const productId = Number(id);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new BadRequestException('品种 ID 不合法');
    }
    const product = await this.productRepository.findOne({ where: { id: productId } });
    if (!product) throw new NotFoundException('品种不存在');

    if (body.names && typeof body.names === 'object') {
      const names = body.names as Record<string, string>;
      if (typeof names['zh-CN'] === 'string' && names['zh-CN'].trim()) product.nameCn = names['zh-CN'].trim();
      if (typeof names.en === 'string' && names.en.trim()) product.nameEn = names.en.trim();
      if (typeof names.vi === 'string' && names.vi.trim()) product.nameVn = names.vi.trim();
    }
    if (typeof body.category === 'string' && CATEGORY_REVERSE_MAP[body.category]) {
      product.type = CATEGORY_REVERSE_MAP[body.category];
    }
    if (body.sortOrder !== undefined) {
      const value = Number(body.sortOrder);
      if (!Number.isInteger(value) || value < 0) throw new BadRequestException('展示排序须为非负整数');
      product.sortOrder = value;
    }
    if (body.logo !== undefined) {
      // Logo 地址：POST /upload 返回的 /uploads/... 相对地址；空字符串表示移除
      const logo = typeof body.logo === 'string' ? body.logo.trim() : '';
      if (logo && !logo.startsWith('/uploads/')) {
        throw new BadRequestException('Logo 地址不合法，请先通过图片上传接口获取');
      }
      product.logo = logo || null;
    }
    if (body.info && typeof body.info === 'object') {
      const info = body.info as Record<string, string>;
      // 修复点：旧实现只落库 zh-CN 和 vi，其余语言（en/th/my/ms/id/ph/es/pt/zh-TW）的编辑被静默丢弃
      for (const [lang, field] of Object.entries(INFO_LANG_FIELDS)) {
        const value = info[lang];
        if (typeof value === 'string' && value.trim()) {
          (product as unknown as Record<string, string>)[field] = value.trim();
        }
      }
    }

    // TDK 配置（品种详情页-TDK 配置）：{ [lang]: { title, description, keywords } }
    if (body.tdk !== undefined) {
      if (body.tdk === null) {
        product.tdk = null;
      } else if (typeof body.tdk === 'object' && !Array.isArray(body.tdk)) {
        const tdk: Record<string, { title: string; description: string; keywords: string }> = {};
        for (const [lang, value] of Object.entries(body.tdk as Record<string, unknown>)) {
          if (value && typeof value === 'object') {
            const v = value as Record<string, unknown>;
            tdk[lang] = {
              title: typeof v.title === 'string' ? v.title : '',
              description: typeof v.description === 'string' ? v.description : '',
              keywords: typeof v.keywords === 'string' ? v.keywords : '',
            };
          }
        }
        product.tdk = tdk;
      } else {
        throw new BadRequestException('TDK 配置格式不合法');
      }
    }

    // FAQ 配置列表（品种详情页-FAQ 配置）：[{ id, q: { [lang]: text }, a: { [lang]: text } }]
    if (body.faqs !== undefined) {
      if (body.faqs === null) {
        product.faqs = null;
      } else if (Array.isArray(body.faqs)) {
        let faqIdSeq = 0;
        product.faqs = (body.faqs as unknown[]).map((raw) => {
          const item = raw as Record<string, unknown>;
          const normalizeLangText = (value: unknown): Record<string, string> => {
            const out: Record<string, string> = {};
            if (value && typeof value === 'object') {
              for (const [lang, text] of Object.entries(value as Record<string, unknown>)) {
                if (typeof text === 'string') out[lang] = text;
              }
            }
            return out;
          };
          const idNum = Number(item.id);
          return {
            id: Number.isFinite(idNum) && idNum > 0 ? idNum : (faqIdSeq += 1),
            q: normalizeLangText(item.q),
            a: normalizeLangText(item.a),
          };
        });
      } else {
        throw new BadRequestException('FAQ 配置格式不合法');
      }
    }

    // 交易时间配置（品种详情页-交易时间，GMT+8 北京时间基准）：
    // 结构 { mon..sun: { closed, morning, afternoon } }，落库到 trading_settings.extra_config.tradingHours
    if (body.tradingHours !== undefined) {
      if (!body.tradingHours || typeof body.tradingHours !== 'object' || Array.isArray(body.tradingHours)) {
        throw new BadRequestException('交易时间配置格式不合法');
      }
    }

    const saved = await this.productRepository.save(product);
    let setting = await this.tradingSettingsRepository.findOne({ where: { code: saved.code } });

    if (body.tradingHours !== undefined) {
      if (!setting) throw new BadRequestException('品种交易配置不存在，无法保存交易时间');
      const week = parseTradingWeek(JSON.stringify(body.tradingHours));
      if (!week) throw new BadRequestException('交易时间配置格式不合法');
      let extra: Record<string, unknown> = {};
      try {
        extra = JSON.parse(setting.extraConfig || '') ?? {};
      } catch {
        extra = {};
      }
      extra.tradingHours = JSON.stringify(week);
      setting.extraConfig = JSON.stringify(extra);
      setting = await this.tradingSettingsRepository.save(setting);
    }

    return { code: 0, msg: '请求成功', data: this.mapInstrument(saved, setting) };
  }

  /** products + trading_settings → 品种信息 DTO（列表与详情共用） */
  private mapInstrument(p: ProductEntity, setting?: TradingSettingsEntity | null) {
    return {
      id: p.id,
      symbol: p.code,
      category: CATEGORY_MAP[p.type] || 'stock',
      icon: p.icon || '',
      logo: p.logo || '',
      sortOrder: p.sortOrder,
      tradingEnabled: Boolean(p.isActive) && Boolean(setting),
      holidayStatus: 'none' as const,
      names: buildLangText(p.nameCn, p.nameEn, p.nameVn || p.nameEn),
      // TDK/FAQ：落库配置按语言合并到生成默认值之上（缺键回退），保证结构完整
      tdk: normalizeTdk(p.tdk as Record<string, { title?: string; description?: string; keywords?: string }> | null, buildTdk(p.nameCn, p.nameEn)),
      info: buildInfoLangText(p),
      faqs: p.faqs ?? [],
      tradingHours: buildTradingHours(p.type, setting?.extraConfig && extractExtraConfigValue(setting.extraConfig, 'tradingHours')),
      tradingHoursText: p.tradingHours || setting?.tradingHours || '',
      market: p.market || '',
      companyName: p.companyName || '',
      website: p.website || '',
      marketCapRank: p.marketCapRank,
      basePrice: p.basePrice !== null && p.basePrice !== undefined ? Number(p.basePrice) : null,
      decimalPlaces: Number(p.decimalPlaces ?? 2),
      bidSpread: Number(p.bidSpread ?? 0),
      askSpread: Number(p.askSpread ?? 0),
      contractSize: Number(p.contractSize ?? 1),
      fixedLeverage: Number(p.fixedLeverage ?? 0),
      updatedAt: formatDateTime(p.updatedAt),
    };
  }

  /**
   * 品种交易配置列表（以品种信息 products 为口径，与品种信息管理数量/信息一致）
   * GET /admin/market/trading-configs
   */
  @Get('trading-configs')
  async getTradingConfigs() {
    const [products, settings] = await Promise.all([
      this.productRepository.find({ order: { sortOrder: 'ASC' } }),
      this.tradingSettingsRepository.find(),
    ]);
    const settingsByCode = new Map(settings.map((s) => [s.code, s]));
    return {
      code: 0,
      msg: '请求成功',
      data: products.map((product) => buildConfigDto(product, settingsByCode.get(product.code))),
    };
  }

  /**
   * 品种交易配置详情（编辑入口）
   * GET /admin/market/trading-configs/:symbol
   */
  @Get('trading-configs/:symbol')
  async getTradingConfig(@Param('symbol') symbol: string) {
    const [product, setting] = await Promise.all([
      this.productRepository.findOne({ where: { code: symbol } }),
      this.tradingSettingsRepository.findOne({ where: { code: symbol } }),
    ]);
    if (!product) {
      throw new NotFoundException(`未找到该品种（${symbol}）`);
    }
    return { code: 0, msg: '请求成功', data: buildConfigDto(product, setting) };
  }

  /**
   * 品种交易配置变更记录（数据源：user_operation_logs 中 action=交易配置变更 的操作日志）
   * GET /admin/market/trading-configs/:symbol/audit
   * 历史上未落过该类日志时返回空数组（真实状态，非异常）
   */
  @Get('trading-configs/:symbol/audit')
  async getTradingConfigAudit(@Param('symbol') symbol: string) {
    const code = (symbol || '').trim();
    if (!code) {
      throw new BadRequestException('品种代码不能为空');
    }
    const logs = await this.operationLogRepository
      .createQueryBuilder('log')
      .where('log.action = :action', { action: '交易配置变更' })
      .andWhere('log.detail LIKE :keyword', { keyword: `%${code}%` })
      .orderBy('log.createTime', 'DESC')
      .take(100)
      .getMany();

    const data = logs.map((log) => {
      // 明细为保存时写入的 { symbol, old, new } 快照 JSON，解析失败时整段展示
      let oldValue = '—';
      let newValue = log.detail;
      try {
        const parsed = JSON.parse(log.detail) as { old?: unknown; new?: unknown };
        if (parsed && typeof parsed.old === 'string') {
          oldValue = parsed.old;
          newValue = typeof parsed.new === 'string' ? parsed.new : '';
        }
      } catch {
        // 保留原始明细
      }
      return {
        id: log.id,
        symbol: code,
        field: '配置变更',
        oldValue,
        newValue,
        operator: log.operatorName,
        time: formatDateTime(log.createTime),
        note: '立即生效',
      };
    });
    return { code: 0, msg: '请求成功', data };
  }

  /**
   * 保存品种交易配置（含上下架；无交易设置行时自动创建）
   * PUT /admin/market/trading-configs/:symbol
   */
  @Put('trading-configs/:symbol')
  async saveTradingConfig(
    @Request() req,
    @Param('symbol') symbol: string,
    @Body() body: Record<string, unknown>,
  ) {
    const product = await this.productRepository.findOne({ where: { code: symbol } });
    if (!product) {
      throw new NotFoundException(`未找到该品种（${symbol}）`);
    }
    const payoutRate = body['payoutRate'] != null ? Number(body['payoutRate']) : null;
    if (payoutRate != null && (payoutRate <= 0 || payoutRate >= 1)) {
      throw new BadRequestException('基础赔率必须在 0 ~ 1 之间');
    }
    const minInvestment = body['minInvestment'] != null ? Number(body['minInvestment']) : null;
    const maxInvestment = body['maxInvestment'] != null ? Number(body['maxInvestment']) : null;
    if (minInvestment != null && minInvestment <= 0) {
      throw new BadRequestException('最小单笔金额必须大于 0');
    }
    if (minInvestment != null && maxInvestment != null && maxInvestment < minInvestment) {
      throw new BadRequestException('最大单笔金额不能小于最小单笔金额');
    }
    const durationOptions = Array.isArray(body['durationOptions'])
      ? (body['durationOptions'] as unknown[]).map(Number).filter((s) => Number.isInteger(s) && s >= 15)
      : null;
    if (durationOptions && durationOptions.length === 0) {
      throw new BadRequestException('到期时长至少保留一项');
    }
    const defaultDurationSeconds = body['defaultDurationSeconds'] != null ? Number(body['defaultDurationSeconds']) : null;
    if (defaultDurationSeconds != null && durationOptions && !durationOptions.includes(defaultDurationSeconds)) {
      throw new BadRequestException('默认倒计时时长必须属于可选到期时长之一');
    }

    let setting = await this.tradingSettingsRepository.findOne({ where: { code: symbol } });
    if (!setting) {
      setting = this.tradingSettingsRepository.create({
        orderNum: product.sortOrder ?? 0,
        type: product.type,
        code: product.code,
        nameCn: product.nameCn,
        nameEn: product.nameEn || product.code,
        nameVn: product.nameVn,
      });
    }
    // 变更前快照（操作日志 old 值用）
    const beforeDto = buildConfigDto(product, setting);
    if (payoutRate != null) setting.payoutRate = Math.round(payoutRate * 10000) / 100;
    if (minInvestment != null) setting.minInvestment = minInvestment;
    if (maxInvestment != null) setting.maxInvestment = maxInvestment;
    if (durationOptions) setting.durationOptions = JSON.stringify(durationOptions);
    if (defaultDurationSeconds != null) setting.defaultDuration = defaultDurationSeconds;
    if (body['priceDecimals'] != null) setting.decimalPlaces = Number(body['priceDecimals']);
    if (typeof body['quoteSource'] === 'string') setting.quoteSource = body['quoteSource'];

    // 风控与扩展配置：userExposureLimit 入 risk_limit，其余入 extra_config JSON
    const riskParams = body['riskParams'] as Record<string, unknown> | undefined;
    if (riskParams?.['userExposureLimit'] != null) {
      setting.riskLimit = Number(riskParams['userExposureLimit']);
    }
    const previousExtra = parseExtraConfig(setting);
    const nextExtra = {
      payoutTiers: Array.isArray(body['payoutTiers']) ? body['payoutTiers'] : previousExtra.payoutTiers,
      dailyLossLimit: riskParams?.['dailyLossLimit'] != null ? Number(riskParams['dailyLossLimit']) : previousExtra.dailyLossLimit,
      platformNetExposureLimit:
        riskParams?.['platformNetExposureLimit'] != null
          ? Number(riskParams['platformNetExposureLimit'])
          : previousExtra.platformNetExposureLimit,
      orderCutoffSeconds: body['orderCutoffSeconds'] != null ? Number(body['orderCutoffSeconds']) : previousExtra.orderCutoffSeconds,
      quoteStaleSeconds: body['quoteStaleSeconds'] != null ? Number(body['quoteStaleSeconds']) : previousExtra.quoteStaleSeconds,
      settlementPrice: typeof body['settlementPrice'] === 'string' ? body['settlementPrice'] : previousExtra.settlementPrice,
      staleAlert: typeof body['staleAlert'] === 'boolean' ? body['staleAlert'] : previousExtra.staleAlert,
      allowBonus: typeof body['allowBonus'] === 'boolean' ? body['allowBonus'] : previousExtra.allowBonus,
      allowDemo: typeof body['allowDemo'] === 'boolean' ? body['allowDemo'] : previousExtra.allowDemo,
      // 品种行情价格步长：非负数值，0 = 自动（按行情小数位推导）
      priceStep:
        body['priceStep'] != null ? Math.max(0, Number(body['priceStep']) || 0) : previousExtra.priceStep,
    };
    // 各币种默认投资金额：仅接受支持的币种键、非负数值
    if (body['defaultInvestment'] && typeof body['defaultInvestment'] === 'object') {
      const input = body['defaultInvestment'] as Record<string, unknown>;
      const merged = parseDefaultInvestment(previousExtra);
      for (const currency of SUPPORTED_CURRENCIES) {
        if (input[currency] == null) continue;
        const value = Number(input[currency]);
        if (!Number.isFinite(value) || value <= 0) {
          throw new BadRequestException(`${currency} 默认投资金额必须为正数`);
        }
        merged[currency] = value;
      }
      nextExtra['defaultInvestment'] = merged;
    }
    setting.extraConfig = JSON.stringify(nextExtra);
    await this.tradingSettingsRepository.save(setting);

    // 上下架联动品种信息（products.isActive）
    if (typeof body['enabled'] === 'boolean') {
      const wasActive = Boolean(product.isActive);
      product.isActive = body['enabled'];
      await this.productRepository.save(product);
      // S2：新品种上线推送（下架 → 开放交易）
      if (!wasActive && product.isActive) {
        void this.notificationService.push({
          userIds: (await this.userRepository.find({ where: { status: 1 }, select: ['id'] })).map((user) => user.id),
          templateCode: 'product_new_listed',
          vars: { symbolName: product.nameCn || product.nameEn || product.code, symbol: product.code },
          jumpParams: { code: product.code },
          bizKey: `product_listed:${product.code}`,
        });
      }
    }

    const saved = await this.tradingSettingsRepository.findOne({ where: { code: symbol } });

    // 交易配置变更操作日志（user_operation_logs），失败不阻断主流程
    try {
      const afterDto = buildConfigDto(product, saved ?? setting);
      await this.operationLogRepository.save(
        this.operationLogRepository.create({
          userId: 0,
          operatorId: parseOperatorId(req?.user?.id),
          operatorName: req?.user?.username || req?.user?.nickname || 'admin',
          action: '交易配置变更',
          detail: JSON.stringify({
            symbol,
            old: configChangeSummary(beforeDto),
            new: configChangeSummary(afterDto),
          }).slice(0, 255),
          ip: getRequestIp() || null,
        }),
      );
    } catch (error) {
      this.logger.error(`写入交易配置变更日志失败: symbol=${symbol}, ${error?.['message'] ?? error}`);
    }

    return { code: 0, msg: '保存成功', data: buildConfigDto(product, saved) };
  }

  /**
   * 品种下架并告警
   * POST /admin/market/trading-configs/:symbol/delist-alert
   * 将品种立即下架（products.isActive=false，APP 侧即刻停止展示/交易），
   * 写入操作日志留痕；行情异常的品种建议配合行情源排查后再恢复上架。
   */
  @Post('trading-configs/:symbol/delist-alert')
  async delistWithAlert(
    @Param('symbol') symbol: string,
    @Request() req,
  ) {
    const product = await this.productRepository.findOne({ where: { code: symbol } });
    if (!product) {
      throw new NotFoundException(`品种不存在: ${symbol}`);
    }

    const wasActive = Boolean(product.isActive);
    if (wasActive) {
      product.isActive = false;
      await this.productRepository.save(product);
    }

    // 操作日志（失败不阻断下架主流程）
    try {
      await this.operationLogRepository.save(
        this.operationLogRepository.create({
          userId: 0,
          operatorId: parseOperatorId(req?.user?.id),
          operatorName: req?.user?.username || req?.user?.nickname || 'admin',
          action: '品种下架并告警',
          detail: JSON.stringify({
            symbol,
            wasActive,
            isActive: false,
          }).slice(0, 255),
          ip: getRequestIp() || null,
        }),
      );
    } catch (error) {
      this.logger.error(`写入品种下架日志失败: symbol=${symbol}, ${error?.['message'] ?? error}`);
    }

    const setting = await this.tradingSettingsRepository.findOne({ where: { code: symbol } });
    return {
      code: 0,
      msg: wasActive ? '已下架并记录告警' : '品种已处于下架状态',
      data: buildConfigDto(product, setting),
    };
  }

  /**
   * 品种行情数据列表（实时报价快照）
   * GET /admin/market/quotes
   */
  @Get('quotes')
  async getQuotes() {
    const [products, settings] = await Promise.all([
      this.productRepository.find({ where: { isActive: true }, order: { sortOrder: 'ASC' } }),
      this.tradingSettingsRepository.find(),
    ]);
    const settingsByCode = new Map(settings.map((s) => [s.code, s]));

    const codes = products.map((p) => p.code);
    const redisQuotes = await this.redisService.getBatchStockQuotes(codes);
    const quoteByCode = new Map(redisQuotes.map((q) => [q.code, q]));

    const now = Date.now();
    const quotes = products.map((p) => {
      const setting = settingsByCode.get(p.code);
      const q = quoteByCode.get(p.code);
      const basePrice = Number(p.basePrice ?? 0);
      const price = Number(q?.buy_price ?? 0) || Number(q?.sale_price ?? 0);

      let updatedMs = 0;
      if (q?.updated_at) {
        const t = new Date(q.updated_at).getTime();
        if (!Number.isNaN(t)) updatedMs = t;
      } else if (q?.tick_time) {
        const t = Number(q.tick_time);
        if (Number.isFinite(t)) updatedMs = t;
      }
      const ageMs = updatedMs > 0 ? now - updatedMs : Infinity;

      const status = ageMs <= 10_000 ? 'live' : 'stale';
      const delayStatus = ageMs <= 10_000 ? 'normal' : ageMs <= 60_000 ? 'delayed' : 'broken';
      const dayChangePct =
        price > 0 && basePrice > 0
          ? Number((((price - basePrice) / basePrice) * 100).toFixed(2))
          : 0;

      return {
        symbol: p.code,
        name: p.nameCn,
        type: p.type,
        tradeStatus: isTradingOpen(p.type) ? 'trading' : 'closed',
        bid: Number(q?.sale_price ?? 0),
        ask: Number(q?.buy_price ?? 0),
        price: Number(price.toFixed(8)),
        dayChangePct,
        source: setting?.quoteSource || '模拟行情源',
        updatedTime: updatedMs > 0 ? formatDateTime(new Date(updatedMs)) : '',
        prevUpdatedTime: updatedMs > 1000 ? formatDateTime(new Date(updatedMs - 1000)) : '',
        intervalMs: updatedMs > 0 ? Math.max(0, now - updatedMs) : 0,
        status,
        latencyMs: status === 'live' ? 50 + Math.floor(Math.random() * 150) : 0,
        delayStatus,
        basePrice,
      };
    });

    return { code: 0, msg: '请求成功', data: quotes };
  }

  /**
   * 行情推送策略配置列表（每品种一行，服务端分页 + 筛选）
   * GET /admin/market/push-configs?page=1&pageSize=20&keyword=BTC&type=Crypto&status=strategy_on
   * status ∈ enabled | disabled | strategy_on；keyword 模糊匹配品种代码/中文名/英文名。
   * 未保存过配置的品种返回按类型预填的默认参数（不落库），保存后才创建行。
   * 返回 list/total/page/pageSize 与全量统计 stats（统计卡口径不受筛选与分页影响）。
   */
  @Get('push-configs')
  async getPushConfigs(@Query() query: Record<string, unknown>) {
    const page = Math.max(1, Number(query['page']) || 1);
    const pageSizeRaw = Number(query['pageSize']) || 20;
    const pageSize = Math.min(100, Math.max(1, pageSizeRaw));
    const keyword = typeof query['keyword'] === 'string' ? query['keyword'].trim().toLowerCase() : '';
    const type = typeof query['type'] === 'string' ? query['type'] : '';
    const status = typeof query['status'] === 'string' ? query['status'] : '';

    const [products, configs] = await Promise.all([
      this.productRepository.find({ where: { isActive: true }, order: { sortOrder: 'ASC' } }),
      this.marketPushConfigRepository.find(),
    ]);
    const configByCode = new Map(configs.map((row) => [row.code, row]));
    const rows = products.map((product) => {
      const saved = configByCode.get(product.code) ?? null;
      const merged = saved ?? buildDefaultPushConfig(product.type);
      return this.mapPushConfigRow(product, merged, Boolean(saved));
    });

    // 全量统计（统计卡口径，不受筛选/分页影响）
    const stats = {
      total: rows.length,
      enabledCount: rows.filter((row) => row.isEnabled).length,
      strategyEnabledCount: rows.filter(
        (row) => row.isEnabled && (row.s1Enabled || row.s2Enabled || row.s3Enabled || row.s4Enabled),
      ).length,
      s4EnabledCount: rows.filter((row) => row.s4Enabled).length,
    };

    // 筛选
    const filtered = rows.filter((row) => {
      if (keyword && !`${row.symbol} ${row.name}`.toLowerCase().includes(keyword)) return false;
      if (type && row.type !== type) return false;
      if (status === 'enabled' && !row.isEnabled) return false;
      if (status === 'disabled' && row.isEnabled) return false;
      if (status === 'strategy_on' && !(row.isEnabled && (row.s1Enabled || row.s2Enabled || row.s3Enabled || row.s4Enabled))) return false;
      return true;
    });

    const start = (page - 1) * pageSize;
    return {
      code: 0,
      msg: '请求成功',
      data: { list: filtered.slice(start, start + pageSize), total: filtered.length, page, pageSize, stats },
    };
  }

  /**
   * 保存行情推送策略配置（存在则更新，不存在则按类型默认矩阵创建）
   * PUT /admin/market/push-configs/:code
   * 保存成功后写入 Redis 失效标记，推送引擎下一轮（1 秒内）立即重载配置。
   */
  @Put('push-configs/:code')
  async savePushConfig(
    @Param('code') code: string,
    @Body() body: Record<string, unknown>,
  ) {
    const symbol = (code || '').trim();
    const product = await this.productRepository.findOne({ where: { code: symbol } });
    if (!product) throw new NotFoundException(`未找到该品种（${symbol}）`);

    const num = (key: string, min: number, max: number, label: string, fallback: number): number => {
      const raw = body[key];
      const value = raw == null || raw === '' ? fallback : Number(raw);
      if (!Number.isFinite(value) || value < min || value > max) {
        throw new BadRequestException(`${label}须为 ${min} ~ ${max} 之间的数值`);
      }
      return value;
    };
    const bool = (key: string, fallback: number): number => {
      const raw = body[key];
      if (raw == null) return fallback;
      return raw === true || raw === 'true' || raw === 1 || raw === '1' ? 1 : 0;
    };

    // 默认矩阵兜底：body 未传的字段沿用原值/默认值
    const base = (await this.marketPushConfigRepository.findOne({ where: { code: symbol } })) ??
      (buildDefaultPushConfig(product.type) as MarketPushConfigEntity);

    const entity = base;
    entity.code = symbol;
    entity.isEnabled = bool('isEnabled', entity.isEnabled);
    entity.s1Enabled = bool('s1Enabled', entity.s1Enabled);
    entity.s1Threshold = num('s1Threshold', 0.0001, 100, 'S1 阈值', Number(entity.s1Threshold));
    entity.s1TimeWindow = num('s1TimeWindow', 1, 59, 'S1 观察窗口', Number(entity.s1TimeWindow));
    entity.s1CooldownMin = num('s1CooldownMin', 0, 1440, 'S1 冷却', Number(entity.s1CooldownMin));
    entity.s2Enabled = bool('s2Enabled', entity.s2Enabled);
    entity.s2Count = num('s2Count', 2, 30, 'S2 连击根数', Number(entity.s2Count));
    entity.s2Threshold = num('s2Threshold', 0.0001, 100, 'S2 累计涨跌幅', Number(entity.s2Threshold));
    entity.s2CooldownMin = num('s2CooldownMin', 0, 1440, 'S2 冷却', Number(entity.s2CooldownMin));
    entity.s3Enabled = bool('s3Enabled', entity.s3Enabled);
    entity.s3Days = num('s3Days', 1, 60, 'S3 日线根数', Number(entity.s3Days));
    entity.s3TimeWindow = num('s3TimeWindow', 1, 600, 'S3 回落窗口', Number(entity.s3TimeWindow));
    entity.s3Penetration = num('s3Penetration', 0, 10, 'S3 穿透幅度', Number(entity.s3Penetration));
    entity.s3CooldownMin = num('s3CooldownMin', 0, 1440, 'S3 冷却', Number(entity.s3CooldownMin));
    entity.s4Enabled = bool('s4Enabled', entity.s4Enabled);
    entity.s4WindowMin = num('s4WindowMin', 1, 120, 'S4 均值窗口', Number(entity.s4WindowMin));
    entity.s4Multiplier = num('s4Multiplier', 1, 100, 'S4 异常倍数', Number(entity.s4Multiplier));
    entity.s4CooldownMin = num('s4CooldownMin', 0, 1440, 'S4 冷却', Number(entity.s4CooldownMin));

    await this.marketPushConfigRepository.save(entity);
    // 通知引擎立即刷新配置缓存（65 秒 TTL 兜底自清理）
    await this.redisService.set('mp:invalidate', String(Date.now()), 65).catch(() => {});

    return { code: 0, msg: '保存成功', data: this.mapPushConfigRow(product, entity, true) };
  }

  /**
   * 测试推送（供运营验收文案与跳转）
   * POST /admin/market/push-configs/:code/test  body: { strategy, direction?, userIds? }
   * strategy ∈ momentum | streak | false_break | spread；direction ∈ up | down（spread 无方向）
   * userIds（必填）：指定客户 ID 列表（数组或逗号/空格分隔字符串，至多 100 个）。以 triggerType='test' 发送，标题带「[测试]」前缀（testTag 变量）。
   */
  @Post('push-configs/:code/test')
  async testPushConfig(
    @Param('code') code: string,
    @Body() body: Record<string, unknown>,
  ) {
    const symbol = (code || '').trim();
    const product = await this.productRepository.findOne({ where: { code: symbol } });
    if (!product) throw new NotFoundException(`未找到该品种（${symbol}）`);

    const strategy = String(body['strategy'] ?? '');
    const direction = String(body['direction'] ?? 'up') === 'down' ? 'down' : 'up';
    const templateByStrategy: Record<string, [string, string]> = {
      momentum: ['MP_MOMENTUM_CALL', 'MP_MOMENTUM_PUT'],
      streak: ['MP_STREAK_BULL', 'MP_STREAK_BEAR'],
      false_break: ['MP_FALSE_BREAK_UP', 'MP_FALSE_BREAK_DOWN'],
      spread: ['MP_SPREAD', 'MP_SPREAD'],
    };
    const pair = templateByStrategy[strategy];
    if (!pair) {
      throw new BadRequestException('strategy 须为 momentum / streak / false_break / spread');
    }
    const templateCode = direction === 'down' ? pair[1] : pair[0];

    const config = await this.marketPushConfigRepository.findOne({ where: { code: symbol } });
    // 展示价：优先 Redis 实时价，其次品种基准价
    const quote = await this.redisService.getStockQuote(symbol).catch(() => null);
    const price = Number(quote?.realtime_price) || Number(quote?.buy_price) ||
      Number(quote?.sale_price) || Number(product.basePrice ?? 0) || 0;
    const decimals = Math.max(0, Math.min(8, Number(product.decimalPlaces ?? 2)));
    const productVars = {
      product: product.nameEn || product.nameCn || symbol,
      pct: '0.25',
      price: price.toFixed(decimals),
      n: String(Math.max(2, Number(config?.s2Count ?? 3))),
      testTag: '[测试] ',
    };
    const varsI18n: Record<string, Record<string, string>> = {
      'zh-CN': { product: product.nameCn || productVars.product },
      'zh-TW': { product: product.nameCn || productVars.product },
    };

    // 必须指定客户 ID：支持数组或逗号/空格分隔字符串（至多 100 个）
    let requestedIds: number[] = [];
    const rawIds = body['userIds'];
    if (Array.isArray(rawIds)) {
      requestedIds = rawIds.map((v) => Number(v));
    } else if (typeof rawIds === 'string' && rawIds.trim()) {
      requestedIds = rawIds.split(/[,，\s]+/).map((v) => Number(v));
    }
    requestedIds = requestedIds.filter((v) => Number.isInteger(v) && v > 0).slice(0, 100);
    if (!requestedIds.length) {
      throw new BadRequestException('请指定要发送测试推送的客户 ID（多个用逗号或空格分隔，至多 100 个）');
    }

    const found = await this.userRepository.find({ where: { id: In(requestedIds) } });
    const valid = found.filter((u) => Number(u.status) === 1);
    const skippedCount = requestedIds.length - valid.length;
    const userIds = valid.map((u) => u.id);
    if (!userIds.length) {
      return { code: 0, msg: '指定的客户 ID 均无效（不存在或未启用），未发送', data: { sent: 0, templateCode } };
    }
    await this.notificationService.push({
      userIds,
      templateCode,
      vars: productVars,
      varsI18n,
      jumpParams: {
        code: symbol,
        direction: direction === 'down' ? 'put' : 'call',
        period: '1m',
      },
      triggerType: 'test',
    });

    return {
      code: 0,
      msg: `测试推送已发送（${templateCode}，${userIds.length} 个用户${skippedCount > 0 ? `，${skippedCount} 个无效 ID 已跳过` : ''}）`,
      data: { sent: userIds.length, skipped: skippedCount, templateCode },
    };
  }

  /** 行情推送配置行 → 后台展示 DTO（decimal 列转为数值） */
  private mapPushConfigRow(
    product: ProductEntity,
    c: Partial<MarketPushConfigEntity>,
    hasConfig: boolean,
  ) {
    return {
      symbol: product.code,
      name: product.nameCn || product.nameEn || product.code,
      type: product.type,
      hasConfig,
      isEnabled: Boolean(c.isEnabled),
      s1Enabled: Boolean(c.s1Enabled),
      s1Threshold: Number(c.s1Threshold),
      s1TimeWindow: Number(c.s1TimeWindow),
      s1CooldownMin: Number(c.s1CooldownMin),
      s2Enabled: Boolean(c.s2Enabled),
      s2Count: Number(c.s2Count),
      s2Threshold: Number(c.s2Threshold),
      s2CooldownMin: Number(c.s2CooldownMin),
      s3Enabled: Boolean(c.s3Enabled),
      s3Days: Number(c.s3Days),
      s3TimeWindow: Number(c.s3TimeWindow),
      s3Penetration: Number(c.s3Penetration),
      s3CooldownMin: Number(c.s3CooldownMin),
      s4Enabled: Boolean(c.s4Enabled),
      s4WindowMin: Number(c.s4WindowMin),
      s4Multiplier: Number(c.s4Multiplier),
      s4CooldownMin: Number(c.s4CooldownMin),
      updatedAt: (c as MarketPushConfigEntity).updatedAt
        ? formatDateTime((c as MarketPushConfigEntity).updatedAt)
        : '',
    };
  }

  /**
   * 实时行情详情 - 今日实时报价明细
   * GET /admin/market/quotes/:symbol/ticks?date=YYYY-MM-DD
   * 数据来自 stock_ticks 原始报价/成交流水：
   * - bid/ask：成交价按品种价差口径展开（bid=成交价-askSpread，ask=成交价+bidSpread，与行情快照 buy/sale 口径一致）
   * - bidVolume1/askVolume1：截至该笔报价的今日累计买方向/卖方向委托量（APP 看涨/看跌比例同源）
   * - gapMs：与上一笔报价的时间间隔（毫秒，首笔为 0）
   */
  @Get('quotes/:symbol/ticks')
  async getQuoteTicks(
    @Param('symbol') symbol: string,
    @Query('date') date?: string,
  ) {
    const ticks = await this.loadDailyTicks(symbol, date);
    const setting = await this.tradingSettingsRepository.findOne({ where: { code: symbol } });
    const bidSpread = Number(setting?.bidSpread ?? 0);
    const askSpread = Number(setting?.askSpread ?? 0);

    let prevMs = 0;
    let buyCum = 0;
    let sellCum = 0;
    const data = ticks.map((t) => {
      const ms = new Date(t.tick_time).getTime();
      const price = Number(t.price);
      const volume = Number(t.volume) || 0;
      if (t.trade_direction === 1) buyCum += volume;
      else if (t.trade_direction === 2) sellCum += volume;
      const gapMs = prevMs > 0 ? Math.max(0, ms - prevMs) : 0;
      prevMs = ms;
      return {
        time: formatHms(t.tick_time),
        bid: Number((price - askSpread).toFixed(8)),
        ask: Number((price + bidSpread).toFixed(8)),
        bidVolume1: buyCum,
        askVolume1: sellCum,
        gapMs,
      };
    });

    return { code: 0, msg: '请求成功', data };
  }

  /**
   * 实时行情详情 - 今日成交记录
   * GET /admin/market/quotes/:symbol/trades?date=YYYY-MM-DD
   * 逐笔成交流水（APP 最新价即取自该记录的最新一笔）：
   * side 由 trade_direction 决定（1=buy 主动买盘，2=sell 主动卖盘，未知默认 buy）
   */
  @Get('quotes/:symbol/trades')
  async getQuoteTrades(
    @Param('symbol') symbol: string,
    @Query('date') date?: string,
  ) {
    const ticks = await this.loadDailyTicks(symbol, date);
    const data = ticks.map((t) => ({
      id: Number(t.id),
      time: formatHms(t.tick_time),
      price: Number(t.price),
      lots: Number(t.volume) || 0,
      side: t.trade_direction === 2 ? ('sell' as const) : ('buy' as const),
    }));

    return { code: 0, msg: '请求成功', data };
  }

  /**
   * 按日加载品种报价/成交流水（ticks 与 trades 共用）：
   * 默认今日，date 传 YYYY-MM-DD 查历史；倒序取最新 QUOTE_DETAIL_LIMIT 笔后正序返回
   */
  private static readonly QUOTE_DETAIL_LIMIT = 1000;

  private async loadDailyTicks(symbol: string, date?: string): Promise<StockTickEntity[]> {
    const target = (symbol || '').trim();
    if (!target) throw new BadRequestException('品种代码不能为空');
    const todayStr = (() => {
      const d = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    })();
    const dayStr = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? (date as string) : todayStr;
    const start = new Date(`${dayStr}T00:00:00`);
    if (Number.isNaN(start.getTime())) throw new BadRequestException('date 格式须为 YYYY-MM-DD');
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const codes = [...new Set([target, target.replace(/\.US$/, ''), `${target}.US`])];

    // 今日视图快路径：不加 tick_time 范围条件（raw tick 保留窗口内的数据基本全部属于今日），
    // 直接利用 (code, tick_time, id) 索引整体倒扫 + LIMIT 提前终止，取回后在 JS 内剔除跨午夜的旧数据。
    // 带 range 条件时 MySQL 会退化为「全范围扫描 + filesort」（单品种数万行、buffer pool 128MB 下
    // 单次 2.4s+，多页并发即占满连接池导致后台全站超时，2026-11-10 复盘）。
    if (dayStr === todayStr) {
      const fastRows = await this.stockTickRepository
        .createQueryBuilder('t')
        .where('t.code IN (:...codes)', { codes })
        .orderBy('t.code', 'DESC')
        .addOrderBy('t.tick_time', 'DESC')
        .addOrderBy('t.id', 'DESC')
        .take(AdminMarketController.QUOTE_DETAIL_LIMIT)
        .getMany();
      const todayRows = fastRows.filter((row) => new Date(row.tick_time).getTime() >= start.getTime());
      // 取满且无跨午夜数据 → 快路径结果即最终结果；否则（如凌晨保留窗口混入昨日数据）回退范围查询保证口径
      if (fastRows.length < AdminMarketController.QUOTE_DETAIL_LIMIT || todayRows.length === fastRows.length) {
        return todayRows.reverse();
      }
    }

    // 历史日期 / 跨午夜回退：保留原有范围过滤
    const rows = await this.stockTickRepository
      .createQueryBuilder('t')
      .where('t.code IN (:...codes)', { codes })
      .andWhere('t.tick_time >= :start', { start })
      .andWhere('t.tick_time < :end', { end })
      .orderBy('t.tick_time', 'DESC')
      .addOrderBy('t.id', 'DESC')
      .take(AdminMarketController.QUOTE_DETAIL_LIMIT)
      .getMany();
    return rows.reverse();
  }

  /**
   * 订单报价追溯：订单开仓 / 结算时刻的报价快照
   * GET /admin/market/quote-trace/:orderId（支持订单号或数字订单 ID）
   * 快照取自 stock_ticks 中时刻前最近一笔 tick（成交价口径，bid/ask 同值）；
   * 查不到 tick 时报价字段返回 null（前端展示 "-"），不编造数值
   */
  @Get('quote-trace/:orderId')
  async getQuoteTrace(@Param('orderId') orderId: string) {
    const key = (orderId || '').trim();
    if (!key) {
      throw new BadRequestException('请输入订单号');
    }
    const order = await this.tradeOrderRepository.findOne({
      where: /^\d+$/.test(key) ? [{ orderNo: key }, { id: Number(key) }] : { orderNo: key },
    });
    if (!order) {
      throw new NotFoundException(`未找到该订单（${key}）`);
    }

    const openTime = order.openTime ?? order.createdAt ?? null;
    const settleTime = order.closeTime ?? null;
    const [openTick, settleTick] = await Promise.all([
      openTime ? this.findNearestTick(order.stockCode, openTime) : Promise.resolve(null),
      settleTime ? this.findNearestTick(order.stockCode, settleTime) : Promise.resolve(null),
    ]);
    const priceOf = (tick: StockTickEntity | null) => (tick ? Number(tick.price) : null);
    const openPrice = priceOf(openTick);
    const settlePrice = priceOf(settleTick);

    const notes: string[] = [
      openTick
        ? `开仓时刻快照取自最近一笔 tick（${formatDateTime(openTick.tick_time)}，成交价口径）`
        : '未查询到开仓时刻的 tick 报价快照，开仓报价以 "-" 展示',
      settleTick
        ? `结算时刻快照取自最近一笔 tick（${formatDateTime(settleTick.tick_time)}，成交价口径）`
        : order.closeTime
          ? '未查询到结算时刻的 tick 报价快照，结算报价以 "-" 展示'
          : '订单尚未平仓，暂无结算时刻报价',
    ];

    return {
      code: 0,
      msg: '请求成功',
      data: {
        orderNo: order.orderNo ?? String(order.id),
        symbol: order.stockCode,
        direction: order.tradeType === 'bull' ? 'bull' : 'bear',
        openTime: formatDateTime(openTime),
        openBid: openPrice,
        openAsk: openPrice,
        openSource: openTick ? '逐笔成交 Tick' : null,
        settleTime: formatDateTime(settleTime),
        settleBid: settlePrice,
        settleAsk: settlePrice,
        settleSource: settleTick ? '逐笔成交 Tick' : null,
        latencyNote: notes.join('；'),
      },
    };
  }

  /** 指定品种在时刻前最近一笔 tick；时刻早于全部 tick 时回退取时刻后最近一笔 */
  private async findNearestTick(code: string, time: Date): Promise<StockTickEntity | null> {
    if (!code || !time || Number.isNaN(time.getTime())) return null;
    const codes = [...new Set([code, `${code}.US`])];
    const baseQuery = () =>
      this.stockTickRepository.createQueryBuilder('t').where('t.code IN (:...codes)', { codes });
    const before = await baseQuery()
      .andWhere('t.tick_time <= :time', { time })
      .orderBy('t.tick_time', 'DESC')
      .addOrderBy('t.id', 'DESC')
      .getOne();
    if (before) return before;
    return baseQuery()
      .andWhere('t.tick_time > :time', { time })
      .orderBy('t.tick_time', 'ASC')
      .addOrderBy('t.id', 'ASC')
      .getOne();
  }

  /**
   * 休市日历列表（按开始日期倒序，最近/新增的在前）
   * GET /admin/market/holidays
   */
  @Get('holidays')
  async getHolidays() {
    const rows = await this.marketHolidayRepository.find({ order: { dateStart: 'DESC', id: 'DESC' } });
    return { code: 0, msg: '请求成功', data: rows.map((row) => AdminMarketController.mapHolidayDto(row)) };
  }

  /**
   * 新增假期/临时休市
   * POST /admin/market/holidays
   * body: { name, scope, symbols, dateStart, dateEnd(null=恢复前), type(scheduled|emergency), status(active|ended), remark }
   */
  @Post('holidays')
  async createHoliday(@Body() body: Record<string, unknown>) {
    const name = typeof body['name'] === 'string' ? body['name'].trim().slice(0, 128) : '';
    if (!name) {
      throw new BadRequestException('请填写假期名称');
    }
    const scope = body['scope'] === 'symbol' ? 'symbol' : 'all';
    const symbols = this.parseHolidaySymbols(body['symbols'], scope);
    const dateStart = typeof body['dateStart'] === 'string' ? body['dateStart'] : '';
    if (!DATE_REGEX.test(dateStart)) {
      throw new BadRequestException('休市开始日期格式须为 YYYY-MM-DD');
    }
    const dateEnd = this.parseHolidayDateEnd(body['dateEnd']);
    const type = body['type'] === 'emergency' ? 'emergency' : 'scheduled';
    const status = body['status'] === 'ended' ? 'ended' : 'active';
    const remark = typeof body['remark'] === 'string' ? body['remark'].trim().slice(0, 255) : '';

    const entity = this.marketHolidayRepository.create({
      name,
      scope,
      symbols,
      dateStart,
      dateEnd,
      type,
      status,
      remark: remark || null,
    });
    const saved = await this.marketHolidayRepository.save(entity);
    return { code: 0, msg: '新增成功', data: AdminMarketController.mapHolidayDto(saved) };
  }

  /**
   * 更新假期（编辑 / 恢复交易改状态共用，仅更新传入字段）
   * PUT /admin/market/holidays/:id
   * body: { name?, scope?, symbols?, dateStart?, dateEnd?, type?, status?, remark? }
   */
  @Put('holidays/:id')
  async updateHoliday(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    const holidayId = Number(id);
    if (!Number.isInteger(holidayId) || holidayId <= 0) {
      throw new BadRequestException('假期 ID 不合法');
    }
    const entity = await this.marketHolidayRepository.findOne({ where: { id: holidayId } });
    if (!entity) {
      throw new NotFoundException('假期配置不存在');
    }

    if (body['name'] !== undefined) {
      const name = typeof body['name'] === 'string' ? body['name'].trim().slice(0, 128) : '';
      if (!name) throw new BadRequestException('请填写假期名称');
      entity.name = name;
    }
    if (body['scope'] !== undefined) {
      if (body['scope'] !== 'all' && body['scope'] !== 'symbol') {
        throw new BadRequestException('生效范围须为 all 或 symbol');
      }
      entity.scope = body['scope'];
    }
    if (body['symbols'] !== undefined) {
      entity.symbols = this.parseHolidaySymbols(body['symbols'], entity.scope);
    }
    if (body['dateStart'] !== undefined) {
      if (typeof body['dateStart'] !== 'string' || !DATE_REGEX.test(body['dateStart'])) {
        throw new BadRequestException('休市开始日期格式须为 YYYY-MM-DD');
      }
      entity.dateStart = body['dateStart'];
    }
    if (body['dateEnd'] !== undefined) {
      entity.dateEnd = this.parseHolidayDateEnd(body['dateEnd']);
    }
    if (body['type'] !== undefined) {
      if (body['type'] !== 'scheduled' && body['type'] !== 'emergency') {
        throw new BadRequestException('类型须为 scheduled 或 emergency');
      }
      entity.type = body['type'];
    }
    if (body['status'] !== undefined) {
      if (body['status'] !== 'active' && body['status'] !== 'ended') {
        throw new BadRequestException('状态须为 active 或 ended');
      }
      entity.status = body['status'];
    }
    if (body['remark'] !== undefined) {
      const remark = typeof body['remark'] === 'string' ? body['remark'].trim().slice(0, 255) : '';
      entity.remark = remark || null;
    }

    const saved = await this.marketHolidayRepository.save(entity);
    return { code: 0, msg: '保存成功', data: AdminMarketController.mapHolidayDto(saved) };
  }

  /**
   * 删除假期配置
   * DELETE /admin/market/holidays/:id
   */
  @Delete('holidays/:id')
  async deleteHoliday(@Param('id') id: string) {
    const holidayId = Number(id);
    if (!Number.isInteger(holidayId) || holidayId <= 0) {
      throw new BadRequestException('假期 ID 不合法');
    }
    const entity = await this.marketHolidayRepository.findOne({ where: { id: holidayId } });
    if (!entity) {
      throw new NotFoundException('假期配置不存在');
    }
    await this.marketHolidayRepository.remove(entity);
    return { code: 0, msg: '删除成功', data: null };
  }

  /** 解析生效品种列表：scope=all 固定空数组；scope=symbol 时须为非空字符串数组 */
  private parseHolidaySymbols(value: unknown, scope: string): string[] {
    if (scope !== 'symbol') return [];
    if (!Array.isArray(value)) {
      throw new BadRequestException('指定品种范围时 symbols 须为字符串数组');
    }
    const symbols = [...new Set(value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim()))];
    if (symbols.length === 0) {
      throw new BadRequestException('请至少选择一个生效品种');
    }
    return symbols;
  }

  /** 解析结束日期：null/undefined → null（临时休市恢复前）；字符串须为 YYYY-MM-DD */
  private parseHolidayDateEnd(value: unknown): string | null {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'string' && DATE_REGEX.test(value)) return value;
    throw new BadRequestException('休市结束日期格式须为 YYYY-MM-DD 或 null');
  }

  /** 实体 → 前端 DTO（与 admin mock MarketHoliday 字段同构） */
  private static mapHolidayDto(row: MarketHolidayEntity) {
    return {
      id: row.id,
      name: row.name,
      scope: row.scope === 'symbol' ? ('symbol' as const) : ('all' as const),
      symbols: Array.isArray(row.symbols) ? row.symbols : [],
      dateStart: row.dateStart,
      dateEnd: row.dateEnd ?? null,
      type: row.type === 'emergency' ? ('emergency' as const) : ('scheduled' as const),
      status: row.status === 'ended' ? ('ended' as const) : ('active' as const),
      remark: row.remark ?? '',
    };
  }
}
