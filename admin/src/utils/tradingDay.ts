/**
 * 交易日工具（与后端 backend/src/common/trading-day.ts 同口径镜像）：
 * 按订单所属用户国家时区归「今日」（本地 00:00–24:00，左闭右开 UTC 区间）。
 */

/** 国家 → IANA 时区（兼容 ISO 3166-1 alpha-2 码与中文名） */
export const COUNTRY_TIMEZONES: Record<string, string> = {
  TH: 'Asia/Bangkok',
  泰国: 'Asia/Bangkok',
  VN: 'Asia/Ho_Chi_Minh',
  越南: 'Asia/Ho_Chi_Minh',
  CN: 'Asia/Shanghai',
  中国: 'Asia/Shanghai',
  HK: 'Asia/Hong_Kong',
  香港: 'Asia/Hong_Kong',
  TW: 'Asia/Taipei',
  台湾: 'Asia/Taipei',
  JP: 'Asia/Tokyo',
  日本: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  韩国: 'Asia/Seoul',
  SG: 'Asia/Singapore',
  新加坡: 'Asia/Singapore',
  MY: 'Asia/Kuala_Lumpur',
  马来西亚: 'Asia/Kuala_Lumpur',
  ID: 'Asia/Jakarta',
  印度尼西亚: 'Asia/Jakarta',
  印尼: 'Asia/Jakarta',
  PH: 'Asia/Manila',
  菲律宾: 'Asia/Manila',
  IN: 'Asia/Kolkata',
  印度: 'Asia/Kolkata',
  AE: 'Asia/Dubai',
  阿联酋: 'Asia/Dubai',
  TR: 'Europe/Istanbul',
  土耳其: 'Europe/Istanbul',
  BR: 'America/Sao_Paulo',
  巴西: 'America/Sao_Paulo',
  US: 'America/New_York',
  美国: 'America/New_York',
  CA: 'America/Toronto',
  加拿大: 'America/Toronto',
  GB: 'Europe/London',
  英国: 'Europe/London',
  AU: 'Australia/Sydney',
  澳大利亚: 'Australia/Sydney',
};

/** 解析国家为 IANA 时区，未知国家回退 UTC */
export function resolveTimezone(country?: string | null): string {
  if (!country) return 'UTC';
  const key = country.trim();
  return COUNTRY_TIMEZONES[key] || 'UTC';
}

/** 取某时区下某时刻的时区偏移（毫秒，local - UTC） */
function tzOffsetMs(timezone: string, date: Date): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = dtf.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour') % 24,
    get('minute'),
    get('second'),
  );
  return asUtc - date.getTime();
}

/** 某时区「今日」的 UTC 区间 [start, end)（该时区当日 00:00 / 次日 00:00 对应的 UTC 时间） */
export function getTradingDayUtcRange(
  timezone: string,
  now: Date = new Date(),
): { start: Date; end: Date } {
  const localOffset = tzOffsetMs(timezone, now);
  const localMs = now.getTime() + localOffset;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(localMs));
  const partOf = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const y = partOf('year');
  const m = partOf('month');
  const d = partOf('day');
  if (!y || !m || !d) {
    const fb = new Date(now.getTime());
    return {
      start: new Date(Date.UTC(fb.getUTCFullYear(), fb.getUTCMonth(), fb.getUTCDate())),
      end: new Date(Date.UTC(fb.getUTCFullYear(), fb.getUTCMonth(), fb.getUTCDate() + 1)),
    };
  }

  const naiveStart = Date.UTC(y, m - 1, d);
  const startOffset = tzOffsetMs(timezone, new Date(naiveStart));
  let start = naiveStart - startOffset;
  const startOffset2 = tzOffsetMs(timezone, new Date(start));
  if (startOffset2 !== startOffset) {
    start = naiveStart - startOffset2;
  }

  const naiveNext = naiveStart + 24 * 3600 * 1000;
  const nextOffset = tzOffsetMs(timezone, new Date(naiveNext));
  let end = naiveNext - nextOffset;
  const nextOffset2 = tzOffsetMs(timezone, new Date(end));
  if (nextOffset2 !== nextOffset) {
    end = naiveNext - nextOffset2;
  }

  return { start: new Date(start), end: new Date(end) };
}

/**
 * 判断订单时间是否落在其用户国家时区的「今日」窗口内。
 * timeStr：订单时间（'YYYY-MM-DD HH:mm:ss'，服务器/UTC 存储，按绝对时刻解析）；
 * 注意 formatApiTime 输出为服务器本地时间字符串，与后端存储口径一致，直接按本地解析即可与窗口比较。
 */
export function isInUserTradingDay(
  timeStr: string | null | undefined,
  userCountry: string | null | undefined,
): boolean {
  if (!timeStr) return false;
  const time = new Date(timeStr.replace(' ', 'T'));
  if (Number.isNaN(time.getTime())) return false;
  const { start, end } = getTradingDayUtcRange(resolveTimezone(userCountry));
  return time >= start && time < end;
}
