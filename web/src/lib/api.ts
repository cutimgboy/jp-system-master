import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL || '';
export const TOKEN_KEY = 'jpm_web_token';
export const USER_KEY = 'jpm_web_user';
export const AUTH_EXPIRED_EVENT = 'jpm:auth-expired';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // 统一上报客户端端口：后端据此标记订单「交易平台」，不依赖各下单调用点自行传参
  config.headers['X-Client-Platform'] = 'web';
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    return Promise.reject(error);
  },
);

/**
 * 后端统一返回 { data, code, msg }，历史接口存在 1~2 层嵌套，这里向下兼容解包。
 */
export function extractData<T = unknown>(response: unknown): T | null {
  let current: unknown = (response as { data?: unknown })?.data;
  for (let depth = 0; depth < 3; depth += 1) {
    if (current === null || current === undefined) return null;
    if (Array.isArray(current)) return current as T;
    if (typeof current !== 'object') return current as T;
    if (!('data' in (current as Record<string, unknown>))) return current as T;
    current = (current as Record<string, unknown>).data;
  }
  return (current ?? null) as T | null;
}

export function extractMessage(input: unknown, fallback = '操作失败'): string {
  if (!input || typeof input !== 'object') return fallback;
  const obj = input as Record<string, unknown>;
  if (typeof obj.msg === 'string' && obj.msg) return obj.msg;
  if (typeof obj.message === 'string' && obj.message) return obj.message;
  if ('data' in obj) return extractMessage(obj.data, fallback);
  return fallback;
}

/** 用户头像：后台可能下发 /uploads 相对地址、完整外链或 base64（与 APP 个人资料一致） */
export function resolveAvatarUrl(raw?: string | null): string | null {
  const value = raw?.trim();
  if (!value) return null;
  if (/^(data:|https?:|blob:)/.test(value)) return value;
  if (value.startsWith('/')) return `${API_BASE_URL}${value}`;
  return `data:image/jpeg;base64,${value}`;
}
