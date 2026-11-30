import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { apiClient, extractData } from '../../utils/api';
import { reconcileAccountLanguage, tx } from '../../i18n/text';
import { prefetchMarketFirstScreen } from '../../services/warmup';

/**
 * Google/Facebook OAuth 承接页
 * 后端回调重定向到本页：?token=xxx → 写入登录态 → 拉取用户信息同步账号语言 → 进入应用
 * （App 根路由会自动把未完成开户的用户导向开户流程）
 */
export default function AuthCallback() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login } = useAuth();
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    const token = searchParams.get('token');
    if (!token) {
      navigate('/login', { replace: true });
      return;
    }
    void (async () => {
      try {
        // 用 token 拉取用户信息（含 language，用于账号语言联动）
        const response = await apiClient.get('/user/info', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const userInfo = extractData(response);
        if (userInfo) {
          login(token, userInfo);
          // P1 登录 → 行情页预取：token 已同步写入，预取行情首屏数据与页面 chunk（失败静默）
          prefetchMarketFirstScreen();
          if (userInfo.language) {
            // 账号语言与本地语言一致化（用户手动选择优先，详见 reconcileAccountLanguage）
            await reconcileAccountLanguage(userInfo.language);
          }
        }
        navigate('/', { replace: true });
      } catch {
        navigate('/login', { replace: true });
      }
    })();
  }, [login, navigate, searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#09090b] text-white">
      <div className="text-[15px] text-white/60">{tx('登录中...')}</div>
    </div>
  );
}
