import axios from 'axios';
import type { InternalAxiosRequestConfig } from 'axios';

// 统一的 API 基础 URL 配置
import { tx } from "../i18n/text";
import { isNetworkError } from './network';
export const API_BASE_URL = import.meta.env.VITE_API_URL || '';
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Request interceptor
apiClient.interceptors.request.use(config => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // 统一上报客户端端口：后端据此标记订单「交易平台」，不依赖各下单调用点自行传参
  config.headers['X-Client-Platform'] = 'app';
  return config;
}, error => {
  return Promise.reject(error);
});

// 401 提示去重：并发请求同时 401 时只弹一次
let authExpiredToastShown = false;
let authExpiredToastTimer: ReturnType<typeof setTimeout> | null = null;
function showAuthExpiredToast() {
  if (authExpiredToastShown) return;
  authExpiredToastShown = true;
  const el = document.createElement('div');
  el.textContent = tx('登录已过期，请重新登录');
  el.style.cssText = 'position:fixed;top:12%;left:50%;transform:translateX(-50%);z-index:9999;padding:10px 18px;border-radius:12px;background:rgba(20,20,28,0.92);color:#fff;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,0.35);pointer-events:none;transition:opacity .3s;';
  document.body.appendChild(el);
  if (authExpiredToastTimer) clearTimeout(authExpiredToastTimer);
  authExpiredToastTimer = setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 300);
    authExpiredToastShown = false;
  }, 2000);
}

// 幂等 GET 请求自动重试：网络层失败（断网/超时/代理中断）或 5xx 时有限次重试（指数退避），
// 网络抖动/后端瞬态不可用不再直接把错误抛给页面。POST 等写操作与 4xx 一律不重试：
// 写操作重试有重复下单/重复扣款风险，4xx 属确定性失败、重试无意义（401/403 走下方登出逻辑）。
const IDEMPOTENT_RETRY_LIMIT = 2;
const IDEMPOTENT_RETRY_BASE_DELAY = 500;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

type RetryableRequestConfig = InternalAxiosRequestConfig & { __retryCount?: number };

// Response interceptor
apiClient.interceptors.response.use(response => {
  // 不要在这里返回 response.data,保持原始响应结构
  // 让调用方自己处理 response.data
  return response;
}, async error => {
  const config = error?.config as RetryableRequestConfig | undefined;
  const status: number | undefined = error?.response?.status;
  const isIdempotentGet = String(config?.method || '').toLowerCase() === 'get';
  const retryableFailure = isNetworkError(error) || (typeof status === 'number' && status >= 500);
  if (config && isIdempotentGet && retryableFailure && (config.__retryCount ?? 0) < IDEMPOTENT_RETRY_LIMIT) {
    config.__retryCount = (config.__retryCount ?? 0) + 1;
    // 指数退避：500ms → 1000ms，避免瞬态故障期间立刻重试放大压力
    await sleep(IDEMPOTENT_RETRY_BASE_DELAY * 2 ** (config.__retryCount - 1));
    return apiClient.request(config);
  }
  if (error.response?.status === 401) {
    // 未登录/token 失效：清除认证信息并跳转登录页（APP 不支持游客模式）
    // 注意：仅服务端明确返回 401 才登出；网络层失败/超时/5xx 保留登录态并如实抛错给页面
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    showAuthExpiredToast();

    // 只在非登录页时跳转
    if (!window.location.pathname.includes('/login')) {
      window.location.href = '/login';
    }
  }
  return Promise.reject(error);
});

/**
 * 从响应中提取实际数据
 * 当前后端标准返回格式: { data: ..., code: 0, msg: '请求成功' }
 * 这里保留对旧版嵌套结构的兼容，方便渐进收敛。
 */
export function extractData<T = any>(response: any): T | null {
  if (!response?.data) {
    return null;
  }
  let current = response.data;
  for (let depth = 0; depth < 3; depth += 1) {
    if (Array.isArray(current)) {
      return current as T;
    }
    if (!current || typeof current !== 'object') {
      return current;
    }
    if (!('data' in current)) {
      return current;
    }
    current = current.data;
  }
  return current as T;
}
export function extractMessage(input: any, fallback = tx("操作失败")) {
  if (!input || typeof input !== 'object') {
    return fallback;
  }
  // 错误码化报错（方案 §5.3）：业务接口以 {code:1, msg, errorCode, params} 返回时
  // 按 i18n key「error.<errorCode>」映射用户语言文案；翻译缺失回退后端 message
  if (typeof input.errorCode === 'string' && input.errorCode) {
    return tx(`error.${input.errorCode}`, {
      defaultValue: typeof input.msg === 'string' && input.msg ? input.msg : fallback,
      ...(input.params || {}),
    });
  }
  if (typeof input.msg === 'string' && input.msg) {
    return input.msg;
  }
  // 错误码化报错（方案 §5.3）：message 为 {code, message, params} 结构时按
  // i18n key「error.<code>」映射用户语言文案；翻译缺失回退后端中文 message
  if (input.message && typeof input.message === 'object' && typeof input.message.code === 'string') {
    const { code, message, params } = input.message;
    return tx(`error.${code}`, { defaultValue: message, ...(params || {}) });
  }
  if (typeof input.message === 'string' && input.message) {
    return input.message;
  }
  if ('data' in input) {
    return extractMessage(input.data, fallback);
  }
  return fallback;
}
export function isSuccessResponse(input: any): boolean {
  if (!input || typeof input !== 'object') {
    return true;
  }
  if (typeof input.code === 'number') {
    return input.code === 0;
  }
  if ('data' in input) {
    return isSuccessResponse(input.data);
  }
  return true;
}
export { apiClient };
export default apiClient;
