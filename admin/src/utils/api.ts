import axios from 'axios';

interface ApiEnvelope<T = unknown> {
  code?: number;
  data?: T;
  msg?: string;
  message?: string;
}

// 统一的 API 基础 URL 配置
export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// 请求拦截器
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('admin_token');
    // 演示模式（demo-token）不携带真实鉴权头，页面侧按「接口失败回退演示数据」处理
    if (token && token !== 'demo-token') {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// 幂等 GET 请求自动重试：超时/断网/限流/网关错误最多重试 2 次（指数退避），
// 避免后端瞬时繁忙（连接池排队、清理任务抢 I/O）时一次失败即渲染「加载失败/无数据」
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 800;

// 响应拦截器
apiClient.interceptors.response.use(
  (response) => {
    void maybeRefreshToken();
    return response.data;
  },
  async (error) => {
    const config = error?.config as
      | (Record<string, unknown> & { __retryCount?: number; baseURL?: string; url?: string })
      | undefined;
    const method = String(config?.method || 'get').toLowerCase();
    const status = error.response?.status as number | undefined;
    const isNetworkError = !error.response; // timeout / ECONNABORTED / 断网
    const retryable =
      method === 'get' &&
      Boolean(config?.url) &&
      (isNetworkError || RETRYABLE_STATUS.has(status as number));
    const attempt = (config?.__retryCount ?? 0) + 1;

    if (retryable && config && attempt <= MAX_RETRIES) {
      config.__retryCount = attempt;
      await new Promise((resolve) =>
        setTimeout(resolve, RETRY_BASE_DELAY_MS * attempt),
      );
      return apiClient.request(config);
    }

    // RBAC：无权限操作统一 Toast 提示（由 GlobalToastHost 渲染），不破坏既有 401 逻辑
    if (error.response?.status === 403) {
      window.dispatchEvent(
        new CustomEvent('admin:api-toast', {
          detail: {
            message: extractMessage(error.response?.data, '没有权限执行该操作'),
            type: 'error',
          },
        }),
      );
    }
    if (status === 401 && config?.url !== '/auth/admin-login') {
      const token = localStorage.getItem('admin_token');
      // 演示模式下不强制跳转登录页（后端在线时接口 401 由页面回退演示数据），
      // 避免硬跳转打断导航导致 net::ERR_ABORTED 并丢失当前页面。
      if (token === 'demo-token') {
        return Promise.reject(error);
      }
      localStorage.removeItem('admin_token');
      const redirect = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.href = `/login?redirect=${redirect}`;
    }
    return Promise.reject(error);
  }
);

export function extractData<T>(input: unknown): T | null {
  let current = input;

  for (let depth = 0; depth < 3; depth += 1) {
    if (Array.isArray(current)) {
      return current as T;
    }

    if (!current || typeof current !== 'object') {
      return (current as T) ?? null;
    }

    const record = current as Record<string, unknown>;

    if ('data' in record) {
      current = record.data;
      continue;
    }

    return current as T;
  }

  return (current as T) ?? null;
}

export function extractMessage(
  input: unknown,
  fallback: string = '操作失败',
): string {
  if (!input || typeof input !== 'object') {
    return fallback;
  }

  const record = input as ApiEnvelope;

  // axios 错误对象顶层自带 message（"Request failed with status code xxx"），
  // 会遮蔽 response.data 里的后端真实文案，因此优先从 response.data 提取
  const axiosResponse = (record as { response?: unknown }).response;
  if (axiosResponse && typeof axiosResponse === 'object') {
    const fromResponse = extractMessage(axiosResponse, '');
    if (fromResponse) {
      return fromResponse;
    }
  }

  if (typeof record.msg === 'string' && record.msg) {
    return record.msg;
  }

  if (typeof record.message === 'string' && record.message) {
    return record.message;
  }

  if ('data' in record) {
    return extractMessage(record.data, fallback);
  }

  return fallback;
}

export function isSuccessResponse(input: unknown): boolean {
  if (!input || typeof input !== 'object') {
    return true;
  }

  const record = input as ApiEnvelope;

  if (typeof record.code === 'number') {
    return record.code === 0;
  }

  if ('data' in record) {
    return isSuccessResponse(record.data);
  }

  return true;
}

/**
 * 会话滑动续期：距上次续签超过 1 小时后，在下一次成功响应时静默调用
 * POST /auth/refresh-token 换发新 JWT 并写回 localStorage（失败静默忽略，不打断当前页面）；
 * 令牌真正过期（7d）后仍走 401 → 清凭证跳登录页的兜底逻辑。
 */
let lastRefreshAt = 0;
let refreshing = false;
const REFRESH_INTERVAL_MS = 60 * 60 * 1000;

async function maybeRefreshToken(): Promise<void> {
  const token = localStorage.getItem('admin_token');
  if (!token || token === 'demo-token' || refreshing) {
    return;
  }
  const now = Date.now();
  if (now - lastRefreshAt < REFRESH_INTERVAL_MS) {
    return;
  }
  lastRefreshAt = now;
  refreshing = true;
  try {
    const res = await axios.post(
      `${API_BASE_URL}/auth/refresh-token`,
      {},
      { headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, timeout: 10000 },
    );
    const payload = extractData<{ token?: string }>(res.data);
    if (payload?.token) {
      localStorage.setItem('admin_token', payload.token);
    }
  } catch {
    // 续签失败（网络抖动/令牌已失效）静默忽略：失效令牌由 401 拦截器统一处理
  } finally {
    refreshing = false;
  }
}

export { apiClient };
