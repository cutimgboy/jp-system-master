// 模拟「本周交易榜」数据：为排行页提供三种榜单各 50 名的确定性演示数据、
// 参与统计与"我的排名"（不同榜单排名不同，覆盖上榜 / 未上榜两种展示）。

export type WeeklyBoardType = 'winRate' | 'profit' | 'amount';

export interface WeeklyBoardItem {
  rank: number;
  username: string;
  /** 国籍（中文国名，与后台「本周交易榜单配置」的 nationality 一致；用于排行页国旗标识） */
  nationality?: string;
  trades: number;
  winRate: number;
  profit: number;
  amount: number;
}

export interface WeeklyStats {
  participants: number;
  prizePool: number;
}

export interface MyWeeklyRanking {
  rank: number;
  trades: number;
  winRate: number;
  profit: number;
  amount: number;
}

const BOARD_SIZE = 50;

// 演示数据国籍池（中文国名，与后台国家配置的 countryNameZh 对应）
const DEMO_NATIONALITIES = ['越南', '泰国', '印度尼西亚', '菲律宾', '马来西亚', '新加坡', '日本', '韩国'];

// 按榜单类型生成 50 条确定性演示数据（匿名用户名 + 递减指标）
export function getWeeklyBoard(type: WeeklyBoardType): WeeklyBoardItem[] {
  return Array.from({ length: BOARD_SIZE }, (_, i) => {
    const rank = i + 1;
    return {
      rank,
      username: `用户***${String(rank).padStart(2, '0')}`,
      nationality: DEMO_NATIONALITIES[i % DEMO_NATIONALITIES.length],
      trades: 30 + ((i * 53) % 230),
      // 胜率：92.5% 线性递减至约 58%
      winRate: Number((92.5 - i * 0.7).toFixed(1)),
      // 盈利（USD）：前三名 18000/17000/16000，其后线性递减
      profit: rank <= 3 ? 19000 - rank * 1000 : 15000 - (rank - 4) * 300,
      // 交易金额（USD）：286000 线性递减
      amount: 286000 - i * 5200,
    };
  });
}

// 参与统计（演示数据）
export function getWeeklyStats(): WeeklyStats {
  return { participants: 213290, prizePool: 3000 };
}

// 我的本周排名（演示数据：三种榜单排名不同）
export function getMyWeeklyRanking(): Record<WeeklyBoardType, MyWeeklyRanking> {
  return {
    winRate: { rank: 76, trades: 42, winRate: 61.8, profit: 620, amount: 5400 },
    profit: { rank: 36, trades: 118, winRate: 68.4, profit: 2450, amount: 18600 },
    amount: { rank: 12, trades: 236, winRate: 57.2, profit: 1310, amount: 158000 },
  };
}
