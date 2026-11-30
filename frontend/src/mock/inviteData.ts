// 邀请好友演示数据层：localStorage 版本化状态 + 层级奖励领取状态机
// 层级规则：LV1 入金≥50 & 交易≥5 笔 → 5 USD；LV2 200/30 → 25 USD；LV3 500/100 → 80 USD

export const STATE_VERSION = 2;

export const INVITE_CODE = 'LYSDX';
export const INVITE_LINK = `https://www.jpmtrading.com/r/${INVITE_CODE}`;

export const LEVEL_REWARDS: Record<number, number> = { 1: 5, 2: 25, 3: 80 };
export const LEVEL_RULES = [
  { level: 1, deposit: 50, trades: 5 },
  { level: 2, deposit: 200, trades: 30 },
  { level: 3, deposit: 500, trades: 100 },
] as const;

export type InviteFriendStatus = 'in_progress' | 'claimable' | 'completed';

export interface InviteFriendDef {
  id: string;
  nickname: string;
  depositCurrent: number;
  depositTarget: number;
  tradeCurrent: number;
  tradeTarget: number;
  claimedLevels: number[];
}

export interface InviteFriendView extends InviteFriendDef {
  /** 当前层级标签（未达标时显示正在冲击的 LV1） */
  displayLevel: number;
  status: InviteFriendStatus;
  /** 已达成但未领取的最高层级（0 表示无） */
  claimableLevel: number;
  claimableReward: number | null;
  totalEarned: number;
}

export interface TradeFriendDef {
  id: string;
  nickname: string;
  totalRebate: number;
  weekRebate: number;
  monthRebate: number;
}

export interface InviteSummary {
  /** 已发放到交易账户 */
  issuedTotal: number;
  /** 累计邀请奖励 */
  inviteTotal: number;
  /** 累计返佣奖励 */
  rebateTotal: number;
  /** 待结算金额 */
  pendingTotal: number;
  /** 总累计奖励 */
  grandTotal: number;
}

export interface InviteRuntime {
  summary: InviteSummary;
  friends: InviteFriendView[];
  tradeFriends: TradeFriendDef[];
}

const DEFAULT_SUMMARY: InviteSummary = {
  issuedTotal: 700,
  inviteTotal: 500,
  rebateTotal: 500,
  pendingTotal: 300,
  grandTotal: 1000,
};

// 演示好友：前三个与原型一致（进行中 / 待领取 / 全部达成），共 10 人
const DEFAULT_FRIENDS: InviteFriendDef[] = [
  { id: 'inv-01', nickname: '星辰', depositCurrent: 10, depositTarget: 50, tradeCurrent: 5, tradeTarget: 5, claimedLevels: [] },
  { id: 'inv-02', nickname: 'Kai', depositCurrent: 300, depositTarget: 200, tradeCurrent: 32, tradeTarget: 30, claimedLevels: [1] },
  { id: 'inv-03', nickname: 'Mia', depositCurrent: 500, depositTarget: 500, tradeCurrent: 100, tradeTarget: 100, claimedLevels: [1, 2, 3] },
  { id: 'inv-04', nickname: '阿杰', depositCurrent: 45, depositTarget: 50, tradeCurrent: 4, tradeTarget: 5, claimedLevels: [] },
  { id: 'inv-05', nickname: 'Luna', depositCurrent: 120, depositTarget: 200, tradeCurrent: 12, tradeTarget: 30, claimedLevels: [1] },
  { id: 'inv-06', nickname: 'Leo', depositCurrent: 60, depositTarget: 50, tradeCurrent: 6, tradeTarget: 5, claimedLevels: [] },
  { id: 'inv-07', nickname: '小鹿', depositCurrent: 550, depositTarget: 500, tradeCurrent: 120, tradeTarget: 100, claimedLevels: [1, 2] },
  { id: 'inv-08', nickname: 'Nina', depositCurrent: 260, depositTarget: 200, tradeCurrent: 35, tradeTarget: 30, claimedLevels: [] },
  { id: 'inv-09', nickname: '大山', depositCurrent: 210, depositTarget: 200, tradeCurrent: 33, tradeTarget: 30, claimedLevels: [1, 2] },
  { id: 'inv-10', nickname: 'Yuki', depositCurrent: 500, depositTarget: 500, tradeCurrent: 100, tradeTarget: 100, claimedLevels: [1, 2, 3] },
];

const DEFAULT_TRADE_FRIENDS: TradeFriendDef[] = [
  { id: 'reb-01', nickname: '星辰', totalRebate: 1000, weekRebate: 500, monthRebate: 500 },
  { id: 'reb-02', nickname: 'Mia', totalRebate: 500, weekRebate: 200, monthRebate: 300 },
  { id: 'reb-03', nickname: 'Leo', totalRebate: 800, weekRebate: 200, monthRebate: 500 },
  { id: 'reb-04', nickname: '阿杰', totalRebate: 350, weekRebate: 120, monthRebate: 180 },
];

interface StoredState {
  version: number;
  claimedMap: Record<string, number[]>;
  summary: InviteSummary;
}

const STORAGE_KEY = 'inviteState';

// 由原始进度推导视图字段（层级达成 / 待领取 / 累计获得）
function deriveView(friend: InviteFriendDef, claimedLevels: number[]): InviteFriendView {
  const achieved = LEVEL_RULES.reduce(
    (acc, rule) => (friend.depositCurrent >= rule.deposit && friend.tradeCurrent >= rule.trades ? rule.level : acc),
    0,
  );
  const claimableLevel = LEVEL_RULES.reduce(
    (acc, rule) => (achieved >= rule.level && !claimedLevels.includes(rule.level) ? Math.max(acc, rule.level) : acc),
    0,
  );
  const status: InviteFriendStatus = claimableLevel > 0
    ? 'claimable'
    : achieved >= 3 ? 'completed' : 'in_progress';
  return {
    ...friend,
    claimedLevels,
    displayLevel: Math.max(achieved, 1),
    status,
    claimableLevel,
    claimableReward: claimableLevel > 0 ? LEVEL_REWARDS[claimableLevel] : null,
    totalEarned: claimedLevels.reduce((sum, lv) => sum + (LEVEL_REWARDS[lv] ?? 0), 0),
  };
}

function loadState(): StoredState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredState;
      if (parsed.version === STATE_VERSION) return parsed;
    }
  } catch {
    // 损坏数据走重置
  }
  const fresh: StoredState = {
    version: STATE_VERSION,
    claimedMap: Object.fromEntries(DEFAULT_FRIENDS.map(f => [f.id, f.claimedLevels])),
    summary: { ...DEFAULT_SUMMARY },
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  return fresh;
}

function saveState(state: StoredState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function getInviteRuntime(): InviteRuntime {
  const state = loadState();
  return {
    summary: state.summary,
    friends: DEFAULT_FRIENDS.map(f => deriveView(f, state.claimedMap[f.id] ?? [])),
    tradeFriends: DEFAULT_TRADE_FRIENDS,
  };
}

/** 领取指定好友的层级奖励；成功返回奖励金额，无待领返回 null */
export function claimInviteReward(friendId: string): number | null {
  const state = loadState();
  const friend = DEFAULT_FRIENDS.find(f => f.id === friendId);
  if (!friend) return null;
  const view = deriveView(friend, state.claimedMap[friendId] ?? []);
  if (view.claimableLevel === 0) return null;
  const reward = LEVEL_REWARDS[view.claimableLevel];
  state.claimedMap[friendId] = [...(state.claimedMap[friendId] ?? []), view.claimableLevel];
  state.summary = {
    ...state.summary,
    issuedTotal: state.summary.issuedTotal + reward,
    inviteTotal: state.summary.inviteTotal + reward,
    grandTotal: state.summary.grandTotal + reward,
  };
  saveState(state);
  return reward;
}
