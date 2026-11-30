import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * 产品实体 - 整合交易设置和基础信息
 * Product Entity
 */
@Entity('products')
export class ProductEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', name: 'order_num', comment: '序号' })
  orderNum: number;

  @Column({ type: 'varchar', length: 50, name: 'type', comment: '品种类型：指数/股票/商品/Crypto/外汇' })
  @Index()
  type: string;

  @Column({ type: 'varchar', length: 50, unique: true, name: 'code', comment: '代码' })
  code: string;

  @Column({ type: 'varchar', length: 50, name: 'trade_code', comment: '交易代码（用于获取行情）' })
  @Index()
  tradeCode: string;

  @Column({ type: 'varchar', length: 200, name: 'name_cn', comment: '简体名称' })
  nameCn: string;

  @Column({ type: 'varchar', length: 200, name: 'name_en', comment: '英文名称' })
  nameEn: string;

  @Column({ type: 'varchar', length: 200, nullable: true, name: 'name_vn', comment: '越南语名称' })
  nameVn: string;

  @Column({ type: 'varchar', length: 10, nullable: true, name: 'currency_type', comment: '货币类型' })
  currencyType: string;

  @Column({ type: 'varchar', length: 10, nullable: true, name: 'margin_currency', comment: '保证金货币' })
  marginCurrency: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, name: 'decimal_places', comment: '小数位' })
  decimalPlaces: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, name: 'bid_spread', comment: '买价价差' })
  bidSpread: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, name: 'ask_spread', comment: '卖价价差' })
  askSpread: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, name: 'spread', comment: '价差' })
  spread: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, name: 'contract_size', comment: '合约量' })
  contractSize: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, name: 'min_price_change', comment: '交易最小变动' })
  minPriceChange: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, name: 'fixed_leverage', comment: '固定杠杆' })
  fixedLeverage: number;

  @Column({ type: 'decimal', precision: 10, scale: 6, nullable: true, name: 'liquidation_range', comment: '涨跌爆仓幅度' })
  liquidationRange: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, name: 'forced_liquidation_ratio', comment: '强制平仓比例' })
  forcedLiquidationRatio: number;

  @Column({ type: 'text', nullable: true, name: 'trading_hours', comment: '交易时间' })
  tradingHours: string;

  @Column({ type: 'boolean', default: true, name: 'is_active', comment: '是否启用' })
  isActive: boolean;

  @Column({ type: 'int', default: 0, name: 'sort_order', comment: '排序顺序' })
  sortOrder: number;

  // 基础信息字段
  @Column({ type: 'text', nullable: true, name: 'description_cn', comment: '简体介绍' })
  descriptionCn: string;

  @Column({ type: 'text', nullable: true, name: 'description_vn', comment: '越南语介绍' })
  descriptionVn: string;

  // 多语言介绍（后台品种详情支持 11 种语言，与 admin-market.controller LANGS 一致）
  @Column({ type: 'text', nullable: true, name: 'description_tw', comment: '繁体介绍' })
  descriptionTw: string;

  @Column({ type: 'text', nullable: true, name: 'description_en', comment: '英语介绍' })
  descriptionEn: string;

  @Column({ type: 'text', nullable: true, name: 'description_th', comment: '泰语介绍' })
  descriptionTh: string;

  @Column({ type: 'text', nullable: true, name: 'description_my', comment: '缅甸语介绍' })
  descriptionMy: string;

  @Column({ type: 'text', nullable: true, name: 'description_ms', comment: '马来语介绍' })
  descriptionMs: string;

  @Column({ type: 'text', nullable: true, name: 'description_id', comment: '印尼语介绍' })
  descriptionId: string;

  @Column({ type: 'text', nullable: true, name: 'description_ph', comment: '菲律宾语介绍' })
  descriptionPh: string;

  @Column({ type: 'text', nullable: true, name: 'description_es', comment: '西班牙语介绍' })
  descriptionEs: string;

  @Column({ type: 'text', nullable: true, name: 'description_pt', comment: '葡萄牙语介绍' })
  descriptionPt: string;

  @Column({ type: 'text', nullable: true, name: 'description_ar', comment: '阿拉伯语介绍' })
  descriptionAr: string;

  @Column({ type: 'text', nullable: true, name: 'description_tr', comment: '土耳其语介绍' })
  descriptionTr: string;

  @Column({ type: 'text', nullable: true, name: 'description_ru', comment: '俄语介绍' })
  descriptionRu: string;

  @Column({ type: 'text', nullable: true, name: 'description_hi', comment: '印地语介绍' })
  descriptionHi: string;

  @Column({ type: 'text', nullable: true, name: 'description_ko', comment: '韩语介绍' })
  descriptionKo: string;

  @Column({ type: 'text', nullable: true, name: 'description_ja', comment: '日语介绍' })
  descriptionJa: string;

  @Column({ type: 'text', nullable: true, name: 'description_bn', comment: '孟加拉语介绍' })
  descriptionBn: string;

  @Column({ type: 'text', nullable: true, name: 'description_ur', comment: '乌尔都语介绍' })
  descriptionUr: string;

  @Column({ type: 'varchar', length: 200, nullable: true, name: 'company_name', comment: '公司名称' })
  companyName: string;

  @Column({ type: 'varchar', length: 200, nullable: true, name: 'market', comment: '所属市场' })
  market: string;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'website', comment: '网址' })
  website: string;

  @Column({ type: 'int', nullable: true, name: 'market_cap_rank', comment: '市值排名' })
  marketCapRank: number;

  @Column({
    type: 'decimal',
    precision: 20,
    scale: 8,
    nullable: true,
    name: 'base_price',
    comment: '基准价（模拟行情初始化用，贴近真实市场价格）',
  })
  basePrice: number;

  @Column({ type: 'varchar', length: 16, nullable: true, name: 'icon', comment: '品种图标（emoji）' })
  icon: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'logo', comment: '品种 Logo 图片地址（/uploads/...）' })
  logo: string | null;

  // 品种详情页 SEO / FAQ 配置（后台"品种信息管理-品种详情页"维护，官网与 APP 共用）
  @Column({
    type: 'json',
    nullable: true,
    name: 'tdk',
    comment: 'TDK 配置：{ [lang]: { title, description, keywords } }',
  })
  tdk: Record<string, { title: string; description: string; keywords: string }> | null;

  @Column({
    type: 'json',
    nullable: true,
    name: 'faqs',
    comment: 'FAQ 配置列表：[{ id, q: { [lang]: text }, a: { [lang]: text } }]',
  })
  faqs: Array<{
    id: number;
    q: Record<string, string>;
    a: Record<string, string>;
  }> | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '更新时间' })
  updatedAt: Date;
}
