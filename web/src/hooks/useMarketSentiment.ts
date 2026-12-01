import { useSyncExternalStore } from 'react';
import { apiClient, extractData } from '../lib/api';

/** 批量情绪快照：`GET /api/quote/sentiment` 返回的全品种买卖占比 */
export interface SentimentItem {
  code: string;
  hasData: boolean;
  buyVolume: number;
  sellVolume: number;
  buyRatio: number;
  sellRatio: number;
}

export interface MarketSentimentState {
  /** code（大写）→ 看涨占比 0~100 */
  ratios: Map<string, number>;
  updatedAt: number;
}

const EMPTY: MarketSentimentState = { ratios: new Map(), updatedAt: 0 };
const REFRESH_MS = 60000;

let state: MarketSentimentState = EMPTY;
let timer: number | null = null;
let running = false;
let refCount = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(next: MarketSentimentState) {
  state = next;
  listeners.forEach((listener) => listener());
}

async function load() {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const response = await apiClient.get('/api/quote/sentiment');
      const list = extractData<SentimentItem[]>(response) ?? [];
      const ratios = new Map<string, number>();
      (Array.isArray(list) ? list : []).forEach((item) => {
        const ratio = Number(item?.buyRatio);
        if (!item?.hasData || !Number.isFinite(ratio)) return;
        ratios.set(String(item.code).toUpperCase(), Math.min(100, Math.max(0, ratio)));
      });
      emit({ ratios, updatedAt: Date.now() });
    } catch {
      // 接口失败时保留上一次快照，避免情绪指数闪成 "--"
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

function scheduleNext() {
  if (!running) return;
  if (timer !== null) window.clearTimeout(timer);
  timer = window.setTimeout(async () => {
    if (!document.hidden) await load();
    scheduleNext();
  }, REFRESH_MS);
}

function start() {
  if (running) return;
  running = true;
  void load().then(scheduleNext);
}

function stop() {
  running = false;
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
}

function acquire(): () => void {
  refCount += 1;
  if (refCount === 1) start();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0) stop();
  };
}

function getSnapshot(): MarketSentimentState {
  return state;
}

/** 稳定引用订阅：避免每次渲染换新函数导致反复退订/重订并触发重复拉取 */
const subscribeSentiment = (listener: () => void) => {
  const release = acquire();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    release();
  };
};

/** 行情页情绪指数：全品种看涨/看跌比例（60s 刷新，页面隐藏时暂停） */
export function useMarketSentiment(): MarketSentimentState {
  return useSyncExternalStore(subscribeSentiment, getSnapshot, getSnapshot);
}

/** code → 看涨占比（0~100），无数据返回 null */
export function sentimentOf(ratios: Map<string, number>, code: string): number | null {
  const key = String(code ?? '').toUpperCase();
  const direct = ratios.get(key);
  if (direct !== undefined) return direct;
  const base = ratios.get(key.split('.')[0]);
  return base === undefined ? null : base;
}
