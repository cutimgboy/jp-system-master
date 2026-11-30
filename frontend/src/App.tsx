import { Suspense, lazy, useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { useAuth } from './contexts/AuthContext';
import { tx } from './i18n/text';
import { fetchAndApplyExchangeRates } from './services/exchangeRates';
import { prefetchCoreChunks } from './services/warmup';
import { markRouteChangeStart, reportRouteReady } from './utils/perfMetrics';
import { track } from './utils/track';

const Login = lazy(() =>
  import('./pages/auth/Login').then((module) => ({ default: module.Login })),
);
const AuthCallback = lazy(() =>
  import('./pages/auth/callback').then((module) => ({ default: module.default })),
);
const Splash = lazy(() => import('./pages/splash'));
const Trading = lazy(() => import('./pages/trading'));
const Market = lazy(() => import('./pages/market'));
const Community = lazy(() => import('./pages/community'));
const Positions = lazy(() => import('./pages/positions'));
const OrderDetail = lazy(() => import('./pages/positions/OrderDetail'));
const Profile = lazy(() =>
  import('./pages/profile/index').then((module) => ({
    default: module.default,
  })),
);
const PersonalInfo = lazy(() =>
  import('./pages/personal-info').then((module) => ({
    default: module.PersonalInfo,
  })),
);
const BindPhone = lazy(() =>
  import('./pages/bind-phone').then((module) => ({
    default: module.BindPhone,
  })),
);
const BindEmail = lazy(() =>
  import('./pages/bind-email').then((module) => ({
    default: module.BindEmail,
  })),
);
const MessageCenter = lazy(() =>
  import('./pages/message-center').then((module) => ({
    default: module.MessageCenter,
  })),
);
const ChangePassword = lazy(() =>
  import('./pages/change-password').then((module) => ({
    default: module.ChangePassword,
  })),
);
const SetupPassword = lazy(() =>
  import('./pages/setup-password').then((module) => ({
    default: module.SetupPassword,
  })),
);
const ChangeLanguage = lazy(() =>
  import('./pages/change-language').then((module) => ({
    default: module.ChangeLanguage,
  })),
);
const Settings = lazy(() =>
  import('./pages/settings').then((module) => ({
    default: module.Settings,
  })),
);
const ChartSettings = lazy(() =>
  import('./pages/chart-settings').then((module) => ({
    default: module.ChartSettings,
  })),
);
const InstallApp = lazy(() =>
  import('./pages/install-app').then((module) => ({
    default: module.InstallApp,
  })),
);
const FeedbackPage = lazy(() =>
  import('./pages/feedback').then((module) => ({
    default: module.FeedbackPage,
  })),
);
const AboutUs = lazy(() =>
  import('./pages/about-us').then((module) => ({ default: module.AboutUs })),
);
const Deposit = lazy(() =>
  import('./pages/deposit').then((module) => ({ default: module.Deposit })),
);
const DepositFunds = lazy(() =>
  import('./pages/deposit/funds').then((module) => ({
    default: module.DepositFunds,
  })),
);
const DepositDetail = lazy(() =>
  import('./pages/deposit/detail').then((module) => ({
    default: module.DepositDetail,
  })),
);
const Withdraw = lazy(() =>
  import('./pages/withdraw').then((module) => ({ default: module.Withdraw })),
);
const WithdrawAmount = lazy(() =>
  import('./pages/withdraw/amount').then((module) => ({
    default: module.WithdrawAmount,
  })),
);
const WithdrawDetail = lazy(() =>
  import('./pages/withdraw/detail').then((module) => ({
    default: module.WithdrawDetail,
  })),
);
const FundRecords = lazy(() =>
  import('./pages/fund-records').then((module) => ({
    default: module.FundRecords,
  })),
);
const ActivityDetail = lazy(() =>
  import('./pages/fund-records/activity-detail').then((module) => ({
    default: module.ActivityDetail,
  })),
);
const MyBank = lazy(() =>
  import('./pages/my-bank').then((module) => ({ default: module.MyBank })),
);
const AddBankCard = lazy(() =>
  import('./pages/my-bank/add').then((module) => ({
    default: module.AddBankCard,
  })),
);
const Promotion = lazy(() =>
  import('./pages/promotion').then((module) => ({
    default: module.Promotion,
  })),
);

const NewbieTasks = lazy(() =>
  import('./pages/newbie-tasks').then((module) => ({
    default: module.NewbieTasks,
  })),
);
const Challenge = lazy(() => import('./pages/challenge').then((module) => ({ default: module.Challenge })));
const Checkin = lazy(() => import('./pages/checkin'));
const InviteRules = lazy(() => import('./pages/invite-rules'));
const Invite = lazy(() => import('./pages/invite'));
const InviteLanding = lazy(() => import('./pages/invite-landing'));
const BonusRules = lazy(() => import('./pages/bonus-rules'));
const AccountOpen = lazy(() => import('./pages/account-open'));
const LegalTerms = lazy(() => import('./pages/legal-terms'));
const CustomerService = lazy(() => import('./pages/customer-service'));

function RootRedirect() {
  const { user, token, loading } = useAuth();
  const hasSeenSplash = localStorage.getItem('hasSeenSplash');

  // 等待认证状态初始化完成（包含 token 有效性验证）
  if (loading) {
    return <PageLoader />;
  }

  if (!hasSeenSplash) {
    return <Navigate to="/splash" replace />;
  }

  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  if (user.requiresPasswordSetup) {
    return <Navigate to="/setup-password" replace />;
  }

  // 注册/登录之后：身份验证之前的开户步骤（国家/个人信息/就业/评估）未全部完成
  // （后端真源 accountOpenGate = 'account-open'）的用户强制进入开户流程，
  // 页面按草稿自动续到对应步骤；前置步骤已全部完成（只剩身份/地址验证）则直接进 APP
  if (user.accountOpenGate !== 'app') {
    // kyc_entry_click：强制导流入口（漏斗：注册 → 开户动员）
    track('kyc_entry_click', { entry_source: 'force_gate' });
    return <Navigate to="/account-open" replace />;
  }

  return <Navigate to="/market" replace />;
}

function PageLoader() {
  return (
    <div className="min-h-screen bg-[#09090b] flex items-center justify-center">
      <div className="text-center">
        <div className="inline-block animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#6c48f5]"></div>
        <p className="mt-4 text-[#8a8a93]">{tx('页面加载中...')}</p>
      </div>
    </div>
  );
}

/**
 * 出金导流守卫（KYC 红线：仅出金强制开户，交易/入金不拦）：
 * 覆盖出金模块全部子路由（/withdraw、/withdraw/amount、/withdraw/detail），
 * 未完成开户步骤（accountOpenGate !== 'app'）的用户访问任意出金页面时强制导流开户流程，
 * 堵住此前仅根路径拦截、子路由可直连绕过的缺口（TRADE-003）
 */
function RequireAccountOpen({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <PageLoader />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.accountOpenGate !== 'app') {
    track('kyc_entry_click', { entry_source: 'force_gate' });
    return <Navigate to="/account-open" replace />;
  }
  return <>{children}</>;
}

function OrderDetailCompatRedirect() {
  const { id } = useParams();
  return <Navigate to={`/positions/order/${id || ''}`} replace />;
}

/** 全局路由曝光：page_view 事件（会话质量统计：页面数/末次页面）+ 路由就绪耗时终点 */
function RouteTracker() {
  const location = useLocation();
  useEffect(() => {
    track('page_view', { page: location.pathname });
    // P1 性能埋点：Suspense 内容提交 = 路由就绪（与 App 内的起点标记配对）
    reportRouteReady();
  }, [location.pathname]);
  return null;
}

function App() {
  useTranslation();
  // P1 性能埋点：路由切换起点标记。App 位于 Suspense 外（main.tsx 包裹在 BrowserRouter 内），
  // 导航发起即触发（Suspense 悬挂显示 fallback 时不阻塞），与 RouteTracker 的内容提交配对；
  // 首次渲染不标记：首屏耗时由 perf_web_vitals（FCP/LCP）覆盖，本指标只测切换
  const location = useLocation();
  const firstRenderRef = useRef(true);
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    markRouteChangeStart(location.pathname);
  }, [location.pathname]);

  // 应用启动即拉取后台汇率（1 USD 兑展示币种）：持仓/交易等所有页面共享同一换算基准，
  // 避免直连交易页时使用本地兜底汇率与持仓页不一致；失败静默回退兜底汇率
  useEffect(() => {
    fetchAndApplyExchangeRates();
    // P1 核心链路预热：空闲时预加载底部 Tab 页面 chunk（仅模块缓存，不执行业务逻辑）
    prefetchCoreChunks();
    // app_first_open：首次打开（匿名设备 ID 首次生成，渠道归因锚点，仅上报一次）
    const firstOpenKey = 'track_app_first_open_done';
    if (!localStorage.getItem(firstOpenKey)) {
      localStorage.setItem(firstOpenKey, '1');
      track('app_first_open', {
        invite_code: localStorage.getItem('jpm_pending_invite_code') || '',
      });
    }
  }, []);

  return (
    <Suspense fallback={<PageLoader />}>
      <RouteTracker />
      <Routes>
        <Route path="/splash" element={<Splash />} />
        <Route path="/login" element={<Login />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        {/* 邀请落地页：公开路由，邀请链接 / 二维码扫码入口 */}
        <Route path="/r/:code" element={<InviteLanding />} />
        <Route
          path="/account-open"
          element={
            <ProtectedRoute>
              <AccountOpen />
            </ProtectedRoute>
          }
        />
        <Route
          path="/setup-password"
          element={
            <ProtectedRoute>
              <SetupPassword />
            </ProtectedRoute>
          }
        />
        {/* 条款与政策（App 内详情页，内容与官网 /terms 同源） */}
        <Route
          path="/legal/terms"
          element={
            <ProtectedRoute>
              <LegalTerms />
            </ProtectedRoute>
          }
        />

        <Route path="/" element={<RootRedirect />} />
        <Route
          path="/market"
          element={
            <ProtectedRoute>
              <Market />
            </ProtectedRoute>
          }
        />
        <Route
          path="/trading"
          element={
            <ProtectedRoute>
              <Trading />
            </ProtectedRoute>
          }
        />
        <Route
          path="/community"
          element={
            <ProtectedRoute>
              <Community />
            </ProtectedRoute>
          }
        />
        <Route
          path="/positions"
          element={
            <ProtectedRoute>
              <Positions />
            </ProtectedRoute>
          }
        />
        <Route
          path="/positions/order/:orderId"
          element={
            <ProtectedRoute>
              <OrderDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/personal-info"
          element={
            <ProtectedRoute>
              <PersonalInfo />
            </ProtectedRoute>
          }
        />
        <Route
          path="/bind-phone"
          element={
            <ProtectedRoute>
              <BindPhone />
            </ProtectedRoute>
          }
        />
        <Route
          path="/bind-email"
          element={
            <ProtectedRoute>
              <BindEmail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/message-center"
          element={
            <ProtectedRoute>
              <MessageCenter />
            </ProtectedRoute>
          }
        />
        <Route
          path="/change-password"
          element={
            <ProtectedRoute>
              <ChangePassword />
            </ProtectedRoute>
          }
        />
        <Route
          path="/change-language"
          element={
            <ProtectedRoute>
              <ChangeLanguage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <Settings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/chart-settings"
          element={
            <ProtectedRoute>
              <ChartSettings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/install-app"
          element={
            <ProtectedRoute>
              <InstallApp />
            </ProtectedRoute>
          }
        />
        <Route
          path="/feedback"
          element={
            <ProtectedRoute>
              <FeedbackPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/about-us"
          element={
            <ProtectedRoute>
              <AboutUs />
            </ProtectedRoute>
          }
        />
        <Route
          path="/deposit"
          element={
            <ProtectedRoute>
              <Deposit />
            </ProtectedRoute>
          }
        />
        <Route
          path="/deposit/funds"
          element={
            <ProtectedRoute>
              <DepositFunds />
            </ProtectedRoute>
          }
        />
        <Route
          path="/deposit/detail"
          element={
            <ProtectedRoute>
              <DepositDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/withdraw"
          element={
            <ProtectedRoute>
              <RequireAccountOpen>
                <Withdraw />
              </RequireAccountOpen>
            </ProtectedRoute>
          }
        />
        <Route
          path="/withdraw/amount"
          element={
            <ProtectedRoute>
              <RequireAccountOpen>
                <WithdrawAmount />
              </RequireAccountOpen>
            </ProtectedRoute>
          }
        />
        <Route
          path="/withdraw/detail"
          element={
            <ProtectedRoute>
              <RequireAccountOpen>
                <WithdrawDetail />
              </RequireAccountOpen>
            </ProtectedRoute>
          }
        />
        <Route
          path="/fund-records"
          element={
            <ProtectedRoute>
              <FundRecords />
            </ProtectedRoute>
          }
        />
        <Route
          path="/fund-records/activity/detail"
          element={
            <ProtectedRoute>
              <ActivityDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-bank"
          element={
            <ProtectedRoute>
              <MyBank />
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-bank/add"
          element={
            <ProtectedRoute>
              <AddBankCard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/promotion"
          element={
            <ProtectedRoute>
              <Promotion />
            </ProtectedRoute>
          }
        />
        <Route
          path="/newbie-tasks"
          element={
            <ProtectedRoute>
              <NewbieTasks />
            </ProtectedRoute>
          }
        />
        <Route
          path="/challenge"
          element={
            <ProtectedRoute>
              <Challenge />
            </ProtectedRoute>
          }
        />
        <Route path="/checkin" element={<ProtectedRoute><Checkin /></ProtectedRoute>} />
        <Route path="/invite-rules" element={<ProtectedRoute><InviteRules /></ProtectedRoute>} />
        <Route path="/invite" element={<ProtectedRoute><Invite /></ProtectedRoute>} />
        <Route path="/bonus-rules" element={<ProtectedRoute><BonusRules /></ProtectedRoute>} />
        <Route path="/customer-service" element={<ProtectedRoute><CustomerService /></ProtectedRoute>} />
        <Route path="/order-detail/:id" element={<OrderDetailCompatRedirect />} />
        <Route path="/funds-record" element={<Navigate to="/fund-records" replace />} />
        <Route path="/my-banks" element={<Navigate to="/my-bank" replace />} />
        <Route path="/deposit/add-card" element={<Navigate to="/my-bank/add" replace />} />
        <Route path="/about" element={<Navigate to="/about-us" replace />} />
        <Route path="/activity" element={<Navigate to="/promotion" replace />} />
        <Route path="/profile/info" element={<Navigate to="/personal-info" replace />} />
        <Route path="/profile/language" element={<Navigate to="/change-language" replace />} />
        <Route path="/profile/install" element={<Navigate to="/install-app" replace />} />
        <Route path="/profile/password" element={<Navigate to="/change-password" replace />} />

        <Route path="*" element={<div>{tx('页面未找到')}</div>} />
      </Routes>
    </Suspense>
  );
}

export default App;
