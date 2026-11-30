// 新手启航计划：任务定义与运行时（奖励以 USD 计，状态以服务端为准，本地仅提供中性空态兜底）
import { apiClient, extractData, isSuccessResponse } from '../utils/api';
import { track } from '../utils/track';

export type NewbieCategoryKey = 'account' | 'interaction' | 'demo' | 'deposit' | 'real';

export interface NewbieTaskDef {
  id: string;
  category: NewbieCategoryKey;
  name: string; // i18n key：任务名称
  subtitle: string; // i18n key：副标题文案
  reward: number; // 奖励金额（USD）
  target: string; // "去完成"跳转路由
}

export interface NewbieCategoryDef {
  key: NewbieCategoryKey;
  nameKey: string; // i18n key：类目名
  cumulativeReward: number; // 里程碑累计奖励（+8/+17/+30/+300/+500）
}

export const NEWBIE_TOTAL_REWARD = 500;
export const NEWBIE_ACTIVITY_DAYS = 30;

// 五大任务类目（cumulativeReward 为进度条里程碑累计值）
export const NEWBIE_CATEGORIES: NewbieCategoryDef[] = [{
  key: 'account',
  nameKey: '开户',
  cumulativeReward: 8
}, {
  key: 'interaction',
  nameKey: '新手互动',
  cumulativeReward: 17
}, {
  key: 'demo',
  nameKey: '模拟交易',
  cumulativeReward: 30
}, {
  key: 'deposit',
  nameKey: '入金',
  cumulativeReward: 300
}, {
  key: 'real',
  nameKey: '真实交易',
  cumulativeReward: 500
}];

// 全量任务清单（与产品任务明细表一一对应）
export const NEWBIE_TASKS: NewbieTaskDef[] = [
  // —— 开户（5 项，合计 8.00）——跳转到开户流程对应步骤页，需完成该步骤流程
  { id: 'account-profile', category: 'account', name: '完善个人信息', subtitle: '保障账户安全，完成基础身份构建', reward: 1.0, target: '/account-open?step=personal' },
  { id: 'account-finance', category: 'account', name: '完善财务信息', subtitle: '评估风险偏好，为您推荐合适的资产', reward: 1.0, target: '/account-open?step=employment' },
  { id: 'account-risk', category: 'account', name: '完善风险评估', subtitle: '了解您的交易习惯，匹配专属服务', reward: 1.0, target: '/account-open?step=suitability' },
  { id: 'account-identity', category: 'account', name: '完成身份验证', subtitle: '监管合规要求，保障您的资金安全', reward: 2.0, target: '/account-open?step=identity' },
  { id: 'account-address', category: 'account', name: '完成地址验证', subtitle: '完善最后一步，即刻解锁真实账户', reward: 3.0, target: '/account-open?step=address' },
  // —— 新手互动（4 项，合计 9.00）——
  { id: 'interact-install', category: 'interaction', name: '添加桌面APP', subtitle: '一键直达，随时随地把握行情', reward: 1.0, target: '/install-app' },
  { id: 'interact-share', category: 'interaction', name: '对外分享APP', subtitle: '邀请好友同体验，共享专属乐趣', reward: 1.0, target: '/profile?share=app' },
  { id: 'interact-invite', category: 'interaction', name: '对外邀请好友', subtitle: '组织您的交易圈，好友入金享更多奖励', reward: 5.0, target: '/invite' },
  { id: 'interact-first-profit', category: 'interaction', name: '对外晒盈利订单', subtitle: '晒出高光时刻，展现您的交易实力', reward: 2.0, target: '/positions' },
  // —— 模拟交易（9 项，合计 13.00）——
  { id: 'demo-count-1', category: 'demo', name: '模拟交易1笔', subtitle: '零风险试水，体验真实市场流动性', reward: 1.0, target: '/trading' },
  { id: 'demo-count-10', category: 'demo', name: '模拟交易10笔', subtitle: '熟悉下单流程，建立交易手感', reward: 1.0, target: '/trading' },
  { id: 'demo-count-50', category: 'demo', name: '模拟交易50笔', subtitle: '进阶熟手操作，告别手忙脚乱', reward: 1.0, target: '/trading' },
  { id: 'demo-profit-20', category: 'demo', name: '模拟交易盈利20笔', subtitle: '验证交易策略，体验盈利的成就感', reward: 5.0, target: '/positions' },
  { id: 'demo-first-gold', category: 'demo', name: '模拟交易第一笔黄金', subtitle: '体验避险资产，把握黄金市场脉搏', reward: 1.0, target: '/trading?code=XAUUSD' },
  { id: 'demo-first-index', category: 'demo', name: '模拟交易第一笔指数', subtitle: '交易大盘风向，捕捉宏观市场波动', reward: 1.0, target: '/trading?code=NAS100' },
  { id: 'demo-first-stock', category: 'demo', name: '模拟交易第一笔股票', subtitle: '操盘热门个股，体验基本面交易逻辑', reward: 1.0, target: '/trading?code=AAPL' },
  { id: 'demo-first-forex', category: 'demo', name: '模拟交易第一笔外汇', subtitle: '全球最大市场，体验24小时汇率交易', reward: 1.0, target: '/trading?code=EURUSD' },
  { id: 'demo-first-crypto', category: 'demo', name: '模拟交易第一笔加密货币', subtitle: '体验高波动品种，测试您的风险能力', reward: 1.0, target: '/trading?code=BTCUSD' },
  // —— 入金（7 项，合计 270.00）——
  { id: 'deposit-bank', category: 'deposit', name: '添加银行账户', subtitle: '绑定安全出入金通道，资金流转无忧', reward: 5.0, target: '/my-bank' },
  { id: 'deposit-first-50', category: 'deposit', name: '单笔入金50USD', subtitle: '极速门槛入金，开启真实交易资格', reward: 10.0, target: '/deposit' },
  { id: 'deposit-first-100', category: 'deposit', name: '单笔入金100USD', subtitle: '完成基础入金，解锁更高杠杆与权限', reward: 20.0, target: '/deposit' },
  { id: 'deposit-first-500', category: 'deposit', name: '单笔入金500USD', subtitle: '进阶资金配置，享受更优交易成本', reward: 55.0, target: '/deposit' },
  { id: 'deposit-first-1000', category: 'deposit', name: '单笔入金1000USD', subtitle: '尊享VIP体验，获取专属深度研报', reward: 100.0, target: '/deposit' },
  { id: 'deposit-total-200', category: 'deposit', name: '累计入金200USD', subtitle: '建立高频资金流转习惯', reward: 30.0, target: '/deposit' },
  { id: 'deposit-total-5000', category: 'deposit', name: '累计入金5000USD', subtitle: '高频资金运转，活跃交易实力', reward: 50.0, target: '/deposit' },
  // —— 真实交易（12 项，合计 200.00）——
  { id: 'real-first-forex', category: 'real', name: '真实交易首次外汇≥5USD', subtitle: '体验全球外汇，迈出真实交易第一步', reward: 5.0, target: '/trading?code=EURUSD' },
  { id: 'real-first-index', category: 'real', name: '真实交易首次指数≥5USD', subtitle: '把握宏观趋势，交易全球核心指数', reward: 5.0, target: '/trading?code=NAS100' },
  { id: 'real-first-commodity', category: 'real', name: '真实交易首次商品≥5USD', subtitle: '资产多元配置，体验大宗商品波动', reward: 5.0, target: '/trading?code=XAUUSD' },
  { id: 'real-first-crypto', category: 'real', name: '真实交易首次加密货币≥5USD', subtitle: '捕捉数字资产红利，体验24小时收益', reward: 5.0, target: '/trading?code=BTCUSD' },
  { id: 'real-first-stock', category: 'real', name: '真实交易首次股票≥5USD', subtitle: '操盘热门个股，体验真实交易逻辑', reward: 5.0, target: '/trading?code=AAPL' },
  { id: 'real-profit-50', category: 'real', name: '真实交易单笔盈利50USD', subtitle: '验证交易策略，收获首笔真实利润', reward: 5.0, target: '/positions' },
  { id: 'real-profit-100', category: 'real', name: '真实交易单笔盈利100USD', subtitle: '稳定复利增长，体验真实盈利成就感', reward: 10.0, target: '/positions' },
  { id: 'real-profit-500', category: 'real', name: '真实交易单笔盈利500USD', subtitle: '展现卓越实力，拿下高额稳健奖励', reward: 50.0, target: '/positions' },
  { id: 'real-total-win-10', category: 'real', name: '真实交易累计盈利≥10笔', subtitle: '积小胜为大胜，验证持续盈利能力', reward: 30.0, target: '/positions' },
  { id: 'real-total-win-50', category: 'real', name: '真实交易累计盈利≥50笔', subtitle: '用大量数据复盘，建立你的交易体系', reward: 20.0, target: '/positions' },
  { id: 'real-winrate-50', category: 'real', name: '近20笔交易胜率≥50%', subtitle: '保持稳定手感，在市场波动中掌握主导权', reward: 10.0, target: '/positions' },
  { id: 'real-winrate-70', category: 'real', name: '近20笔交易胜率≥70%', subtitle: '精准狙击，展现极致的交易判断力', reward: 50.0, target: '/positions' }
];

// 任务状态以服务端为准：本地不维护演示状态，getNewbieTaskRuntime 仅提供"空态"中性兜底
// （全部任务未完成/未入账），不伪造可领取或已入账的任务数据。

export type NewbieTaskStatus = 'claimed' | 'claimable' | 'todo';

export interface NewbieTaskRuntime {
  tasks: Array<NewbieTaskDef & {
    status: NewbieTaskStatus;
  }>;
  claimedTotal: number; // 已入账奖励合计
  remainingReward: number; // 待领取奖励合计
  daysLeft: number; // 活动剩余天数
  // 各里程碑激活状态：该类目下有已入账任务即视为点亮
  activeMilestones: boolean[];
  progressPercent: number; // 进度条填充百分比（到最后一个点亮节点）
}

// 指定类目下待领取（可领未入账）的任务数：供任务页红点与"我的"页提示文案
export const getClaimableCountByCategory = (runtime: NewbieTaskRuntime, category: NewbieCategoryKey): number =>
  runtime.tasks.filter(task => task.category === category && task.status === 'claimable').length;

// 是否存在任意待领取奖励
export const hasClaimableReward = (runtime: NewbieTaskRuntime): boolean =>
  runtime.tasks.some(task => task.status === 'claimable');

// 汇总页面所需的运行时数据（中性空态：全部任务待完成）
export const getNewbieTaskRuntime = (): NewbieTaskRuntime => {
  const tasks = NEWBIE_TASKS.map(task => ({
    ...task,
    status: 'todo' as NewbieTaskStatus
  }));
  const activeMilestones = NEWBIE_CATEGORIES.map(() => false);
  return {
    tasks,
    claimedTotal: 0,
    remainingReward: NEWBIE_TOTAL_REWARD,
    daysLeft: NEWBIE_ACTIVITY_DAYS,
    activeMilestones,
    progressPercent: 0
  };
};

// ── 后端接口（任务状态以服务端为准，失败由页面如实报错）──
// GET /user/newbie/tasks：返回任务状态/奖励配置/领取汇总（奖励金额以服务端配置为准）
interface NewbieApiRuntime {
  enabled: boolean;
  tasks: Array<{ id: string; category: NewbieCategoryKey; reward: number; status: NewbieTaskStatus }>;
  claimedTotal: number;
  remainingReward: number;
  totalReward: number;
  daysLeft: number;
}

export const fetchNewbieTaskRuntime = async (): Promise<NewbieTaskRuntime | null> => {
  try {
    const response = await apiClient.get('/user/newbie/tasks');
    const payload = extractData<NewbieApiRuntime>(response);
    if (!payload?.tasks?.length) return null;
    const remoteById = new Map(payload.tasks.map(task => [task.id, task]));
    const tasks = NEWBIE_TASKS.map(task => {
      const remote = remoteById.get(task.id);
      return {
        ...task,
        reward: typeof remote?.reward === 'number' ? remote.reward : task.reward,
        status: remote?.status ?? 'todo'
      };
    });
    const activeMilestones = NEWBIE_CATEGORIES.map(category =>
      tasks.some(t => t.category === category.key && t.status === 'claimed'));
    const lastActiveIndex = activeMilestones.reduce((last, active, index) => (active ? index : last), -1);
    return {
      tasks,
      claimedTotal: payload.claimedTotal ?? 0,
      remainingReward: payload.remainingReward ?? Math.max(0, NEWBIE_TOTAL_REWARD - (payload.claimedTotal ?? 0)),
      daysLeft: payload.daysLeft ?? 0,
      activeMilestones,
      progressPercent: lastActiveIndex < 0 ? 0 : 10 + lastActiveIndex * 20
    };
  } catch {
    return null;
  }
};

// POST /user/newbie/tasks/:id/claim：服务端校验达成状态并发放赠金
export const claimNewbieTaskApi = async (taskId: string): Promise<boolean> => {
  try {
    const response = await apiClient.post(`/user/newbie/tasks/${taskId}/claim`);
    return isSuccessResponse(response);
  } catch {
    return false;
  }
};

// POST /user/interactions/report：互动行为上报（新手互动任务真实校验依据），fire-and-forget
// - app_install：添加到主屏幕（PWA appinstalled / standalone 模式 / 安装引导页确认）
// - app_share：对外分享 APP（分享APP分享卡任意分享动作成功后）
// - invite_share：邀请好友页邀请行为（复制邀请链接 / 二维码入口分享窗内执行动作）
// - profit_order_share：晒单分享（订单详情页点击「分享交易」即上报），refId 为被分享的订单号
export type InteractionEventType = 'app_install' | 'app_share' | 'invite_share' | 'profit_order_share';
export const reportInteraction = (eventType: InteractionEventType, refId?: string): void => {
  // 统一埋点通道：互动行为同步进入 event_track_di（转化看板数据底座）
  track(eventType, refId ? { ref_id: refId } : {});
  // 后端互动任务校验接口兼容期保留（新手互动任务达成判定依赖）
  void apiClient
    .post('/user/interactions/report', { eventType, refId })
    .catch(() => undefined);
};
