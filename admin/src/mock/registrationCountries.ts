/**
 * 开户国家配置（前端数据配置-开户国家配置）
 * mock 即接口契约：GET/POST/PUT/DELETE /api/admin/frontend-config/countries
 * APP 公开接口：GET /api/config/countries（仅 supported）| GET /api/config/countries/:code（含未开放）
 */

/** 开户国家配置行（与 backend CountryConfigEntity 字段对齐，布尔字段前端用 boolean） */
export interface RegistrationCountry {
  id: number;
  /** ISO 3166-1 alpha-2 国家代码 */
  countryCode: string;
  countryNameZh: string;
  countryNameEn: string;
  /** 国旗 Logo（APP 排行页用户名前展示，未配置时 APP 按 ISO 代码显示 emoji 兜底） */
  flagLogo: string | null;
  /** 该国本币代码，如 VND */
  currencyCode: string;
  /** 国际电话区号（APP 登录/开户手机号区号选择下发），如 +84 */
  dialCode: string;
  /** 是否支持开户（false 时 APP 开户流程显示「暂不支持该国家地区开户」） */
  supported: boolean;
  /** 持仓页默认展示币种（USD/USDT/本币代码） */
  defaultDisplayCurrency: string;
  /** 持仓页可切换币种数组（USD/USDT/本币） */
  switchableCurrencies: string[];
  /** 本币金额显示小数位 */
  displayDecimals: number;
  /** 本币投资金额步长（下单页投资金额 +/- 按钮步长，本币口径，0=自动） */
  investmentStep: number;
  /** 入金最低额度（USD 计价，0=不限） */
  minDepositUsd: number;
  /** 出金最低额度（USD 计价，0=不限） */
  minWithdrawUsd: number;
  /** 国籍与现居国不一致时是否禁止开户（双校验） */
  requireNationalityMatch: boolean;
  /** 身份审核自动通过：true=用户提交 KYC 后系统直接置为已通过，false=人工审核 */
  identityReviewAuto: boolean;
  /** 地址审核自动通过：true=用户提交地址证明后系统直接置为已通过，false=人工审核 */
  addressReviewAuto: boolean;
  /** 专属客服名称（APP 专属客服聊天页展示） */
  serviceAgentName?: string;
  /** 专属客服头像 URL（/uploads/... 或外链） */
  serviceAgentAvatar?: string | null;
  /** 专属客服招呼语（聊天页首条气泡展示） */
  serviceGreeting?: string;
  /** 专属客服问题引导列表（聊天页引导 chips） */
  serviceGuideQuestions?: string[] | null;
  /** 专属客服招呼语-英文（en 用户展示，未配置回退 serviceGreeting/内置英文） */
  serviceGreetingEn?: string;
  /** 招呼语多语言（语言键→文案；zh-CN 走 serviceGreeting、en 走 serviceGreetingEn，其余 16 语种存此） */
  serviceGreetingI18n?: Record<string, string> | null;
  /** 引导问题多语言（语言键→string[]） */
  serviceGuideQuestionsI18n?: Record<string, string[]> | null;
  /** 开户下拉排序（小者靠前） */
  displayOrder: number;
  remark?: string | null;
}

/** 后端返回（supported 等为 number 0/1）转前端 boolean 结构 */
export const normalizeCountry = (row: any): RegistrationCountry => ({
  ...row,
  flagLogo: row.flagLogo ?? null,
  dialCode: row.dialCode ?? '',
  supported: !!row.supported,
  requireNationalityMatch: !!row.requireNationalityMatch,
  identityReviewAuto: !!row.identityReviewAuto,
  addressReviewAuto: !!row.addressReviewAuto,
  investmentStep: Number(row.investmentStep ?? 0),
  minDepositUsd: Number(row.minDepositUsd ?? 0),
  minWithdrawUsd: Number(row.minWithdrawUsd ?? 0),
  switchableCurrencies: Array.isArray(row.switchableCurrencies) ? row.switchableCurrencies : ['USD', 'USDT'],
  serviceAgentName: row.serviceAgentName ?? '',
  serviceAgentAvatar: row.serviceAgentAvatar ?? null,
  serviceGreeting: row.serviceGreeting ?? '',
  serviceGuideQuestions: Array.isArray(row.serviceGuideQuestions) ? row.serviceGuideQuestions : [],
  serviceGreetingEn: row.serviceGreetingEn ?? '',
  serviceGreetingI18n:
    row.serviceGreetingI18n && typeof row.serviceGreetingI18n === 'object' && !Array.isArray(row.serviceGreetingI18n)
      ? (row.serviceGreetingI18n as Record<string, string>)
      : {},
  serviceGuideQuestionsI18n:
    row.serviceGuideQuestionsI18n && typeof row.serviceGuideQuestionsI18n === 'object' && !Array.isArray(row.serviceGuideQuestionsI18n)
      ? (row.serviceGuideQuestionsI18n as Record<string, string[]>)
      : {},
});

/** 提交 payload（boolean → 0/1，与后端 DTO 对齐） */
export const toCountryPayload = (item: RegistrationCountry) => ({
  countryCode: item.countryCode,
  countryNameZh: item.countryNameZh,
  countryNameEn: item.countryNameEn,
  flagLogo: item.flagLogo || undefined,
  currencyCode: item.currencyCode,
  dialCode: item.dialCode,
  supported: item.supported ? 1 : 0,
  defaultDisplayCurrency: item.defaultDisplayCurrency,
  switchableCurrencies: item.switchableCurrencies,
  displayDecimals: item.displayDecimals,
  investmentStep: item.investmentStep,
  minDepositUsd: item.minDepositUsd,
  minWithdrawUsd: item.minWithdrawUsd,
  requireNationalityMatch: item.requireNationalityMatch ? 1 : 0,
  identityReviewAuto: item.identityReviewAuto ? 1 : 0,
  addressReviewAuto: item.addressReviewAuto ? 1 : 0,
  serviceAgentName: item.serviceAgentName ?? undefined,
  serviceAgentAvatar: item.serviceAgentAvatar || undefined,
  serviceGreeting: item.serviceGreeting ?? undefined,
  // i18n 对象始终整体提交（含空对象），保证后台清空某语言后能落库清除
  serviceGreetingEn: item.serviceGreetingEn ?? '',
  serviceGuideQuestions: item.serviceGuideQuestions?.length ? item.serviceGuideQuestions : undefined,
  serviceGreetingI18n: item.serviceGreetingI18n ?? {},
  serviceGuideQuestionsI18n: item.serviceGuideQuestionsI18n ?? {},
  displayOrder: item.displayOrder,
  remark: item.remark ?? undefined,
});

/**
 * 全量国家种子（与 backend country-config.service COUNTRY_SEED 同构）：
 * [代码, 中文名, 英文名, 本币, 本币小数位, 是否支持开户, 排序, 备注?]
 */
type CountrySeed = [string, string, string, string, number, boolean, number, string?];

const COUNTRY_SEED: CountrySeed[] = [
  // 东南亚
  ['VN', '越南', 'Vietnam', 'VND', 0, true, 1, '主力市场，本币 VND 显示 0 位小数'],
  ['TH', '泰国', 'Thailand', 'THB', 2, true, 2],
  ['ID', '印度尼西亚', 'Indonesia', 'IDR', 0, true, 3],
  ['MY', '马来西亚', 'Malaysia', 'MYR', 2, true, 4, '高净值客群，额度上调'],
  ['PH', '菲律宾', 'Philippines', 'PHP', 2, true, 5],
  ['SG', '新加坡', 'Singapore', 'SGD', 2, true, 6],
  ['KH', '柬埔寨', 'Cambodia', 'KHR', 0, true, 7],
  ['MM', '缅甸', 'Myanmar', 'MMK', 0, true, 8],
  ['LA', '老挝', 'Laos', 'LAK', 0, true, 9],
  ['BN', '文莱', 'Brunei', 'BND', 2, true, 10],
  // 东亚
  ['JP', '日本', 'Japan', 'JPY', 0, true, 11, '合规要求：国籍与现居国需一致'],
  ['KR', '韩国', 'South Korea', 'KRW', 0, false, 12, '待牌照落地后开放'],
  ['HK', '中国香港', 'Hong Kong', 'HKD', 2, true, 13],
  ['TW', '中国台湾', 'Taiwan', 'TWD', 2, true, 14],
  ['MO', '中国澳门', 'Macao', 'MOP', 2, true, 15],
  ['CN', '中国大陆', 'China Mainland', 'CNY', 2, false, 16, '合规限制暂不开放开户'],
  // 南亚
  ['IN', '印度', 'India', 'INR', 2, true, 17, '合规要求：国籍与现居国需一致'],
  ['PK', '巴基斯坦', 'Pakistan', 'PKR', 2, true, 18],
  ['BD', '孟加拉国', 'Bangladesh', 'BDT', 2, true, 19],
  ['LK', '斯里兰卡', 'Sri Lanka', 'LKR', 2, true, 20],
  ['NP', '尼泊尔', 'Nepal', 'NPR', 2, true, 21],
  // 中东
  ['AE', '阿联酋', 'United Arab Emirates', 'AED', 2, true, 22],
  ['SA', '沙特阿拉伯', 'Saudi Arabia', 'SAR', 2, true, 23],
  ['QA', '卡塔尔', 'Qatar', 'QAR', 2, true, 24],
  ['KW', '科威特', 'Kuwait', 'KWD', 3, true, 25],
  ['OM', '阿曼', 'Oman', 'OMR', 3, true, 26],
  ['BH', '巴林', 'Bahrain', 'BHD', 3, true, 27],
  ['IL', '以色列', 'Israel', 'ILS', 2, true, 28],
  ['TR', '土耳其', 'Turkey', 'TRY', 2, true, 29],
  // 欧洲
  ['GB', '英国', 'United Kingdom', 'GBP', 2, true, 30],
  ['DE', '德国', 'Germany', 'EUR', 2, true, 31],
  ['FR', '法国', 'France', 'EUR', 2, true, 32],
  ['IT', '意大利', 'Italy', 'EUR', 2, true, 33],
  ['ES', '西班牙', 'Spain', 'EUR', 2, true, 34],
  ['NL', '荷兰', 'Netherlands', 'EUR', 2, true, 35],
  ['PL', '波兰', 'Poland', 'PLN', 2, true, 36],
  ['CH', '瑞士', 'Switzerland', 'CHF', 2, true, 37],
  ['SE', '瑞典', 'Sweden', 'SEK', 2, true, 38],
  ['NO', '挪威', 'Norway', 'NOK', 2, true, 39],
  ['DK', '丹麦', 'Denmark', 'DKK', 2, true, 40],
  ['CZ', '捷克', 'Czechia', 'CZK', 2, true, 41],
  ['RO', '罗马尼亚', 'Romania', 'RON', 2, true, 42],
  ['UA', '乌克兰', 'Ukraine', 'UAH', 2, false, 43, '待合规评估后开放'],
  // 美洲
  ['US', '美国', 'United States', 'USD', 2, false, 99, '美国公民/纳税居民禁止开户（合规红线）'],
  ['CA', '加拿大', 'Canada', 'CAD', 2, true, 44],
  ['MX', '墨西哥', 'Mexico', 'MXN', 2, true, 45],
  ['BR', '巴西', 'Brazil', 'BRL', 2, true, 46],
  ['AR', '阿根廷', 'Argentina', 'ARS', 2, true, 47],
  ['CL', '智利', 'Chile', 'CLP', 0, true, 48],
  ['CO', '哥伦比亚', 'Colombia', 'COP', 2, true, 49],
  ['PE', '秘鲁', 'Peru', 'PEN', 2, true, 50],
  // 非洲
  ['ZA', '南非', 'South Africa', 'ZAR', 2, true, 51],
  ['NG', '尼日利亚', 'Nigeria', 'NGN', 2, true, 52],
  ['KE', '肯尼亚', 'Kenya', 'KES', 2, true, 53],
  ['EG', '埃及', 'Egypt', 'EGP', 2, true, 54],
  ['GH', '加纳', 'Ghana', 'GHS', 2, true, 55],
  ['MA', '摩洛哥', 'Morocco', 'MAD', 2, true, 56],
  // 大洋洲
  ['AU', '澳大利亚', 'Australia', 'AUD', 2, true, 57],
  ['NZ', '新西兰', 'New Zealand', 'NZD', 2, true, 58],
];

/** ISO 代码 → 国际电话区号（演示数据；正式数据以后台配置为准） */
const DIAL_CODES: Record<string, string> = {
  VN: '+84', TH: '+66', ID: '+62', MY: '+60', PH: '+63', SG: '+65', KH: '+855', MM: '+95', LA: '+856', BN: '+673',
  JP: '+81', KR: '+82', HK: '+852', TW: '+886', MO: '+853', CN: '+86',
  IN: '+91', PK: '+92', BD: '+880', LK: '+94', NP: '+977',
  AE: '+971', SA: '+966', QA: '+974', KW: '+965', OM: '+968', BH: '+973', IL: '+972', TR: '+90',
  GB: '+44', DE: '+49', FR: '+33', IT: '+39', ES: '+34', NL: '+31', PL: '+48', CH: '+41', SE: '+46', NO: '+47',
  DK: '+45', CZ: '+420', RO: '+40', UA: '+380',
  US: '+1', CA: '+1', MX: '+52', BR: '+55', AR: '+54', CL: '+56', CO: '+57', PE: '+51',
  ZA: '+27', NG: '+234', KE: '+254', EG: '+20', GH: '+233', MA: '+212',
  AU: '+61', NZ: '+64',
};

/** 演示数据（与后端播种一致）：MY 额度上调，JP/IN/CN/US 开启国籍双校验 */
export const mockRegistrationCountries: RegistrationCountry[] = COUNTRY_SEED.map(
  ([countryCode, countryNameZh, countryNameEn, currencyCode, displayDecimals, supported, displayOrder, remark], index) => ({
    id: index + 1,
    countryCode,
    countryNameZh,
    countryNameEn,
    flagLogo: null,
    currencyCode,
    dialCode: DIAL_CODES[countryCode] ?? '',
    supported,
    defaultDisplayCurrency: 'USD',
    switchableCurrencies: currencyCode === 'USD' ? ['USD', 'USDT'] : ['USD', 'USDT', currencyCode],
    displayDecimals,
    // 演示默认 0（自动）：下单页按默认投资额的 10% 推导步长
    investmentStep: 0,
    minDepositUsd: countryCode === 'MY' ? 20 : 10,
    minWithdrawUsd: countryCode === 'MY' ? 100 : 50,
    requireNationalityMatch: ['JP', 'IN', 'CN', 'US'].includes(countryCode),
    identityReviewAuto: false,
    addressReviewAuto: false,
    displayOrder,
    remark: remark ?? null,
  }),
);
