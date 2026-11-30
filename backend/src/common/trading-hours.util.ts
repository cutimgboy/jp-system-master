/**
 * 品种交易时段工具（基准时区：GMT+8 北京时间）
 *
 * 管理后台（品种信息管理-交易时间）与 APP 端（交易详情页开闭市判断）共用：
 * - defaultTradingHours：按品种类型生成 GMT+8 基准的默认周交易时段
 * - tradingWeekToSessionGroups：后台编辑结构 → APP 契约结构（按星期分组的 sessions）
 *
 * 时间文本约定：'HH:MM' 当日时间；'次日HH:MM' 跨日（+24h）时间；结束支持 '24:00'。
 */

export interface TradingSegmentCfg {
  enabled: boolean;
  start: string;
  end: string;
}

export interface TradingDayCfg {
  closed: boolean;
  morning: TradingSegmentCfg;
  afternoon: TradingSegmentCfg;
}

/** mon..sun 的周交易时段结构（管理后台编辑口径） */
export type TradingWeekCfg = Record<string, TradingDayCfg>;

/** APP 契约：按星期分组的交易时段（days 与 Date.getDay 一致，0=周日） */
export interface TradingSessionGroup {
  days: number[];
  sessions: Array<[string, string]>;
}

const WEEK_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

const seg = (start: string, end: string): TradingSegmentCfg => ({ enabled: true, start, end });
const closedDay = (): TradingDayCfg => ({
  closed: true,
  morning: { enabled: false, start: '00:00', end: '00:00' },
  afternoon: { enabled: false, start: '00:00', end: '00:00' },
});

function days(morning: TradingSegmentCfg, afternoon: TradingSegmentCfg, weekdaysOnly = true): TradingWeekCfg {
  return Object.fromEntries(
    WEEK_KEYS.map((d) => [
      d,
      weekdaysOnly && (d === 'sat' || d === 'sun') ? closedDay() : { closed: false, morning, afternoon },
    ]),
  ) as TradingWeekCfg;
}

/** 按品种类型生成 GMT+8 基准的默认周交易时段 */
export function defaultTradingHours(type: string): TradingWeekCfg {
  if (type === 'Crypto') {
    return days(seg('00:00', '12:00'), seg('12:00', '24:00'), false);
  }
  if (type === '股票') {
    // 美股常规时段 09:30-16:00（美东）≈ 北京时间 22:30-次日05:00
    return days({ enabled: false, start: '00:00', end: '00:00' }, seg('22:30', '次日05:00'));
  }
  // 指数/商品/外汇：外汇与贵金属近似 07:00（周一）开市，跨日收于次日 06:00
  return days(seg('07:00', '12:00'), seg('13:00', '次日06:00'));
}

/** 解析存储 JSON（非法/缺失时返回 null，由调用方回退默认值） */
export function parseTradingWeek(json: string | null | undefined): TradingWeekCfg | null {
  if (!json) return null;
  try {
    const raw = JSON.parse(json);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const week: TradingWeekCfg = {};
    for (const key of WEEK_KEYS) {
      const day = (raw as Record<string, unknown>)[key];
      if (!day || typeof day !== 'object') return null;
      const d = day as Record<string, unknown>;
      const seg = (value: unknown): TradingSegmentCfg => {
        const s = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
        return {
          enabled: Boolean(s.enabled),
          start: typeof s.start === 'string' ? s.start : '00:00',
          end: typeof s.end === 'string' ? s.end : '00:00',
        };
      };
      week[key] = {
        closed: Boolean(d.closed),
        morning: seg(d.morning),
        afternoon: seg(d.afternoon),
      };
    }
    return week;
  } catch {
    return null;
  }
}

const TIME_RE = /^(\d{1,2}):(\d{2})$/;

/** 'HH:MM' | '次日HH:MM' | '24:00' → 当日累计分钟（次日按 +24h，24:00=1440） */
function toMinutes(value: string): number | null {
  let text = value.trim();
  let offset = 0;
  if (text.startsWith('次日')) {
    offset = 24 * 60;
    text = text.slice(2);
  }
  const match = TIME_RE.exec(text);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  if (!Number.isFinite(minutes)) return null;
  return offset + minutes;
}

/** 后台周结构 → APP 契约（跨日段拆分为当日尾段 + 次日头段，并合并同时段） */
export function tradingWeekToSessionGroups(week: TradingWeekCfg): TradingSessionGroup[] {
  const buckets = new Map<number, Set<string>>(); // weekday -> "start-end" 集合
  const dayIndex: Record<string, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 0 };
  for (const key of WEEK_KEYS) {
    const day = week[key];
    if (!day || day.closed) continue;
    const weekday = dayIndex[key];
    for (const segment of [day.morning, day.afternoon]) {
      if (!segment?.enabled) continue;
      const start = toMinutes(segment.start);
      const end = toMinutes(segment.end);
      if (start === null || end === null || end <= start) continue;
      const startText = segment.start.trim();
      const endDate = segment.end.trim();
      if (end > 24 * 60) {
        // 跨日：当日 [start, 24:00) + 次日 [00:00, end-24h)
        const nextWeekday = (weekday + 1) % 7;
        if (!buckets.has(weekday)) buckets.set(weekday, new Set());
        buckets.get(weekday)!.add(`${startText}-24:00`);
        const nextEnd = `${String(Math.floor((end - 24 * 60) / 60)).padStart(2, '0')}:${String((end - 24 * 60) % 60).padStart(2, '0')}`;
        if (!buckets.has(nextWeekday)) buckets.set(nextWeekday, new Set());
        buckets.get(nextWeekday)!.add(`00:00-${nextEnd}`);
      } else {
        if (!buckets.has(weekday)) buckets.set(weekday, new Set());
        buckets.get(weekday)!.add(`${startText}-${end === 24 * 60 ? '24:00' : endDate}`);
      }
    }
  }
  const groups: TradingSessionGroup[] = [];
  for (const [weekday, set] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
    const sessions = [...set].map((text) => text.split('-') as [string, string]);
    const merged = groups.find((group) => JSON.stringify(group.sessions) === JSON.stringify(sessions));
    if (merged) merged.days.push(weekday);
    else groups.push({ days: [weekday], sessions });
  }
  return groups;
}

/** 判断给定时刻（任意时区的 Date）是否处于 GMT+8 基准的交易时段内 */
export function isTradingWeekOpen(week: TradingWeekCfg, now = new Date()): boolean {
  if (!week) return false;
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const beijing = new Date(utcMs + 8 * 3600000);
  const keyByDay = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const day = week[keyByDay[beijing.getDay()]];
  if (!day || day.closed) return false;
  const minutes = beijing.getHours() * 60 + beijing.getMinutes();
  const inRange = (start: string, end: string) => {
    const from = toMinutes(start);
    const to = toMinutes(end);
    return from !== null && to !== null && minutes >= from && minutes < to;
  };
  return [day.morning, day.afternoon].some((segment) => segment?.enabled && inRange(segment.start, segment.end));
}
