// 页面级数据缓存（stale-while-revalidate）：
// 目的：底部 Tab 来回切换时，页面组件卸载即丢数据、每次重进都白屏等接口。
// 本模块提供内存缓存 + useApiQuery hook：
// - 命中缓存 → 立即返回上次数据渲染（不显示「加载中」），后台静默刷新
// - 未命中 → 正常 loading，完成后写入缓存
// - 静默刷新失败 → 保留缓存数据，不打断展示
// 仅缓存 GET 类查询数据；写操作（下单/领取等）不经过这里，仍以服务端实时结果为准。
import { useEffect, useRef, useState } from 'react';

interface CacheEntry {
  data: unknown;
  ts: number;
  promise?: Promise<unknown>;
}

const cacheStore = new Map<string, CacheEntry>();

/** 读取缓存（供自定义 fetch 流程的页面复用，如带轮询的行情页） */
export function readApiCache<T>(key: string): T | undefined {
  return cacheStore.get(key)?.data as T | undefined;
}

/** 写入缓存（配合 readApiCache 使用） */
export function writeApiCache(key: string, data: unknown): void {
  cacheStore.set(key, { data, ts: Date.now() });
}

/** 带缓存的请求：命中且未过期直接返回；否则请求并写缓存（并发去重） */
export async function fetchWithCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs = 30_000,
): Promise<T> {
  const cached = cacheStore.get(key);
  if (cached && Date.now() - cached.ts < ttlMs) {
    return cached.data as T;
  }
  if (cached?.promise) {
    return cached.promise as Promise<T>;
  }
  const promise = fetcher()
    .then((data) => {
      cacheStore.set(key, { data, ts: Date.now() });
      return data;
    })
    .finally(() => {
      const entry = cacheStore.get(key);
      if (entry) entry.promise = undefined;
    });
  cacheStore.set(key, { data: cached?.data, ts: cached?.ts ?? 0, promise });
  return promise;
}

export interface UseApiQueryResult<T> {
  data: T | undefined;
  /** 仅在「无缓存数据可展示」时为 true；有缓存时后台刷新不会置 true */
  loading: boolean;
  /** 仅在「无缓存数据可展示」时暴露错误；有缓存时静默失败保留旧数据 */
  error: unknown;
  /** 手动触发刷新 */
  refresh: () => void;
}

/**
 * stale-while-revalidate 数据 hook：
 * const { data, loading } = useApiQuery(`trade/dashboard:${accountType}`, () => apiClient.get(...))
 * - key 变化（如账户切换）时按新 key 取缓存/重新请求
 * - 组件重新挂载时命中缓存即秒出数据，同时后台刷新
 * - key 传 null 表示暂不请求（如依赖前置数据）
 */
export function useApiQuery<T>(
  key: string | null,
  fetcher: () => Promise<T>,
): UseApiQueryResult<T> {
  const [data, setData] = useState<T | undefined>(() => (key ? readApiCache<T>(key) : undefined));
  const [loading, setLoading] = useState(!!key && !cacheStore.has(key ?? ''));
  const [error, setError] = useState<unknown>(undefined);
  // fetcher 每次渲染都是新引用，用 ref 保证请求用的是最新闭包，同时避免把它作为 effect 依赖
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!key) {
      setData(undefined);
      setLoading(false);
      setError(undefined);
      return;
    }
    let cancelled = false;
    const cached = readApiCache<T>(key);
    if (cached !== undefined) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const entry = cacheStore.get(key);
    // 并发去重：同 key 请求进行中则只挂结果
    if (entry?.promise) {
      entry.promise.then(
        (result) => {
          if (!cancelled) {
            setData(result as T);
            setLoading(false);
          }
        },
        (err) => {
          if (!cancelled) {
            setError(err);
            setLoading(false);
          }
        },
      );
      return () => {
        cancelled = true;
      };
    }
    const promise = fetcherRef.current()
      .then((result) => {
        cacheStore.set(key, { data: result, ts: Date.now() });
        if (!cancelled) {
          setData(result);
          setLoading(false);
          setError(undefined);
        }
        return result;
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err);
          setLoading(false);
        }
        throw err;
      });
    cacheStore.set(key, { data: cached, ts: cached !== undefined ? Date.now() : 0, promise });
    return () => {
      cancelled = true;
    };
  }, [key, tick]);

  const refresh = () => setTick(t => t + 1);
  return { data, loading, error, refresh };
}
