/**
 * 各国家/地区手机号（本地号码，不含国际区号）格式规则
 * key 为后台开户国家配置（country-config）的 countryCode
 * 未覆盖的国家使用通用规则（6~15 位纯数字，ITU E.164 上限 15 位）
 */
export const PHONE_RULES_BY_COUNTRY: Record<string, RegExp> = {
  CN: /^1[3-9]\d{9}$/, // 中国大陆：11 位，1 开头
  VN: /^0?\d{9}$/, // 越南：9 位，本地 0 前缀可选
  TH: /^0?\d{9}$/, // 泰国：9 位，本地 0 前缀可选
  ID: /^0?\d{8,12}$/, // 印尼：8~12 位，本地 0 前缀可选
  MY: /^0?\d{9,10}$/, // 马来西亚：9~10 位
  SG: /^[3689]\d{7}$/, // 新加坡：8 位，3/6/8/9 开头（无前导 0）
  PH: /^0?9\d{9}$/, // 菲律宾：本地 0 前缀 11 位 / 10 位
  KH: /^0?\d{8,9}$/, // 柬埔寨：8~9 位
  MM: /^0?\d{8,10}$/, // 缅甸：8~10 位
  LA: /^0?\d{8,10}$/, // 老挝：8~10 位
  BN: /^0?\d{7}$/, // 文莱：7 位
  JP: /^0[789]0\d{8}$/, // 日本：090/080/070 + 8 位
  KR: /^01[016789]\d{7,8}$/, // 韩国：01x 开头
  HK: /^[2-9]\d{7}$/, // 香港：8 位（无前导 0）
  TW: /^0?9\d{8}$/, // 台湾：09xxxxxxxx
  MO: /^0?6\d{7}$/, // 澳门：8 位，6 开头
  IN: /^[6-9]\d{9}$/, // 印度：10 位（无前导 0）
  PK: /^0?3\d{9}$/, // 巴基斯坦：3 开头 10 位
  BD: /^0?1[3-9]\d{8}$/, // 孟加拉：1 开头 10 位
  LK: /^0?7\d{8}$/, // 斯里兰卡：7 开头 10 位
  NP: /^0?9[678]\d{7}$/, // 尼泊尔：96/97/98 开头 10 位
};

/** 通用规则：6~15 位纯数字 */
export const DEFAULT_PHONE_RULE = /^\d{6,15}$/;

/**
 * 按国家/地区校验本地手机号
 * countryCode 取自所选区号对应国家配置；未匹配到规则时回退通用校验
 */
export function isValidLocalPhone(countryCode: string | null | undefined, phone: string): boolean {
  const rule = countryCode
    ? PHONE_RULES_BY_COUNTRY[String(countryCode).trim().toUpperCase()]
    : undefined;
  return (rule ?? DEFAULT_PHONE_RULE).test(phone);
}
