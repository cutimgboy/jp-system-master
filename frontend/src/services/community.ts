import apiClient, { extractData } from '../utils/api';
import type { WeeklyBoardItem, WeeklyBoardType } from '../mock/communityData';
import { devWarnOnce } from '../utils/devLog';

// 本周交易榜单：与后台管理系统-前端数据配置-本周交易榜单配置页约定的对接结构。
// 数据按「周 × 三榜单（胜率/盈利/金额）× 日终快照」组织；后端接口尚未就绪时由页面回退本地演示数据。

export type BoardKey = 'winrate' | 'profit' | 'amount';

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  /** 昵称（后台已按匿名配置处理） */
  nickname: string;
  nationality: string;
  trades: number;
  /** 胜率（%） */
  winRate: number;
  /** 盈利（USD） */
  profitUsd: number;
  /** 交易额（USD） */
  amountUsd: number;
  maskName?: boolean;
}

export interface DailySnapshot {
  /** 快照日期（YYYY-MM-DD），取「≤ 今天的最近一份」展示 */
  date: string;
  entries: LeaderboardEntry[];
  updatedAt?: string;
}

export interface WeekLeaderboard {
  week: string;
  rangeText: string;
  /** 周起始日期（周一，YYYY-MM-DD） */
  startDate: string;
  status: string;
  participants: number;
  boards: Record<BoardKey, { daily: DailySnapshot[] }>;
}

// App 榜单 tab → 后台 boardKey
const BOARD_KEY_MAP: Record<WeeklyBoardType, BoardKey> = {
  winRate: 'winrate',
  profit: 'profit',
  amount: 'amount',
};

export interface WeeklyBoardData {
  winRate: WeeklyBoardItem[];
  profit: WeeklyBoardItem[];
  amount: WeeklyBoardItem[];
  participants: number;
}

function localDateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// 取「≤ 今天的最近一份日终快照」；当天未配置时自动沿用最近一份；仅有未来快照（运营预配置）时取第一份
function pickSnapshot(daily: DailySnapshot[] | undefined, todayKey: string): DailySnapshot | null {
  if (!Array.isArray(daily) || daily.length === 0) {
    return null;
  }
  const sorted = [...daily].sort((a, b) => a.date.localeCompare(b.date));
  const past = sorted.filter(snapshot => snapshot.date <= todayKey);
  return past.length > 0 ? past[past.length - 1] : sorted[0];
}

function entriesToItems(entries: LeaderboardEntry[]): WeeklyBoardItem[] {
  return [...entries]
    .sort((a, b) => a.rank - b.rank)
    .map(entry => ({
      rank: entry.rank,
      username: entry.nickname,
      nationality: entry.nationality,
      trades: entry.trades,
      winRate: entry.winRate,
      profit: entry.profitUsd,
      amount: entry.amountUsd,
    }));
}

// 获取本周交易榜单数据（三榜单一次性拉取）：接口不可用或无有效周配置时返回 null，由页面回退本地演示数据
export async function fetchWeeklyBoards(): Promise<WeeklyBoardData | null> {
  try {
    const response = await apiClient.get('/api/community/weekly-board');
    const data = extractData<WeekLeaderboard[]>(response);
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error('weekly-board 返回结构不符合约定');
    }
    const todayKey = localDateKey(new Date());
    // 定位当前周：startDate ≤ 今天的最近一个周配置
    const currentWeek = data
      .filter(week => week?.startDate && week.startDate <= todayKey && week?.boards)
      .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
    if (!currentWeek) {
      throw new Error('weekly-board 无当前周配置');
    }
    const boardTypes: WeeklyBoardType[] = ['winRate', 'profit', 'amount'];
    const boards = {} as Record<WeeklyBoardType, WeeklyBoardItem[]>;
    for (const type of boardTypes) {
      const snapshot = pickSnapshot(currentWeek.boards[BOARD_KEY_MAP[type]]?.daily, todayKey);
      boards[type] = snapshot ? entriesToItems(snapshot.entries || []) : [];
    }
    return { ...boards, participants: currentWeek.participants ?? 0 };
  } catch (error) {
    devWarnOnce('[community] 本周交易榜接口不可用，使用本地演示数据:', error);
    return null;
  }
}
