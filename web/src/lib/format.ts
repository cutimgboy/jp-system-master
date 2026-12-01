import { getCurrentLanguage, localeOf, translate } from '../i18n';

/** 千分位数字（默认两位小数） */
export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '--';
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** 带正负号金额 */
export function formatSigned(value: number | null | undefined, digits = 2): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '--';
  const sign = num > 0 ? '+' : num < 0 ? '-' : '';
  return `${sign}${formatNumber(Math.abs(num), digits)}`;
}

/** 涨跌幅：+1.24% / -0.42% */
export function formatPercent(value: number | null | undefined, digits = 2): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '--';
  const sign = num > 0 ? '+' : '';
  return `${sign}${num.toFixed(digits)}%`;
}

/** 品种价格：根据量级自动小数位（指数 2 位、外汇 5 位、加密 2 位） */
export function formatPrice(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || num === 0) return '--';
  if (num >= 1000) return formatNumber(num, 2);
  if (num >= 100) return formatNumber(num, 2);
  if (num >= 1) return num.toFixed(5).replace(/(\.\d{2}\d*?)0+$/, '$1');
  return num.toFixed(6);
}

/** 倒计时 mm:ss / HH:mm:ss */
export function formatCountdown(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** 相对时间：刚刚 / 3 分钟前 / 2 小时前 / MM-DD */
export function formatRelativeTime(input: string | number | null | undefined, lang = getCurrentLanguage()): string {
  if (!input) return '';
  const time = new Date(input).getTime();
  if (!Number.isFinite(time)) return '';
  const diff = Date.now() - time;
  if (diff < 60_000) return translate(lang, '刚刚');
  if (diff < 3_600_000) return translate(lang, '{n} 分钟前', { n: Math.floor(diff / 60_000) });
  if (diff < 86_400_000) return translate(lang, '{n} 小时前', { n: Math.floor(diff / 3_600_000) });
  return new Date(time).toLocaleDateString(localeOf(lang), { month: '2-digit', day: '2-digit' });
}

/** 脱敏手机号：138****1111 */
export function maskPhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return phone;
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

/** 时间短格式：MM-DD HH:mm（按用户本地时区） */
export function formatDateTime(input?: string | number | null): string {
  if (!input) return '--';
  const date = new Date(input);
  if (!Number.isFinite(date.getTime())) return String(input);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 今日（本地时区）0 点时间戳 */
export function startOfLocalDay(date = new Date()): number {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function todayKey(date = new Date()): string {
  const d = new Date(date);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
