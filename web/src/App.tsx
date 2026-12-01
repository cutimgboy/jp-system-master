import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppShell } from './components/shell/AppShell';
import { OnboardingGate } from './components/onboarding/OnboardingGate';
import { useAuth } from './store/auth';
import { useI18n } from './store/language';
import { initTheme } from './lib/theme';

// 路由级懒加载：页面各自分包，首屏只加载当前路由需要的代码
const LoginPage = lazy(() => import('./pages/LoginPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const FundsPage = lazy(() => import('./pages/FundsPage'));
const MePage = lazy(() => import('./pages/MePage'));
const AccountOpenPage = lazy(() => import('./pages/AccountOpenPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const TradePage = lazy(() => import('./pages/TradePage'));
const MarketsPage = lazy(() => import('./pages/MarketsPage'));
const CampaignsPage = lazy(() => import('./pages/CampaignsPage'));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'));
const SupportPage = lazy(() => import('./pages/SupportPage'));

function FullScreenLoader() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center" style={{ background: 'var(--bg-base)' }}>
      <div className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
        <Loader2 size={18} className="animate-spin" />
        {t('正在加载交易终端…')}
      </div>
    </div>
  );
}

function RequireAuth() {
  const { token, booting } = useAuth();
  const location = useLocation();

  if (booting) {
    return <FullScreenLoader />;
  }

  if (!token) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  return <Outlet />;
}

export default function App() {
  useEffect(() => {
    initTheme();
  }, []);

  return (
    <Suspense fallback={<FullScreenLoader />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route
            element={
              <OnboardingGate>
                <Outlet />
              </OnboardingGate>
            }
          >
            <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="markets" element={<MarketsPage />} />
            <Route path="trade" element={<TradePage />} />
            {/* 资金、我的、设置均为单页聚合，二级功能以模块卡片形式呈现 */}
            <Route path="funds" element={<FundsPage />} />
            <Route path="funds/deposit" element={<Navigate to="/funds" replace />} />
            <Route path="funds/withdraw" element={<Navigate to="/funds" replace />} />
            <Route path="funds/history" element={<Navigate to="/funds" replace />} />
            <Route path="funds/ledger" element={<Navigate to="/funds" replace />} />
            <Route path="funds/cards" element={<Navigate to="/me" replace />} />
            <Route path="campaigns" element={<CampaignsPage />} />
            <Route path="leaderboard" element={<LeaderboardPage />} />
            <Route path="support" element={<SupportPage />} />
            <Route path="me" element={<MePage />} />
            <Route path="account-open" element={<AccountOpenPage />} />
            <Route path="profile" element={<Navigate to="/me" replace />} />
            <Route path="profile/kyc" element={<Navigate to="/me" replace />} />
            <Route path="profile/security" element={<Navigate to="/me" replace />} />
            <Route path="profile/invite" element={<Navigate to="/me" replace />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="settings/language" element={<Navigate to="/settings" replace />} />
            <Route path="settings/notifications" element={<Navigate to="/settings" replace />} />
            <Route path="settings/display" element={<Navigate to="/settings" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
