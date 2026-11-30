/** 从请求中解析客户端真实 IP：x-forwarded-for 首段（代理链路）→ req.ip → socket 远端地址 */
export function clientIpOf(req: Record<string, any> | undefined | null): string | null {
  if (!req) return null;
  const xff = req.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket?.remoteAddress || null) ?? null;
}
