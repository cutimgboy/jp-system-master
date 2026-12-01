import { Controller, Get, Query, Param } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProductService } from '../services/product.service';
import { MockQuoteService } from '../../quote/services/mock-quote.service';
import { RedisService } from '../../redis/redis.service';
import { ProductEntity } from '../entities/product.entity';
import { TradingSettingsEntity } from '../entities/trading-settings.entity';
import { HotTradeConfigEntity } from '../entities/hot-trade-config.entity';
import { StockInfoEntity } from '../entities/stock-info.entity';
import { CryptoInfoEntity } from '../entities/crypto-info.entity';
import { parseDefaultInvestment } from '../../admin/admin-market.controller';
import { parsePayoutTiers } from '../../common/payout-tiers.util';
import { defaultTradingHours, isTradingWeekOpen, parseTradingWeek, tradingWeekToSessionGroups } from '../../common/trading-hours.util';

/** Date → 'YYYY-MM-DD'（避免 ISO 序列化的时区偏移，APP 公司/币种信息按日期字符串展示） */
function formatDateOnly(value?: Date | string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

@Controller('api/products')
export class ProductController {
  constructor(
    private readonly productService: ProductService,
    private readonly mockQuoteService: MockQuoteService,
    private readonly redisService: RedisService,
    @InjectRepository(TradingSettingsEntity)
    private readonly tradingSettingsRepository: Repository<TradingSettingsEntity>,
    @InjectRepository(HotTradeConfigEntity)
    private readonly hotTradeRepository: Repository<HotTradeConfigEntity>,
    @InjectRepository(StockInfoEntity)
    private readonly stockInfoRepository: Repository<StockInfoEntity>,
    @InjectRepository(CryptoInfoEntity)
    private readonly cryptoInfoRepository: Repository<CryptoInfoEntity>,
  ) {}

  /**
   * 获取所有产品
   * GET /api/products
   * Query: type (可选) - 产品类型
   */
  @Get()
  async getProducts(@Query('type') type?: string) {
    const products = await this.productService.findAll(type);
    return {
      code: 0,
      msg: '请求成功',
      data: products,
    };
  }

  /**
   * 获取产品类型列表
   * GET /api/products/types
   */
  @Get('types')
  async getTypes() {
    const types = await this.productService.getTypes();
    return {
      code: 0,
      msg: '请求成功',
      data: types,
    };
  }

  /**
   * 获取产品类型统计
   * GET /api/products/stats
   */
  @Get('stats')
  async getStats() {
    const stats = await this.productService.getCountByType();
    return {
      code: 0,
      msg: '请求成功',
      data: stats,
    };
  }

  /**
   * 批量获取品种当前交易状态（Web/APP 行情「交易中」分类使用）
   * GET /api/products/trading-status
   * 口径与 /api/products/:code/trading-config 的 tradingOpen 一致：按 GMT+8 交易时段判断；
   * 节假日休市由调用方结合 GET /api/market/holidays 共同过滤。
   */
  @Get('trading-status')
  async getTradingStatus() {
    const products = await this.productService.findAllBrief();
    const settings = await this.tradingSettingsRepository.find();
    const settingByCode = new Map(settings.map((item) => [item.code, item]));
    const data = products.map((product) => {
      const setting = settingByCode.get(product.code);
      let storedHoursJson: string | null = null;
      try {
        const parsed = JSON.parse(setting?.extraConfig || '');
        const value = (parsed as Record<string, unknown>)?.tradingHours;
        storedHoursJson = typeof value === 'string' ? value : null;
      } catch {
        storedHoursJson = null;
      }
      const tradingWeek = parseTradingWeek(storedHoursJson) ?? defaultTradingHours(product.type);
      const tradingOpen = Boolean(setting) && isTradingWeekOpen(tradingWeek);
      return { code: product.code, tradingOpen, closeReason: tradingOpen ? null : 'session' };
    });
    return {
      code: 0,
      msg: '请求成功',
      data,
    };
  }

  /**
   * 获取产品实时行情
   * GET /api/products/quotes
   * Query: type (可选) - 产品类型
   * Query: codes (可选) - 产品代码列表，逗号分隔
   *
   * 行情统一取后台「品种行情数据」的实时报价缓存（Redis stock:quote:*），
   * 与后台行情管理页同源；缓存缺失的品种才回退到模拟行情，避免两处价格不一致。
   */
  @Get('quotes')
  async getQuotes(
    @Query('type') type?: string,
    @Query('codes') codes?: string,
    @Query('compact') compact?: string,
  ) {
    const products = await this.productService.findAllBrief(type);
    const codeList = codes
      ? codes.split(',').map((code) => code.trim()).filter(Boolean)
      : null;
    const targets = codeList
      ? products.filter((product) => codeList.includes(product.code) || codeList.includes(product.tradeCode))
      : products;

    const realQuotes = targets.length
      ? await this.redisService.getBatchStockQuotes(targets.map((product) => product.code))
      : [];
    const realByCode = new Map(realQuotes.map((quote) => [quote.code, quote]));

    // 无实时报价的品种回退模拟行情（按 tradeCode 查询）
    const missing = targets.filter((product) => !realByCode.has(product.code));
    const mockQuotes = missing.length
      ? await this.mockQuoteService.getRealtimeQuotes(missing.map((product) => product.tradeCode))
      : [];
    const mockByCode = new Map(mockQuotes.map((quote) => [quote.code, quote]));

    const quotes = targets
      .map((product) => {
        const real = realByCode.get(product.code);
        if (real) return this.buildQuoteFromCache(product, real);
        return mockByCode.get(product.code) ?? null;
      })
      .filter(Boolean);

    const list = quotes as Array<Record<string, any>>;
    // compact=1：行情快照不下发品种简介（单条约 1~2KB），Web 轮询用；APP 不带此参数，行为不变
    const data =
      compact === '1'
        ? list.map(({ descriptionCn, descriptionVn, ...rest }) => rest)
        : list;

    return {
      code: 0,
      msg: '请求成功',
      data,
    };
  }

  /** 用后台实时报价缓存组装行情 DTO（基准价口径与后台行情管理页一致） */
  private buildQuoteFromCache(product: ProductEntity, quote: any) {
    const round2 = (value: number) => Number(value.toFixed(2));
    const price = Number(quote.realtime_price ?? quote.buy_price ?? quote.sale_price ?? 0);
    const basePrice = Number(product.basePrice) > 0 ? Number(product.basePrice) : price;
    const change = price - basePrice;
    const changePercent = basePrice > 0 ? (change / basePrice) * 100 : 0;
    const updatedMs =
      Number(quote.tick_time) ||
      (quote.updated_at ? new Date(quote.updated_at).getTime() : 0) ||
      Date.now();

    return {
      code: product.code,
      tradeCode: product.tradeCode,
      name: product.nameEn,
      nameCn: product.nameCn,
      nameVn: product.nameVn,
      type: product.type,
      descriptionCn: product.descriptionCn,
      descriptionVn: product.descriptionVn,
      price: round2(price),
      bidPrice: round2(Number(quote.sale_price ?? price)),
      askPrice: round2(Number(quote.buy_price ?? price)),
      change: round2(change),
      changePercent: round2(changePercent),
      high: round2(Number(quote.high_price ?? Math.max(price, basePrice))),
      low: round2(Number(quote.low_price ?? Math.min(price, basePrice))),
      open: round2(Number(quote.open_price ?? basePrice)),
      volume: Number(quote.volume ?? 0),
      timestamp: updatedMs,
      source: 'real' as const,
    };
  }

  /**
   * 品种 Logo 映射（轻量）
   * GET /api/products/logos
   * 仅返回 code + logo，供 Web/APP 列表头像使用；替代拉取全量品种（含 faqs/多语言简介，约 7MB）
   */
  @Get('logos')
  async getLogos() {
    const list = await this.productService.findLogos();
    return {
      code: 0,
      msg: '请求成功',
      data: list,
    };
  }

  /**
   * 热门交易榜配置（APP 搜索页使用）
   * GET /api/products/hot-trades
   * 返回后台「热门交易配置」启用的品种代码与排序，价格/涨跌幅由前端从行情接口匹配
   */
  @Get('hot-trades')
  async getHotTrades() {
    const configs = await this.hotTradeRepository.find({
      where: { isEnabled: 1 },
      order: { sortOrder: 'ASC', id: 'ASC' },
    });
    const codes = configs.map((config) => config.code);
    const products = codes.length
      ? await this.productService.findAllBrief()
      : [];
    const productByCode = new Map(products.map((product) => [product.code, product]));

    return {
      code: 0,
      msg: '请求成功',
      data: codes
        .filter((code) => productByCode.has(code))
        .map((code) => {
          const product = productByCode.get(code)!;
          return {
            code,
            nameCn: product.nameCn,
            nameEn: product.nameEn,
            nameVn: product.nameVn ?? '',
            type: product.type,
          };
        }),
    };
  }

  /**
   * 获取单个产品行情
   * GET /api/products/:code/quote
   */
  @Get(':code/quote')
  async getQuote(@Query('code') code: string) {
    const product = await this.productService.findByCode(code);
    if (!product) {
      return {
        code: 404,
        msg: '产品不存在',
        data: null,
      };
    }

    const quote = await this.mockQuoteService.getRealtimeQuote(product.tradeCode);
    return {
      code: 0,
      msg: '请求成功',
      data: quote,
    };
  }

  /**
   * 获取单个产品详情（包含基础信息 + 公司信息/币种信息）
   * GET /api/products/:code
   * 股票类型品种合并 stock_info（公司名称/上市日期/发行价格/ISIN/成立日期/CEO/所属市场/员工数量/国家/网址等），
   * 数字货币类型品种合并 crypto_info（市值排名/流通数量/最大供给量/总量/发行日期/历史最高价/历史最低价等）。
   * 字段名与 APP ProductInfo 结构一致，后台「品种信息管理-公司信息/币种信息」配置后实时生效。
   */
  @Get(':code')
  async getProduct(@Param('code') code: string) {
    // 兼容多种请求写法：库内代码 AAPL / 交易代码 AAPL.US / 带后缀变体
    const target = (code || '').trim();
    const variants = [...new Set([target, target.replace(/\.US$/, ''), `${target}.US`])];
    let product: ProductEntity | null = null;
    for (const variant of variants) {
      product = await this.productService.findByCode(variant);
      if (product) break;
    }
    if (!product) {
      product = await this.productService.findByTradeCode(target);
    }
    if (!product) {
      return {
        code: 404,
        msg: '产品不存在',
        data: null,
      };
    }

    // 兼容带市场后缀的请求代码（如 AAPL.US → 库内存 AAPL）
    const codes = [...new Set([product.code, product.code.replace(/\.US$/, '')])];
    const infoByCode = codes.map((c) => ({ code: c }));
    const stockInfo =
      product.type === '股票'
        ? await this.stockInfoRepository.findOne({ where: infoByCode })
        : null;
    const cryptoInfo =
      product.type === 'Crypto'
        ? await this.cryptoInfoRepository.findOne({ where: infoByCode })
        : null;

    // 公司信息字段（与 stock_info 实体一致，不覆盖 products 主表的代码/名称字段）
    const info: Record<string, unknown> = {};
    if (stockInfo) {
      Object.assign(info, {
        companyName: stockInfo.companyName ?? null,
        listingDate: formatDateOnly(stockInfo.listingDate),
        issuePrice: stockInfo.issuePrice ?? null,
        isinCode: stockInfo.isinCode ?? null,
        foundedYear: stockInfo.foundedYear ?? null,
        ceo: stockInfo.ceo ?? null,
        marketCn: stockInfo.marketCn ?? null,
        marketEn: stockInfo.marketEn ?? null,
        employees: stockInfo.employees ?? null,
        fiscalYearEnd: formatDateOnly(stockInfo.fiscalYearEnd),
        address: stockInfo.address ?? null,
        city: stockInfo.city ?? null,
        provinceCn: stockInfo.provinceCn ?? null,
        provinceEn: stockInfo.provinceEn ?? null,
        countryCn: stockInfo.countryCn ?? null,
        countryEn: stockInfo.countryEn ?? null,
        countryVn: stockInfo.countryVn ?? null,
        zipCode: stockInfo.zipCode ?? null,
        phone: stockInfo.phone ?? null,
        website: stockInfo.website ?? null,
        descriptionCn: stockInfo.descriptionCn ?? null,
        descriptionVn: stockInfo.descriptionVn ?? null,
        descriptionAr: stockInfo.descriptionAr ?? null,
        descriptionTr: stockInfo.descriptionTr ?? null,
      });
    }
    if (cryptoInfo) {
      Object.assign(info, {
        marketCapRank: cryptoInfo.marketCapRank ?? null,
        marketCap: cryptoInfo.marketCap ?? null,
        fullyDilutedMarketCap: cryptoInfo.fullyDilutedMarketCap ?? null,
        circulatingSupply: cryptoInfo.circulatingSupply ?? null,
        maxSupply: cryptoInfo.maxSupply ?? null,
        totalSupply: cryptoInfo.totalSupply ?? null,
        // crypto_info 发行日期列名为 launchDate，APP 字段为 issueDate
        issueDate: formatDateOnly(cryptoInfo.launchDate),
        allTimeHigh: cryptoInfo.allTimeHigh ?? null,
        allTimeLow: cryptoInfo.allTimeLow ?? null,
        descriptionCn: cryptoInfo.descriptionCn ?? null,
        descriptionVn: cryptoInfo.descriptionVn ?? null,
        descriptionAr: cryptoInfo.descriptionAr ?? null,
        descriptionTr: cryptoInfo.descriptionTr ?? null,
      });
    }

    return {
      code: 0,
      msg: '请求成功',
      // info 在后：公司/币种信息（后台可配置）覆盖 products 主表的同名字段（如 website/marketCapRank）；
      // 仅允许非空值覆盖——stock_info/crypto_info 未配置的 null 字段不得抹掉主表数据
      //（修复点：此前 AAPL 等品种的 descriptionCn/descriptionVn 被 stock_info 的 null 覆盖，APP 端简介显示为空）
      data: {
        ...product,
        ...Object.fromEntries(
          Object.entries(info).filter(([, v]) => v !== null && v !== undefined),
        ),
      },
    };
  }

  /**
   * 获取品种交易配置（APP 交易页使用）
   * GET /api/products/:code/trading-config
   */
  @Get(':code/trading-config')
  async getTradingConfig(@Param('code') code: string) {
    const product = await this.productService.findByCode(code);
    if (!product) {
      return { code: 404, msg: '产品不存在', data: null };
    }

    const setting = await this.tradingSettingsRepository.findOne({
      where: { code: product.code },
    });

    let expiryOptions = [15, 30, 60, 180, 300, 600, 900, 1800];
    try {
      const parsed = JSON.parse(setting?.durationOptions || '');
      if (Array.isArray(parsed) && parsed.length > 0) {
        expiryOptions = parsed;
      }
    } catch {
      // 使用默认到期时长
    }

    // 交易时段（GMT+8 北京时间基准）：优先品种信息管理保存的配置，否则按类型取默认时段；
    // tradingOpen 同时段+星期综合判断（修复点：旧实现仅按服务器本地星期粗判，时段配置完全不生效）
    let storedHoursJson: string | null = null;
    try {
      const parsed = JSON.parse(setting?.extraConfig || '');
      const value = (parsed as Record<string, unknown>)?.tradingHours;
      storedHoursJson = typeof value === 'string' ? value : null;
    } catch {
      storedHoursJson = null;
    }
    const tradingWeek = parseTradingWeek(storedHoursJson) ?? defaultTradingHours(product.type);
    const tradingHoursGroups = tradingWeekToSessionGroups(tradingWeek);
    const tradingOpen = isTradingWeekOpen(tradingWeek);
    const payoutRate = Number(setting?.payoutRate ?? 92);

    // 各币种默认投资金额（APP 下单页按账户币种取默认下单金额）
    let extraConfig: Record<string, unknown> = {};
    try {
      extraConfig = JSON.parse(setting?.extraConfig || '') ?? {};
    } catch {
      extraConfig = {};
    }

    // 赔率分档：读后台真实配置（extra_config.payoutTiers），换算为 APP 契约
    // { minAmount, rate(%) }（后台存小数 0.88 = 88%）；未配置时回空数组，APP 端回退基础赔率。
    // 修复点：旧实现返回硬编码假分档（100→基础赔率、1000→基础赔率+4），后台配置完全不生效
    const payoutTiers = parsePayoutTiers(setting?.extraConfig).map((tier) => ({
      minAmount: tier.minAmount,
      rate: tier.ratePercent,
    }));

    // 限价条件单有效期（小时）：默认 24h，后台 extra_config.limitExpireHours 可配（1 ~ 168h）
    const limitExpireHoursRaw = Number(extraConfig['limitExpireHours']);
    const limitExpireHours =
      Number.isFinite(limitExpireHoursRaw) && limitExpireHoursRaw > 0
        ? Math.min(24 * 7, Math.max(1, limitExpireHoursRaw))
        : 24;

    return {
      code: 0,
      msg: '请求成功',
      data: {
        code: product.code,
        symbol: product.code,
        enabled: Boolean(product.isActive) && Boolean(setting),
        payoutRate,
        payoutTiers,
        limitExpireHours,
        expiryOptions,
        defaultDuration: Number(setting?.defaultDuration ?? 30),
        minAmount: Number(setting?.minInvestment ?? 1),
        maxAmount: Number(setting?.maxInvestment ?? 5000),
        riskLimit: Number(setting?.riskLimit ?? 3000),
        decimals: Number(product.decimalPlaces ?? 2),
        quoteSource: setting?.quoteSource || '模拟行情源',
        quoteStale: false,
        tradingOpen,
        closeReason: tradingOpen ? undefined : 'session',
        tradingHours: tradingHoursGroups,
        tradingHoursText: product.tradingHours || setting?.tradingHours || '',
        defaultInvestment: parseDefaultInvestment(extraConfig),
        // 品种行情价格步长（触发价输入框 +/- 步进；0 = 前端按行情小数位自动推导）
        priceStep: Number(extraConfig['priceStep']) > 0 ? Number(extraConfig['priceStep']) : 0,
      },
    };
  }
}
