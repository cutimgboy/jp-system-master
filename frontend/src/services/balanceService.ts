import { devWarnOnce } from '../utils/devLog';
import apiClient, { extractData } from '../utils/api';
import { tx } from '../i18n/text';

// 账户余额共享轮询（P0-4 请求去重）：
// 交易页 TradingDetail 与 AccountHeader 此前各自挂 5s 定时器请求 /account/balance，
// 同屏共存时每 5s 发 2~3 次请求。统一为模块级单例轮询（demo+real 各一次/5s），
// 组件只订阅快照；无订阅者时定时器自动停止。
// 字段口径保持不变：TradingDetail 用 availableBalance ?? balance，AccountHeader 用 balance。

const POLL_INTERVAL_MS = 5000;
const FAILURE_COOLDOWN_MS = 60_000;

export type BalanceDetail = {
  availableBalance?: number;
  balance?: number;
  frozenBalance?: number;
} | null;

export interface BalanceSnapshot {
  demo: BalanceDetail;
  real: BalanceDetail;
  /** 首次轮询尝试完成（成功或失败）后为 true，用于解除「加载中...」态 */
  ready: boolean;
}

let timer: ReturnType<typeof setInterval> | null = null;
let polling = false;
let cooldownUntil = 0;
let ready = false;
let snapshot: { demo: BalanceDetail; real: BalanceDetail } = { demo: null, real: null };
const subscribers = new Set<(s: BalanceSnapshot) => void>();

function notify(): void {
  const current: BalanceSnapshot = { ...snapshot, ready };
  subscribers.forEach((cb) => cb(current));
}

async function fetchOne(type: 'demo' | 'real'): Promise<BalanceDetail> {
  const response = await apiClient.get('/account/balance', {
    params: { accountType: type },
  });
  return extractData<BalanceDetail>(response) ?? null;
}

async function poll(): Promise<void> {
  if (polling || Date.now() < cooldownUntil) return;
  polling = true;
  try {
    const [demo, real] = await Promise.all([fetchOne('demo'), fetchOne('real')]);
    snapshot = { demo, real };
    ready = true;
    cooldownUntil = 0;
    notify();
  } catch (error) {
    // 失败冷却退避：服务端不可用时暂停 5 秒轮询 60 秒，避免请求风暴；恢复后自动续拉
    cooldownUntil = Date.now() + FAILURE_COOLDOWN_MS;
    ready = true;
    devWarnOnce(tx('获取余额失败:'), error);
    notify();
  } finally {
    polling = false;
  }
}

function ensureTimer(): void {
  if (timer) return;
  void poll();
  timer = setInterval(() => void poll(), POLL_INTERVAL_MS);
}

function stopTimerIfIdle(): void {
  if (timer && subscribers.size === 0) {
    clearInterval(timer);
    timer = null;
  }
}

/** 当前余额快照（供事件回调外读取，如账户类型切换后重算） */
export function getBalanceSnapshot(): BalanceSnapshot {
  return { ...snapshot, ready };
}

/** 订阅共享余额轮询：立即回调一次当前快照，之后每 5s 推送；返回取消订阅函数 */
export function subscribeBalances(cb: (s: BalanceSnapshot) => void): () => void {
  subscribers.add(cb);
  cb(getBalanceSnapshot());
  ensureTimer();
  return () => {
    subscribers.delete(cb);
    stopTimerIfIdle();
  };
}

/** 手动刷新（下单/结算/引导结束等场景主动拉取最新余额，绕过失败冷却） */
export function refreshBalances(): Promise<void> {
  cooldownUntil = 0;
  return poll();
}
