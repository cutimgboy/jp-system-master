import axios from 'axios';
import { API_BASE_URL } from './api';

/**
 * RBAC 权限工具：从登录存储（localStorage）读取当前账户信息与权限列表。
 * 权限键格式 `模块:动作`（如 users:read），'*' 表示全部权限；write 隐含 read。
 */

/** 登录接口返回 / GET /admin/accounts/me 归一化后的账户信息 */
export interface AdminUserInfo {
  /** 账户主键（admin-login 返回 id 如 'staff:1'，/me 返回 staffId），原样保留用于 PUT/DELETE */
  id?: string | number;
  staffId?: string | number;
  username: string;
  name?: string;
  roleKey?: string;
  roleName?: string;
  role?: string;
  permissions?: string[];
}

const USER_INFO_STORAGE_KEY = 'admin_user_info';

export function getStoredUser(): AdminUserInfo | null {
  try {
    const raw = localStorage.getItem(USER_INFO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as AdminUserInfo) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user: AdminUserInfo): void {
  localStorage.setItem(USER_INFO_STORAGE_KEY, JSON.stringify(user));
  // 登录态切换后允许重新执行 /me 兼容探测
  mePromise = null;
}

export function clearStoredUser(): void {
  localStorage.removeItem(USER_INFO_STORAGE_KEY);
  mePromise = null;
}

/** 演示模式（无真实后端鉴权）：视为全部权限，保持既有演示行为 */
export function isDemoMode(): boolean {
  return localStorage.getItem('admin_token') === 'demo-token';
}

/** 当前登录账户的权限列表（演示模式视为 ['*']；未登录为空数组） */
export function getPermissions(): string[] {
  if (isDemoMode()) return ['*'];
  return getStoredUser()?.permissions ?? [];
}

/** 权限判定核心：'*' 通配 + 持有 :write 隐含 :read */
export function checkPerm(perms: string[], perm: string): boolean {
  if (!perm) return true;
  if (perms.includes('*') || perms.includes(perm)) return true;
  if (perm.endsWith(':read')) {
    return perms.includes(`${perm.slice(0, -':read'.length)}:write`);
  }
  return false;
}

/** 当前登录账户是否拥有指定权限（从登录存储读取） */
export function hasPerm(perm: string): boolean {
  if (isDemoMode()) return true;
  return checkPerm(getPermissions(), perm);
}

/** 当前登录账户主键（PUT/DELETE /admin/accounts/:id 用，原样透传后端返回值） */
export function getStoredAccountId(): string | null {
  const user = getStoredUser();
  if (!user) return null;
  if (user.id != null && user.id !== '') return String(user.id);
  if (user.staffId != null && user.staffId !== '') return String(user.staffId);
  return null;
}

/** 当前登录用户名 */
export function getStoredUsername(): string | null {
  return getStoredUser()?.username ?? null;
}

/** 后端账户信息（admin-login userInfo / accounts/me）→ 前端存储结构 */
export function normalizeUserInfo(raw: Record<string, unknown>): AdminUserInfo {
  const record = raw as Record<string, any>;
  return {
    id: record.id ?? record.staffId,
    staffId: record.staffId ?? record.id,
    username: String(record.username ?? ''),
    name: record.name != null ? String(record.name) : undefined,
    roleKey: record.roleKey != null ? String(record.roleKey) : undefined,
    roleName: record.roleName != null ? String(record.roleName) : undefined,
    role: record.role != null ? String(record.role) : undefined,
    permissions: Array.isArray(record.permissions) ? record.permissions.map(String) : [],
  };
}

let mePromise: Promise<AdminUserInfo | null> | null = null;

/**
 * 兼容旧登录态：localStorage 已有 token（users 表登录）但无 userInfo 时，
 * 调 GET /admin/accounts/me 拉取；404/401 视为旧超管（permissions ['*']）。
 * 结果进程内缓存；登录/登出（setStoredUser/clearStoredUser）时重置。
 */
export function ensurePermissionsLoaded(): Promise<AdminUserInfo | null> {
  if (!mePromise) {
    mePromise = (async () => {
      if (isDemoMode()) {
        return {
          username: 'demo',
          name: '演示管理员',
          roleKey: 'super_admin',
          roleName: '演示模式',
          permissions: ['*'],
        };
      }
      const stored = getStoredUser();
      if (stored?.username && stored.permissions?.length) return stored;
      const token = localStorage.getItem('admin_token');
      if (!token) return null;
      try {
        // 直接用原生 axios 调用，避免 apiClient 的 401 拦截器清 token 跳登录，
        // 旧 token 探测失败时应降级为旧超管而非强制登出
        const response = await axios.get(`${API_BASE_URL}/admin/accounts/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (response.data as Record<string, unknown>)?.data ?? response.data;
        if (data && typeof data === 'object') {
          const user = normalizeUserInfo(data as Record<string, unknown>);
          if (user.username) {
            setStoredUser(user);
            return user;
          }
        }
        return stored;
      } catch (err: any) {
        const status = err?.response?.status;
        if (status === 404 || status === 401) {
          // 旧超管 token：新端点不存在（404）或非员工 JWT（401）→ 视为全部权限
          const fallback: AdminUserInfo = {
            username: stored?.username || 'admin',
            name: stored?.name || '管理员',
            roleKey: 'super_admin',
            roleName: '超级管理员',
            permissions: ['*'],
          };
          setStoredUser(fallback);
          return fallback;
        }
        return stored;
      }
    })();
  }
  return mePromise;
}
