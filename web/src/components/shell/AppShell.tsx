import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { MessageToast } from './MessageToast';

export function AppShell() {
  const location = useLocation();

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)' }}>
      <Sidebar />
      <div
        className="min-h-screen transition-[padding] duration-200"
        style={{ paddingInlineStart: 'var(--nav-w)' }}
      >
        <Topbar />
        {/* 站内信即时提醒：新消息到达时在页面顶部居中弹出 */}
        <MessageToast />
        {/* 路由切换时整页淡入，弱化页面间的跳变 */}
        <main
          key={location.pathname}
          className={`animate-fade-in min-w-0 px-4 py-4 sm:px-5 sm:py-5 ${
            location.pathname === '/leaderboard' ? 'is-leaderboard' : ''
          }`}
        >
          {/* 页面分包按需加载，加载期间保留侧边栏与顶栏，避免整页白屏 */}
          <Suspense
            fallback={
              <div className="flex min-h-[50vh] items-center justify-center">
                <Loader2 size={18} className="animate-spin" style={{ color: 'var(--text-tertiary)' }} />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
