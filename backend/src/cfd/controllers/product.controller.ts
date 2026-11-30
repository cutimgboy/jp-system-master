import { Controller, Get, Query, Param } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProductService } from '../services/product.service';
import { QuoteService, QuoteSnapshot } from '../../quote/quote.service';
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

function toProductQuote(product: ProductEntity, quote: QuoteSnapshot) {
  const price = Number(quote.realtime_price);
  const open = Number(quote.open ?? price);
  const change = price - open;
  const tickTime = Number(quote.tick_time);
  const timestamp = Number.isFinite(tickTime)
    ? (tickTime < 1e12 ? tickTime * 1000 : tickTime)
    : Date.parse(quote.tick_time);

  return {
    code: product.code,
    tradeCode: product.tradeCode,
    name: product.nameEn,
    nameCn: product.nameCn,
    nameVn: product.nameVn,
    type: product.type,
    descriptionCn: product.descriptionCn,
    descriptionVn: product.descriptionVn,
    price,
    bidPrice: Number(quote.sale_price),
    askPrice: Number(quote.buy_price),
    change,
    changePercent: open ? (change / open) * 100 : 0,
    open,
    high: Number(quote.high ?? price),
    low: Number(quote.low ?? price),
    volume: quote.volume,
    timestamp: Number.isFinite(timestamp) ? timestamp : Date.parse(quote.updated_at),
  };
}

@Controller('api/products')
export class ProductController {
  constructor(
    private readonly productService: ProductService,
    private readonly quoteService: QuoteService,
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
   * 获取产品实时行情
   * GET /api/products/quotes
   * Query: type (可选) - 产品类型
   * Query: codes (可选) - 产品代码列表，逗号分隔
   */
  @Get('quotes')
  async getQuotes(
    @Query('type') type?: string,
    @Query('codes') codes?: string,
  ) {
    const codeList = codes ? codes.split(',').map((code) => code.trim()).filter(Boolean) : undefined;
    const products = await this.productService.findAll(codeList ? undefined : type, codeList);
    const quotes = await this.quoteService.getLatestQuotes(products.map((product) => product.code));

    return {
      code: 0,
      msg: '请求成功',
      data: products.flatMap((product) => {
        const quote = quotes.get(product.code);
        return quote ? [toProductQuote(product, quote)] : [];
      }),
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
      ? await this.productService.findAll()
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
  async getQuote(@Param('code') code: string) {
    const symbol = code.trim();
    const product = symbol
      ? (await this.productService.findByCode(symbol)) ?? (await this.productService.findByTradeCode(symbol))
      : null;
    if (!product) {
      return {
        code: 404,
        msg: '产品不存在',
        data: null,
      };
    }

    const quotes = await this.quoteService.getLatestQuotes([product.code]);
    const quote = quotes.get(product.code);
    return {
      code: 0,
      msg: '请求成功',
      data: quote ? toProductQuote(product, quote) : null,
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

    return {
      code: 0,
      msg: '请求成功',
      data: {
        code: product.code,
        symbol: product.code,
        enabled: Boolean(product.isActive) && Boolean(setting),
        payoutRate,
        payoutTiers,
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
      },
    };
  }
}
