import { getLocale } from '../i18n/text';

const VND_LOCALE = 'en-US';

interface FormatVndOptions {
  showCode?: boolean;
  signed?: boolean;
}

export function formatVndAmount(value: number | string | null | undefined, options: FormatVndOptions = {}) {
  const { showCode = true, signed = false } = options;
  const numericValue = Number(value);
  const safeValue = Number.isFinite(numericValue) ? numericValue : 0;
  const sign = safeValue < 0 ? '-' : signed && safeValue > 0 ? '+' : '';
  const formatted = Math.abs(Math.trunc(safeValue)).toLocaleString(VND_LOCALE);

  return `${sign}${formatted}${showCode ? ' VND' : ''}`;
}

interface FormatAccountAmountOptions {
  signed?: boolean;
}

/** 出入金/资金流水金额统一展示：出入金下单与后端记账均为 USD（见 deposit/funds、withdraw/amount），
 *  明细页固定按 USD 展示，禁止写死其它币种（VND 硬编码曾导致菲律宾 USD 用户看到「42 VND」）。 */
export function formatAccountAmount(
  value: number | string | null | undefined,
  options: FormatAccountAmountOptions = {}
) {
  const { signed = false } = options;
  const numericValue = typeof value === 'string' ? Number(value.replace(/,/g, '')) : Number(value);
  const safeValue = Number.isFinite(numericValue) ? numericValue : 0;
  const sign = safeValue < 0 ? '-' : signed && safeValue > 0 ? '+' : '';
  const formatted = Math.abs(safeValue).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return `${sign}$${formatted}`;
}

interface FormatMoneyOptions {
  /** 缺省取当前 APP 语言的 BCP47 locale（ru → ru-RU：空格千分位 + 逗号小数） */
  locale?: string;
  /** 货币代码后缀，如 'USD'；不传则只输出数字 */
  currency?: string;
  signed?: boolean;
}

/** 多语言金额格式化：按 locale 输出千分位/小数分隔符（ru-RU 产出 1 000 000,50，分组符为 U+00A0 不换行空格）。
 *  新增金额展示一律用它，禁止再新增写死 locale 的格式化函数。 */
export function formatMoney(value: number | string | null | undefined, options: FormatMoneyOptions = {}) {
  const { locale, currency, signed = false } = options;
  const numericValue = Number(value);
  const safeValue = Number.isFinite(numericValue) ? numericValue : 0;
  const sign = safeValue < 0 ? '-' : signed && safeValue > 0 ? '+' : '';
  let formatted: string;
  try {
    formatted = new Intl.NumberFormat(locale || getLocale(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Math.abs(safeValue));
  } catch {
    formatted = Math.abs(safeValue).toFixed(2);
  }
  return `${sign}${formatted}${currency ? ` ${currency}` : ''}`;
}
