import { useEffect, useRef, useState } from 'react';
import { apiClient, extractData } from '../lib/api';
import type { KlineBar } from '../lib/trade';

/**
 * 批量迷你 K 线数据：行情页卡片缩略走势与 K 线卡片网格共用
 * - 按「周期 + 条数 + 品种」缓存，5 分钟内复用，避免切换视图时重复请求
 * - 并发上限 4，单个品种失败不影响其他卡片
 */
interface CacheEntry {
  bars: KlineBar[];
  time: number;
}

const CACHE_TTL = 5 * 60 * 1000;
const CONCURRENCY = 4;
const cache = new Map<string, CacheEntry>();

function keyOf(code: string, interval: string, limit: number) {
  return `${interval}|${limit}|${code}`;
}

async function fetchKline(code: string, interval: string, limit: number): Promise<KlineBar[]> {
  const response = await apiClient.get(`/api/quote/kline/${encodeURIComponent(code)}`, {
    params: { interval, limit },
  });
  const data = extractData<{ data?: KlineBar[] } | KlineBar[]>(response);
  const list = Array.isArray(data) ? data : data?.data ?? [];
  return [...list].sort((a, b) => a.time - b.time);
}

export function useMiniKlines({
  codes,
  interval,
  limit,
  enabled = true,
  refreshMs = 0,
}: {
  codes: string[];
  interval: string;
  limit: number;
  enabled?: boolean;
  refreshMs?: number;
}) {
  const codesRef = useRef(codes);
  codesRef.current = codes;
  const codesKey = codes.join('|');
  const [barsByCode, setBarsByCode] = useState<Record<string, KlineBar[]>>({});
  const [loading, setLoading] = useState(false);

  // 周期 / 条数变化时清空旧数据，避免用上一个周期的 K 线短暂占位
  useEffect(() => {
    setBarsByCode({});
  }, [interval, limit]);

  useEffect(() => {
    if (!enabled) return;
    const list = codesRef.current;
    if (list.length === 0) {
      setLoading(false);
      return;
    }
    let cancelled = false;

    const collectMissing = (force: boolean) => {
      const seeded: Record<string, KlineBar[]> = {};
      const missing: string[] = [];
      list.forEach((code) => {
        const hit = cache.get(keyOf(code, interval, limit));
        if (hit && !force && Date.now() - hit.time < CACHE_TTL) seeded[code] = hit.bars;
        else missing.push(code);
      });
      if (Object.keys(seeded).length > 0) setBarsByCode((prev) => ({ ...prev, ...seeded }));
      return missing;
    };

    const run = async (force: boolean) => {
      const missing = collectMissing(force);
      if (missing.length === 0) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const queue = [...missing];
      const worker = async () => {
        while (!cancelled && queue.length > 0) {
          const code = queue.shift();
          if (!code) break;
          try {
            const bars = await fetchKline(code, interval, limit);
            if (cancelled) return;
            cache.set(keyOf(code, interval, limit), { bars, time: Date.now() });
            setBarsByCode((prev) => ({ ...prev, [code]: bars }));
          } catch {
            // 单个品种失败时保留空态，不阻断其他卡片
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missing.length) }, worker));
      if (!cancelled) setLoading(false);
    };

    void run(false);
    let timer: number | null = null;
    if (refreshMs > 0) {
      timer = window.setInterval(() => {
        if (!document.hidden) void run(true);
      }, refreshMs);
    }
    return () => {
      cancelled = true;
      if (timer !== null) window.clearInterval(timer);
    };
  }, [codesKey, interval, limit, enabled, refreshMs]);

  return { barsByCode, loading };
}
