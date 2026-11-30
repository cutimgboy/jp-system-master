import { useEffect, useState } from 'react';
import { apiClient, extractData } from '../utils/api';

// 未读消息红点单例（P0 请求去重）：
// 多个 HeaderActions 实例（市场页/我的页头部）共享模块级缓存与同一次请求，
// 「app:messages-updated」广播到达时也只发起一次请求，结果广播给所有订阅者。

let cachedUnreadCount = 0;
let fetchInFlight: Promise<void> | null = null;
const subscribers = new Set<(count: number) => void>();

async function fetchUnreadCount(): Promise<void> {
  if (fetchInFlight) return fetchInFlight;
  fetchInFlight = (async () => {
    let next = 0;
    try {
      // 红点数据源：/api/user/messages 的 unreadCount（未登录 401 时隐藏红点）
      const response = await apiClient.get('/api/user/messages');
      const data = extractData<{ unreadCount?: number }>(response);
      next = data?.unreadCount ?? 0;
    } catch {
      next = 0;
    }
    cachedUnreadCount = next;
    subscribers.forEach((notify) => notify(next));
  })();
  try {
    await fetchInFlight;
  } finally {
    fetchInFlight = null;
  }
}

/** 未读消息红点（布尔）：挂载即拉取，后续通过广播/共享缓存同步 */
export function useUnreadMessages(): boolean {
  const [hasMessages, setHasMessages] = useState(cachedUnreadCount > 0);

  useEffect(() => {
    const notify = (count: number) => setHasMessages(count > 0);
    subscribers.add(notify);
    const onMessagesUpdated = () => void fetchUnreadCount();
    window.addEventListener('app:messages-updated', onMessagesUpdated);
    void fetchUnreadCount();
    return () => {
      subscribers.delete(notify);
      window.removeEventListener('app:messages-updated', onMessagesUpdated);
    };
  }, []);

  return hasMessages;
}
