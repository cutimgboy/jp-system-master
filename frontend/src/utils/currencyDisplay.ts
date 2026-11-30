// 多币种分层展示规范：
// - 完整格式（输入框/明细页/点击核对）：千位分隔符 + 固定小数位，不使用缩写
// - 紧凑缩写（概览/资产卡片）：百万级以上自动切换本地化缩写，点击可切回完整数值核对
interface CurrencyFormatMeta {
  code: string;
  symbol: string;
  decimals: number;
}

interface CompactUnits {
  million: string;
  billion: string;
  trillion: string;
}

interface CurrencyFormatRule {
  symbolPosition: 'prefix' | 'suffix';
  symbolGap?: boolean; // 多字符符号与数值间留空格（如 RM、Rp）
  locale: string;
  decimals?: number; // 覆盖小数位（大面值货币完整展示固定 0 位小数）
  units?: CompactUnits;
}

// 欧元遵循欧洲大陆习惯：千位点分隔、小数逗号分隔、符号后置，缩写用 Mio/Mrd/Bio
// 大面值货币（VND/IDR/MMK）：完整展示不带小数；缩写采用本地习惯
//   VND 百万用 Tr（Triệu）；IDR 百万用 jt（juta）、十亿用 M（miliar）；
//   MMK 货币符号本身为 K，与千位缩写冲突，概览统一用 M/B 模式
const CURRENCY_FORMAT_RULES: Record<string, CurrencyFormatRule> = {
  EUR: { symbolPosition: 'suffix', locale: 'de-DE', units: { million: 'Mio', billion: 'Mrd', trillion: 'Bio' } },
  VND: { symbolPosition: 'prefix', locale: 'en-US', decimals: 0, units: { million: 'Tr', billion: 'B', trillion: 'T' } },
  IDR: { symbolPosition: 'prefix', symbolGap: true, locale: 'en-US', decimals: 0, units: { million: 'jt', billion: 'M', trillion: 'T' } },
  MMK: { symbolPosition: 'prefix', locale: 'en-US', decimals: 0, units: { million: 'M', billion: 'B', trillion: 'T' } }
};

const DEFAULT_RULE: CurrencyFormatRule = {
  symbolPosition: 'prefix',
  locale: 'en-US',
  units: { million: 'M', billion: 'B', trillion: 'T' }
};

// 紧凑缩写阈值：整数部分达到 7 位数字（百万级）即切换缩写
const COMPACT_THRESHOLD = 1_000_000;

const resolveRule = (code: string): CurrencyFormatRule => CURRENCY_FORMAT_RULES[code] ?? DEFAULT_RULE;

export const getCurrencyDisplayDecimals = (meta: CurrencyFormatMeta): number =>
  resolveRule(meta.code).decimals ?? meta.decimals;

const trimTrailingZeros = (text: string): string =>
  text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;

// 完整格式（输入框/明细页/点击核对），如 ฿1,234,567.00 / 1.234.567,89 € / ₫1,250,000
export function formatCurrencyFull(localAmount: number, meta: CurrencyFormatMeta): string {
  const rule = resolveRule(meta.code);
  const decimals = getCurrencyDisplayDecimals(meta);
  const safe = Number.isFinite(localAmount) ? localAmount : 0;
  const num = safe.toLocaleString(rule.locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
  return rule.symbolPosition === 'suffix'
    ? `${num}\u00A0${meta.symbol}`
    : `${meta.symbol}${rule.symbolGap ? '\u00A0' : ''}${num}`;
}

// 是否达到紧凑缩写阈值（百万级以上）
export function isCompactCandidate(localAmount: number, meta: CurrencyFormatMeta): boolean {
  const safe = Number.isFinite(localAmount) ? localAmount : 0;
  return Math.abs(safe) >= COMPACT_THRESHOLD;
}

// 紧凑缩写（概览/资产卡片），如 ฿3.45M / ₫1.25 Tr / Rp 15 jt / 1,23 Mio €
export function formatCurrencyCompact(localAmount: number, meta: CurrencyFormatMeta): string {
  const rule = resolveRule(meta.code);
  const safe = Number.isFinite(localAmount) ? localAmount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  const units: CompactUnits = rule.units ?? { million: 'M', billion: 'B', trillion: 'T' };
  const steps: Array<{ base: number; unit: string }> = [
    { base: 1_000_000_000_000, unit: units.trillion },
    { base: 1_000_000_000, unit: units.billion },
    { base: 1_000_000, unit: units.million }
  ];
  const step = steps.find(item => abs >= item.base) ?? steps[steps.length - 1];
  // 缩写保留 1-2 位小数，去除多余的零
  const num = trimTrailingZeros((abs / step.base).toFixed(2)).replace('.', rule.locale === 'de-DE' ? ',' : '.');
  return rule.symbolPosition === 'suffix'
    ? `${sign}${num}\u00A0${step.unit}\u00A0${meta.symbol}`
    : `${sign}${meta.symbol}${rule.symbolGap ? '\u00A0' : ''}${num}\u00A0${step.unit}`;
}
