/**
 * 交易日工具：按用户所选国家对应时区计算「今日」的 UTC 区间。
 *
 * 规则：当日为用户时区的 00:00–24:00（本地自然日），跨过本地 24:00 即归入下一交易日重新计算。
 * 返回区间为 UTC 时间戳（左闭右开），可直接用于 SQL 的 close_time >= start AND close_time < end。
 */

/** 国家 → IANA 时区（兼容 ISO 3166-1 alpha-2 码与中文名，user_account_open.country 两种写法都存在） */
export const COUNTRY_TIMEZONES: Record<string, string> = {
  TH: 'Asia/Bangkok',
  泰国: 'Asia/Bangkok',
  VN: 'Asia/Ho_Chi_Minh',
  越南: 'Asia/Ho_Chi_Minh',
  CN: 'Asia/Shanghai',
  中国: 'Asia/Shanghai',
  // 开户资料存量国家名（前端开户国家列表 zh 名）与「中国」等价的别名，
  // 缺失会导致这些用户交易日回退 UTC，周榜/每日统计的时间窗错位
  中国大陆: 'Asia/Shanghai',
  HK: 'Asia/Hong_Kong',
  香港: 'Asia/Hong_Kong',
  中国香港: 'Asia/Hong_Kong',
  MO: 'Asia/Macau',
  澳门: 'Asia/Macau',
  中国澳门: 'Asia/Macau',
  TW: 'Asia/Taipei',
  台湾: 'Asia/Taipei',
  中国台湾: 'Asia/Taipei',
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

/**
 * 某时区「今日」的 UTC 区间 [start, end)。
 * start/end 为该时区当日 00:00 / 次日 00:00 对应的 UTC 时间（自动处理 DST）。
 */
export function getTradingDayUtcRange(
  timezone: string,
  now: Date = new Date(),
): { start: Date; end: Date } {
  // 先求该时区下此刻的日期部分（YYYY-MM-DD）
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
    // 时区解析异常时兜底：直接用 UTC 当日（不致报错中断业务）
    const fb = new Date(now.getTime());
    return {
      start: new Date(Date.UTC(fb.getUTCFullYear(), fb.getUTCMonth(), fb.getUTCDate())),
      end: new Date(Date.UTC(fb.getUTCFullYear(), fb.getUTCMonth(), fb.getUTCDate() + 1)),
    };
  }

  // local 当日 00:00 的 UTC 时间戳 = Date.UTC(y, m-1, d) - 当日 00:00 的时区偏移
  // 时区偏移按「当日 00:00 UTC 对应的墙上时刻」迭代一次以覆盖 DST 边界
  const naiveStart = Date.UTC(y, m - 1, d);
  const startOffset = tzOffsetMs(timezone, new Date(naiveStart));
  let start = naiveStart - startOffset;
  const startOffset2 = tzOffsetMs(timezone, new Date(start));
  if (startOffset2 !== startOffset) {
    start = naiveStart - startOffset2;
  }

  // 次日 00:00：直接 +24h（DST 切换日本地一天可能为 23/25h，用日历日推进修正）
  const naiveNext = naiveStart + 24 * 3600 * 1000;
  const nextOffset = tzOffsetMs(timezone, new Date(naiveNext));
  let end = naiveNext - nextOffset;
  const nextOffset2 = tzOffsetMs(timezone, new Date(end));
  if (nextOffset2 !== nextOffset) {
    end = naiveNext - nextOffset2;
  }

  return { start: new Date(start), end: new Date(end) };
}
