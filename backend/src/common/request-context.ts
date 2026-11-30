import { AsyncLocalStorage } from 'node:async_hooks';
import { Request, Response, NextFunction } from 'express';

/**
 * 请求上下文（AsyncLocalStorage）：
 * 存放当前 HTTP 请求的客户端 IP，供深层 service 的敏感操作审计写入使用，
 * 避免逐层透传 req 对象。中间件在 main.ts 全局注册。
 */
export interface RequestContext {
  ip: string | null;
}

export const requestContextStorage = new AsyncLocalStorage<RequestContext>();

/** 取客户端 IP：优先 X-Forwarded-For 首段（经过代理/Nginx 时），否则取 Express req.ip */
export function resolveClientIp(req: Request): string | null {
  const xff = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
  if (xff) return xff;
  return typeof req.ip === 'string' && req.ip ? req.ip : null;
}

/** 全局中间件：把客户端 IP 绑定到当前请求的异步上下文 */
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction) {
  const ctx: RequestContext = { ip: resolveClientIp(req) };
  requestContextStorage.run(ctx, () => next());
}

/** 审计写入取 IP：优先调用方显式传入，其次请求上下文 */
export function getRequestIp(): string | null {
  return requestContextStorage.getStore()?.ip ?? null;
}
