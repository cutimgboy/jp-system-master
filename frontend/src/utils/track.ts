// 用户转化看板 · 统一埋点 SDK（方案 v3.0 §2.0）
// - track(event, props)：统一事件上报入口，批量上报 POST /track/batch（5s 或 20 条触发）；
// - 失败静默重试、本地队列上限 200 条，不阻塞 UI；
// - 公共属性：user_id / anonymous_id / language / country / display_currency / account_type / app_version / ts / utm；
// - 资金与状态机类事件（kyc_review_result / trade_settled / deposit_success / withdraw_success）以服务端为准，前端不报。
import { apiClient } from './api';
import { normalizeLanguage } from '../i18n/text';

const QUEUE_STORAGE_KEY = 'track_event_queue';
const ANONYMOUS_ID_KEY = 'track_anonymous_id';
const UTM_STORAGE_KEY = 'track_utm';
const INVITE_CODE_KEY = 'jpm_pending_invite_code';

const FLUSH_INTERVAL_MS = 5000;
const FLUSH_BATCH_SIZE = 20;
const QUEUE_LIMIT = 200;

interface TrackEventPayload {
  event: string;
  user_id: number | null;
  anonymous_id: string;
  props: Record<string, unknown>;
  ts: number;
  utm: { utm_source?: string; utm_medium?: string; utm_campaign?: string };
  language: string;
  country: string;
  display_currency: string;
  account_type: string;
  app_version: string;
}

// —— 会话统计（session_end 用）：页面浏览数与末次页面 ——
let sessionPageCount = 0;
let sessionLastPage = window.location.pathname;
let hiddenAt: number | null = null;

/** 匿名设备 ID：首次打开生成，之后持久化（渠道归因锚点） */
export function getAnonymousId(): string {
  let id = localStorage.getItem(ANONYMOUS_ID_KEY);
  if (!id) {
    id = `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    try {
      localStorage.setItem(ANONYMOUS_ID_KEY, id);
    } catch {
      // 隐私模式等场景写入失败：仅本次会话内存使用
    }
  }
  return id;
}

/** 首次打开时从 URL 抓取 utm 参数并持久化（落地页/邀请链接归因） */
function captureUtm(): { utm_source?: string; utm_medium?: string; utm_campaign?: string } {
  try {
    const url = new URL(window.location.href);
    const source = url.searchParams.get('utm_source');
    const medium = url.searchParams.get('utm_medium');
    const campaign = url.searchParams.get('utm_campaign');
    const existing = JSON.parse(localStorage.getItem(UTM_STORAGE_KEY) || 'null');
    if (source || medium || campaign) {
      const utm = {
        utm_source: source || existing?.utm_source || '',
        utm_medium: medium || existing?.utm_medium || '',
        utm_campaign: campaign || existing?.utm_campaign || '',
      };
      localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(utm));
      return utm;
    }
    return existing || {};
  } catch {
    return {};
  }
}

/** 当前登录用户 ID（未登录返回 null） */
function currentUserId(): number | null {
  try {
    const user = JSON.parse(localStorage.getItem('user') || 'null');
    const id = Number(user?.id);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

function currentLanguage(): string {
  try {
    return normalizeLanguage(localStorage.getItem('i18nextLng'));
  } catch {
    return '';
  }
}

function currentCountry(): string {
  try {
    const user = JSON.parse(localStorage.getItem('user') || 'null');
    return String(user?.country ?? '');
  } catch {
    return '';
  }
}

function currentDisplayCurrency(): string {
  try {
    const user = JSON.parse(localStorage.getItem('user') || 'null');
    return String(user?.displayCurrency ?? '');
  } catch {
    return '';
  }
}

function currentAccountType(): string {
  return localStorage.getItem('accountType') === 'real' ? 'real' : 'demo';
}

function currentAppVersion(): string {
  return String(import.meta.env.VITE_APP_VERSION || '1.0.0');
}

// —— 本地持久化队列（页面刷新不丢事件） ——
function loadQueue(): TrackEventPayload[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(QUEUE_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, QUEUE_LIMIT) : [];
  } catch {
    return [];
  }
}

function saveQueue(queue: TrackEventPayload[]): void {
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue.slice(0, QUEUE_LIMIT)));
  } catch {
    // 写入失败时放弃持久化，内存队列仍可用
  }
}

let queue: TrackEventPayload[] = loadQueue();
let flushTimer: ReturnType<typeof setInterval> | null = null;

function ensureFlushTimer(): void {
  if (flushTimer !== null) {
    return;
  }
  flushTimer = setInterval(() => void flush(), FLUSH_INTERVAL_MS);
}

/** 批量上报：失败静默，事件回队（队尾截断至上限） */
export async function flush(): Promise<void> {
  if (queue.length === 0) {
    return;
  }
  const batch = queue.splice(0, FLUSH_BATCH_SIZE);
  try {
    await apiClient.post('/track/batch', { events: batch });
  } catch {
    // 静默失败：回队重试（新事件插入队尾，旧事件保留，整体截断至上限）
    queue = [...batch, ...queue].slice(0, QUEUE_LIMIT);
  }
  saveQueue(queue);
}

/**
 * 统一事件上报入口（fire-and-forget，不抛错不阻塞 UI）
 * @param event 事件名（对象_动作 小写下划线）
 * @param props 事件属性（英文枚举，避免深嵌套）
 */
export function track(event: string, props: Record<string, unknown> = {}): void {
  if (!event) {
    return;
  }
  const payload: TrackEventPayload = {
    event,
    user_id: currentUserId(),
    anonymous_id: getAnonymousId(),
    props,
    ts: Date.now(),
    utm: captureUtm(),
    language: currentLanguage(),
    country: currentCountry(),
    display_currency: currentDisplayCurrency(),
    account_type: currentAccountType(),
    app_version: currentAppVersion(),
  };
  queue.push(payload);
  if (event === 'landing_page_view') {
    payload.props.invite_code = localStorage.getItem(INVITE_CODE_KEY) || '';
  }
  if (event === 'page_view') {
    sessionPageCount += 1;
    sessionLastPage = String(props.page ?? window.location.pathname);
  }
  ensureFlushTimer();
  if (queue.length >= FLUSH_BATCH_SIZE) {
    void flush();
  }
}

/** 页面浏览事件快捷方式（路由变化处调用） */
export function trackPageView(page: string, props: Record<string, unknown> = {}): void {
  track('page_view', { page, ...props });
}

// —— 会话管理：切后台超过 30 分钟视为会话结束，上报 session_end 并重置会话统计 ——
const SESSION_GAP_MS = 30 * 60 * 1000;

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
    void flush(); // 切后台前尽量把队列送出去
  } else if (hiddenAt !== null) {
    const gap = Date.now() - hiddenAt;
    hiddenAt = null;
    if (gap >= SESSION_GAP_MS) {
      track('session_end', {
        duration_ms: gap,
        page_count: sessionPageCount,
        last_page: sessionLastPage,
      });
      sessionPageCount = 0;
      sessionLastPage = window.location.pathname;
    }
  }
});

// 页面卸载前尽力上报：用 keepalive 的独立请求直发剩余队列
window.addEventListener('pagehide', () => {
  if (!queue.length) {
    return;
  }
  try {
    const body = JSON.stringify({ events: queue.slice(0, FLUSH_BATCH_SIZE) });
    const token = localStorage.getItem('token');
    const base = import.meta.env.VITE_API_URL || '';
    navigator.sendBeacon?.(`${base}/track/batch`, new Blob([body], { type: 'application/json' }));
    // sendBeacon 不支持自定义头（Authorization 非必需：track/batch 为公开接口）
    void token;
    queue = [];
    saveQueue(queue);
  } catch {
    // 卸载场景失败即丢弃，不阻塞
  }
});
