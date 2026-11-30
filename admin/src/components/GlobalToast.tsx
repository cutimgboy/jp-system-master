import { useEffect, useState } from 'react';
import { Toast } from './Toast';

interface ApiToastDetail {
  message: string;
  type?: 'success' | 'error' | 'warning';
}

export const API_TOAST_EVENT = 'admin:api-toast';

/** 全局 API 提示宿主：渲染 apiClient 响应拦截器派发的统一提示（如 403 没有权限执行该操作） */
export function GlobalToastHost() {
  const [toast, setToast] = useState<ApiToastDetail | null>(null);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<ApiToastDetail>).detail;
      if (detail?.message) {
        setToast({ type: 'error', ...detail });
      }
    };
    window.addEventListener(API_TOAST_EVENT, handler);
    return () => window.removeEventListener(API_TOAST_EVENT, handler);
  }, []);

  if (!toast) return null;
  return <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />;
}
