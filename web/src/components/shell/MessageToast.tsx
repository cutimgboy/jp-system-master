import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { apiClient, extractData } from '../../lib/api';
import { toApiLanguage } from '../../lib/languages';
import { resolveMessageTarget } from '../../lib/messages';
import type { UserMessage } from '../../lib/types';
import { useAuth } from '../../store/auth';
import { useI18n } from '../../store/language';

/** 轮询间隔：新站内信推送的发现延迟上限 */
const POLL_MS = 30000;
/** 卡片自动消失时间 */
const SHOW_MS = 6000;

/**
 * 站内信即时提醒：页面顶部居中弹出消息卡片，自动消失，点击按跳转逻辑进入对应页面
 */
export function MessageToast() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, language } = useI18n();
  const [queue, setQueue] = useState<UserMessage[]>([]);
  const [current, setCurrent] = useState<UserMessage | null>(null);
  /** 已提示过的最大消息 ID；null 表示尚未建立基线（首次进入不弹历史消息） */
  const lastSeenRef = useRef<number | null>(null);

  const userId = user?.id ?? null;

  const poll = useCallback(async () => {
    if (!userId) return;
    try {
      const response = await apiClient.get('/api/user/messages', {
        params: { limit: 10, lang: toApiLanguage(language) },
      });
      const data = extractData<{ items: UserMessage[] }>(response);
      const items = data?.items ?? [];
      if (items.length === 0) return;
      const maxId = items.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0);
      const key = `jpm_web_msg_seen_${userId}`;
      if (lastSeenRef.current === null) {
        const stored = Number(localStorage.getItem(key));
        const baseline = Number.isFinite(stored) && stored > 0 ? stored : maxId;
        lastSeenRef.current = baseline;
        if (!(stored > 0)) {
          try {
            localStorage.setItem(key, String(baseline));
          } catch {
            // 隐私模式下写入失败时仅本次会话生效
          }
        }
      }
      const fresh = items
        .filter((item) => (Number(item.id) || 0) > (lastSeenRef.current ?? 0))
        .sort((a, b) => Number(a.id) - Number(b.id));
      if (fresh.length === 0) return;
      lastSeenRef.current = maxId;
      try {
        localStorage.setItem(key, String(maxId));
      } catch {
        // 忽略写入失败
      }
      // 同一轮最多提示 3 条，避免刷屏
      setQueue((prev) => [...prev, ...fresh].slice(-3));
    } catch {
      // 拉取失败静默处理，等待下一轮
    }
  }, [userId, language]);

  // 切换语言后清空正在展示的卡片与队列，按新语言重新拉取
  useEffect(() => {
    setQueue([]);
    setCurrent(null);
  }, [language]);

  useEffect(() => {
    if (!userId) return;
    void poll();
    const timer = window.setInterval(() => {
      if (!document.hidden) void poll();
    }, POLL_MS);
    const onVisibilityChange = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [poll, userId]);

  // 队列逐条展示
  useEffect(() => {
    if (current || queue.length === 0) return;
    setCurrent(queue[0]);
    setQueue((prev) => prev.slice(1));
  }, [queue, current]);

  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => setCurrent(null), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [current]);

  const handleOpen = () => {
    if (!current) return;
    const target = resolveMessageTarget(current);
    void apiClient.post('/api/user/messages/read', { ids: [current.id] }).catch(() => undefined);
    setCurrent(null);
    if (target) navigate(target);
  };

  if (!current) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[90] flex justify-center px-4">
      <div
        className="animate-msg-toast-in pointer-events-auto relative w-full max-w-[380px] overflow-hidden rounded-2xl border"
        style={{
          background: 'var(--bg-panel)',
          borderColor: 'var(--border-subtle)',
          boxShadow: '0 18px 44px rgba(0,0,0,0.34)',
        }}
        role="status"
      >
        <button type="button" onClick={handleOpen} className="flex w-full items-start gap-2.5 p-3.5 text-start">
          <span
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ backgroundImage: 'linear-gradient(135deg, var(--brand-from), var(--brand-to))' }}
          >
            <Bell size={15} />
          </span>
          <div className="min-w-0 flex-1 pe-5">
            <p className="truncate text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              {current.title}
            </p>
            <p className="mt-1 line-clamp-2 text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}>
              {current.content}
            </p>
            <p className="mt-1 text-[10.5px]" style={{ color: 'var(--brand-to)' }}>
              {t('点击查看')}
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setCurrent(null)}
          className="icon-btn absolute right-2 top-2 h-6 w-6"
          aria-label={t('关闭')}
        >
          <X size={13} />
        </button>
        <span
          className="absolute bottom-0 left-0 h-0.5"
          style={{
            backgroundImage: 'linear-gradient(90deg, var(--brand-from), var(--brand-to))',
            animation: `msg-toast-progress ${SHOW_MS}ms linear forwards`,
          }}
        />
      </div>
    </div>
  );
}
