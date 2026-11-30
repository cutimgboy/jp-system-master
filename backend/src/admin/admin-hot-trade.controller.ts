import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { HotTradeConfigEntity } from '../cfd/entities/hot-trade-config.entity';
import { ProductEntity } from '../cfd/entities/product.entity';

interface HotTradeItem {
  code: string;
  sortOrder: number;
  isEnabled: boolean;
}

/**
 * 热门交易榜配置（行情管理-热门交易配置）：
 * - GET /admin/hot-trades：配置列表（含品种信息）
 * - PUT /admin/hot-trades：全量保存（排序/启停/增删）
 */
@Controller('admin/hot-trades')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminHotTradeController {
  constructor(
    @InjectRepository(HotTradeConfigEntity)
    private readonly hotTradeRepository: Repository<HotTradeConfigEntity>,
    @InjectRepository(ProductEntity)
    private readonly productRepository: Repository<ProductEntity>,
  ) {}

  /** 配置列表：GET /admin/hot-trades */
  @Get()
  async list() {
    const [configs, products] = await Promise.all([
      this.hotTradeRepository.find({ order: { sortOrder: 'ASC', id: 'ASC' } }),
      this.productRepository.find(),
    ]);
    const productByCode = new Map(products.map((product) => [product.code, product]));

    const items = configs.map((config) => {
      const product = productByCode.get(config.code);
      return {
        id: config.id,
        code: config.code,
        sortOrder: config.sortOrder,
        isEnabled: Boolean(config.isEnabled),
        updateTime: config.updateTime,
        // 品种信息（品种已删除时标记 missing，便于运营清理失效配置）
        nameCn: product?.nameCn ?? '',
        nameEn: product?.nameEn ?? '',
        type: product?.type ?? '',
        icon: product?.icon ?? '',
        isActive: product ? Boolean(product.isActive) : false,
        missing: !product,
      };
    });

    return {
      code: 0,
      msg: '请求成功',
      data: {
        items,
        // 可选品种（供添加下拉使用）
        products: products
          .filter((product) => !configs.some((config) => config.code === product.code))
          .map((product) => ({
            code: product.code,
            nameCn: product.nameCn,
            nameEn: product.nameEn,
            type: product.type,
            isActive: Boolean(product.isActive),
          })),
      },
    };
  }

  /** 全量保存：PUT /admin/hot-trades body { items: [{code, sortOrder, isEnabled}] } */
  @Put()
  async save(@Body() body: { items?: HotTradeItem[] }) {
    const items = Array.isArray(body.items) ? body.items : [];
    const codeList = items.map((item) => String(item.code ?? '').trim()).filter(Boolean);
    if (new Set(codeList).size !== codeList.length) {
      return { code: 400, msg: '品种代码重复', data: null };
    }
    // 校验品种存在
    const products = codeList.length
      ? await this.productRepository.find({ where: { code: In(codeList) } })
      : [];
    const validCodes = new Set(products.map((product) => product.code));
    const invalid = codeList.filter((code) => !validCodes.has(code));
    if (invalid.length) {
      return { code: 400, msg: `品种不存在：${invalid.join(', ')}`, data: null };
    }

    // 全量替换
    await this.hotTradeRepository.clear();
    for (const item of items) {
      const code = String(item.code).trim();
      await this.hotTradeRepository.save(
        this.hotTradeRepository.create({
          code,
          sortOrder: Number.isFinite(Number(item.sortOrder)) ? Number(item.sortOrder) : 0,
          isEnabled: item.isEnabled === false ? 0 : 1,
        }),
      );
    }

    const configs = await this.hotTradeRepository.find({ order: { sortOrder: 'ASC', id: 'ASC' } });
    return {
      code: 0,
      msg: '请求成功',
      data: { total: configs.length, items: configs },
    };
  }
}
