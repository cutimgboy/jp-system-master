// 打卡签到：本月日历挑战数据（奖励为 USD 赠金，按月重置）
// 状态以服务端为准：本地仅提供"空态"运行时兜底，不做任何本地成功态写入
import { apiClient, extractData, isSuccessResponse } from '../utils/api';

export type CheckinRewardStatus = 'claimed' | 'claimable' | 'todo';

export interface CheckinRewardDef {
  id: string;
  name: string; // i18n key：奖励名称
  subtitle: string; // i18n key：奖励说明
  target: number; // 目标打卡天数（本月全部打卡 = 当月天数）
  reward: number; // 奖励金额（USD）
}

// 四档奖励（target = 0 表示"本月全部打卡"，运行时取当月实际天数）
export const CHECKIN_REWARDS: CheckinRewardDef[] = [
  { id: 'checkin-7', name: '累计签到7天', subtitle: '小试牛刀，建立日常看盘好习惯', target: 7, reward: 1.0 },
  { id: 'checkin-14', name: '累计签到14天', subtitle: '渐入佳境，培养每日盯盘好习惯', target: 14, reward: 2.0 },
  { id: 'checkin-25', name: '累计签到25天', subtitle: '坚持到底，让自律成为盈利基石', target: 25, reward: 3.0 },
  { id: 'checkin-full', name: '本月全部打卡', subtitle: '满勤王者，解锁本月最高全勤奖', target: 0, reward: 5.0 }
];

export interface CheckinRuntime {
  year: number;
  month: number; // 1-12
  daysInMonth: number;
  today: number; // 今日"日"
  firstWeekday: number; // 1 号星期（0=周日）
  checkedDays: number[];
  checkedCount: number;
  claimedIds: string[];
  lastMakeupDate: string;
  /** 服务端：今日补签次数是否已用完 */
  makeupUsedToday?: boolean;
  /** 服务端：补签资格是否已解锁（已完成 ≥1 笔真实交易） */
  makeupUnlocked?: boolean;
  rewards: Array<CheckinRewardDef & {
    status: CheckinRewardStatus;
    progressTarget: number; // 实际目标天数（全勤档 = 当月天数）
  }>;
}

// 空态运行时：未加载到服务端数据前的中性展示（全部未打卡/未入账，不伪造任何成功态）
export const createEmptyCheckinRuntime = (now: Date = new Date()): CheckinRuntime => {
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    daysInMonth,
    today: now.getDate(),
    firstWeekday: new Date(now.getFullYear(), now.getMonth(), 1).getDay(),
    checkedDays: [],
    checkedCount: 0,
    claimedIds: [],
    lastMakeupDate: '',
    makeupUsedToday: false,
    makeupUnlocked: false,
    rewards: CHECKIN_REWARDS.map(def => ({
      ...def,
      status: 'todo' as CheckinRewardStatus,
      progressTarget: def.target === 0 ? daysInMonth : def.target
    }))
  };
};

// ── 后端接口（状态以服务端为准，失败由页面如实报错）──
// GET /user/checkin/runtime：服务端打卡运行时（奖励金额以服务端配置为准）
interface CheckinApiRuntime {
  month: string; // 'YYYY-MM'
  daysInMonth: number;
  today: number;
  checkedDays: number[];
  checkedCount: number;
  claimedIds: string[];
  lastMakeupDate: string;
  makeupUsedToday?: boolean;
  makeupUnlocked?: boolean;
  rewards: Array<{
    id: string;
    name: string;
    subtitle: string;
    reward: number;
    status: CheckinRewardStatus;
    progressTarget: number;
  }>;
}

const toRuntime = (payload: CheckinApiRuntime | null): CheckinRuntime | null => {
  if (!payload?.month || !Array.isArray(payload.rewards) || payload.rewards.length === 0) return null;
  const [y, m] = payload.month.split('-').map(Number);
  if (!y || !m) return null;
  const defById = new Map(CHECKIN_REWARDS.map(def => [def.id, def]));
  return {
    year: y,
    month: m,
    daysInMonth: payload.daysInMonth ?? new Date(y, m, 0).getDate(),
    today: payload.today,
    firstWeekday: new Date(y, m - 1, 1).getDay(),
    checkedDays: [...(payload.checkedDays ?? [])].sort((a, b) => a - b),
    checkedCount: payload.checkedCount ?? (payload.checkedDays ?? []).length,
    claimedIds: payload.claimedIds ?? [],
    lastMakeupDate: payload.lastMakeupDate ?? '',
    makeupUsedToday: Boolean(payload.makeupUsedToday),
    makeupUnlocked: Boolean(payload.makeupUnlocked),
    rewards: payload.rewards.map(remote => {
      const def = defById.get(remote.id);
      return {
        ...(def ?? { ...remote, target: 0 } as CheckinRewardDef),
        id: remote.id,
        name: remote.name || def?.name || remote.id,
        subtitle: remote.subtitle || def?.subtitle || '',
        reward: typeof remote.reward === 'number' ? remote.reward : def?.reward ?? 0,
        status: remote.status,
        progressTarget: remote.progressTarget,
      };
    })
  };
};

// 接口操作结果：ok=false 表示请求失败/业务失败，页面据此如实报错
export interface CheckinActionResult {
  ok: boolean;
  runtime: CheckinRuntime | null;
}

export const fetchCheckinRuntimeApi = async (): Promise<CheckinRuntime | null> => {
  try {
    const response = await apiClient.get('/user/checkin/runtime');
    return toRuntime(extractData<CheckinApiRuntime>(response));
  } catch {
    return null;
  }
};

// POST /user/checkin/checkin：今日打卡（服务端返回最新运行时）
export const doCheckinApi = async (): Promise<CheckinActionResult> => {
  try {
    const response = await apiClient.post('/user/checkin/checkin');
    const ok = isSuccessResponse(response);
    return { ok, runtime: ok ? toRuntime(extractData<CheckinApiRuntime>(response)) : null };
  } catch {
    return { ok: false, runtime: null };
  }
};

// POST /user/checkin/makeup { day }：补签（每天限 1 次，需完成 1 笔真实交易）
export const makeupCheckinApi = async (day: number): Promise<CheckinActionResult> => {
  try {
    const response = await apiClient.post('/user/checkin/makeup', { day });
    const ok = isSuccessResponse(response);
    return { ok, runtime: ok ? toRuntime(extractData<CheckinApiRuntime>(response)) : null };
  } catch {
    return { ok: false, runtime: null };
  }
};

// POST /user/checkin/rewards/:id/claim：领取档位奖励（服务端发放赠金并返回最新运行时）
export const claimCheckinRewardApi = async (rewardId: string): Promise<CheckinActionResult> => {
  try {
    const response = await apiClient.post(`/user/checkin/rewards/${rewardId}/claim`);
    const ok = isSuccessResponse(response);
    if (!ok) return { ok: false, runtime: null };
    const runtime = extractData<{ runtime: CheckinApiRuntime }>(response)?.runtime;
    return { ok: true, runtime: toRuntime(runtime ?? null) };
  } catch {
    return { ok: false, runtime: null };
  }
};
