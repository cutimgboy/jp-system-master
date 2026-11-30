import { Body, Controller, Get, Inject, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StockInfoEntity } from './entities/stock-info.entity';
import { CryptoInfoEntity } from './entities/crypto-info.entity';

/** 日期字符串（YYYY-MM-DD）→ Date，非法输入返回 null */
function parseDateOnly(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return null;
  const d = new Date(`${value.trim()}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 未知值 → 整数或 null */
function parseIntOrNull(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** 未知值 → 数字或 null */
function parseNumberOrNull(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** 未知值 → 字符串或 null */
function parseStringOrNull(value: unknown, maxLength = 255): string | null {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.length > maxLength ? s.slice(0, maxLength) : s;
}

/** 代码归一：去掉市场后缀（AAPL.US → AAPL），stock_info/crypto_info 库内以裸代码存储 */
function normalizeCode(code: string): string {
  return (code || '').trim().toUpperCase().replace(/\.US$/, '');
}

/** 日期/数值字段赋值：允许置 null（清空）；绕过实体非可选类型的 TS 限制，运行时字段均可空 */
function setField(entity: object, key: string, value: unknown): void {
  (entity as Record<string, unknown>)[key] = value;
}

/**
 * 后台「品种信息管理-公司信息/币种信息」配置接口：
 * - GET  /admin/market/instruments-info/:code          同时返回该品种的公司信息与币种信息配置
 * - PUT  /admin/market/instruments-info/stock/:code    保存股票类型品种的公司信息（upsert）
 * - PUT  /admin/market/instruments-info/crypto/:code   保存数字货币类型品种的币种信息（upsert）
 * 保存后 APP 交易页公司信息/币种信息模块（GET /api/products/:code 合并返回）实时生效。
 */
@ApiTags('后台-品种公司/币种信息')
@Controller('admin/market/instruments-info')
export class AdminInstrumentInfoController {
  constructor(
    @InjectRepository(StockInfoEntity)
    private readonly stockInfoRepository: Repository<StockInfoEntity>,
    @InjectRepository(CryptoInfoEntity)
    private readonly cryptoInfoRepository: Repository<CryptoInfoEntity>,
  ) {}

  /** 获取品种的公司信息/币种信息配置（两者最多各一条，未配置返回 null） */
  @Get(':code')
  @ApiOperation({ summary: '获取品种的公司信息/币种信息配置' })
  @ApiParam({ name: 'code', description: '品种代码，如 AAPL / AAPL.US / BTC' })
  async getInfo(@Param('code') code: string) {
    const target = normalizeCode(code);
    if (!target) {
      return { code: 400, msg: '品种代码不能为空', data: null };
    }
    const stockInfo = await this.stockInfoRepository.findOne({ where: { code: target } });
    const cryptoInfo = await this.cryptoInfoRepository.findOne({ where: { code: target } });
    return { code: 0, msg: '请求成功', data: { stockInfo, cryptoInfo } };
  }

  /**
   * 保存股票类型品种的公司信息（不存在则创建）
   * body 支持字段：companyName/listingDate/issuePrice/isinCode/foundedYear/ceo/marketCn/marketEn/
   * employees/fiscalYearEnd/address/city/provinceCn/provinceEn/countryCn/countryEn/countryVn/zipCode/phone/website/
   * nameCn/nameEn/descriptionCn/descriptionVn
   */
  @Put('stock/:code')
  @ApiOperation({ summary: '保存股票类型品种的公司信息（upsert）' })
  async saveStockInfo(@Param('code') code: string, @Body() body: Record<string, unknown>) {
    const target = normalizeCode(code);
    if (!target) {
      return { code: 400, msg: '品种代码不能为空', data: null };
    }

    let entity = await this.stockInfoRepository.findOne({ where: { code: target } });
    if (!entity) {
      entity = this.stockInfoRepository.create({
        code: target,
        type: '股票',
        orderNum: parseIntOrNull(body.orderNum) ?? 0,
        nameCn: parseStringOrNull(body.nameCn, 100) ?? '',
        nameEn: parseStringOrNull(body.nameEn, 200) ?? '',
      });
    }

    if ('nameCn' in body) entity.nameCn = parseStringOrNull(body.nameCn, 100) ?? entity.nameCn;
    if ('nameEn' in body) entity.nameEn = parseStringOrNull(body.nameEn, 200) ?? entity.nameEn;
    setField(entity, 'companyName', parseStringOrNull(body.companyName, 200));
    setField(entity, 'listingDate', parseDateOnly(body.listingDate));
    setField(entity, 'issuePrice', parseNumberOrNull(body.issuePrice));
    setField(entity, 'isinCode', parseStringOrNull(body.isinCode, 50));
    setField(entity, 'foundedYear', parseIntOrNull(body.foundedYear));
    setField(entity, 'ceo', parseStringOrNull(body.ceo, 200));
    setField(entity, 'marketCn', parseStringOrNull(body.marketCn, 100));
    setField(entity, 'marketEn', parseStringOrNull(body.marketEn, 100));
    setField(entity, 'employees', parseIntOrNull(body.employees));
    setField(entity, 'fiscalYearEnd', parseDateOnly(body.fiscalYearEnd));
    setField(entity, 'address', parseStringOrNull(body.address, 500));
    setField(entity, 'city', parseStringOrNull(body.city, 200));
    setField(entity, 'provinceCn', parseStringOrNull(body.provinceCn, 100));
    setField(entity, 'provinceEn', parseStringOrNull(body.provinceEn, 100));
    setField(entity, 'countryCn', parseStringOrNull(body.countryCn, 100));
    setField(entity, 'countryEn', parseStringOrNull(body.countryEn, 100));
    setField(entity, 'countryVn', parseStringOrNull(body.countryVn, 100));
    setField(entity, 'zipCode', parseStringOrNull(body.zipCode, 50));
    setField(entity, 'phone', parseStringOrNull(body.phone, 50));
    setField(entity, 'website', parseStringOrNull(body.website, 200));
    setField(entity, 'descriptionCn', parseStringOrNull(body.descriptionCn, 5000));
    setField(entity, 'descriptionVn', parseStringOrNull(body.descriptionVn, 5000));
    setField(entity, 'descriptionAr', parseStringOrNull(body.descriptionAr, 5000));
    setField(entity, 'descriptionTr', parseStringOrNull(body.descriptionTr, 5000));

    const saved = await this.stockInfoRepository.save(entity);
    return { code: 0, msg: '公司信息已保存', data: saved };
  }

  /**
   * 保存数字货币类型品种的币种信息（不存在则创建）
   * body 支持字段：marketCapRank/marketCap/fullyDilutedMarketCap/circulatingSupply/maxSupply/totalSupply/
   * launchDate（亦可传 issueDate，APP 展示名「发行日期」）/allTimeHigh/allTimeLow/nameCn/nameEn/descriptionCn/descriptionVn
   */
  @Put('crypto/:code')
  @ApiOperation({ summary: '保存数字货币类型品种的币种信息（upsert）' })
  async saveCryptoInfo(@Param('code') code: string, @Body() body: Record<string, unknown>) {
    const target = normalizeCode(code);
    if (!target) {
      return { code: 400, msg: '品种代码不能为空', data: null };
    }

    let entity = await this.cryptoInfoRepository.findOne({ where: { code: target } });
    if (!entity) {
      entity = this.cryptoInfoRepository.create({
        code: target,
        type: 'Crypto',
        orderNum: parseIntOrNull(body.orderNum) ?? 0,
        nameCn: parseStringOrNull(body.nameCn, 100) ?? '',
        nameEn: parseStringOrNull(body.nameEn, 200) ?? '',
      });
    }

    if ('nameCn' in body) entity.nameCn = parseStringOrNull(body.nameCn, 100) ?? entity.nameCn;
    if ('nameEn' in body) entity.nameEn = parseStringOrNull(body.nameEn, 200) ?? entity.nameEn;
    setField(entity, 'marketCapRank', parseIntOrNull(body.marketCapRank));
    setField(entity, 'marketCap', parseStringOrNull(body.marketCap, 200));
    setField(entity, 'fullyDilutedMarketCap', parseStringOrNull(body.fullyDilutedMarketCap, 200));
    setField(entity, 'circulatingSupply', parseStringOrNull(body.circulatingSupply, 100));
    setField(entity, 'maxSupply', parseStringOrNull(body.maxSupply, 100));
    setField(entity, 'totalSupply', parseStringOrNull(body.totalSupply, 100));
    setField(entity, 'launchDate', parseDateOnly(body.launchDate ?? body.issueDate));
    setField(entity, 'allTimeHigh', parseNumberOrNull(body.allTimeHigh));
    setField(entity, 'allTimeLow', parseNumberOrNull(body.allTimeLow));
    setField(entity, 'descriptionCn', parseStringOrNull(body.descriptionCn, 5000));
    setField(entity, 'descriptionVn', parseStringOrNull(body.descriptionVn, 5000));
    setField(entity, 'descriptionAr', parseStringOrNull(body.descriptionAr, 5000));
    setField(entity, 'descriptionTr', parseStringOrNull(body.descriptionTr, 5000));

    const saved = await this.cryptoInfoRepository.save(entity);
    return { code: 0, msg: '币种信息已保存', data: saved };
  }
}
