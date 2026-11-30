/**
 * 本周交易榜配置（演示数据）
 *
 * 对应后台接口尚未开发，页面按「接口优先、失败回退演示数据」实现。
 * 业务口径（与前端 APP「社区-本周交易榜」对齐）：
 * - 前端 APP 每日凌晨更新当天数据：榜单为周维度（周一为起点）+ 日终快照口径，
 *   每天的快照为周一至当日累计值，随周内递增；
 * - 后台支持一次性预配置本周/未来几周的每日快照：前端按当前时间拉取
 *   「≤ 当日的最新一份日终快照」展示，未配置的日期自动沿用最近一份，运营无需每日更新；
 * - 前端展示字段：排名 / 昵称 / 笔数 / 胜率(%) / 盈利(USD) / 交易额(USD)，金额统一 USD，含国籍；
 * - 三类榜单（胜率/盈利/金额）共用同一批用户的基础指标，仅排序（名次）不同。
 */

export type BoardKey = 'winrate' | 'profit' | 'amount';

export const boardKeyText: Record<BoardKey, string> = {
  winrate: '交易胜率榜',
  profit: '交易盈利榜',
  amount: '交易金额榜',
};

export type WeekStatus = 'ended' | 'active' | 'future';

export const weekStatusText: Record<WeekStatus, string> = {
  ended: '已结束',
  active: '进行中',
  future: '未生效',
};

export const weekStatusTone: Record<WeekStatus, 'slate' | 'green' | 'blue'> = {
  ended: 'slate',
  active: 'green',
  future: 'blue',
};

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  /** 展示昵称（支持匿名格式，如 N***A） */
  nickname: string;
  /** 国籍 */
  nationality: string;
  /** 本周已平仓笔数（周一至今累计） */
  trades: number;
  /** 胜率（%，平局计入分母） */
  winRate: number;
  /** 本周盈利（USD） */
  profitUsd: number;
  /** 本周交易额（USD） */
  amountUsd: number;
  /** 前端是否匿名展示昵称 */
  maskName: boolean;
}

/** 日终快照：某周某榜单某一天的全量榜单（周一至当日累计口径） */
export interface DailySnapshot {
  /** 快照日期（YYYY-MM-DD，应为该周内的日期） */
  date: string;
  /** 星期文案（周一…周日） */
  dayLabel: string;
  entries: LeaderboardEntry[];
  updatedAt: string;
  updater: string;
}

export interface BoardData {
  /** 该周该榜单的每日快照（按日期升序） */
  daily: DailySnapshot[];
}

export interface WeekLeaderboard {
  /** 周标签，如 2026-W45 */
  week: string;
  /** 起止日期文案，如 11/02 - 11/08 */
  rangeText: string;
  /** 周一日期（ISO，用于日期 pill 与前端拉取判断） */
  startDate: string;
  status: WeekStatus;
  participants: number;
  boards: Record<BoardKey, BoardData>;
}

/* ---------- 周工具 ---------- */

const p2 = (n: number) => String(n).padStart(2, '0');

const DAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export const dayLabelOf = (date: string) => DAY_LABELS[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? '';

/** 该周周一至周日的 7 个日期（YYYY-MM-DD） */
export function weekDatesOf(startDate: string): string[] {
  const monday = new Date(`${startDate}T00:00:00Z`);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getTime());
    d.setUTCDate(d.getUTCDate() + i);
    return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
  });
}

/** ISO 周号（周一为一周起点）：由日期反推所属周 */
export function isoWeekOf(date: Date): { year: number; week: number } {
  const d = new Date(date.getTime());
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  firstThursday.setUTCDate(firstThursday.getUTCDate() - ((firstThursday.getUTCDay() + 6) % 7) + 3);
  return { year: d.getUTCFullYear(), week: 1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * 86400000)) };
}

/** 由日期反推周标签（如 2026-11-02 → 2026-W45） */
export function weekLabelOfDate(date: string): string {
  const { year, week } = isoWeekOf(new Date(`${date}T00:00:00Z`));
  return `${year}-W${p2(week)}`;
}

const rangeTextOf = (monday: Date) => {
  const end = new Date(monday.getTime());
  end.setUTCDate(end.getUTCDate() + 6);
  return `${p2(monday.getUTCMonth() + 1)}/${p2(monday.getUTCDate())} - ${p2(end.getUTCMonth() + 1)}/${p2(end.getUTCDate())}`;
};

/* ---------- 演示用户池：三类榜单共用基础指标 ---------- */

interface PoolUser {
  userId: number;
  nickname: string;
  nationality: string;
  trades: number;
  winRate: number;
  profitUsd: number;
  amountUsd: number;
}

/** 基准用户池（W45 周终口径）；生成各日快照时按日系数缩放（体现周一至周日累计递增） */
const BASE_USERS: PoolUser[] = [
  { userId: 1001, nickname: 'N***A', nationality: '越南', trades: 186, winRate: 78.5, profitUsd: 1876.2, amountUsd: 25800 },
  { userId: 1004, nickname: 'P***D', nationality: '越南', trades: 232, winRate: 74.2, profitUsd: 2410.5, amountUsd: 52300 },
  { userId: 1002, nickname: 'T***B', nationality: '越南', trades: 154, winRate: 69.8, profitUsd: 950.0, amountUsd: 14200 },
  { userId: 1006, nickname: 'V***F', nationality: '越南', trades: 128, winRate: 66.5, profitUsd: 742.3, amountUsd: 38150 },
  { userId: 1007, nickname: 'S***J', nationality: '泰国', trades: 98, winRate: 72.4, profitUsd: 1180.6, amountUsd: 21050 },
  { userId: 1008, nickname: 'N***K', nationality: '泰国', trades: 87, winRate: 61.2, profitUsd: 465.1, amountUsd: 9800 },
  { userId: 1009, nickname: 'B***S', nationality: '印度尼西亚', trades: 143, winRate: 70.6, profitUsd: 890.4, amountUsd: 17600 },
  { userId: 1010, nickname: 'D***L', nationality: '印度尼西亚', trades: 76, winRate: 58.9, profitUsd: 210.8, amountUsd: 6400 },
  { userId: 1011, nickname: 'M***S', nationality: '菲律宾', trades: 165, winRate: 75.3, profitUsd: 1520.7, amountUsd: 28900 },
  { userId: 1012, nickname: 'J***R', nationality: '菲律宾', trades: 92, winRate: 63.4, profitUsd: 512.9, amountUsd: 11500 },
  { userId: 1013, nickname: 'A***P', nationality: '印度', trades: 118, winRate: 68.1, profitUsd: 760.2, amountUsd: 15300 },
  { userId: 1014, nickname: 'P***S', nationality: '印度', trades: 84, winRate: 57.6, profitUsd: 180.5, amountUsd: 7200 },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 由用户池生成某榜单某日的条目：按对应指标降序取名次（与前端展示一致） */
const buildEntries = (factor: number, key: BoardKey): LeaderboardEntry[] => {
  const metricOf = (user: PoolUser) =>
    key === 'winrate' ? user.winRate : key === 'profit' ? user.profitUsd : user.amountUsd;
  return [...BASE_USERS]
    .sort((a, b) => metricOf(b) - metricOf(a))
    .map((user, index) => ({
      rank: index + 1,
      userId: user.userId,
      nickname: user.nickname,
      nationality: user.nationality,
      trades: Math.round(user.trades * factor),
      winRate: round2(user.winRate * (0.96 + factor * 0.04)),
      profitUsd: round2(user.profitUsd * factor),
      amountUsd: round2(user.amountUsd * factor),
      maskName: true,
    }));
};

/** 生成某榜单的每日快照（factor 递增体现日终累计） */
const buildDaily = (key: BoardKey, days: Array<{ date: string; factor: number; updatedAt: string; updater: string }>): DailySnapshot[] =>
  days.map((day) => ({
    date: day.date,
    dayLabel: dayLabelOf(day.date),
    entries: buildEntries(day.factor, key),
    updatedAt: day.updatedAt,
    updater: day.updater,
  }));

const emptyBoards = (): Record<BoardKey, BoardData> => ({
  winrate: { daily: [] },
  profit: { daily: [] },
  amount: { daily: [] },
});

export const mockWeekLeaderboards: WeekLeaderboard[] = [
  {
    week: '2026-W44',
    rangeText: '10/26 - 11/01',
    startDate: '2026-10-26',
    status: 'ended',
    participants: 186420,
    boards: {
      winrate: { daily: buildDaily('winrate', [
        { date: '2026-10-26', factor: 0.8, updatedAt: '2026-10-27 03:05:00', updater: 'system' },
        { date: '2026-11-01', factor: 0.82, updatedAt: '2026-11-02 03:05:00', updater: 'system' },
      ]) },
      profit: { daily: buildDaily('profit', [
        { date: '2026-10-26', factor: 0.8, updatedAt: '2026-10-27 03:05:00', updater: 'system' },
        { date: '2026-11-01', factor: 0.82, updatedAt: '2026-11-02 03:05:00', updater: 'system' },
      ]) },
      amount: { daily: buildDaily('amount', [
        { date: '2026-10-26', factor: 0.8, updatedAt: '2026-10-27 03:05:00', updater: 'system' },
        { date: '2026-11-01', factor: 0.82, updatedAt: '2026-11-02 03:05:00', updater: 'system' },
      ]) },
    },
  },
  {
    week: '2026-W45',
    rangeText: '11/02 - 11/08',
    startDate: '2026-11-02',
    status: 'active',
    participants: 213290,
    boards: {
      winrate: { daily: buildDaily('winrate', [
        { date: '2026-11-02', factor: 0.9, updatedAt: '2026-11-03 03:05:00', updater: 'system' },
        { date: '2026-11-03', factor: 0.95, updatedAt: '2026-11-04 03:05:00', updater: 'system' },
        { date: '2026-11-04', factor: 1.0, updatedAt: '2026-11-05 03:05:00', updater: 'system' },
      ]) },
      profit: { daily: buildDaily('profit', [
        { date: '2026-11-02', factor: 0.9, updatedAt: '2026-11-03 03:05:00', updater: 'system' },
        { date: '2026-11-03', factor: 0.95, updatedAt: '2026-11-04 03:05:00', updater: 'system' },
        { date: '2026-11-04', factor: 1.0, updatedAt: '2026-11-05 03:05:00', updater: 'system' },
      ]) },
      amount: { daily: buildDaily('amount', [
        { date: '2026-11-02', factor: 0.9, updatedAt: '2026-11-03 03:05:00', updater: 'system' },
        { date: '2026-11-03', factor: 0.95, updatedAt: '2026-11-04 03:05:00', updater: 'system' },
        { date: '2026-11-04', factor: 1.0, updatedAt: '2026-11-05 03:05:00', updater: 'system' },
      ]) },
    },
  },
  {
    week: '2026-W46',
    rangeText: '11/09 - 11/15',
    startDate: '2026-11-09',
    status: 'future',
    participants: 0,
    boards: {
      winrate: { daily: buildDaily('winrate', [
        { date: '2026-11-09', factor: 0.88, updatedAt: '2026-10-30 15:00:00', updater: 'admin' },
        { date: '2026-11-10', factor: 0.92, updatedAt: '2026-10-30 15:00:00', updater: 'admin' },
      ]) },
      profit: { daily: buildDaily('profit', [
        { date: '2026-11-09', factor: 0.88, updatedAt: '2026-10-30 15:00:00', updater: 'admin' },
        { date: '2026-11-10', factor: 0.92, updatedAt: '2026-10-30 15:00:00', updater: 'admin' },
      ]) },
      amount: { daily: buildDaily('amount', [
        { date: '2026-11-09', factor: 0.88, updatedAt: '2026-10-30 15:00:00', updater: 'admin' },
        { date: '2026-11-10', factor: 0.92, updatedAt: '2026-10-30 15:00:00', updater: 'admin' },
      ]) },
    },
  },
  {
    week: '2026-W47',
    rangeText: '11/16 - 11/22',
    startDate: '2026-11-16',
    status: 'future',
    participants: 0,
    boards: emptyBoards(),
  },
];

/* ---------- 页面会话级 store：整页刷新重置，SPA 内导航共享 ---------- */

let weekStore: WeekLeaderboard[] | null = null;

const ensureStore = () => {
  if (!weekStore) weekStore = JSON.parse(JSON.stringify(mockWeekLeaderboards)) as WeekLeaderboard[];
  return weekStore;
};

const cloneStore = () => JSON.parse(JSON.stringify(ensureStore())) as WeekLeaderboard[];

export async function fetchWeekLeaderboardsMock(): Promise<WeekLeaderboard[]> {
  await Promise.resolve();
  return cloneStore();
}

const touchSnapshot = (target: WeekLeaderboard, board: BoardKey, date: string) => {
  const snapshot = target.boards[board].daily.find((item) => item.date === date);
  if (!snapshot) return null;
  snapshot.updatedAt = '2026-11-05 14:30:00';
  snapshot.updater = 'admin';
  return snapshot;
};

/** 编辑某日快照中的单条条目（接口契约：PUT /admin/frontend-config/leaderboards/:week/:board/:date/:rank） */
export async function updateLeaderboardEntryMock(
  week: string,
  board: BoardKey,
  date: string,
  rank: number,
  patch: Partial<Omit<LeaderboardEntry, 'rank' | 'userId'>>,
): Promise<WeekLeaderboard[] | null> {
  await Promise.resolve();
  const store = ensureStore();
  const target = store.find((item) => item.week === week);
  if (!target) return null;
  const snapshot = touchSnapshot(target, board, date);
  if (!snapshot) return null;
  const entry = snapshot.entries.find((item) => item.rank === rank);
  if (!entry) return null;
  Object.assign(entry, patch);
  return cloneStore();
}

/** 覆盖写入某周某榜单的一个日终快照（接口契约：POST /admin/frontend-config/leaderboards/:week/:board/:date） */
export async function upsertDailySnapshotMock(
  week: string,
  board: BoardKey,
  date: string,
  entries: LeaderboardEntry[],
): Promise<WeekLeaderboard[] | null> {
  await Promise.resolve();
  const store = ensureStore();
  const target = store.find((item) => item.week === week);
  if (!target) return null;
  const sorted = entries.slice().sort((a, b) => a.rank - b.rank).map((entry) => ({ ...entry }));
  const existing = target.boards[board].daily.find((item) => item.date === date);
  if (existing) {
    existing.entries = sorted;
    existing.updatedAt = '2026-11-05 14:30:00';
    existing.updater = 'admin';
  } else {
    target.boards[board].daily.push({
      date,
      dayLabel: dayLabelOf(date),
      entries: sorted,
      updatedAt: '2026-11-05 14:30:00',
      updater: 'admin',
    });
    target.boards[board].daily.sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  return cloneStore();
}

/** 更新周参与人数（前端「人数」字段） */
export async function updateWeekParticipantsMock(week: string, participants: number): Promise<WeekLeaderboard[] | null> {
  await Promise.resolve();
  const store = ensureStore();
  const target = store.find((item) => item.week === week);
  if (!target) return null;
  target.participants = participants;
  return cloneStore();
}

/**
 * 批量导入日终快照（接口契约：POST /admin/frontend-config/leaderboards/import-daily）
 * 支持一次写入多周多天；周不存在时自动创建（状态：未生效）。
 */
export interface DailyImportItem {
  week: string;
  board: BoardKey;
  date: string;
  entries: LeaderboardEntry[];
}

export async function importDailySnapshotsMock(
  items: DailyImportItem[],
): Promise<{ weeks: WeekLeaderboard[]; createdWeeks: string[]; snapshotCount: number }> {
  await Promise.resolve();
  const store = ensureStore();
  const createdWeeks: string[] = [];
  for (const item of items) {
    let target = store.find((w) => w.week === item.week);
    if (!target) {
      const monday = new Date(`${item.date}T00:00:00Z`);
      monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
      target = {
        week: item.week,
        rangeText: rangeTextOf(monday),
        startDate: `${monday.getUTCFullYear()}-${p2(monday.getUTCMonth() + 1)}-${p2(monday.getUTCDate())}`,
        status: 'future',
        participants: 0,
        boards: emptyBoards(),
      };
      store.push(target);
      store.sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
      createdWeeks.push(item.week);
    }
    await upsertDailySnapshotMock(item.week, item.board, item.date, item.entries);
  }
  return { weeks: cloneStore(), createdWeeks, snapshotCount: items.length };
}

/** 新增未来配置周：基于现有最后一周顺延 7 天（接口契约：POST /admin/frontend-config/leaderboards/weeks） */
export async function addFutureWeekMock(): Promise<{ weeks: WeekLeaderboard[]; created: WeekLeaderboard } | null> {
  await Promise.resolve();
  const store = ensureStore();
  const last = store[store.length - 1];
  if (!last) return null;
  const nextMonday = new Date(`${last.startDate}T00:00:00Z`);
  nextMonday.setUTCDate(nextMonday.getUTCDate() + 7);
  const { year, week } = isoWeekOf(nextMonday);
  const created: WeekLeaderboard = {
    week: `${year}-W${p2(week)}`,
    rangeText: rangeTextOf(nextMonday),
    startDate: `${nextMonday.getUTCFullYear()}-${p2(nextMonday.getUTCMonth() + 1)}-${p2(nextMonday.getUTCDate())}`,
    status: 'future',
    participants: 0,
    boards: emptyBoards(),
  };
  store.push(created);
  return { weeks: cloneStore(), created };
}
