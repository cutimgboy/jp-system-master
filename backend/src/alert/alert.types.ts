/**
 * 后台事件通知类型定义（Telegram/飞书双渠道统一入口）
 */

/** 告警级别：P0 立即处理 / P1 5分钟内 / P2 可聚合 */
export type AlertLevel = 'P0' | 'P1' | 'P2';

/** 渠道标识 */
export type AlertChannel = 'telegram' | 'feishu';

/**
 * 后台告警事件（业务方通过 StaffAlertService.emit 投递）
 */
export interface AdminAlertEvent {
  /** 事件唯一 ID（emit 内 normalize 生成：sha1(module|eventType|dedupKey)） */
  eventId: string;
  /** 业务模块：quote/funds/reviews/service/community/message/system/market/users/orders/campaigns/rebates/frontend_config/analytics */
  module: string;
  /** 事件类型：如 fx.update-fail、quote.disconnect */
  eventType: string;
  /** 级别 */
  level: AlertLevel;
  /** 标题 */
  title: string;
  /** 摘要 */
  summary: string;
  /** 附加数据（发送时统一脱敏，落库原样保存） */
  payload: Record<string, unknown>;
  /** 业务去重键（缺省用 eventType） */
  dedupKey: string;
  /** 去重窗口（秒），缺省按级别 P0=300/P1=600/P2=1800 */
  dedupWindowSec?: number;
  /** 恢复指向的原事件 dedupKey（存在时本条为恢复通知，不走去重） */
  recoverOf?: string;
  /** 事件发生时间 */
  occurredAt: Date;
  /** 管理端深链（缺省按 module 走默认映射） */
  deepLink?: string;
  /** 是否需要审批动作（影响按钮文案） */
  needApproval?: boolean;
  /** @ 需要处理的角色键列表（渲染时翻译成角色中文名） */
  mentionRoles?: string[];
}

/**
 * 模块 → 管理端默认深链映射（事件未显式传 deepLink 时使用）
 */
export const MODULE_DEFAULT_LINKS: Record<string, string> = {
  quote: '/trade-monitor',
  reviews: '/reviews/approvals',
  funds: '/assets/exchange-rates',
  service: '/service-chat',
  community: '/feedback',
  message: '/messages/records',
  system: '/system/accounts',
  market: '/market/quotes',
  users: '/users',
  orders: '/order-management',
  campaigns: '/campaigns/newbie',
  rebates: '/rebates',
  frontend_config: '/frontend-config/leaderboards',
  analytics: '/analytics/overview',
};

/** 各级别默认去重窗口（秒） */
export const LEVEL_DEDUP_WINDOWS: Record<AlertLevel, number> = {
  P0: 300,
  P1: 600,
  P2: 1800,
};
