/**
 * 推送跳转页配置：APP 与 Web 两套前端页面不一致，需分别配置。
 * APP 仍用 jump_page（notification-admin.controller 的 JUMP_PAGE_LABEL 枚举）；
 * Web 用 jump_page_web 存 Web 端路由（与 web/src/App.tsx 已实现路由对齐）。
 */
export const WEB_JUMP_ROUTES: Array<{ value: string; label: string }> = [
  { value: '', label: '按 APP 跳转页自动映射' },
  { value: 'none', label: '不跳转（仅查看消息）' },
  { value: '/', label: 'Web 首页' },
  { value: '/markets', label: '行情列表' },
  { value: '/trade', label: '交易页（可配 jumpParams.code 定位品种）' },
  { value: '/funds', label: '资金账户（充值/提现/资金流水）' },
  { value: '/campaigns', label: '活动中心' },
  { value: '/campaigns?tab=newbie', label: '活动中心 · 新手任务' },
  { value: '/campaigns?tab=challenge', label: '活动中心 · 交易挑战' },
  { value: '/campaigns?tab=checkin', label: '活动中心 · 每日签到' },
  { value: '/campaigns?tab=invite', label: '活动中心 · 邀请好友' },
  { value: '/campaigns?tab=rebate', label: '活动中心 · 返佣明细' },
  { value: '/leaderboard', label: '排行榜' },
  { value: '/support', label: '在线客服' },
  { value: '/me', label: '我的账户' },
  { value: '/account-open', label: '开户' },
  { value: '/settings', label: '设置' },
];

export const WEB_JUMP_LABEL: Record<string, string> = Object.fromEntries(
  WEB_JUMP_ROUTES.filter((item) => item.value && item.value !== 'none').map((item) => [item.value, item.label]),
);

/** APP 跳转页 → Web 路由默认映射（未单独配置 Web 跳转时使用） */
export const APP_TO_WEB_JUMP: Record<string, string> = {
  home: '/',
  market: '/markets',
  trade: '/trade',
  orders: '/trade',
  assets: '/funds',
  deposit: '/funds',
  withdraw: '/funds',
  invite: '/campaigns?tab=invite',
  newbie: '/campaigns?tab=newbie',
  challenge: '/campaigns?tab=challenge',
  checkin: '/campaigns?tab=checkin',
  rebate: '/campaigns?tab=rebate',
  kyc: '/account-open',
  'profile/security': '/settings',
};

/** 解析 Web 跳转：优先模板显式配置，缺省按 APP 跳转页映射；返回 null 表示不跳转 */
export function resolveWebJumpPage(
  jumpPageWeb: string | null | undefined,
  jumpPage: string | null | undefined,
): string | null {
  if (jumpPageWeb === 'none') return null;
  if (jumpPageWeb) return jumpPageWeb;
  return APP_TO_WEB_JUMP[jumpPage ?? ''] ?? null;
}

/** 校验 Web 跳转路由是否合法（''=按 APP 映射，'none'=不跳转） */
export function isValidWebJumpPage(value: string): boolean {
  return value === '' || value === 'none' || WEB_JUMP_LABEL[value] !== undefined;
}
