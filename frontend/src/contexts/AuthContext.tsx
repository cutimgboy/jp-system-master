import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { devWarnOnce } from '../utils/devLog';
import { apiClient, extractData } from '../utils/api';
import { isNetworkError, withRetry } from '../utils/network';
import { tx } from "../i18n/text";
import { resetDisplayCurrencyForUser } from '../utils/currencies';
interface User {
  id: number;
  phone: string | null;
  email?: string | null;
  nickname?: string;
  avatar?: string;
  status?: number;
  /** 账号语言（注册时写入，H5 切换语言时同步，后台用户详情联动） */
  language?: string;
  /** 注册渠道：phone/email/google/facebook */
  registerChannel?: string;
  hasPassword?: boolean;
  requiresPasswordSetup?: boolean;
  /** 现居住国家/地区（来自开户资料 user_account_open，/user/info 聚合下发）；
   *  为空表示尚未选择国籍：APP 强制停留在开户-国籍选择页 */
  country?: string | null;
  /** 开户门禁（后端真源，登录接口与 /user/info 同源下发）：
   *  'account-open' → 身份验证之前的开户步骤未完成，强制跳转开户流程；
   *  'app' → 前置步骤已全部完成，直接进入 APP（剩余身份/地址验证稍后在流程内完成） */
  accountOpenGate?: 'app' | 'account-open';
}
interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (token: string, user: User) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}
const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({
  children
}: {
  children: ReactNode;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // 初始化：从 localStorage 读取 token 和用户信息
  useEffect(() => {
    const initAuth = async () => {
      const storedToken = localStorage.getItem('token');
      const storedUser = localStorage.getItem('user');

      if (storedToken && storedUser) {
        try {
          // 验证 token 是否有效，并刷新用户信息
          // 先验证再设置用户状态，避免 token 失效时仍误判为已登录
          // 弱网下只读接口轻量重试一次，降低后端瞬态抖动导致的误踢出
          await withRetry(() => refreshUserInfo(storedToken));
          // 登录态滑动续期：每次打开 APP 静默换取全新有效期的令牌（30 天），
          // 只要用户在有效期内继续使用，登录态会一直向后延续
          try {
            const refreshRes = await withRetry(() => apiClient.post('/auth/refresh-token', {}, {
              headers: { Authorization: `Bearer ${storedToken}` },
            }));
            const refreshData = extractData<{ token?: string }>(refreshRes);
            if (refreshData?.token) {
              localStorage.setItem('token', refreshData.token);
            }
          } catch (refreshError) {
            // 续期失败不影响当前登录态（token 本身仍有效）
            devWarnOnce(tx("登录态续期失败:"), refreshError);
          }
          // refreshUserInfo 成功后已将最新用户（含 country/requiresPasswordSetup 等后端真源字段）
          // 写回 localStorage，这里必须用最新值初始化状态，不能用启动前的旧缓存覆盖
          const latestUser = normalizeUser(JSON.parse(localStorage.getItem('user') || storedUser));
          setToken(localStorage.getItem('token') || storedToken);
          setUser(latestUser);
        } catch (error) {
          devWarnOnce(tx("初始化认证失败:"), error);
          // 仅当服务端明确返回 401/403（token 确实失效）才清除登录态；
          // 网络层失败（断网/超时）与 5xx 等非鉴权错误一律保留登录态，进入离线/降级展示，
          // 等下次请求成功再由 refreshUser 恢复最新资料，
          // 避免后端瞬态不可用被误判为 token 失效、强制用户重新登录（「频繁被登出」的主因）
          const status = (error as any)?.response?.status;
          const isAuthInvalid = status === 401 || status === 403;
          if (!isAuthInvalid) {
            devWarnOnce(
              isNetworkError(error)
                ? tx("网络异常，已进入离线降级模式:")
                : tx("服务端暂不可用，已进入离线降级模式:"),
              error,
            );
            // 降级使用本地缓存的用户信息进入 APP；缓存损坏无法降级时才按未登录处理
            try {
              setToken(storedToken);
              setUser(normalizeUser(JSON.parse(storedUser)));
            } catch {
              localStorage.removeItem('token');
              localStorage.removeItem('user');
              setToken(null);
              setUser(null);
            }
          } else {
            // Token 无效，清除本地存储与状态（不进入任何模拟登录，强制重新登录）
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            setToken(null);
            setUser(null);
          }
        }
      }
      setLoading(false);
    };
    initAuth();
  }, []);

  const normalizeUser = (value: User): User => ({
    ...value,
    hasPassword: typeof value.hasPassword === 'boolean' ? value.hasPassword : undefined,
    requiresPasswordSetup: typeof value.requiresPasswordSetup === 'boolean' ? value.requiresPasswordSetup : false,
    country: typeof value.country === 'string' ? value.country : null,
    // 兼容旧缓存（无 accountOpenGate 字段）：回退 country 判断，保持旧门禁行为
    accountOpenGate: value.accountOpenGate === 'app' || value.accountOpenGate === 'account-open'
      ? value.accountOpenGate
      : (value.country ? 'app' : 'account-open')
  });

  // 刷新用户信息
  const refreshUserInfo = async (authToken?: string) => {
    try {
      const currentToken = authToken || token;
      if (!currentToken) return;
      const response = await apiClient.get('/user/info', {
        headers: {
          Authorization: `Bearer ${currentToken}`
        }
      });
      const userData = extractData(response);
      if (userData) {
        const normalizedUser = normalizeUser(userData);
        // 同账号二次拉取 no-op；设备上残留他人登录态时按新账号重置币种
        resetDisplayCurrencyForUser(normalizedUser?.id);
        setUser(normalizedUser);
        localStorage.setItem('user', JSON.stringify(normalizedUser));
      }
    } catch (error) {
      devWarnOnce(tx("刷新用户信息失败:"), error);
      throw error;
    }
  };

  // 登录
  const login = (newToken: string, newUser: User) => {
    const normalizedUser = normalizeUser(newUser);
    // 展示币种按账号隔离：换账号登录时清掉上一账号的持久化币种（脏数据回国家默认 USD）
    resetDisplayCurrencyForUser(normalizedUser?.id);
    setToken(newToken);
    setUser(normalizedUser);
    localStorage.setItem('token', newToken);
    localStorage.setItem('user', JSON.stringify(normalizedUser));
  };

  // 登出
  const logout = () => {
    setToken(null);
    setUser(null);
    // 登出后回到游客态：清掉该账号的展示币种，避免下个登录账号继承
    resetDisplayCurrencyForUser(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  };

  // 刷新用户信息（供外部调用）
  const refreshUser = async () => {
    await refreshUserInfo();
  };
  return <AuthContext.Provider value={{
    user,
    token,
    loading,
    login,
    logout,
    refreshUser
  }}>
      {children}
    </AuthContext.Provider>;
}

// 自定义 Hook
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
