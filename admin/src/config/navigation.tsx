import {
  Activity,
  BadgeDollarSign,
  ChartColumnBig,
  ClipboardCheck,
  CreditCard,
  Database,
  Headset,
  LineChart,
  MessagesSquare,
  MessageSquareText,
  Megaphone,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import { checkPerm } from '../utils/permissions';

export interface AdminNavItem {
  path: string;
  label: string;
  description: string;
  icon: typeof Users;
  /** RBAC 权限键（模块 :read），无字段默认可见 */
  permission?: string;
  children?: Array<{ path: string; label: string; description: string; permission?: string }>;
}

export const adminNavItems: AdminNavItem[] = [
  {
    path: '/market',
    label: '行情管理',
    description: '品种信息、交易配置、行情数据与交易日历维护',
    icon: LineChart,
    permission: 'market:read',
    children: [
      { path: '/market/instruments', label: '品种信息管理', description: '多语言名称、多语言 TDK、品种描述、FAQ 与交易时间维护', permission: 'market:read' },
      { path: '/market/trading-configs', label: '品种交易配置', description: '可交易开关、赔率、起投/最大金额、默认时长与报价源配置', permission: 'market:read' },
      { path: '/market/quotes', label: '品种行情数据', description: '各品种实时报价快照、报价源与失效状态监控', permission: 'market:read' },
      { path: '/market/holidays', label: '交易日历', description: '品种假期休市日期配置，全局或指定品种生效', permission: 'market:read' },
    ],
  },
  {
    path: '/users',
    label: '用户管理',
    description: '用户列表、开户资料、银行信息、资产与订单',
    icon: Users,
    permission: 'users:read',
  },
  {
    path: '/assets',
    label: '资产管理',
    description: '公司维度资产统计、出入金记录、资金明细与汇率管理',
    icon: Wallet,
    children: [
      { path: '/assets/overview', label: '资产总览', description: '全平台用户资产汇总统计与用户资产排行', permission: 'funds:read' },
      { path: '/assets/deposit-withdraw', label: '出入金记录', description: '全平台用户入金到账与出金打款记录', permission: 'funds:read' },
      { path: '/assets/fund-flows', label: '资金明细', description: '全平台资金流水查询：入金、出金、交易盈亏、赠金、返佣与调账', permission: 'funds:read' },
      { path: '/assets/exchange-rates', label: '汇率管理', description: '显示币种汇率定时获取、涨跌监控与历史明细对账', permission: 'system:read' },
    ],
  },
  {
    path: '/trade-monitor',
    label: '交易监控',
    description: '进行中订单实时结算监控：行情联动、断链处理与品种多空汇总',
    icon: Activity,
    permission: 'orders:read',
  },
  {
    path: '/order-management',
    label: '订单管理',
    description: '查看交易订单、账户类型和盈亏结果',
    icon: BadgeDollarSign,
    permission: 'orders:read',
  },
  {
    path: '/analytics',
    label: '数据中心',
    description: '用户转化看板：全链路漏斗、核心指标与埋点健康度',
    icon: ChartColumnBig,
    children: [
      { path: '/analytics/overview', label: '转化总览', description: '注册→开户→模拟→入金→真实→出金核心指标、日趋势、全链路漏斗与埋点健康度', permission: 'analytics:read' },
      { path: '/analytics/funnel', label: '转化漏斗', description: '分阶段转化率明细与语言维度下钻', permission: 'analytics:read' },
      { path: '/analytics/lifecycle', label: '生命周期分群', description: '阶段×指标矩阵热力表：人数、占比、周环比、停留时长、升级率与流失率', permission: 'analytics:read' },
      { path: '/analytics/retention', label: '留存与流失', description: '留存曲线、分层流失预警名单，一键送入群发或导出', permission: 'analytics:read' },
      { path: '/analytics/symbols', label: '交易品种分析', description: '品种占比、到期时长分布、单笔盈亏分布、多空方向、时段活跃与平台真实客损', permission: 'analytics:read' },
    ],
  },
  {
    path: '/campaigns',
    label: '活动管理',
    description: '新手启航、邀请好友、签到打卡的参与与奖励',
    icon: Megaphone,
    children: [
      { path: '/campaigns/newbie', label: '新手启航计划', description: '参与人员、任务进度与奖励明细管理', permission: 'campaigns:read' },
      { path: '/campaigns/invite', label: '邀请好友奖励', description: '参与邀请人、邀请数据与奖励明细管理', permission: 'campaigns:read' },
      { path: '/rebates', label: '交易返佣奖励', description: '好友交易客损返佣：参与用户、周结算明细与比例配置', permission: 'rebates:read' },
      { path: '/campaigns/checkin', label: '本月交易打卡挑战', description: '月度累计打卡档位、参与人员与奖励明细管理', permission: 'campaigns:read' },
      { path: '/campaigns/challenge', label: '交易进阶挑战', description: '周/月双周期交易任务、奖励池与参与用户管理', permission: 'campaigns:read' },
      { path: '/campaigns/ledger', label: '活动发放台账', description: '四类活动发放统一台账与返佣自动勾稽对账', permission: 'campaigns:read' },
    ],
  },
  {
    path: '/reviews',
    label: '审核管理',
    description: '身份认证、地址认证、入金、出金审核入口',
    icon: ClipboardCheck,
    permission: 'reviews:read',
    children: [
      { path: '/reviews/identity', label: '身份认证审核', description: '开户 KYC 材料审核，通过后方可发起出金', permission: 'reviews:read' },
      { path: '/reviews/address', label: '地址认证审核', description: '地址证明材料审核，前端暂支持跳过不阻塞出金', permission: 'reviews:read' },
      { path: '/reviews/deposit', label: '入金审核', description: 'Visa 收单回调监控与补账、退款、拒付处理', permission: 'reviews:read' },
      { path: '/reviews/withdraw', label: '出金审核', description: '出金申请审核，需先通过身份审核方可发起', permission: 'reviews:read' },
      { path: '/reviews/rebate', label: '交易返佣审核', description: '交易返佣每周结算单审核与发放', permission: 'reviews:read' },
      { path: '/reviews/approvals', label: '二级审批', description: '人工调账/入金补录/赠金发放/赠金扣减高危操作审批，通过后才执行', permission: 'reviews:read' },
      { path: '/reviews/reject-reasons', label: '驳回原因字典', description: '五类审核场景（入金/出金/返佣/KYC 身份/KYC 地址）驳回原因的多语言字典维护与启停', permission: 'reviews:read' },
    ],
  },
  {
    path: '/frontend-config',
    label: '前端数据配置',
    description: '排行榜与入金动态等前端展示数据配置',
    icon: Database,
    permission: 'frontend_config:read',
    children: [
      { path: '/frontend-config/leaderboards', label: '本周交易榜配置', description: '胜率榜/盈利榜/金额榜的榜单数据配置', permission: 'frontend_config:read' },
      { path: '/frontend-config/deposit-feed', label: '用户入金数据配置', description: '前端滚动展示的入金动态匿名数据配置', permission: 'frontend_config:read' },
      { path: '/frontend-config/countries', label: '开户国家配置', description: '开户国家白名单、持仓页币种切换与出入金最低额度配置', permission: 'frontend_config:read' },
      { path: '/frontend-config/hot-trades', label: '热门交易配置', description: 'APP 搜索页热门交易榜的展示品种、排序与启停配置', permission: 'frontend_config:read' },
      { path: '/frontend-config/learn', label: '学习中心', description: '官网 /learn 学习页文章与分类配置（SEO 引流内容运营）', permission: 'frontend_config:read' },
    ],
  },
  {
    path: '/payment-channels',
    label: '出入金渠道',
    description: '入金（Visa 信用卡收单）与出金（OCT 原卡退回）渠道参数配置',
    icon: CreditCard,
    permission: 'system:read',
  },
  {
    path: '/messages',
    label: '消息管理',
    description: '系统推送模板、发送记录与运营群发管理',
    icon: MessageSquareText,
    permission: 'message:read',
    children: [
      { path: '/messages/templates', label: '推送模板', description: '业务节点自动推送模板的多语言文案编辑、启停、频控与测试发送', permission: 'message:read' },
      { path: '/messages/records', label: '发送记录', description: '系统推送发送记录（业务触发/测试/群发）、阅读状态与触达统计', permission: 'message:read' },
      { path: '/messages/broadcast', label: '运营群发', description: '按模板多语言文案、用户语言与注册时间圈人批量群发', permission: 'message:read' },
      { path: '/messages/sms', label: '短信推送', description: '第三方短信通道发送的验证码记录、通道路由与费用统计', permission: 'message:read' },
      { path: '/messages/email', label: '邮件推送', description: '第三方邮件通道发送的邮箱验证码与通知/营销邮件记录', permission: 'message:read' },
    ],
  },
  {
    path: '/service-chat',
    label: '客服工作台',
    description: '专属客服在线聊天：会话/回复/用户信息',
    icon: Headset,
    permission: 'service:read',
  },
  {
    path: '/feedback',
    label: '意见反馈',
    description: '用户意见反馈处理：查看反馈内容、官方回复与处理状态管理',
    icon: MessagesSquare,
    permission: 'community:read',
  },
  {
    path: '/system',
    label: '系统设置',
    description: '员工账户、角色权限与系统级配置',
    icon: Settings,
    permission: 'system:read',
    children: [
      { path: '/system/accounts', label: '账户管理', description: '员工账户管理与角色权限配置（RBAC）', permission: 'system:read' },
      { path: '/system/notification-config', label: '通知配置', description: '后台事件通知：定时任务心跳监测与 Telegram/飞书渠道、路由、事件开关配置', permission: 'system:read' },
      { path: '/system/notification-alerts', label: '通知记录', description: '后台告警事件流水、发送流水与死信查询结案', permission: 'system:read' },
    ],
  },
];

/**
 * 按当前账户权限过滤导航：
 * - 项声明了 permission 且无权限 → 过滤；
 * - 分组下全部子项被过滤 → 隐藏整个分组；
 * - 无 permission 字段的项默认可见（向后兼容）。
 */
export function filterAdminNavItems(permissions: string[]): AdminNavItem[] {
  return adminNavItems
    .map((item) => {
      if (item.permission && !checkPerm(permissions, item.permission)) return null;
      if (item.children) {
        const children = item.children.filter(
          (child) => !child.permission || checkPerm(permissions, child.permission),
        );
        return children.length > 0 ? { ...item, children } : null;
      }
      return item;
    })
    .filter((item): item is AdminNavItem => item !== null);
}

/** 第一个可见模块的路径（登录后默认落地页；当前账户无任何可见模块时返回 null） */
export function firstVisibleNavPath(permissions: string[]): string | null {
  return filterAdminNavItems(permissions)[0]?.path ?? null;
}

export function getNavItem(pathname: string): AdminNavItem {
  const withChildren = adminNavItems.find(
    (item) => item.children?.some((child) => pathname.startsWith(child.path)),
  );
  if (withChildren) return withChildren;
  return adminNavItems.find((item) => pathname.startsWith(item.path)) || adminNavItems[0];
}

export function getChildNavLabel(pathname: string): string | null {
  for (const item of adminNavItems) {
    const child = item.children?.find((entry) => pathname.startsWith(entry.path));
    if (child) return child.label;
  }
  return null;
}

/** 当前页面顶栏描述：优先取二级子模块描述，否则取模块描述 */
export function getPageDescription(pathname: string): string {
  if (/^\/market\/instruments\/\d+$/.test(pathname)) {
    return '品种详情编辑：多语言名称、TDK、简介、FAQ 与交易时间';
  }
  if (/^\/market\/trading-configs\/[A-Z0-9]+$/.test(pathname)) {
    return '交易规则编辑：赔率、到期时长、金额范围、小数位与风控口径';
  }
  for (const item of adminNavItems) {
    const child = item.children?.find((entry) => pathname.startsWith(entry.path));
    if (child) return child.description;
  }
  return getNavItem(pathname).description;
}
