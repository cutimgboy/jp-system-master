import { useCallback, useEffect, useState } from 'react';
import { apiClient, extractData } from '../lib/api';
import { startOfLocalDay } from '../lib/format';
import { fetchCached, invalidateQuery, queryKeys } from '../lib/query';
import type {
  AssetDetail,
  ChallengeRuntime,
  ClosedOrder,
  MarketHoliday,
  NewbieRuntime,
  OpenOrder,
  TradeStats,
  WeeklyBoardWeek,
} from '../lib/types';

interface ClosedTodaySummary {
  count: number;
  wins: number;
  avgHoldMinutes: number;
}

export interface DashboardData {
  assetDetail: AssetDetail | null;
  stats: TradeStats | null;
  openOrders: OpenOrder[];
  closedToday: ClosedTodaySummary;
  holidays: MarketHoliday[];
  hotCodes: string[];
  newbie: NewbieRuntime | null;
  challenge: ChallengeRuntime | null;
  board: WeeklyBoardWeek | null;
  loading: boolean;
  reload: () => void;
}

function summarizeClosedToday(items: ClosedOrder[]): ClosedTodaySummary {
  const start = startOfLocalDay();
  const today = items.filter((item) => {
    const closedAt = new Date(item.closeTime).getTime();
    return Number.isFinite(closedAt) && closedAt >= start;
  });
  const wins = today.filter((item) => item.result === 'win').length;
  const holds = today
    .map((item) => (new Date(item.closeTime).getTime() - new Date(item.openTime).getTime()) / 60000)
    .filter((minutes) => Number.isFinite(minutes) && minutes >= 0);
  const avgHoldMinutes = holds.length ? holds.reduce((sum, item) => sum + item, 0) / holds.length : 0;
  return { count: today.length, wins, avgHoldMinutes };
}

export function useDashboardData(accountType: string, userId?: number): DashboardData {
  const [assetDetail, setAssetDetail] = useState<AssetDetail | null>(null);
  const [stats, setStats] = useState<TradeStats | null>(null);
  const [openOrders, setOpenOrders] = useState<OpenOrder[]>([]);
  const [closedToday, setClosedToday] = useState<ClosedTodaySummary>({ count: 0, wins: 0, avgHoldMinutes: 0 });
  const [holidays, setHolidays] = useState<MarketHoliday[]>([]);
  const [hotCodes, setHotCodes] = useState<string[]>([]);
  const [newbie, setNewbie] = useState<NewbieRuntime | null>(null);
  const [challenge, setChallenge] = useState<ChallengeRuntime | null>(null);
  const [board, setBoard] = useState<WeeklyBoardWeek | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  const reload = useCallback(() => {
    // 手动刷新需要绕过共享缓存，否则 15s 内会拿到旧数据
    [
      'asset-detail:',
      'trade-stats:',
      'open-orders:',
      'closed-orders:',
      'hot-trades',
      'market-holidays',
      'newbie-tasks',
      'challenge-tasks',
      'weekly-board:',
    ].forEach(invalidateQuery);
    setVersion((prev) => prev + 1);
  }, []);

  /**
   * 各接口独立请求、独立落地：某个慢接口只影响对应卡片，
   * 不再等最慢的接口返回后才整体结束骨架。
   */
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    let corePending = 6;
    const done = () => {
      corePending -= 1;
      if (corePending <= 0 && !cancelled) setLoading(false);
    };

    const load = <T,>(key: string, url: string, params: Record<string, unknown> | undefined, ttl: number) =>
      fetchCached<T | null>(
        key,
        async () => extractData<T>(await apiClient.get(url, params ? { params } : undefined)),
        ttl,
      );

    const handle = <T,>(task: Promise<T | null>, apply: (value: T | null) => void, core = false) => {
      void task.then(
        (value) => {
          if (!cancelled) apply(value);
          if (core) done();
        },
        () => {
          if (core) done();
        },
      );
    };

    handle(
      load<AssetDetail>(queryKeys.assetDetail(accountType), '/account/asset-detail', { accountType }, 15000),
      setAssetDetail,
      true,
    );
    handle(
      load<TradeStats>(queryKeys.tradeStats(accountType), '/trade/stats', { accountType }, 15000),
      setStats,
      true,
    );
    handle(
      load<OpenOrder[]>(queryKeys.openOrders(accountType), '/trade/orders/open', { accountType }, 15000),
      (list) => setOpenOrders(Array.isArray(list) ? list : []),
      true,
    );
    handle(
      load<{ items?: ClosedOrder[]; list?: ClosedOrder[] }>(
        queryKeys.closedOrders(accountType),
        '/trade/orders/page',
        { accountType, page: 1, limit: 50 },
        15000,
      ),
      (page) => setClosedToday(summarizeClosedToday(page?.items ?? page?.list ?? [])),
      true,
    );
    handle(
      load<Array<{ code?: string }>>('hot-trades', '/api/products/hot-trades', undefined, 60000),
      (list) => {
        setHotCodes(
          Array.isArray(list) ? list.map((item) => item.code).filter((code): code is string => Boolean(code)) : [],
        );
      },
    );
    handle(
      load<MarketHoliday[]>('market-holidays', '/api/market/holidays', undefined, 300000),
      (list) => setHolidays(Array.isArray(list) ? list : []),
    );
    handle(load<NewbieRuntime>('newbie-tasks', '/user/newbie/tasks', undefined, 30000), setNewbie, true);
    handle(load<ChallengeRuntime>('challenge-tasks', '/user/challenge/tasks', undefined, 30000), setChallenge, true);
    handle(
      load<WeeklyBoardWeek[]>(
        `weekly-board:${userId ?? 'guest'}`,
        '/api/community/weekly-board',
        { latest: 1, limit: 3, userId },
        60000,
      ),
      (weeks) => setBoard(Array.isArray(weeks) && weeks.length > 0 ? weeks[0] : null),
    );

    return () => {
      cancelled = true;
    };
  }, [accountType, userId, version]);

  return {
    assetDetail,
    stats,
    openOrders,
    closedToday,
    holidays,
    hotCodes,
    newbie,
    challenge,
    board,
    loading,
    reload,
  };
}
