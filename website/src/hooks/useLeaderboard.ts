'use client';

import { basePath } from '@/lib/base-path';
import { useEffect, useState } from 'react';

// 排行榜数据（后台管理"前端数据配置"）：
// - GET /backend/community/weekly-board        本周交易榜配置（周 × 三榜单 × 日终快照）
// - GET /backend/frontend-config/deposit-feed  用户入金数据配置（轮播文案）
// 数据选取逻辑与 APP 端 services/community.ts 保持一致：
// 定位"startDate ≤ 今天的最近一个周配置"，再取"≤ 今天的最近一份日终快照"。
// 接口不可用/无有效配置时回退本地演示数据。

const WEEKLY_BOARD_API = `${basePath}/backend/community/weekly-board`;
const DEPOSIT_FEED_API = `${basePath}/backend/frontend-config/deposit-feed`;

export type BoardKey = 'winrate' | 'profit' | 'amount';

export interface LeaderboardEntry {
  rank: number;
  nickname: string;
  nationality: string;
  trades: number;
  winRate: number;
  profitUsd: number;
  amountUsd: number;
}

interface BackendEntry {
  rank?: number;
  nickname?: string;
  nationality?: string;
  trades?: number;
  winRate?: number;
  profitUsd?: number;
  amountUsd?: number;
}

interface DailySnapshot {
  date?: string;
  entries?: BackendEntry[];
}

interface WeekLeaderboard {
  week?: string;
  rangeText?: string;
  startDate?: string;
  status?: string;
  participants?: number;
  boards?: Partial<Record<BoardKey, { daily?: DailySnapshot[] }>>;
}

export interface WeeklyBoardData {
  rangeText: string;
  participants: number;
  boards: Record<BoardKey, LeaderboardEntry[]>;
}

export interface DepositFeedItem {
  time: string;
  maskedName: string;
  nationality: string;
  currency: string;
  amount: number;
  rewardAmount: number;
}

function localDateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 取「≤ 今天的最近一份日终快照」；当天未配置时沿用最近一份，仅有未来快照时取第一份 */
function pickSnapshot(daily: DailySnapshot[] | undefined, todayKey: string): DailySnapshot | null {
  if (!Array.isArray(daily) || daily.length === 0) return null;
  const sorted = [...daily].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  const past = sorted.filter((s) => (s.date ?? '') <= todayKey);
  return past.length > 0 ? past[past.length - 1] : sorted[0];
}

function toEntries(entries: BackendEntry[] | undefined): LeaderboardEntry[] {
  return [...(entries ?? [])]
    .filter((e) => e?.nickname || e?.rank)
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .map((e) => ({
      rank: e.rank ?? 0,
      nickname: e.nickname ?? '—',
      nationality: e.nationality ?? '',
      trades: e.trades ?? 0,
      winRate: e.winRate ?? 0,
      profitUsd: e.profitUsd ?? 0,
      amountUsd: e.amountUsd ?? 0,
    }));
}

/**
 * 后台"前端数据配置-本周交易榜配置" → 当前周三榜单。
 * 返回 null 表示无有效数据（调用方决定兜底展示）。
 */
async function fetchWeeklyBoard(): Promise<WeeklyBoardData | null> {
  try {
    const res = await fetch(WEEKLY_BOARD_API);
    const json = await res.json();
    const weeks: WeekLeaderboard[] = json?.data ?? [];
    if (!Array.isArray(weeks) || weeks.length === 0) return null;
    const todayKey = localDateKey(new Date());
    const currentWeek = weeks
      .filter((w) => w?.startDate && w.startDate <= todayKey && w?.boards)
      .sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''))[0];
    if (!currentWeek) return null;

    const boards = {} as Record<BoardKey, LeaderboardEntry[]>;
    for (const key of ['winrate', 'profit', 'amount'] as BoardKey[]) {
      const snapshot = pickSnapshot(currentWeek.boards?.[key]?.daily, todayKey);
      boards[key] = toEntries(snapshot?.entries);
    }
    return {
      rangeText: currentWeek.rangeText ?? '',
      participants: currentWeek.participants ?? 0,
      boards,
    };
  } catch {
    return null;
  }
}

/** 后台"前端数据配置-用户入金数据配置" → 入金动态列表（仅启用中，按展示顺序） */
async function fetchDepositFeed(): Promise<DepositFeedItem[] | null> {
  try {
    const res = await fetch(DEPOSIT_FEED_API);
    const json = await res.json();
    const items: Array<Record<string, unknown>> = json?.data ?? [];
    const rows = items
      .filter((item) => item?.maskedName)
      .sort((a, b) => Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0))
      .map((item) => ({
        time: String(item.time ?? ''),
        maskedName: String(item.maskedName ?? ''),
        nationality: String(item.nationality ?? ''),
        currency: String(item.currency ?? 'USD'),
        amount: Number(item.amount ?? 0),
        rewardAmount: Number(item.rewardAmount ?? 0),
      }));
    return rows;
  } catch {
    return null;
  }
}

// —— 本地演示兜底（后台不可用时保持页面观感） ——

export const DEMO_BOARD: WeeklyBoardData = {
  rangeText: '11/02 - 11/08',
  participants: 213290,
  boards: {
    winrate: [
      { rank: 1, nickname: 'N***A', nationality: '越南', trades: 167, winRate: 78.19, profitUsd: 1688.58, amountUsd: 23220 },
      { rank: 2, nickname: 'M***S', nationality: '菲律宾', trades: 149, winRate: 75.0, profitUsd: 1368.63, amountUsd: 26010 },
      { rank: 3, nickname: 'P***D', nationality: '越南', trades: 209, winRate: 73.9, profitUsd: 2169.45, amountUsd: 47070 },
      { rank: 4, nickname: 'S***J', nationality: '泰国', trades: 88, winRate: 72.11, profitUsd: 1062.54, amountUsd: 18945 },
      { rank: 5, nickname: 'D***S', nationality: '菲律宾', trades: 145, winRate: 71.6, profitUsd: 1090.49, amountUsd: 20496.6 },
    ],
    profit: [
      { rank: 1, nickname: 'P***D', nationality: '越南', trades: 209, winRate: 73.9, profitUsd: 2169.45, amountUsd: 47070 },
      { rank: 2, nickname: 'N***A', nationality: '越南', trades: 167, winRate: 78.19, profitUsd: 1688.58, amountUsd: 23220 },
      { rank: 3, nickname: 'M***S', nationality: '菲律宾', trades: 149, winRate: 75.0, profitUsd: 1368.63, amountUsd: 26010 },
      { rank: 4, nickname: 'D***S', nationality: '菲律宾', trades: 145, winRate: 71.6, profitUsd: 1090.49, amountUsd: 20496.6 },
      { rank: 5, nickname: 'S***J', nationality: '泰国', trades: 88, winRate: 72.11, profitUsd: 1062.54, amountUsd: 18945 },
    ],
    amount: [
      { rank: 1, nickname: 'P***D', nationality: '越南', trades: 209, winRate: 73.9, profitUsd: 2169.45, amountUsd: 47070 },
      { rank: 2, nickname: 'M***S', nationality: '菲律宾', trades: 149, winRate: 75.0, profitUsd: 1368.63, amountUsd: 26010 },
      { rank: 3, nickname: 'N***A', nationality: '越南', trades: 167, winRate: 78.19, profitUsd: 1688.58, amountUsd: 23220 },
      { rank: 4, nickname: 'D***S', nationality: '菲律宾', trades: 145, winRate: 71.6, profitUsd: 1090.49, amountUsd: 20496.6 },
      { rank: 5, nickname: 'S***F', nationality: '越南', trades: 144, winRate: 71.36, profitUsd: 1079.51, amountUsd: 20300.4 },
    ],
  },
};

export const DEMO_DEPOSIT_FEED: DepositFeedItem[] = [
  { time: '刚刚', maskedName: '张**', nationality: '越南', currency: 'VND', amount: 5000000, rewardAmount: 50 },
  { time: '3分钟前', maskedName: 'Nguyen T**', nationality: '泰国', currency: 'THB', amount: 12000, rewardAmount: 12 },
  { time: '15:38', maskedName: 'w***i', nationality: '越南', currency: 'USD', amount: 500, rewardAmount: 800 },
];

/** 本周交易榜 hook：初始为本地演示数据，后台数据到达后替换 */
export function useWeeklyBoard(): WeeklyBoardData {
  const [data, setData] = useState<WeeklyBoardData>(DEMO_BOARD);

  useEffect(() => {
    let cancelled = false;
    fetchWeeklyBoard().then((next) => {
      if (next && !cancelled) setData(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return data;
}

/** 用户入金动态 hook：初始为本地演示数据，后台数据到达后替换 */
export function useDepositFeed(): DepositFeedItem[] {
  const [items, setItems] = useState<DepositFeedItem[]>(DEMO_DEPOSIT_FEED);

  useEffect(() => {
    let cancelled = false;
    fetchDepositFeed().then((next) => {
      if (next && next.length > 0 && !cancelled) setItems(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return items;
}

/** 国籍（后台中文名）→ 国旗 emoji；未收录时回退 🌍 */
const FLAG_BY_NATIONALITY: Record<string, string> = {
  越南: '🇻🇳',
  泰国: '🇹🇭',
  菲律宾: '🇵🇭',
  印度尼西亚: '🇮🇩',
  土耳其: '🇹🇷',
  中国: '🇨🇳',
  马来西亚: '🇲🇾',
  韩国: '🇰🇷',
  印度: '🇮🇳',
  日本: '🇯🇵',
  新加坡: '🇸🇬',
  英国: '🇬🇧',
  美国: '🇺🇸',
  巴西: '🇧🇷',
  墨西哥: '🇲🇽',
  阿联酋: '🇦🇪',
  香港: '🇭🇰',
  台湾: '🇹🇼',
};

export function nationalityFlag(nationality: string): string {
  return FLAG_BY_NATIONALITY[nationality] ?? '🌍';
}

/** 国旗 emoji → ISO 地区码（🇻🇳 → VN），供 Intl.DisplayNames 本地化 */
function regionCodeFromFlag(flag: string): string | null {
  const pts = [...flag]
    .map((c) => c.codePointAt(0) ?? 0)
    .filter((p) => p >= 0x1f1e6 && p <= 0x1f1ff);
  if (pts.length !== 2) return null;
  return String.fromCharCode(
    0x41 + (pts[0] - 0x1f1e6),
    0x41 + (pts[1] - 0x1f1e6),
  );
}

const REGION_CODE_BY_NATIONALITY: Record<string, string> = {};
for (const [name, flag] of Object.entries(FLAG_BY_NATIONALITY)) {
  const code = regionCodeFromFlag(flag);
  if (code) REGION_CODE_BY_NATIONALITY[name] = code;
}

const displayNamesCache = new Map<string, Intl.DisplayNames>();

/**
 * 按官网语言本地化国籍名。
 * 后台国籍存中文名（越南/泰国…），转成 ISO 地区码后用 Intl.DisplayNames
 * 输出用户所选语言的国名；未收录的国籍原样返回。
 */
export function localizedNationality(nationality: string, locale: string): string {
  if (!nationality) return '';
  const code = REGION_CODE_BY_NATIONALITY[nationality];
  if (!code) return nationality;
  try {
    let dn = displayNamesCache.get(locale);
    if (!dn) {
      dn = new Intl.DisplayNames([locale], { type: 'region' });
      displayNamesCache.set(locale, dn);
    }
    return dn.of(code) || nationality;
  } catch {
    return nationality;
  }
}

/** 入金金额格式化：USD 用 $ 前缀，其它币种用 ISO 代码后缀 */
export function formatDepositAmount(amount: number, currency: string): string {
  const value = amount.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return currency === 'USD' ? `$${value}` : `${value} ${currency}`;
}
