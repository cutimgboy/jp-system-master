/**
 * 网络错误识别与轻量重试工具（独立于 api.ts，避免循环依赖）
 */

/**
 * 判定是否为网络层失败（请求超时/断网/代理中断/DNS 失败）：
 * 此时拿不到服务端错误体（err.response 为空），应提示网络问题
 * 而非服务端业务错误，避免后端瞬态不可用被误读为账号异常。
 */
export function isNetworkError(err: any): boolean {
  return (
    !err?.response
    || err?.code === 'ECONNABORTED'
    || /timeout|Network Error/i.test(String(err?.message || ''))
  );
}

interface RetryOptions {
  /** 最大重试次数（不含首次），默认 1 */
  retries?: number;
  /** 首次重试延迟毫秒数，之后指数退避（delay * 2^n），默认 500 */
  delayMs?: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 关键幂等请求的轻量重试：仅对网络层错误（超时/断网）重试，
 * 服务端有响应（含 4xx/5xx）时不重试，避免重复提交非幂等请求。
 * 适用于登录、token 刷新、用户信息拉取等只读/幂等接口。
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const { retries = 1, delayMs = 500 } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt >= retries || !isNetworkError(err)) {
        throw err;
      }
      await sleep(delayMs * 2 ** attempt);
    }
  }

  throw lastError;
}
