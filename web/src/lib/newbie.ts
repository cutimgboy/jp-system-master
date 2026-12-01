/** 新手任务中文元数据：与 APP 端 NEWBIE_TASKS 一一对应（奖励以服务端为准） */
export interface NewbieMeta {
  name: string;
  category: string;
  reward: number;
}

/** 新手启航计划节点（与 APP 端 NEWBIE_CATEGORIES 一致，cumulativeReward 为节点累计奖励） */
export const NEWBIE_CATEGORIES: Array<{ key: string; cumulativeReward: number }> = [
  { key: '开户', cumulativeReward: 8 },
  { key: '新手互动', cumulativeReward: 17 },
  { key: '模拟交易', cumulativeReward: 30 },
  { key: '入金', cumulativeReward: 300 },
  { key: '真实交易', cumulativeReward: 500 },
];

export const NEWBIE_TASK_META: Record<string, NewbieMeta> = {
  'account-profile': { name: '完善个人信息', category: '开户', reward: 1 },
  'account-finance': { name: '完善财务信息', category: '开户', reward: 1 },
  'account-risk': { name: '完善风险评估', category: '开户', reward: 1 },
  'account-identity': { name: '完成身份验证', category: '开户', reward: 2 },
  'account-address': { name: '完成地址验证', category: '开户', reward: 3 },
  'interact-install': { name: '添加桌面APP', category: '新手互动', reward: 1 },
  'interact-share': { name: '对外分享APP', category: '新手互动', reward: 1 },
  'interact-invite': { name: '对外邀请好友', category: '新手互动', reward: 5 },
  'interact-first-profit': { name: '对外晒盈利订单', category: '新手互动', reward: 2 },
  'demo-count-1': { name: '模拟交易1笔', category: '模拟交易', reward: 1 },
  'demo-count-10': { name: '模拟交易10笔', category: '模拟交易', reward: 1 },
  'demo-count-50': { name: '模拟交易50笔', category: '模拟交易', reward: 1 },
  'demo-profit-20': { name: '模拟交易盈利20笔', category: '模拟交易', reward: 5 },
  'demo-first-gold': { name: '模拟交易第一笔黄金', category: '模拟交易', reward: 1 },
  'demo-first-index': { name: '模拟交易第一笔指数', category: '模拟交易', reward: 1 },
  'demo-first-stock': { name: '模拟交易第一笔股票', category: '模拟交易', reward: 1 },
  'demo-first-forex': { name: '模拟交易第一笔外汇', category: '模拟交易', reward: 1 },
  'demo-first-crypto': { name: '模拟交易第一笔加密货币', category: '模拟交易', reward: 1 },
  'deposit-bank': { name: '添加银行账户', category: '入金', reward: 5 },
  'deposit-first-50': { name: '单笔入金50USD', category: '入金', reward: 10 },
  'deposit-first-100': { name: '单笔入金100USD', category: '入金', reward: 20 },
  'deposit-first-500': { name: '单笔入金500USD', category: '入金', reward: 55 },
  'deposit-first-1000': { name: '单笔入金1000USD', category: '入金', reward: 100 },
  'deposit-total-200': { name: '累计入金200USD', category: '入金', reward: 30 },
  'deposit-total-5000': { name: '累计入金5000USD', category: '入金', reward: 50 },
  'real-first-forex': { name: '真实交易首次外汇≥5USD', category: '真实交易', reward: 5 },
  'real-first-index': { name: '真实交易首次指数≥5USD', category: '真实交易', reward: 5 },
  'real-first-commodity': { name: '真实交易首次商品≥5USD', category: '真实交易', reward: 5 },
  'real-first-crypto': { name: '真实交易首次加密货币≥5USD', category: '真实交易', reward: 5 },
  'real-first-stock': { name: '真实交易首次股票≥5USD', category: '真实交易', reward: 5 },
  'real-profit-50': { name: '真实交易单笔盈利50USD', category: '真实交易', reward: 5 },
  'real-profit-100': { name: '真实交易单笔盈利100USD', category: '真实交易', reward: 10 },
  'real-profit-500': { name: '真实交易单笔盈利500USD', category: '真实交易', reward: 50 },
  'real-total-win-10': { name: '真实交易累计盈利≥10笔', category: '真实交易', reward: 30 },
  'real-total-win-50': { name: '真实交易累计盈利≥50笔', category: '真实交易', reward: 20 },
  'real-winrate-50': { name: '近20笔交易胜率≥50%', category: '真实交易', reward: 10 },
  'real-winrate-70': { name: '近20笔交易胜率≥70%', category: '真实交易', reward: 50 },
};

/** Web 端当前仅有部分模块，任务跳转统一收敛到已存在的聚合页面，避免 404 */
export function resolveNewbieTarget(taskId: string): string {
  if (taskId.startsWith('deposit')) return '/funds';
  if (taskId.startsWith('real-') || taskId.startsWith('demo-profit') || taskId === 'interact-first-profit') {
    return '/funds';
  }
  if (taskId.startsWith('demo-')) return '/trade';
  if (taskId.startsWith('account-')) return '/me';
  if (taskId.startsWith('interact-')) return '/me';
  return '/campaigns';
}
