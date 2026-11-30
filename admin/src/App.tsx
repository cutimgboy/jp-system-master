import { lazy, Suspense, type ComponentType } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { GlobalToastHost } from './components/GlobalToast';
import { AdminLayout } from './components/AdminLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Login } from './pages/Login';
import { adminNavItems } from './config/navigation';

/**
 * 路由级代码分割：页面组件按需加载（命名导出转 default 供 lazy 使用）。
 * 登录页与后台布局（导航壳）保持常驻主包，保证首屏与切换骨架即时渲染。
 */
const lazyNamed = (loader: () => Promise<Record<string, unknown>>, name: string) =>
  lazy(() => loader().then((mod) => ({ default: mod[name] as ComponentType })));

const AccountManagement = lazyNamed(() => import('./pages/system/AccountManagement'), 'AccountManagement');
const NotificationConfig = lazyNamed(() => import('./pages/system/NotificationConfig'), 'NotificationConfig');
const NotificationAlerts = lazyNamed(() => import('./pages/system/NotificationAlerts'), 'NotificationAlerts');
const PaymentChannels = lazyNamed(() => import('./pages/PaymentChannels'), 'PaymentChannels');
const DepositReview = lazyNamed(() => import('./pages/DepositReview'), 'DepositReview');
const OrderManagement = lazyNamed(() => import('./pages/OrderManagement'), 'OrderManagement');
const TradeMonitor = lazyNamed(() => import('./pages/TradeMonitor'), 'TradeMonitor');
const RewardSettings = lazyNamed(() => import('./pages/RewardSettings'), 'RewardSettings');
const CommunityManagement = lazyNamed(() => import('./pages/CommunityManagement'), 'CommunityManagement');
const FeedbackManagement = lazyNamed(() => import('./pages/FeedbackManagement'), 'FeedbackManagement');
const ServiceChat = lazyNamed(() => import('./pages/service/ServiceChat'), 'ServiceChat');
const AppPushManagement = lazyNamed(() => import('./pages/MessageManagement'), 'AppPushManagement');
const SmsPushManagement = lazyNamed(() => import('./pages/MessageManagement'), 'SmsPushManagement');
const EmailPushManagement = lazyNamed(() => import('./pages/MessageManagement'), 'EmailPushManagement');
const PushTemplateManagement = lazyNamed(() => import('./pages/NotificationPush'), 'PushTemplateManagement');
const PushRecordManagement = lazyNamed(() => import('./pages/NotificationPush'), 'PushRecordManagement');
const PushBroadcastManagement = lazyNamed(() => import('./pages/NotificationPush'), 'PushBroadcastManagement');
const HotTradeConfig = lazyNamed(() => import('./pages/HotTradeConfig'), 'HotTradeConfig');
const UserIdentityManagement = lazyNamed(() => import('./pages/UserIdentityManagement'), 'UserIdentityManagement');
const UserList = lazyNamed(() => import('./pages/UserList'), 'UserList');
const UserDetail = lazyNamed(() => import('./pages/UserDetail'), 'UserDetail');
const AssetOverview = lazyNamed(() => import('./pages/asset/AssetOverview'), 'AssetOverview');
const DepositWithdrawRecords = lazyNamed(() => import('./pages/asset/DepositWithdrawRecords'), 'DepositWithdrawRecords');
const FundFlowDetails = lazyNamed(() => import('./pages/asset/FundFlowDetails'), 'FundFlowDetails');
const RebateManagement = lazyNamed(() => import('./pages/RebateManagement'), 'RebateManagement');
const ExchangeRateManagement = lazyNamed(() => import('./pages/ExchangeRateManagement'), 'ExchangeRateManagement');
const NewbieCampaign = lazyNamed(() => import('./pages/campaigns/NewbieCampaign'), 'NewbieCampaign');
const InviteCampaign = lazyNamed(() => import('./pages/campaigns/InviteCampaign'), 'InviteCampaign');
const CheckinCampaign = lazyNamed(() => import('./pages/campaigns/CheckinCampaign'), 'CheckinCampaign');
const ChallengeCampaign = lazyNamed(() => import('./pages/campaigns/ChallengeCampaign'), 'ChallengeCampaign');
const Ledger = lazyNamed(() => import('./pages/Ledger'), 'Ledger');
const IdentityReview = lazyNamed(() => import('./pages/reviews/IdentityReview'), 'IdentityReview');
const AddressReview = lazyNamed(() => import('./pages/reviews/AddressReview'), 'AddressReview');
const WithdrawReview = lazyNamed(() => import('./pages/reviews/WithdrawReview'), 'WithdrawReview');
const RebateReview = lazyNamed(() => import('./pages/reviews/RebateReview'), 'RebateReview');
const SecondaryApproval = lazyNamed(() => import('./pages/reviews/SecondaryApproval'), 'SecondaryApproval');
const RejectReasonConfig = lazyNamed(() => import('./pages/reviews/RejectReasonConfig'), 'RejectReasonConfig');
const LeaderboardConfig = lazyNamed(() => import('./pages/frontend-config/LeaderboardConfig'), 'LeaderboardConfig');
const DepositFeedConfig = lazyNamed(() => import('./pages/frontend-config/DepositFeedConfig'), 'DepositFeedConfig');
const RegistrationCountryConfig = lazyNamed(() => import('./pages/frontend-config/RegistrationCountryConfig'), 'RegistrationCountryConfig');
const LearnCenterConfig = lazyNamed(() => import('./pages/frontend-config/LearnCenterConfig'), 'LearnCenterConfig');
const AnalyticsOverview = lazyNamed(() => import('./pages/analytics/AnalyticsOverview'), 'AnalyticsOverview');
const AnalyticsFunnel = lazyNamed(() => import('./pages/analytics/AnalyticsFunnel'), 'AnalyticsFunnel');
const AnalyticsLifecycle = lazyNamed(() => import('./pages/analytics/AnalyticsLifecycle'), 'AnalyticsLifecycle');
const AnalyticsRetention = lazyNamed(() => import('./pages/analytics/AnalyticsRetention'), 'AnalyticsRetention');
const AnalyticsSymbols = lazyNamed(() => import('./pages/analytics/AnalyticsSymbols'), 'AnalyticsSymbols');
const InstrumentInfoManagement = lazyNamed(() => import('./pages/market/InstrumentInfoManagement'), 'InstrumentInfoManagement');
const InstrumentDetail = lazyNamed(() => import('./pages/market/InstrumentDetail'), 'InstrumentDetail');
const TradingConfigManagement = lazyNamed(() => import('./pages/market/TradingConfigManagement'), 'TradingConfigManagement');
const TradingConfigDetail = lazyNamed(() => import('./pages/market/TradingConfigDetail'), 'TradingConfigDetail');
const QuoteDataManagement = lazyNamed(() => import('./pages/market/QuoteDataManagement'), 'QuoteDataManagement');
const QuoteViewer = lazyNamed(() => import('./pages/market/QuoteViewer'), 'QuoteViewer');
const HolidayCalendar = lazyNamed(() => import('./pages/market/HolidayCalendar'), 'HolidayCalendar');

/** 懒加载页面切换时的统一骨架 */
function PageFallback() {
  return (
    <div className="flex h-screen items-center justify-center text-sm text-slate-400">加载中...</div>
  );
}

function App() {
  return (
    <>
      {/* 全局 API 提示（如 403 没有权限执行该操作），由 apiClient 拦截器派发 */}
      <GlobalToastHost />
      <Suspense fallback={<PageFallback />}>
      <Routes>
      {/* 登录页面 */}
      <Route path="/login" element={<Login />} />

      {/* 行情查看器（列表页「查看行情」新窗口打开，独立布局；同样需要登录保护） */}
      <Route
        path="/market/quote-viewer/:symbol"
        element={
          <ProtectedRoute>
            <QuoteViewer />
          </ProtectedRoute>
        }
      />

      {/* 后台管理页面 - 需要登录 */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to={adminNavItems[0].path} replace />} />
        <Route path="users" element={<UserList />} />
        <Route path="users/:id" element={<UserDetail />} />
        <Route path="assets" element={<Navigate to="/assets/overview" replace />} />
        <Route path="assets/overview" element={<AssetOverview />} />
        <Route path="assets/deposit-withdraw" element={<DepositWithdrawRecords />} />
        <Route path="assets/fund-flows" element={<FundFlowDetails />} />
        <Route path="assets/exchange-rates" element={<ExchangeRateManagement />} />
        <Route path="rebates" element={<RebateManagement />} />
        <Route path="exchange-rates" element={<Navigate to="/assets/exchange-rates" replace />} />
        <Route path="campaigns" element={<Navigate to="/campaigns/newbie" replace />} />
        <Route path="campaigns/newbie" element={<NewbieCampaign />} />
        <Route path="campaigns/invite" element={<InviteCampaign />} />
        <Route path="campaigns/checkin" element={<CheckinCampaign />} />
        <Route path="campaigns/challenge" element={<ChallengeCampaign />} />
        <Route path="campaigns/ledger" element={<Ledger />} />
        <Route path="reviews" element={<Navigate to="/reviews/identity" replace />} />
        <Route path="reviews/identity" element={<IdentityReview />} />
        <Route path="reviews/address" element={<AddressReview />} />
        <Route path="reviews/deposit" element={<DepositReview />} />
        <Route path="reviews/withdraw" element={<WithdrawReview />} />
        <Route path="reviews/rebate" element={<RebateReview />} />
        <Route path="reviews/approvals" element={<SecondaryApproval />} />
        <Route path="reviews/reject-reasons" element={<RejectReasonConfig />} />
        <Route path="frontend-config" element={<Navigate to="/frontend-config/leaderboards" replace />} />
        <Route path="frontend-config/leaderboards" element={<LeaderboardConfig />} />
        <Route path="frontend-config/deposit-feed" element={<DepositFeedConfig />} />
        <Route path="frontend-config/countries" element={<RegistrationCountryConfig />} />
        <Route path="frontend-config/learn" element={<LearnCenterConfig />} />
        <Route path="frontend-config/exchange-rates" element={<Navigate to="/assets/exchange-rates" replace />} />
        <Route path="market" element={<Navigate to="/market/instruments" replace />} />
        <Route path="market/instruments" element={<InstrumentInfoManagement />} />
        <Route path="market/instruments/:id" element={<InstrumentDetail />} />
        <Route path="market/trading-configs" element={<TradingConfigManagement />} />
        <Route path="market/trading-configs/:symbol" element={<TradingConfigDetail />} />
        <Route path="market/quotes" element={<QuoteDataManagement />} />
        <Route path="frontend-config/hot-trades" element={<HotTradeConfig />} />
        <Route path="market/holidays" element={<HolidayCalendar />} />
        <Route path="payment-channels" element={<PaymentChannels />} />
        <Route path="user-identities" element={<UserIdentityManagement />} />
        <Route path="deposit-review" element={<DepositReview />} />
        <Route path="order-management" element={<OrderManagement />} />
        <Route path="analytics" element={<Navigate to="/analytics/overview" replace />} />
        <Route path="analytics/overview" element={<AnalyticsOverview />} />
        <Route path="analytics/funnel" element={<AnalyticsFunnel />} />
        <Route path="analytics/lifecycle" element={<AnalyticsLifecycle />} />
        <Route path="analytics/retention" element={<AnalyticsRetention />} />
        <Route path="analytics/symbols" element={<AnalyticsSymbols />} />
        <Route path="trade-monitor" element={<TradeMonitor />} />
        <Route path="reward-settings" element={<RewardSettings />} />
        <Route path="community-management" element={<CommunityManagement />} />
        <Route path="message-management" element={<Navigate to="/messages/templates" replace />} />
        <Route path="messages" element={<Navigate to="/messages/templates" replace />} />
        <Route path="messages/templates" element={<PushTemplateManagement />} />
        <Route path="messages/records" element={<PushRecordManagement />} />
        <Route path="messages/broadcast" element={<PushBroadcastManagement />} />
        <Route path="messages/app" element={<AppPushManagement />} />
        <Route path="messages/sms" element={<SmsPushManagement />} />
        <Route path="messages/email" element={<EmailPushManagement />} />
        <Route path="feedback" element={<FeedbackManagement />} />
        <Route path="service-chat" element={<ServiceChat />} />
        <Route path="system" element={<Navigate to="/system/accounts" replace />} />
        <Route path="system/accounts" element={<AccountManagement />} />
        <Route path="system/notification-config" element={<NotificationConfig />} />
        <Route path="system/notification-alerts" element={<NotificationAlerts />} />
      </Route>

      {/* 404 页面 */}
      <Route path="*" element={<div className="flex items-center justify-center h-screen text-gray-400">404 - 页面未找到</div>} />
      </Routes>
      </Suspense>
    </>
  );
}

export default App;
