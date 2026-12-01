import { Injectable, BadRequestException, ConflictException, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { CountryConfigEntity } from '../entities/country-config.entity';
import { CreateCountryConfigDto, UpdateCountryConfigDto } from '../dto/country-config.dto';

/** 全量国家配置（admin mock/registrationCountries.ts 同构）：覆盖东南亚/东亚/南亚/中东/欧洲/美洲/非洲/大洋洲主要市场 */
const COUNTRY_SEED: Array<Partial<CountryConfigEntity>> = [
  // 东南亚
  { countryCode: 'VN', countryNameZh: '越南', countryNameEn: 'Vietnam', currencyCode: 'VND', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'VND'], displayDecimals: 0, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 1, remark: '主力市场，本币 VND 显示 0 位小数' },
  { countryCode: 'TH', countryNameZh: '泰国', countryNameEn: 'Thailand', currencyCode: 'THB', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'THB'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 2 },
  { countryCode: 'ID', countryNameZh: '印度尼西亚', countryNameEn: 'Indonesia', currencyCode: 'IDR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'IDR'], displayDecimals: 0, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 3 },
  { countryCode: 'MY', countryNameZh: '马来西亚', countryNameEn: 'Malaysia', currencyCode: 'MYR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'MYR'], displayDecimals: 2, minDepositUsd: 20, minWithdrawUsd: 100, requireNationalityMatch: 0, displayOrder: 4, remark: '高净值客群，额度上调' },
  { countryCode: 'PH', countryNameZh: '菲律宾', countryNameEn: 'Philippines', currencyCode: 'PHP', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'PHP'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 5 },
  { countryCode: 'SG', countryNameZh: '新加坡', countryNameEn: 'Singapore', currencyCode: 'SGD', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'SGD'], displayDecimals: 2, minDepositUsd: 20, minWithdrawUsd: 100, requireNationalityMatch: 0, displayOrder: 6 },
  { countryCode: 'KH', countryNameZh: '柬埔寨', countryNameEn: 'Cambodia', currencyCode: 'KHR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'KHR'], displayDecimals: 0, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 7 },
  { countryCode: 'MM', countryNameZh: '缅甸', countryNameEn: 'Myanmar', currencyCode: 'MMK', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'MMK'], displayDecimals: 0, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 8 },
  { countryCode: 'LA', countryNameZh: '老挝', countryNameEn: 'Laos', currencyCode: 'LAK', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'LAK'], displayDecimals: 0, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 9 },
  { countryCode: 'BN', countryNameZh: '文莱', countryNameEn: 'Brunei', currencyCode: 'BND', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'BND'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 10 },
  // 东亚
  { countryCode: 'JP', countryNameZh: '日本', countryNameEn: 'Japan', currencyCode: 'JPY', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'JPY'], displayDecimals: 0, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 1, displayOrder: 11, remark: '合规要求：国籍与现居国需一致' },
  { countryCode: 'KR', countryNameZh: '韩国', countryNameEn: 'South Korea', currencyCode: 'KRW', supported: 0, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'KRW'], displayDecimals: 0, minDepositUsd: 0, minWithdrawUsd: 0, requireNationalityMatch: 0, displayOrder: 12, remark: '待牌照落地后开放' },
  { countryCode: 'HK', countryNameZh: '中国香港', countryNameEn: 'Hong Kong', currencyCode: 'HKD', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'HKD'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 13 },
  { countryCode: 'TW', countryNameZh: '中国台湾', countryNameEn: 'Taiwan', currencyCode: 'TWD', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'TWD'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 14 },
  { countryCode: 'MO', countryNameZh: '中国澳门', countryNameEn: 'Macao', currencyCode: 'MOP', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'MOP'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 15 },
  { countryCode: 'CN', countryNameZh: '中国大陆', countryNameEn: 'China Mainland', currencyCode: 'CNY', supported: 0, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'CNY'], displayDecimals: 2, minDepositUsd: 0, minWithdrawUsd: 0, requireNationalityMatch: 1, displayOrder: 16, remark: '合规限制暂不开放开户' },
  // 南亚
  { countryCode: 'IN', countryNameZh: '印度', countryNameEn: 'India', currencyCode: 'INR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'INR'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 1, displayOrder: 17, remark: '合规要求：国籍与现居国需一致' },
  { countryCode: 'PK', countryNameZh: '巴基斯坦', countryNameEn: 'Pakistan', currencyCode: 'PKR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'PKR'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 18 },
  { countryCode: 'BD', countryNameZh: '孟加拉国', countryNameEn: 'Bangladesh', currencyCode: 'BDT', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'BDT'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 19 },
  { countryCode: 'LK', countryNameZh: '斯里兰卡', countryNameEn: 'Sri Lanka', currencyCode: 'LKR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'LKR'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 20 },
  { countryCode: 'NP', countryNameZh: '尼泊尔', countryNameEn: 'Nepal', currencyCode: 'NPR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'NPR'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 21 },
  // 中东
  { countryCode: 'AE', countryNameZh: '阿联酋', countryNameEn: 'United Arab Emirates', currencyCode: 'AED', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'AED'], displayDecimals: 2, minDepositUsd: 20, minWithdrawUsd: 100, requireNationalityMatch: 0, displayOrder: 22 },
  { countryCode: 'SA', countryNameZh: '沙特阿拉伯', countryNameEn: 'Saudi Arabia', currencyCode: 'SAR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'SAR'], displayDecimals: 2, minDepositUsd: 20, minWithdrawUsd: 100, requireNationalityMatch: 0, displayOrder: 23 },
  { countryCode: 'QA', countryNameZh: '卡塔尔', countryNameEn: 'Qatar', currencyCode: 'QAR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'QAR'], displayDecimals: 2, minDepositUsd: 20, minWithdrawUsd: 100, requireNationalityMatch: 0, displayOrder: 24 },
  { countryCode: 'KW', countryNameZh: '科威特', countryNameEn: 'Kuwait', currencyCode: 'KWD', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'KWD'], displayDecimals: 3, minDepositUsd: 20, minWithdrawUsd: 100, requireNationalityMatch: 0, displayOrder: 25 },
  { countryCode: 'OM', countryNameZh: '阿曼', countryNameEn: 'Oman', currencyCode: 'OMR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'OMR'], displayDecimals: 3, minDepositUsd: 20, minWithdrawUsd: 100, requireNationalityMatch: 0, displayOrder: 26 },
  { countryCode: 'BH', countryNameZh: '巴林', countryNameEn: 'Bahrain', currencyCode: 'BHD', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'BHD'], displayDecimals: 3, minDepositUsd: 20, minWithdrawUsd: 100, requireNationalityMatch: 0, displayOrder: 27 },
  { countryCode: 'IL', countryNameZh: '以色列', countryNameEn: 'Israel', currencyCode: 'ILS', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'ILS'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 28 },
  { countryCode: 'TR', countryNameZh: '土耳其', countryNameEn: 'Turkey', currencyCode: 'TRY', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'TRY'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 29 },
  // 欧洲
  { countryCode: 'GB', countryNameZh: '英国', countryNameEn: 'United Kingdom', currencyCode: 'GBP', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'GBP'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 30 },
  { countryCode: 'DE', countryNameZh: '德国', countryNameEn: 'Germany', currencyCode: 'EUR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'EUR'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 31 },
  { countryCode: 'FR', countryNameZh: '法国', countryNameEn: 'France', currencyCode: 'EUR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'EUR'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 32 },
  { countryCode: 'IT', countryNameZh: '意大利', countryNameEn: 'Italy', currencyCode: 'EUR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'EUR'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 33 },
  { countryCode: 'ES', countryNameZh: '西班牙', countryNameEn: 'Spain', currencyCode: 'EUR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'EUR'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 34 },
  { countryCode: 'NL', countryNameZh: '荷兰', countryNameEn: 'Netherlands', currencyCode: 'EUR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'EUR'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 35 },
  { countryCode: 'PL', countryNameZh: '波兰', countryNameEn: 'Poland', currencyCode: 'PLN', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'PLN'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 36 },
  { countryCode: 'CH', countryNameZh: '瑞士', countryNameEn: 'Switzerland', currencyCode: 'CHF', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'CHF'], displayDecimals: 2, minDepositUsd: 20, minWithdrawUsd: 100, requireNationalityMatch: 0, displayOrder: 37 },
  { countryCode: 'SE', countryNameZh: '瑞典', countryNameEn: 'Sweden', currencyCode: 'SEK', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'SEK'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 38 },
  { countryCode: 'NO', countryNameZh: '挪威', countryNameEn: 'Norway', currencyCode: 'NOK', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'NOK'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 39 },
  { countryCode: 'DK', countryNameZh: '丹麦', countryNameEn: 'Denmark', currencyCode: 'DKK', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'DKK'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 40 },
  { countryCode: 'CZ', countryNameZh: '捷克', countryNameEn: 'Czechia', currencyCode: 'CZK', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'CZK'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 41 },
  { countryCode: 'RO', countryNameZh: '罗马尼亚', countryNameEn: 'Romania', currencyCode: 'RON', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'RON'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 42 },
  { countryCode: 'UA', countryNameZh: '乌克兰', countryNameEn: 'Ukraine', currencyCode: 'UAH', supported: 0, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'UAH'], displayDecimals: 2, minDepositUsd: 0, minWithdrawUsd: 0, requireNationalityMatch: 0, displayOrder: 43, remark: '待合规评估后开放' },
  // 美洲
  { countryCode: 'US', countryNameZh: '美国', countryNameEn: 'United States', currencyCode: 'USD', supported: 0, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT'], displayDecimals: 2, minDepositUsd: 0, minWithdrawUsd: 0, requireNationalityMatch: 1, displayOrder: 99, remark: '美国公民/纳税居民禁止开户（合规红线）' },
  { countryCode: 'CA', countryNameZh: '加拿大', countryNameEn: 'Canada', currencyCode: 'CAD', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'CAD'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 44 },
  { countryCode: 'MX', countryNameZh: '墨西哥', countryNameEn: 'Mexico', currencyCode: 'MXN', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'MXN'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 45 },
  { countryCode: 'BR', countryNameZh: '巴西', countryNameEn: 'Brazil', currencyCode: 'BRL', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'BRL'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 46 },
  { countryCode: 'AR', countryNameZh: '阿根廷', countryNameEn: 'Argentina', currencyCode: 'ARS', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'ARS'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 47 },
  { countryCode: 'CL', countryNameZh: '智利', countryNameEn: 'Chile', currencyCode: 'CLP', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'CLP'], displayDecimals: 0, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 48 },
  { countryCode: 'CO', countryNameZh: '哥伦比亚', countryNameEn: 'Colombia', currencyCode: 'COP', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'COP'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 49 },
  { countryCode: 'PE', countryNameZh: '秘鲁', countryNameEn: 'Peru', currencyCode: 'PEN', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'PEN'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 50 },
  // 非洲
  { countryCode: 'ZA', countryNameZh: '南非', countryNameEn: 'South Africa', currencyCode: 'ZAR', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'ZAR'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 51 },
  { countryCode: 'NG', countryNameZh: '尼日利亚', countryNameEn: 'Nigeria', currencyCode: 'NGN', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'NGN'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 52 },
  { countryCode: 'KE', countryNameZh: '肯尼亚', countryNameEn: 'Kenya', currencyCode: 'KES', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'KES'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 53 },
  { countryCode: 'EG', countryNameZh: '埃及', countryNameEn: 'Egypt', currencyCode: 'EGP', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'EGP'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 54 },
  { countryCode: 'GH', countryNameZh: '加纳', countryNameEn: 'Ghana', currencyCode: 'GHS', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'GHS'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 55 },
  { countryCode: 'MA', countryNameZh: '摩洛哥', countryNameEn: 'Morocco', currencyCode: 'MAD', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'MAD'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 56 },
  // 大洋洲
  { countryCode: 'AU', countryNameZh: '澳大利亚', countryNameEn: 'Australia', currencyCode: 'AUD', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'AUD'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 57 },
  { countryCode: 'NZ', countryNameZh: '新西兰', countryNameEn: 'New Zealand', currencyCode: 'NZD', supported: 1, defaultDisplayCurrency: 'USD', switchableCurrencies: ['USD', 'USDT', 'NZD'], displayDecimals: 2, minDepositUsd: 10, minWithdrawUsd: 50, requireNationalityMatch: 0, displayOrder: 58 },
];

/** 电话区号映射（ISO 3166-1 alpha-2 → 国际电话区号，登录页手机号区号选择使用） */
const DIAL_CODE_BY_CC: Record<string, string> = {
  VN: '+84', TH: '+66', ID: '+62', MY: '+60', PH: '+63', SG: '+65',
  KH: '+855', MM: '+95', LA: '+856', BN: '+673', JP: '+81', KR: '+82',
  HK: '+852', TW: '+886', MO: '+853', CN: '+86', IN: '+91', PK: '+92',
  BD: '+880', LK: '+94', NP: '+977', AE: '+971', SA: '+966', QA: '+974',
  KW: '+965', OM: '+968', BH: '+973', IL: '+972', TR: '+90', GB: '+44',
  DE: '+49', FR: '+33', IT: '+39', ES: '+34', NL: '+31', PL: '+48',
  CH: '+41', SE: '+46', NO: '+47', DK: '+45', CZ: '+420', RO: '+40',
  UA: '+380', US: '+1', CA: '+1', BR: '+55', AR: '+54', CL: '+56',
  CO: '+57', PE: '+51', ZA: '+27', NG: '+234', KE: '+254', EG: '+20',
  GH: '+233', MA: '+212', AU: '+61', NZ: '+64',
};

/** IP 定位结果内存缓存（IP → {countryCode, dialCode} | null），24h 过期避免频繁外部调用 */
const IP_DETECT_CACHE = new Map<string, { value: { countryCode: string | null; dialCode: string | null; geoCountryCode: string | null }; expires: number }>();
const IP_DETECT_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class CountryConfigService implements OnModuleInit {
  constructor(
    @InjectRepository(CountryConfigEntity)
    private readonly repo: Repository<CountryConfigEntity>,
  ) {}

  /** 启动时补全缺失的国家配置（幂等：按 countryCode 判断，已存在的不覆盖，人工改动不受影响） */
  async onModuleInit(): Promise<void> {
    try {
      const existing = new Set((await this.repo.find({ select: ['countryCode'] })).map((row) => row.countryCode));
      const missing = COUNTRY_SEED.filter((item) => !existing.has(item.countryCode!))
        .map((item) => ({ ...item, dialCode: DIAL_CODE_BY_CC[item.countryCode!] ?? '' }));
      if (missing.length) {
        await this.repo.save(this.repo.create(missing));
        console.log(`✅ 开户国家配置：已补充 ${missing.length} 个国家（当前共 ${existing.size + missing.length} 国）`);
      } else {
        console.log(`✅ 开户国家配置：共 ${existing.size} 国，无需补充`);
      }
      // 存量行回填电话区号（仅填空值，不覆盖人工改动）
      const noDial = await this.repo.find({ where: [{ dialCode: '' }, { dialCode: IsNull() }] });
      for (const row of noDial) {
        const dial = DIAL_CODE_BY_CC[row.countryCode];
        if (dial) {
          await this.repo.update(row.id, { dialCode: dial });
        }
      }
    } catch (error) {
      console.error('开户国家配置播种失败:', error);
    }
  }

  /**
   * 校验手机号是否属于任一已配置的开户国家（不论 supported，与前端登录页区号选择一致）。
   * 用于拦截 +999 等非常规号段 / 配置外国家的短信注册（存量老用户登录不受影响）。
   * @param phone 登录页输入的本地号码（不含国际区号）
   * @param phoneCode 登录页所选国际区号（如 +886）。本地号不含区号，号段前缀无法可靠推断国家，
   *                  前端显式携带时按区号精确匹配（优先）；未携带时回退前缀推断（旧客户端兼容）
   */
  async assertPhoneDialCodeSupported(phone: string, phoneCode?: string): Promise<void> {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits) {
      throw new BadRequestException('手机号格式不正确');
    }
    const configs = await this.repo.find({ select: ['dialCode'] });
    const dialCodes = [...new Set(configs.map((row) => String(row.dialCode || '').replace(/\D/g, '')).filter(Boolean))]
      .sort((a, b) => b.length - a.length);
    const codeDigits = String(phoneCode || '').replace(/\D/g, '');
    if (codeDigits) {
      if (!dialCodes.includes(codeDigits)) {
        throw new BadRequestException('该手机号所属国家/地区暂不支持开户注册');
      }
      return;
    }
    const matched = dialCodes.some((code) => digits.startsWith(code) && digits.length > code.length);
    if (!matched) {
      throw new BadRequestException('该手机号所属国家/地区暂不支持开户注册');
    }
  }

  /** 从请求中提取客户端公网 IP（反代 X-Forwarded-For 优先） */
  private extractClientIp(req: { headers: Record<string, string | string[] | undefined>; ip?: string; socket?: { remoteAddress?: string } }): string | null {
    const xff = req.headers['x-forwarded-for'];
    const first = Array.isArray(xff) ? xff[0] : xff;
    const ip = (first || req.headers['x-real-ip'] || req.ip || req.socket?.remoteAddress || '').toString().split(',')[0].trim();
    if (!ip) return null;
    // 内网/本机地址无法定位
    if (ip === '::1' || ip === '127.0.0.1' || ip.startsWith('::ffff:127.') || ip.startsWith('10.') || ip.startsWith('192.168.') || /^172\.(1[6-9]|2\d|3[01])\./.test(ip)) {
      return null;
    }
    return ip;
  }

  /**
   * 按请求 IP 自动匹配开户国家/电话区号（登录页默认区号）
   * - 服务端调多源免费定位服务（ipwho.is → ip-api.com → geojs.io → ipapi.co，结果缓存 24h），
   *   内网 IP（本地开发）回退用服务器出口 IP 定位，全部失败返回 null（前端保留默认区号）
   * - 定位到的国家须在「支持开户国家列表」内才返回 countryCode/dialCode，否则为 null；
   *   geoCountryCode 始终返回 IP 定位的原始国家码（不限开户国家，前端按国家自动选语言用）
   */
  async detectByRequest(req: { headers: Record<string, string | string[] | undefined>; ip?: string; socket?: { remoteAddress?: string } }): Promise<{ countryCode: string | null; dialCode: string | null; geoCountryCode: string | null }> {
    // 客户端公网 IP；本机/内网访问（本地开发直连 localhost）时回退用服务器出口公网 IP 定位
    const clientIp = this.extractClientIp(req);
    const lookupIp = clientIp ?? '';
    const cacheKey = clientIp ?? '__self__';
    const cached = IP_DETECT_CACHE.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
      return { ...cached.value };
    }
    // geoCountryCode：IP 定位的原始国家码（不限开户国家，供前端按国家选语言等场景）；
    // countryCode/dialCode：仅在定位国家位于「支持开户国家列表」内时返回
    let geoCountryCode: string | null = null;
    let detected: { countryCode: string | null; dialCode: string | null } = { countryCode: null, dialCode: null };
    try {
      const cc = await this.locateCountryCode(lookupIp);
      geoCountryCode = cc;
      if (cc) {
        const config = await this.repo.findOne({ where: { countryCode: cc, supported: 1 } });
        if (config?.dialCode) {
          detected = { countryCode: cc, dialCode: config.dialCode };
        }
      }
    } catch {
      // 定位服务不可用/超时：返回 null，前端保留默认
    }
    const value = { ...detected, geoCountryCode };
    IP_DETECT_CACHE.set(cacheKey, { value, expires: Date.now() + IP_DETECT_TTL_MS });
    return { ...value };
  }

  /** 依次调用多个免费 IP 定位服务（ipapi.co 免费额度限流严格，需多源兜底），任一成功即返回 ISO 国家码 */
  private async locateCountryCode(ip: string): Promise<string | null> {
    const fetchJson = async (url: string): Promise<Record<string, unknown> | null> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch(url, { signal: controller.signal });
        return (await res.json()) as Record<string, unknown>;
      } finally {
        clearTimeout(timer);
      }
    };
    const upper = (value: unknown): string | null => {
      const text = typeof value === 'string' ? value.trim().toUpperCase() : '';
      return /^[A-Z]{2}$/.test(text) ? text : null;
    };
    const providers: Array<() => Promise<string | null>> = [
      async () => {
        // ipwho.is：不带 IP 时定位请求方（服务器出口）IP
        const data = await fetchJson(`https://ipwho.is/${ip}`) as { success?: boolean; country_code?: string } | null;
        return data?.success ? upper(data.country_code) : null;
      },
      async () => {
        const data = await fetchJson(`http://ip-api.com/json/${ip}?fields=status,countryCode`) as { status?: string; countryCode?: string } | null;
        return data?.status === 'success' ? upper(data.countryCode) : null;
      },
      async () => {
        const data = await fetchJson(ip ? `https://get.geojs.io/v1/ip/country/${ip}.json` : 'https://get.geojs.io/v1/ip/country.json') as { country?: string } | null;
        return upper(data?.country);
      },
      async () => {
        const data = await fetchJson(ip ? `https://ipapi.co/${ip}/json/` : 'https://ipapi.co/json/') as { country_code?: string } | null;
        return upper(data?.country_code);
      },
    ];
    for (const provider of providers) {
      try {
        const cc = await provider();
        if (cc) return cc;
      } catch {
        // 当前定位源失败/超时，尝试下一个
      }
    }
    return null;
  }

  /** 全量列表（admin 配置页） */
  async findAll(): Promise<CountryConfigEntity[]> {
    return await this.repo.find({ order: { displayOrder: 'ASC', id: 'ASC' } });
  }

  /** 单个国家（含未开放国家，APP 开户时用于判断「暂不支持该国家地区开户」） */
  async findByCode(countryCode: string): Promise<CountryConfigEntity | null> {
    return await this.repo.findOne({ where: { countryCode: countryCode.toUpperCase() } });
  }

  /** 支持开户的国家列表（APP 公开接口：开户下拉 + 持仓页币种 + 出入金最低额度） */
  async findSupported(): Promise<CountryConfigEntity[]> {
    return await this.repo.find({ where: { supported: 1 }, order: { displayOrder: 'ASC', id: 'ASC' } });
  }

  async create(dto: CreateCountryConfigDto): Promise<CountryConfigEntity> {
    const exists = await this.repo.findOne({ where: { countryCode: dto.countryCode } });
    if (exists) {
      throw new ConflictException(`国家代码 ${dto.countryCode} 已存在配置`);
    }
    const entity = this.repo.create({
      ...dto,
      countryCode: dto.countryCode.toUpperCase(),
      currencyCode: dto.currencyCode.toUpperCase(),
      supported: dto.supported ?? 1,
      defaultDisplayCurrency: dto.defaultDisplayCurrency ?? 'USD',
      switchableCurrencies: dto.switchableCurrencies ?? ['USD', 'USDT'],
      displayDecimals: dto.displayDecimals ?? 2,
      investmentStep: dto.investmentStep ?? 0,
      minDepositUsd: dto.minDepositUsd ?? 0,
      minWithdrawUsd: dto.minWithdrawUsd ?? 0,
      requireNationalityMatch: dto.requireNationalityMatch ?? 0,
      identityReviewAuto: dto.identityReviewAuto ?? 0,
      addressReviewAuto: dto.addressReviewAuto ?? 0,
      displayOrder: dto.displayOrder ?? 0,
    });
    return await this.repo.save(entity);
  }

  async update(id: number, dto: UpdateCountryConfigDto): Promise<CountryConfigEntity> {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(`配置 #${id} 不存在`);
    }
    if (dto.countryCode) {
      dto.countryCode = dto.countryCode.toUpperCase();
    }
    if (dto.currencyCode) {
      dto.currencyCode = dto.currencyCode.toUpperCase();
    }
    if (dto.defaultDisplayCurrency) {
      dto.defaultDisplayCurrency = dto.defaultDisplayCurrency.toUpperCase();
    }
    if (dto.switchableCurrencies) {
      dto.switchableCurrencies = dto.switchableCurrencies.map((code) => code.toUpperCase());
    }
    Object.assign(entity, dto);
    return await this.repo.save(entity);
  }

  async updateSortOrder(items: { id: number; displayOrder: number }[]): Promise<void> {
    for (const item of items) {
      await this.repo.update(item.id, { displayOrder: item.displayOrder });
    }
  }

  async remove(id: number): Promise<void> {
    const result = await this.repo.delete(id);
    if (!result.affected) {
      throw new NotFoundException(`配置 #${id} 不存在`);
    }
  }
}
