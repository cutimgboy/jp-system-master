import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiClient, AUTH_EXPIRED_EVENT, extractData, TOKEN_KEY, USER_KEY } from '../lib/api';

export interface WebUser {
  id: number;
  nickname?: string | null;
  phone?: string | null;
  email?: string | null;
  avatar?: string | null;
  language?: string;
  country?: string | null;
  hasPassword?: boolean;
  requiresPasswordSetup?: boolean;
}

interface AuthContextValue {
  token: string | null;
  user: WebUser | null;
  booting: boolean;
  login: (token: string, user: WebUser) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
  updateUser: (patch: Partial<WebUser>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredUser(): WebUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as WebUser) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<WebUser | null>(readStoredUser);
  // 有本地缓存的用户信息时直接放行渲染，/user/info 在后台静默刷新；
  // 仅当只有 token、没有缓存用户时才阻塞首屏，避免页面拿到空用户数据。
  const [booting, setBooting] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)) && !readStoredUser());

  const clearAuth = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
    setBooting(false);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    const response = await apiClient.get('/user/info');
    const data = extractData<WebUser>(response);
    if (data) {
      setUser(data);
      localStorage.setItem(USER_KEY, JSON.stringify(data));
    }
  }, []);

  useEffect(() => {
    const storedToken = localStorage.getItem(TOKEN_KEY);
    if (!storedToken) {
      setBooting(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        await refreshUser();
      } catch (error) {
        // 仅鉴权失效才登出；网络错误保留本地登录态，进入降级展示
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status === 401 || status === 403) {
          clearAuth();
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clearAuth, refreshUser]);

  useEffect(() => {
    const handler = () => clearAuth();
    window.addEventListener(AUTH_EXPIRED_EVENT, handler);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handler);
  }, [clearAuth]);

  const login = useCallback((nextToken: string, nextUser: WebUser) => {
    localStorage.setItem(TOKEN_KEY, nextToken);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
    setBooting(false);
  }, []);

  const updateUser = useCallback((patch: Partial<WebUser>) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      localStorage.setItem(USER_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ token, user, booting, login, logout: clearAuth, refreshUser, updateUser }),
    [token, user, booting, login, clearAuth, refreshUser, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
