/**
 * 路由 chunk 预取：鼠标悬停/键盘聚焦导航时提前加载目标页面，
 * 点击切换时直接命中已下载的模块，减少白屏等待。
 * key 必须与 App.tsx 中的路由路径一致。
 */
const loaders: Record<string, () => Promise<unknown>> = {
  '/': () => import('../pages/DashboardPage'),
  '/markets': () => import('../pages/MarketsPage'),
  '/trade': () => import('../pages/TradePage'),
  '/funds': () => import('../pages/FundsPage'),
  '/campaigns': () => import('../pages/CampaignsPage'),
  '/leaderboard': () => import('../pages/LeaderboardPage'),
  '/support': () => import('../pages/SupportPage'),
  '/me': () => import('../pages/MePage'),
  '/account-open': () => import('../pages/AccountOpenPage'),
  '/settings': () => import('../pages/SettingsPage'),
};

const prefetched = new Set<string>();

export function prefetchRoute(path: string): void {
  if (prefetched.has(path)) return;
  const loader = loaders[path];
  if (!loader) return;
  prefetched.add(path);
  void loader().catch(() => {
    // 预取失败不影响正常跳转，下次悬停重试
    prefetched.delete(path);
  });
}
