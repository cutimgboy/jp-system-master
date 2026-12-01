import type { UserMessage } from './types';

/** APP 跳转页 → Web 路由回退映射（与后端 notification-jump.ts APP_TO_WEB_JUMP 保持一致） */
const APP_TO_WEB_JUMP: Record<string, string> = {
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

/** 站内信跳转目标（消息中心与即时提醒共用）：优先后台配置的 Web 路由，其次按 APP 跳转页映射 */
export function resolveMessageTarget(item: UserMessage): string | null {
  const params = (item.jumpParams ?? {}) as Record<string, unknown>;
  const webPage = item.jumpPageWeb;
  // none = 后台显式配置为不跳转
  if (webPage === 'none') return null;
  const base = webPage || APP_TO_WEB_JUMP[item.jumpPage ?? ''] || null;
  if (!base) return null;
  if (base === '/trade' && typeof params.code === 'string' && params.code) {
    return `/trade?symbol=${encodeURIComponent(params.code)}`;
  }
  return base;
}
