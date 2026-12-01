import { getCurrentLanguage, t } from '../i18n';

/**
 * 币种名称本地化：优先取浏览器 Intl 的货币显示名（内置各语言译名），
 * 非 ISO 代码（如 USDT）或环境不支持时回退到词典，避免直接展示后台中文原名。
 */
export function currencyDisplayName(code: string, fallback: string): string {
  try {
    const name = new Intl.DisplayNames([getCurrentLanguage()], { type: 'currency' }).of(code);
    if (name && name !== code) return name;
  } catch {
    // 老浏览器不支持 DisplayNames 时走词典
  }
  return t(fallback);
}
