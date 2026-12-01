import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellOff, CheckCheck, X } from 'lucide-react';
import { apiClient, extractData } from '../../lib/api';
import { formatRelativeTime } from '../../lib/format';
import { toApiLanguage } from '../../lib/languages';
import { resolveMessageTarget } from '../../lib/messages';
import { useI18n } from '../../store/language';
import type { UserMessage } from '../../lib/types';

interface MessagesDrawerProps {
  open: boolean;
  onClose: () => void;
  onUnreadChange?: (count: number) => void;
}

const TYPE_LABEL: Record<string, string> = {
  system: '系统',
  trade: '交易',
  deposit: '入金',
  withdraw: '出金',
  campaign: '活动',
  review: '审核',
  market: '行情',
  account: '账户',
};

export function MessagesDrawer({ open, onClose, onUnreadChange }: MessagesDrawerProps) {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const [items, setItems] = useState<UserMessage[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/api/user/messages', {
        params: { limit: 30, lang: toApiLanguage(language) },
      });
      const data = extractData<{ unreadCount: number; items: UserMessage[] }>(response);
      setItems(data?.items ?? []);
      setUnread(Number(data?.unreadCount) || 0);
      onUnreadChange?.(Number(data?.unreadCount) || 0);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [language, onUnreadChange]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const markRead = async (ids?: number[], all = false) => {
    try {
      const response = await apiClient.post('/api/user/messages/read', { ids, all });
      const data = extractData<{ unreadCount: number }>(response);
      const next = Number(data?.unreadCount ?? 0);
      setUnread(next);
      onUnreadChange?.(next);
      setItems((prev) => prev.map((item) => (all || ids?.includes(item.id) ? { ...item, isRead: true } : item)));
    } catch {
      // 已读失败不阻断阅读
    }
  };

  const handleItemClick = async (item: UserMessage) => {
    if (!item.isRead) void markRead([item.id]);
    const target = resolveMessageTarget(item);
    if (target) navigate(target);
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[65] flex justify-end">
      <div className="absolute inset-0 bg-black/45" onClick={onClose} />
      <aside
        className="animate-drawer-in relative flex h-full w-[380px] max-w-[100vw] flex-col border-s"
        style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
      >
        <header className="flex h-14 shrink-0 items-center justify-between border-b px-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-semibold">{t('消息中心')}</span>
            {unread > 0 ? (
              <span className="rounded-full px-1.5 py-0.5 text-[10px] font-medium text-white" style={{ background: 'var(--brand-from)' }}>
                {unread > 99 ? '99+' : unread}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <button type="button" className="icon-btn" title={t('全部已读')} onClick={() => void markRead(undefined, true)}>
              <CheckCheck size={17} />
            </button>
            <button type="button" className="icon-btn" onClick={onClose}>
              <X size={17} />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-2">
          {loading && items.length === 0 ? (
            <div className="space-y-2 p-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="skeleton h-20 rounded-xl" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-[12.5px]" style={{ color: 'var(--text-tertiary)' }}>
              <BellOff size={22} />
              {t('暂无消息')}
            </div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void handleItemClick(item)}
                className="mb-1 w-full rounded-xl p-3 text-start transition-colors hover:bg-[var(--bg-hover)]"
              >
                <div className="flex items-start gap-2">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: item.isRead ? 'transparent' : 'var(--brand-to)' }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium">{item.title}</span>
                      <span className="shrink-0 rounded px-1 text-[10px]" style={{ background: 'var(--bg-panel-2)', color: 'var(--text-tertiary)' }}>
                        {TYPE_LABEL[item.type] ? t(TYPE_LABEL[item.type]) : item.type}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}>
                      {item.content}
                    </p>
                    <p className="mt-1 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      {formatRelativeTime(item.createTime, language)}
                    </p>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
