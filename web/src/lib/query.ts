/**
 * 轻量请求缓存：同一 key 在 TTL 内复用结果，并发请求共享同一个 Promise。
 * 用于顶部资产卡与首页等对同一批接口重复取数的场景，避免一次进页发两遍请求。
 */
interface CacheEntry {
  at: number;
  data: unknown;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

export function fetchCached<T>(key: string, fetcher: () => Promise<T>, ttlMs = 15000): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) {
    return Promise.resolve(hit.data as T);
  }
  const running = inflight.get(key);
  if (running) {
    return running as Promise<T>;
  }
  const task = fetcher()
    .then((data) => {
      cache.set(key, { at: Date.now(), data });
      return data;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, task);
  return task;
}

/** 顶部资产卡与首页共用的请求 key，保证跨组件命中同一份缓存 */
export const queryKeys = {
  assetDetail: (accountType: string) => `asset-detail:${accountType}`,
  tradeStats: (accountType: string) => `trade-stats:${accountType}`,
  openOrders: (accountType: string) => `open-orders:${accountType}`,
  closedOrders: (accountType: string) => `closed-orders:${accountType}`,
};

/** 写操作后按 key 前缀失效，保证下一次读取拿到最新数据 */
export function invalidateQuery(prefix: string): void {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}
