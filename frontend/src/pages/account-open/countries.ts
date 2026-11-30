export interface Country {
  /** ISO 3166-1 alpha-2 */
  code: string;
  /** 简体中文名称 */
  zh: string;
  /** Tiếng Việt 名称 */
  vi: string;
  /** 英文名称（用于字母分组与搜索） */
  en: string;
  /** 国际区号 */
  dial: string;
  /** 国旗 emoji */
  flag: string;
}

export const COUNTRIES: Country[] = [
  { code: 'AL', zh: '阿尔巴尼亚', vi: 'Albania', en: 'Albania', dial: '+355', flag: '🇦🇱' },
  { code: 'DZ', zh: '阿尔及利亚', vi: 'Algérie', en: 'Algeria', dial: '+213', flag: '🇩🇿' },
  { code: 'AR', zh: '阿根廷', vi: 'Argentina', en: 'Argentina', dial: '+54', flag: '🇦🇷' },
  { code: 'AE', zh: '阿拉伯联合酋长国', vi: 'Các Tiểu vương quốc Ả Rập Thống nhất', en: 'United Arab Emirates', dial: '+971', flag: '🇦🇪' },
  { code: 'AW', zh: '阿鲁巴', vi: 'Aruba', en: 'Aruba', dial: '+297', flag: '🇦🇼' },
  { code: 'OM', zh: '阿曼', vi: 'Ô-man', en: 'Oman', dial: '+968', flag: '🇴🇲' },
  { code: 'AZ', zh: '阿塞拜疆', vi: 'Azerbaijan', en: 'Azerbaijan', dial: '+994', flag: '🇦🇿' },
  { code: 'AC', zh: '阿森松岛', vi: 'Đảo Ascension', en: 'Ascension Island', dial: '+247', flag: '🇦🇨' },
  { code: 'IE', zh: '爱尔兰', vi: 'Ai-len', en: 'Ireland', dial: '+353', flag: '🇮🇪' },
  { code: 'EG', zh: '埃及', vi: 'Ai Cập', en: 'Egypt', dial: '+20', flag: '🇪🇬' },
  { code: 'ET', zh: '埃塞俄比亚', vi: 'E-ti-ô-pi-a', en: 'Ethiopia', dial: '+251', flag: '🇪🇹' },
  { code: 'AT', zh: '奥地利', vi: 'Áo', en: 'Austria', dial: '+43', flag: '🇦🇹' },
  { code: 'AU', zh: '澳大利亚', vi: 'Úc', en: 'Australia', dial: '+61', flag: '🇦🇺' },
  { code: 'PK', zh: '巴基斯坦', vi: 'Pakistan', en: 'Pakistan', dial: '+92', flag: '🇵🇰' },
  { code: 'PY', zh: '巴拉圭', vi: 'Paraguay', en: 'Paraguay', dial: '+595', flag: '🇵🇾' },
  { code: 'BH', zh: '巴林', vi: 'Bahrain', en: 'Bahrain', dial: '+973', flag: '🇧🇭' },
  { code: 'BR', zh: '巴西', vi: 'Brazil', en: 'Brazil', dial: '+55', flag: '🇧🇷' },
  { code: 'BD', zh: '孟加拉国', vi: 'Bangladesh', en: 'Bangladesh', dial: '+880', flag: '🇧🇩' },
  { code: 'BG', zh: '保加利亚', vi: 'Bulgaria', en: 'Bulgaria', dial: '+359', flag: '🇧🇬' },
  { code: 'BE', zh: '比利时', vi: 'Bỉ', en: 'Belgium', dial: '+32', flag: '🇧🇪' },
  { code: 'PL', zh: '波兰', vi: 'Ba Lan', en: 'Poland', dial: '+48', flag: '🇵🇱' },
  { code: 'BO', zh: '玻利维亚', vi: 'Bolivia', en: 'Bolivia', dial: '+591', flag: '🇧🇴' },
  { code: 'BW', zh: '博茨瓦纳', vi: 'Botswana', en: 'Botswana', dial: '+267', flag: '🇧🇼' },
  { code: 'DK', zh: '丹麦', vi: 'Đan Mạch', en: 'Denmark', dial: '+45', flag: '🇩🇰' },
  { code: 'DE', zh: '德国', vi: 'Đức', en: 'Germany', dial: '+49', flag: '🇩🇪' },
  { code: 'DO', zh: '多米尼加', vi: 'Cộng hòa Dominica', en: 'Dominican Republic', dial: '+1809', flag: '🇩🇴' },
  { code: 'RU', zh: '俄罗斯', vi: 'Nga', en: 'Russia', dial: '+7', flag: '🇷🇺' },
  { code: 'EC', zh: '厄瓜多尔', vi: 'Ecuador', en: 'Ecuador', dial: '+593', flag: '🇪🇨' },
  { code: 'FR', zh: '法国', vi: 'Pháp', en: 'France', dial: '+33', flag: '🇫🇷' },
  { code: 'PH', zh: '菲律宾', vi: 'Philippines', en: 'Philippines', dial: '+63', flag: '🇵🇭' },
  { code: 'FI', zh: '芬兰', vi: 'Phần Lan', en: 'Finland', dial: '+358', flag: '🇫🇮' },
  { code: 'CR', zh: '哥斯达黎加', vi: 'Costa Rica', en: 'Costa Rica', dial: '+506', flag: '🇨🇷' },
  { code: 'CO', zh: '哥伦比亚', vi: 'Colombia', en: 'Colombia', dial: '+57', flag: '🇨🇴' },
  { code: 'KG', zh: '吉尔吉斯斯坦', vi: 'Kyrgyzstan', en: 'Kyrgyzstan', dial: '+996', flag: '🇰🇬' },
  { code: 'GH', zh: '加纳', vi: 'Ghana', en: 'Ghana', dial: '+233', flag: '🇬🇭' },
  { code: 'CA', zh: '加拿大', vi: 'Canada', en: 'Canada', dial: '+1', flag: '🇨🇦' },
  { code: 'KH', zh: '柬埔寨', vi: 'Campuchia', en: 'Cambodia', dial: '+855', flag: '🇰🇭' },
  { code: 'CZ', zh: '捷克', vi: 'Séc', en: 'Czechia', dial: '+420', flag: '🇨🇿' },
  { code: 'ZW', zh: '津巴布韦', vi: 'Zimbabwe', en: 'Zimbabwe', dial: '+263', flag: '🇿🇼' },
  { code: 'ZM', zh: '赞比亚', vi: 'Zambia', en: 'Zambia', dial: '+260', flag: '🇿🇲' },
  { code: 'CM', zh: '喀麦隆', vi: 'Cameroon', en: 'Cameroon', dial: '+237', flag: '🇨🇲' },
  { code: 'KE', zh: '肯尼亚', vi: 'Kenya', en: 'Kenya', dial: '+254', flag: '🇰🇪' },
  { code: 'HR', zh: '克罗地亚', vi: 'Croatia', en: 'Croatia', dial: '+385', flag: '🇭🇷' },
  { code: 'KW', zh: '科威特', vi: 'Kuwait', en: 'Kuwait', dial: '+965', flag: '🇰🇼' },
  { code: 'LA', zh: '老挝', vi: 'Lào', en: 'Laos', dial: '+856', flag: '🇱🇦' },
  { code: 'RW', zh: '卢旺达', vi: 'Rwanda', en: 'Rwanda', dial: '+250', flag: '🇷🇼' },
  { code: 'RO', zh: '罗马尼亚', vi: 'Romania', en: 'Romania', dial: '+40', flag: '🇷🇴' },
  { code: 'US', zh: '美国', vi: 'Hoa Kỳ', en: 'United States', dial: '+1', flag: '🇺🇸' },
  { code: 'PE', zh: '秘鲁', vi: 'Peru', en: 'Peru', dial: '+51', flag: '🇵🇪' },
  { code: 'MG', zh: '马达加斯加', vi: 'Madagascar', en: 'Madagascar', dial: '+261', flag: '🇲🇬' },
  { code: 'MV', zh: '马尔代夫', vi: 'Maldives', en: 'Maldives', dial: '+960', flag: '🇲🇻' },
  { code: 'MY', zh: '马来西亚', vi: 'Malaysia', en: 'Malaysia', dial: '+60', flag: '🇲🇾' },
  { code: 'MN', zh: '蒙古', vi: 'Mông Cổ', en: 'Mongolia', dial: '+976', flag: '🇲🇳' },
  { code: 'MM', zh: '缅甸', vi: 'Myanmar', en: 'Myanmar', dial: '+95', flag: '🇲🇲' },
  { code: 'MD', zh: '摩尔多瓦', vi: 'Moldova', en: 'Moldova', dial: '+373', flag: '🇲🇩' },
  { code: 'MA', zh: '摩洛哥', vi: 'Maroc', en: 'Morocco', dial: '+212', flag: '🇲🇦' },
  { code: 'MZ', zh: '莫桑比克', vi: 'Mozambique', en: 'Mozambique', dial: '+258', flag: '🇲🇿' },
  { code: 'MX', zh: '墨西哥', vi: 'Mexico', en: 'Mexico', dial: '+52', flag: '🇲🇽' },
  { code: 'NA', zh: '纳米比亚', vi: 'Namibia', en: 'Namibia', dial: '+264', flag: '🇳🇦' },
  { code: 'ZA', zh: '南非', vi: 'Nam Phi', en: 'South Africa', dial: '+27', flag: '🇿🇦' },
  { code: 'NP', zh: '尼泊尔', vi: 'Nepal', en: 'Nepal', dial: '+977', flag: '🇳🇵' },
  { code: 'NG', zh: '尼日利亚', vi: 'Nigeria', en: 'Nigeria', dial: '+234', flag: '🇳🇬' },
  { code: 'NO', zh: '挪威', vi: 'Na Uy', en: 'Norway', dial: '+47', flag: '🇳🇴' },
  { code: 'PT', zh: '葡萄牙', vi: 'Bồ Đào Nha', en: 'Portugal', dial: '+351', flag: '🇵🇹' },
  { code: 'JP', zh: '日本', vi: 'Nhật Bản', en: 'Japan', dial: '+81', flag: '🇯🇵' },
  { code: 'SE', zh: '瑞典', vi: 'Thụy Điển', en: 'Sweden', dial: '+46', flag: '🇸🇪' },
  { code: 'CH', zh: '瑞士', vi: 'Thụy Sĩ', en: 'Switzerland', dial: '+41', flag: '🇨🇭' },
  { code: 'SV', zh: '萨尔瓦多', vi: 'El Salvador', en: 'El Salvador', dial: '+503', flag: '🇸🇻' },
  { code: 'SA', zh: '沙特阿拉伯', vi: 'Ả Rập Xê Út', en: 'Saudi Arabia', dial: '+966', flag: '🇸🇦' },
  { code: 'LK', zh: '斯里兰卡', vi: 'Sri Lanka', en: 'Sri Lanka', dial: '+94', flag: '🇱🇰' },
  { code: 'SK', zh: '斯洛伐克', vi: 'Slovakia', en: 'Slovakia', dial: '+421', flag: '🇸🇰' },
  { code: 'TJ', zh: '塔吉克斯坦', vi: 'Tajikistan', en: 'Tajikistan', dial: '+992', flag: '🇹🇯' },
  { code: 'TH', zh: '泰国', vi: 'Thái Lan', en: 'Thailand', dial: '+66', flag: '🇹🇭' },
  { code: 'TZ', zh: '坦桑尼亚', vi: 'Tanzania', en: 'Tanzania', dial: '+255', flag: '🇹🇿' },
  { code: 'TR', zh: '土耳其', vi: 'Thổ Nhĩ Kỳ', en: 'Turkey', dial: '+90', flag: '🇹🇷' },
  { code: 'TN', zh: '突尼斯', vi: 'Tunisia', en: 'Tunisia', dial: '+216', flag: '🇹🇳' },
  { code: 'BN', zh: '文莱', vi: 'Brunei', en: 'Brunei', dial: '+673', flag: '🇧🇳' },
  { code: 'UG', zh: '乌干达', vi: 'Uganda', en: 'Uganda', dial: '+256', flag: '🇺🇬' },
  { code: 'UY', zh: '乌拉圭', vi: 'Uruguay', en: 'Uruguay', dial: '+598', flag: '🇺🇾' },
  { code: 'UA', zh: '乌克兰', vi: 'Ukraina', en: 'Ukraine', dial: '+380', flag: '🇺🇦' },
  { code: 'UZ', zh: '乌兹别克斯坦', vi: 'Uzbekistan', en: 'Uzbekistan', dial: '+998', flag: '🇺🇿' },
  { code: 'ES', zh: '西班牙', vi: 'Tây Ban Nha', en: 'Spain', dial: '+34', flag: '🇪🇸' },
  { code: 'GR', zh: '希腊', vi: 'Hy Lạp', en: 'Greece', dial: '+30', flag: '🇬🇷' },
  { code: 'SG', zh: '新加坡', vi: 'Singapore', en: 'Singapore', dial: '+65', flag: '🇸🇬' },
  { code: 'NZ', zh: '新西兰', vi: 'New Zealand', en: 'New Zealand', dial: '+64', flag: '🇳🇿' },
  { code: 'HU', zh: '匈牙利', vi: 'Hungary', en: 'Hungary', dial: '+36', flag: '🇭🇺' },
  { code: 'SY', zh: '叙利亚', vi: 'Syria', en: 'Syria', dial: '+963', flag: '🇸🇾' },
  { code: 'IT', zh: '意大利', vi: 'Ý', en: 'Italy', dial: '+39', flag: '🇮🇹' },
  { code: 'IL', zh: '以色列', vi: 'Israel', en: 'Israel', dial: '+972', flag: '🇮🇱' },
  { code: 'IQ', zh: '伊拉克', vi: 'Iraq', en: 'Iraq', dial: '+964', flag: '🇮🇶' },
  { code: 'IR', zh: '伊朗', vi: 'Iran', en: 'Iran', dial: '+98', flag: '🇮🇷' },
  { code: 'IN', zh: '印度', vi: 'Ấn Độ', en: 'India', dial: '+91', flag: '🇮🇳' },
  { code: 'ID', zh: '印度尼西亚', vi: 'Indonesia', en: 'Indonesia', dial: '+62', flag: '🇮🇩' },
  { code: 'GB', zh: '英国', vi: 'Vương quốc Anh', en: 'United Kingdom', dial: '+44', flag: '🇬🇧' },
  { code: 'JO', zh: '约旦', vi: 'Jordan', en: 'Jordan', dial: '+962', flag: '🇯🇴' },
  { code: 'VN', zh: '越南', vi: 'Việt Nam', en: 'Vietnam', dial: '+84', flag: '🇻🇳' },
  { code: 'CL', zh: '智利', vi: 'Chile', en: 'Chile', dial: '+56', flag: '🇨🇱' },
  { code: 'CN', zh: '中国', vi: 'Trung Quốc', en: 'China', dial: '+86', flag: '🇨🇳' },
  { code: 'HK', zh: '中国香港', vi: 'Hồng Kông', en: 'Hong Kong', dial: '+852', flag: '🇭🇰' },
  { code: 'MO', zh: '中国澳门', vi: 'Ma Cao', en: 'Macao', dial: '+853', flag: '🇲🇴' },
  { code: 'TW', zh: '中国台湾', vi: 'Đài Loan', en: 'Taiwan', dial: '+886', flag: '🇹🇼' },
  { code: 'KR', zh: '韩国', vi: 'Hàn Quốc', en: 'South Korea', dial: '+82', flag: '🇰🇷' },
  { code: 'NL', zh: '荷兰', vi: 'Hà Lan', en: 'Netherlands', dial: '+31', flag: '🇳🇱' },
  { code: 'QA', zh: '卡塔尔', vi: 'Qatar', en: 'Qatar', dial: '+974', flag: '🇶🇦' },
  { code: 'KZ', zh: '哈萨克斯坦', vi: 'Kazakhstan', en: 'Kazakhstan', dial: '+7', flag: '🇰🇿' },
];

/** 按当前语言返回国家名称：中文走 zh，越南语走 vi，其余语言回退英文名 */
export function countryName(country: Country, language: string): string {
  if (language === 'zh-CN' || language === 'zh-TW') return country.zh;
  if (language === 'vi') return country.vi;
  return country.en;
}

/** Intl.DisplayNames 实例按语言缓存（CLDR 国家/地区译名，避免每次渲染重建） */
const regionDisplayNamesCache = new Map<string, Intl.DisplayNames>();

/**
 * 按 APP 当前语言返回国家/地区本地化名称（登录页区号列表等全量国家场景使用）：
 * 优先走浏览器内置 Intl.DisplayNames（CLDR 数据，覆盖全部 18 种支持语言），
 * 运行环境不支持或无对应译名（如 AC 阿森松岛在个别 locale 缺失）时回退静态列表英文名。
 */
export function localizedCountryName(country: Country, language: string): string {
  try {
    let displayNames = regionDisplayNamesCache.get(language);
    if (!displayNames) {
      displayNames = new Intl.DisplayNames([language], { type: 'region', fallback: 'code' });
      regionDisplayNamesCache.set(language, displayNames);
    }
    const name = displayNames.of(country.code);
    if (name && name !== country.code) return name;
  } catch {
    // Intl.DisplayNames 不可用（极端老旧环境）：回退静态名称
  }
  return countryName(country, language);
}

/** A-Z 字母索引（按英文名首字母分组） */
export const COUNTRY_LETTERS = Array.from(
  new Set(COUNTRIES.map((c) => c.en[0].toUpperCase())),
).sort();
