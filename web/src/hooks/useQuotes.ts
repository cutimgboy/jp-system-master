import { useSyncExternalStore } from 'react';
import { API_BASE_URL, apiClient, extractData } from '../lib/api';
import type { Quote } from '../lib/types';

/**
 * 行情适配层：首次拉取全量快照，之后通过 SSE 多品种推送增量更新价格。
 * 推送断开时自动降级为 15 秒兜底轮询；标签页隐藏时断开连接、回到前台重新拉取快照。
 */
export type QuoteStatus = 'connecting' | 'open' | 'error';

export interface QuoteState {
  quotes: Quote[];
  byCode: Map<string, Quote>;
  status: QuoteStatus;
  updatedAt: number;
}

interface RealtimeTick {
  code?: string;
  price?: number;
}

const STREAM_PATH = '/api/quote/stream/quotes/all';
/** 推送不可用时的兜底轮询间隔 */
const FALLBACK_POLL_MS = 15000;
const RECONNECT_MIN_MS = 5000;
const RECONNECT_MAX_MS = 30000;

const EMPTY: QuoteState = {
  quotes: [],
  byCode: new Map(),
  status: 'connecting',
  updatedAt: 0,
};

let state: QuoteState = EMPTY;
let source: EventSource | null = null;
let pollTimer: number | null = null;
let reconnectTimer: number | null = null;
let reconnectDelay = RECONNECT_MIN_MS;
let refCount = 0;
let running = false;
let failures = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(next: QuoteState) {
  state = next;
  listeners.forEach((listener) => listener());
}

/** 拉取全量行情快照（首屏、重连与手动刷新时使用） */
async function loadQuotes() {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const response = await apiClient.get('/api/products/quotes', { params: { compact: 1 } });
      const list = extractData<Quote[]>(response) ?? [];
      failures = 0;
      emit({
        quotes: list,
        byCode: new Map(list.map((quote) => [quote.code, quote])),
        status: source ? 'open' : 'connecting',
        updatedAt: Date.now(),
      });
    } catch {
      failures += 1;
      emit({ ...state, status: failures >= 3 ? 'error' : state.status });
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * 批量应用实时 tick：一次合并成单个新状态，避免几十个品种逐条 setState 触发多次渲染。
 * 仅更新价格/涨跌幅/最高最低，其他字段沿用后台快照。
 */
function applyRealtimeTicks(ticks: RealtimeTick[]): void {
  if (!ticks.length) return;
  const incoming = new Map<string, number>();
  for (const tick of ticks) {
    const code = String(tick.code ?? '');
    const price = Number(tick.price);
    if (code && Number.isFinite(price) && price > 0) incoming.set(code, price);
  }
  if (!incoming.size) return;

  let touched = false;
  const byCode = new Map(state.byCode);
  const quotes = state.quotes.map((quote) => {
    const price = incoming.get(quote.code);
    if (price === undefined) return quote;
    touched = true;
    const open = Number(quote.open ?? quote.price) || price;
    const change = price - open;
    const next: Quote = {
      ...quote,
      price,
      high: Math.max(Number(quote.high ?? price), price),
      low: Math.min(Number(quote.low ?? price), price),
      change: Number(change.toFixed(2)),
      changePercent: Number((open > 0 ? (change / open) * 100 : 0).toFixed(2)),
      timestamp: Date.now(),
    };
    byCode.set(quote.code, next);
    return next;
  });
  if (!touched) return;

  emit({ ...state, quotes, byCode, status: 'open', updatedAt: Date.now() });
}

function closeStream() {
  if (source) {
    source.close();
    source = null;
  }
}

function scheduleReconnect() {
  if (!running || reconnectTimer !== null) return;
  const delay = reconnectDelay;
  reconnectDelay = Math.min(reconnectDelay * 2, RECONNECT_MAX_MS);
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    if (!running || document.hidden) return;
    // 重连前补一次快照，避免断连期间价格跳变被漏掉
    void loadQuotes();
    connectStream();
  }, delay);
}

/** 推送不可用期间的兜底轮询：仅在可见且无连接时拉取快照 */
function schedulePoll() {
  if (!running || pollTimer !== null) return;
  pollTimer = window.setTimeout(async () => {
    pollTimer = null;
    if (!running) return;
    if (!document.hidden && !source) await loadQuotes();
    schedulePoll();
  }, FALLBACK_POLL_MS);
}

function connectStream() {
  if (!running || document.hidden || source) return;
  if (typeof EventSource === 'undefined') return;

  const next = new EventSource(`${API_BASE_URL}${STREAM_PATH}`);
  source = next;

  next.onopen = () => {
    failures = 0;
    reconnectDelay = RECONNECT_MIN_MS;
    emit({ ...state, status: 'open' });
  };

  next.onmessage = (event) => {
    // Nest 的 @Sse 会把事件体再包一层 data，与交易页单品种推送保持一致
    let payload: { type?: string; ticks?: RealtimeTick[] } | null = null;
    try {
      const parsed = JSON.parse(event.data) as { data?: { type?: string; ticks?: RealtimeTick[] } };
      payload = parsed?.data ?? (parsed as { type?: string; ticks?: RealtimeTick[] });
    } catch {
      return;
    }
    if (payload?.type === 'ticks' && Array.isArray(payload.ticks)) {
      applyRealtimeTicks(payload.ticks);
    }
  };

  next.onerror = () => {
    // 主动关闭并使用带退避的重连，避免浏览器内置重连造成的请求风暴
    closeStream();
    failures += 1;
    emit({ ...state, status: 'error' });
    scheduleReconnect();
  };
}

function handleVisibilityChange() {
  if (!running) return;
  if (document.hidden) {
    closeStream();
    return;
  }
  // 回到前台：先补快照，再恢复推送
  void loadQuotes();
  connectStream();
}

function start() {
  if (running) return;
  running = true;
  document.addEventListener('visibilitychange', handleVisibilityChange);
  void loadQuotes().then(() => {
    connectStream();
    schedulePoll();
  });
}

function stop() {
  running = false;
  closeStream();
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  if (pollTimer !== null) {
    window.clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  reconnectDelay = RECONNECT_MIN_MS;
}

/** 引用计数：多个页面/卡片共享同一份行情与同一条推送连接 */
export function acquireQuotes(): () => void {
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

export function getQuoteSnapshot(): QuoteState {
  return state;
}

/**
 * 订阅函数必须是稳定引用：写在 useSyncExternalStore 内联时每次渲染都会换新引用，
 * React 会反复退订/重订 → 引用计数归零 → stop() 关闭 SSE → start() 重新拉快照，
 * 造成「刚打开页面时行情接口每秒被调用几十次、SSE 反复重建」的请求风暴。
 */
const subscribeQuotes = (listener: () => void) => {
  const release = acquireQuotes();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    release();
  };
};

export function useQuotes(): QuoteState {
  return useSyncExternalStore(subscribeQuotes, getQuoteSnapshot, getQuoteSnapshot);
}

/** 强制刷新（下单/平仓后立即拉一次最新报价） */
export function refreshQuotes(): Promise<void> {
  return loadQuotes();
}

/** 用单条实时 tick 更新报价（交易页单品种 SSE 使用） */
export function applyRealtimeTick(code: string, price: number): void {
  applyRealtimeTicks([{ code, price }]);
}
