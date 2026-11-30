import apiClient, { extractData, isSuccessResponse } from '../utils/api';

// 交易进阶挑战（周/月双周期任务）：状态以服务端为准，本地仅提供中性空态兜底，不伪造任务进度或领取状态。

export type ChallengePeriodKey = 'week' | 'month';
export type ChallengeTaskStatus = 'todo' | 'claimable' | 'claimed';
export type ChallengeMetric = 'tradeCount' | 'deposit' | 'profit' | 'categoryVolume';

export interface ChallengeTaskDef {
  id: string;
  periodType: ChallengePeriodKey;
  metric: ChallengeMetric;
  name: string;
  subtitle: string;
  target: number;
  targetPath: string;
  reward: number;
}

export type ChallengeTask = ChallengeTaskDef & {
  progress: number;
  completed: boolean;
  status: ChallengeTaskStatus;
};

export interface ChallengePeriodBlock {
  tasks: ChallengeTask[];
  claimedTotal: number;
  resetAt: string;
  countdown: { days: number; hours?: number; totalMs: number };
}

export interface ChallengeRuntime {
  enabled: boolean;
  unlocked: boolean;
  rewardPool: number;
  weekly: ChallengePeriodBlock;
  monthly: ChallengePeriodBlock;
}

/** 任务明细表（与后台 challenge 服务 CHALLENGE_TASKS 对齐，仅作空态兜底展示，不伪造进度/领取状态） */
export const CHALLENGE_TASK_DEFS: ChallengeTaskDef[] = [
  { id: 'wk-trade-20', periodType: 'week', metric: 'tradeCount', target: 20, name: '累计交易20次(≥5USD)', subtitle: '初试锋芒，建立您的交易节奏', reward: 5.0, targetPath: '/positions' },
  { id: 'wk-trade-50', periodType: 'week', metric: 'tradeCount', target: 50, name: '累计交易50次(≥5USD)', subtitle: '市场脉搏尽在掌握，验证策略执行力', reward: 10.0, targetPath: '/positions' },
  { id: 'wk-trade-100', periodType: 'week', metric: 'tradeCount', target: 100, name: '累计交易100次(≥5USD)', subtitle: '顶尖交易员的试炼', reward: 25.0, targetPath: '/positions' },
  { id: 'wk-deposit-100', periodType: 'week', metric: 'deposit', target: 100, name: '累计入金100USD', subtitle: '注入活力，开启本周真实交易之旅', reward: 5.0, targetPath: '/deposit' },
  { id: 'wk-deposit-500', periodType: 'week', metric: 'deposit', target: 500, name: '累计入金500USD', subtitle: '进阶资金配置，充足弹药助您布局', reward: 10.0, targetPath: '/deposit' },
  { id: 'wk-deposit-1000', periodType: 'week', metric: 'deposit', target: 1000, name: '累计入金1000USD', subtitle: '尊享高净值体验，解锁更优交易权限', reward: 20.0, targetPath: '/deposit' },
  { id: 'wk-profit-10', periodType: 'week', metric: 'profit', target: 10, name: '累计盈利10次', subtitle: '积小胜为大胜，稳定盈利能力', reward: 3.0, targetPath: '/positions' },
  { id: 'wk-profit-30', periodType: 'week', metric: 'profit', target: 30, name: '累计盈利30次', subtitle: '胜率与盈亏比，体验复利魅力', reward: 6.0, targetPath: '/positions' },
  { id: 'wk-profit-50', periodType: 'week', metric: 'profit', target: 50, name: '累计盈利50次', subtitle: '游刃有余，展现卓越的市场嗅觉', reward: 10.0, targetPath: '/positions' },
  { id: 'wk-cat-forex-500', periodType: 'week', metric: 'categoryVolume', target: 500, name: '外汇累计交易500USD', subtitle: '体验全球最大流动性市场', reward: 2.0, targetPath: '/trading?code=EURUSD' },
  { id: 'wk-cat-index-500', periodType: 'week', metric: 'categoryVolume', target: 500, name: '指数累计交易500USD', subtitle: '交易大盘风向标，捕捉宏观市场趋势', reward: 2.0, targetPath: '/trading?code=NAS100' },
  { id: 'wk-cat-commodity-500', periodType: 'week', metric: 'categoryVolume', target: 500, name: '商品累计交易500USD', subtitle: '体验避险与周期资产，跨品种配置', reward: 2.0, targetPath: '/trading?code=XAUUSD' },
  { id: 'wk-cat-stock-500', periodType: 'week', metric: 'categoryVolume', target: 500, name: '股票累计交易500USD', subtitle: '操盘热门个股，体验股市交易逻辑', reward: 2.0, targetPath: '/trading?code=AAPL' },
  { id: 'wk-cat-crypto-500', periodType: 'week', metric: 'categoryVolume', target: 500, name: '加密货币累计交易500USD', subtitle: '捕捉数字资产高弹性红利', reward: 2.0, targetPath: '/trading?code=BTCUSD' },
  { id: 'mo-trade-100', periodType: 'month', metric: 'tradeCount', target: 100, name: '累计交易100次(≥5USD)', subtitle: '初试锋芒，实战建立交易体系', reward: 20.0, targetPath: '/positions' },
  { id: 'mo-trade-300', periodType: 'month', metric: 'tradeCount', target: 300, name: '累计交易300次(≥5USD)', subtitle: '市场脉搏尽在掌握，超强执行力', reward: 40.0, targetPath: '/positions' },
  { id: 'mo-trade-500', periodType: 'month', metric: 'tradeCount', target: 500, name: '累计交易500次(≥5USD)', subtitle: '巅峰对决，在实战中淬炼盘感', reward: 60.0, targetPath: '/positions' },
  { id: 'mo-deposit-500', periodType: 'month', metric: 'deposit', target: 500, name: '累计入金500USD', subtitle: '开启本月的长线交易之旅', reward: 20.0, targetPath: '/deposit' },
  { id: 'mo-deposit-1000', periodType: 'month', metric: 'deposit', target: 1000, name: '累计入金1000USD', subtitle: '充足弹药助您从容布局', reward: 40.0, targetPath: '/deposit' },
  { id: 'mo-deposit-5000', periodType: 'month', metric: 'deposit', target: 5000, name: '累计入金5000USD', subtitle: '尊享高净值客户专属交易体验', reward: 100.0, targetPath: '/deposit' },
  { id: 'mo-profit-50', periodType: 'month', metric: 'profit', target: 50, name: '累计盈利50次', subtitle: '积小胜为大胜，稳定盈利能力', reward: 20.0, targetPath: '/positions' },
  { id: 'mo-profit-100', periodType: 'month', metric: 'profit', target: 100, name: '累计盈利100次', subtitle: '见证策略模型在波动中的有效性', reward: 50.0, targetPath: '/positions' },
  { id: 'mo-profit-300', periodType: 'month', metric: 'profit', target: 300, name: '累计盈利300次', subtitle: '用极致的胜率印证顶级交易实力', reward: 80.0, targetPath: '/positions' },
  { id: 'mo-cat-forex-2000', periodType: 'month', metric: 'categoryVolume', target: 2000, name: '外汇累计交易2000USD', subtitle: '体验全球最大流动性市场', reward: 14.0, targetPath: '/trading?code=EURUSD' },
  { id: 'mo-cat-index-2000', periodType: 'month', metric: 'categoryVolume', target: 2000, name: '指数累计交易2000USD', subtitle: '交易宏观风向标，捕捉核心资产趋势', reward: 14.0, targetPath: '/trading?code=NAS100' },
  { id: 'mo-cat-commodity-2000', periodType: 'month', metric: 'categoryVolume', target: 2000, name: '商品累计交易2000USD', subtitle: '跨资产配置，体验黄金与原油魅力', reward: 14.0, targetPath: '/trading?code=XAUUSD' },
  { id: 'mo-cat-stock-2000', periodType: 'month', metric: 'categoryVolume', target: 2000, name: '股票累计交易2000USD', subtitle: '操盘热门个股，体验股市交易逻辑', reward: 14.0, targetPath: '/trading?code=AAPL' },
  { id: 'mo-cat-crypto-2000', periodType: 'month', metric: 'categoryVolume', target: 2000, name: '加密货币累计交易2000USD', subtitle: '捕捉数字资产高弹性红利', reward: 14.0, targetPath: '/trading?code=BTCUSD' },
];

const CHALLENGE_MONTHLY_POOL = 600;

/** 本地空态：全部任务未开始（进度 0，无任何伪造的领取/入账状态） */
export const getChallengeRuntimeLocal = (): ChallengeRuntime => {
  const build = (periodType: ChallengePeriodKey): ChallengePeriodBlock => ({
    tasks: CHALLENGE_TASK_DEFS.filter(task => task.periodType === periodType).map(task => ({
      ...task,
      progress: 0,
      completed: false,
      status: 'todo' as ChallengeTaskStatus
    })),
    claimedTotal: 0,
    resetAt: '',
    countdown: { days: 0, hours: 0, totalMs: 0 }
  });
  return {
    enabled: true,
    unlocked: false,
    rewardPool: CHALLENGE_MONTHLY_POOL,
    weekly: build('week'),
    monthly: build('month')
  };
};

// GET /user/challenge/tasks：解锁状态 + 周/月任务进度 + 倒计时 + 领取汇总
export const fetchChallengeRuntime = async (): Promise<ChallengeRuntime | null> => {
  try {
    const response = await apiClient.get('/user/challenge/tasks');
    const payload = extractData<ChallengeRuntime>(response);
    if (!payload?.weekly?.tasks?.length || !payload?.monthly?.tasks?.length) return null;
    return payload;
  } catch {
    return null;
  }
};

// POST /user/challenge/tasks/:period/:id/claim：服务端校验达成状态并发放赠金
export const claimChallengeTaskApi = async (periodType: ChallengePeriodKey, taskId: string): Promise<boolean> => {
  try {
    const response = await apiClient.post(`/user/challenge/tasks/${periodType}/${taskId}/claim`);
    return isSuccessResponse(response);
  } catch {
    return false;
  }
};

/** 活动入口卡替换判断：新手任务完成后解锁（接口不可用时返回 false） */
export const fetchChallengeUnlocked = async (): Promise<boolean> => {
  const runtime = await fetchChallengeRuntime();
  return Boolean(runtime?.enabled && runtime?.unlocked);
};
