/**
 * 后台 RBAC 权限模型常量
 * 权限格式：{module}:read / {module}:write，如 users:read、users:write
 * super_admin 角色权限为 ['*']（全放行）
 */

export const ADMIN_PERMISSION_MODULES = [
  'users',
  'orders',
  'reviews',
  'funds',
  'rebates',
  'market',
  'campaigns',
  'community',
  'message',
  'service',
  'frontend_config',
  'analytics',
  'system',
] as const;

export type AdminPermissionModule = typeof ADMIN_PERMISSION_MODULES[number];

export const SUPER_ADMIN_PERMISSION = '*';

/** 内置超管账号（seed 用，已存在则跳过） */
export const BUILTIN_SUPER_ADMIN = {
  username: 'admin',
  password: 'admin123',
  name: '超级管理员',
  roleKey: 'super_admin',
  remark: '内置超管',
} as const;

/**
 * 内置角色定义（seed 时已存在则跳过，不覆盖既有修改；DB 以 sql/rbac-sync 同步）。
 * 权限矩阵按业务职能划分：
 * - 财务：资金流水、返佣、出入金/返佣审核（含二级审批）读写，用户/订单只读；
 * - 风控审核：KYC/地址/出入金等审核读写、用户封禁（users:write）、资金与订单只读；
 * - 运营：活动、返佣配置、社区、前端配置、消息推送、数据分析读写，用户/订单只读；
 * - 客服：客服会话读写、站内信发送（message），用户/订单只读；
 * - 只读访客：除系统管理外全部模块只读。
 */
export const BUILTIN_ADMIN_ROLES: Array<{
  key: string;
  name: string;
  description: string;
  permissions: string[];
}> = [
  {
    key: 'super_admin',
    name: '超级管理员',
    description: '拥有后台全部权限',
    permissions: [SUPER_ADMIN_PERMISSION],
  },
  {
    key: 'finance',
    name: '财务',
    description: '资金流水与调账、返佣打款、出入金审核（含二级审批），用户与订单只读',
    permissions: [
      'funds:read',
      'funds:write',
      'rebates:read',
      'rebates:write',
      'reviews:read',
      'reviews:write',
      'users:read',
      'orders:read',
    ],
  },
  {
    key: 'risk',
    name: '风控审核',
    description: '身份/地址/出入金/返佣审核与二级审批、用户封禁，资金与订单只读',
    permissions: [
      'reviews:read',
      'reviews:write',
      'users:read',
      'users:write',
      'funds:read',
      'orders:read',
    ],
  },
  {
    key: 'ops',
    name: '运营',
    description: '活动、返佣配置、社区、前端配置、消息推送与数据分析读写，用户/订单只读',
    permissions: [
      'campaigns:read',
      'campaigns:write',
      'rebates:read',
      'rebates:write',
      'community:read',
      'community:write',
      'frontend_config:read',
      'frontend_config:write',
      'message:read',
      'message:write',
      'analytics:read',
      'analytics:write',
      'users:read',
      'orders:read',
    ],
  },
  {
    key: 'cs',
    name: '客服',
    description: '客服会话读写、站内信发送（message），用户与订单只读',
    permissions: [
      'service:read',
      'service:write',
      'message:read',
      'message:write',
      'users:read',
      'orders:read',
    ],
  },
  {
    key: 'viewer',
    name: '只读访客',
    description: '除系统管理外全部模块只读',
    permissions: ADMIN_PERMISSION_MODULES.filter((moduleKey) => moduleKey !== 'system').map(
      (moduleKey) => `${moduleKey}:read`,
    ),
  },
];

/** 是否拥有指定模块权限：写操作需 :write；读操作 :read 或 :write 均可（有 write 视为含 read） */
export function hasAdminPermission(
  permissions: unknown,
  moduleKey: string,
  needWrite: boolean,
): boolean {
  if (!Array.isArray(permissions) || permissions.length === 0) {
    return false;
  }
  if (permissions.includes(SUPER_ADMIN_PERMISSION)) {
    return true;
  }
  const read = `${moduleKey}:read`;
  const write = `${moduleKey}:write`;
  if (needWrite) {
    return permissions.includes(write);
  }
  return permissions.includes(read) || permissions.includes(write);
}

/**
 * 高优先级路径覆写规则（对完整路径做包含匹配，先于 PATH_MODULE_RULES）：
 * 解决挂在 /admin/users/:id/ 下的动作端点被 users 模块「误收编」的问题——
 * - identity-review / address-review：KYC 与地址审核动作 → reviews（风控需 reviews:write 而非 users:write）
 * - adjustments：人工调账 → funds（财务需 funds:write 而非 users:write）
 */
const PRIORITY_PATH_RULES: Array<{ keywords: string[]; module: string }> = [
  { keywords: ['identity-review', 'address-review'], module: 'reviews' },
  { keywords: ['adjustments'], module: 'funds' },
];

/**
 * 路径 → 权限模块键映射（按顺序匹配，首个命中的规则生效；未命中默认 system）
 * 匹配方式：/admin 之后的任一路径段包含关键字即命中。
 * 注意顺序敏感：
 * - frontend_config 必须在 funds 之前（/admin/frontend-config/deposit-feed 归前端配置）；
 * - market 在 community 之前（/admin/market/quote-trace 归行情）。
 */
const PATH_MODULE_RULES: Array<{ keywords: string[]; module: string }> = [
  { keywords: ['users', 'bank-cards', 'login-logs'], module: 'users' },
  // 注意：不可加 'trade' 关键字——'hot-trades' 段包含 'trade' 会被误映射到 orders
  { keywords: ['orders'], module: 'orders' },
  { keywords: ['reviews', 'approvals', 'identity', 'address', 'withdrawals', 'deposits', 'reject-reasons'], module: 'reviews' },
  { keywords: ['frontend-config', 'hot-trades'], module: 'frontend_config' },
  { keywords: ['fund-flows'], module: 'funds' },
  { keywords: ['rebates'], module: 'rebates' },
  { keywords: ['market'], module: 'market' },
  { keywords: ['campaigns', 'rewards'], module: 'campaigns' },
  { keywords: ['analytics'], module: 'analytics' },
  { keywords: ['community', 'leaderboards', 'feedback'], module: 'community' },
  { keywords: ['message', 'push', 'sms', 'email', 'notification'], module: 'message' },
  { keywords: ['service'], module: 'service' },
  { keywords: ['accounts', 'roles', 'exchange-rates', 'payment-channels'], module: 'system' },
];

/**
 * 非 /admin 前缀管理端点的首段 → 模块映射（RolesGuard 用；按首段精确匹配）。
 * 这些端点历史上用 @Roles('admin') 兜底，而 staff JWT 的 role 恒为 'admin'，
 * 导致任何员工（含只读 viewer）都能通过；现按此映射校验对应模块的 RBAC 权限。
 */
const NON_ADMIN_SEGMENT_MODULE_RULES: Array<{ keywords: string[]; module: string }> = [
  { keywords: ['deposit', 'withdrawal'], module: 'reviews' },
  { keywords: ['account'], module: 'funds' },
  { keywords: ['system-bank-card', 'reward'], module: 'system' },
  { keywords: ['post'], module: 'community' },
  { keywords: ['quote'], module: 'market' },
];

/** 剥掉 /api 前缀（部分控制器路由自带 api/ 前缀），返回原始业务路径 */
export function stripApiPrefix(rawPath: string): string {
  const raw = String(rawPath || '').split('?')[0];
  if (raw === '/api') {
    return '/';
  }
  return raw.startsWith('/api/') ? raw.slice('/api'.length) : raw;
}

/**
 * 自助账户路径豁免：仅需登录态即可访问（ PermissionsGuard 与 RolesGuard 共用）
 * - GET /admin/accounts/me：获取自己的信息与权限；
 * - POST /admin/accounts/me/change-password：自助修改密码（服务端校验原密码）。
 */
export function isSelfAccountPath(path: string, method: string): boolean {
  const normalized = stripApiPrefix(path);
  if (normalized === '/admin/accounts/me') {
    return ['GET', 'HEAD', 'OPTIONS'].includes(String(method).toUpperCase());
  }
  if (normalized === '/admin/accounts/me/change-password') {
    return String(method).toUpperCase() === 'POST';
  }
  return false;
}

/**
 * 解析请求路径对应的权限模块：
 * - 高优先级覆写规则：对完整路径包含匹配（identity-review/adjustments 等动作端点）；
 * - /admin/** 路径：取 /admin 之后的段做包含匹配（PermissionsGuard 既有语义）；
 * - 非 /admin 路径：按首段精确匹配 NON_ADMIN_SEGMENT_MODULE_RULES；
 * - 未命中默认 system（偏严方向，安全兜底）。
 */
export function resolveModuleKey(path: string): string {
  const raw = String(path || '');
  for (const rule of PRIORITY_PATH_RULES) {
    if (rule.keywords.some((keyword) => raw.includes(keyword))) {
      return rule.module;
    }
  }
  const isAdminPath = raw === '/admin' || raw.startsWith('/admin/');
  if (isAdminPath) {
    const segments = raw.slice('/admin'.length).split('/').filter(Boolean);
    for (const rule of PATH_MODULE_RULES) {
      if (rule.keywords.some((keyword) => segments.some((segment) => segment.includes(keyword)))) {
        return rule.module;
      }
    }
    return 'system';
  }
  const firstSegment = raw.split('/').filter(Boolean)[0] ?? '';
  for (const rule of NON_ADMIN_SEGMENT_MODULE_RULES) {
    if (rule.keywords.some((keyword) => firstSegment === keyword)) {
      return rule.module;
    }
  }
  return 'system';
}
