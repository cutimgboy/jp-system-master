// P1 核心链路预热（性能优化 · 低风险无状态）：
// - prefetchCoreChunks：空闲时预热底部 Tab 页面 chunk（仅模块缓存，不执行业务逻辑），
//   Tab 首次切换不再等待 chunk 下载（弱网收益最明显）；
// - prefetchMarketFirstScreen：登录成功后预取行情页默认 Tab（Crypto）首屏数据并写入
//   useApiQuery 缓存（复用 market 页导出的同一映射，缓存契约一致），登录 → 行情页
//   首屏可见提前约 1 个 RTT；失败静默，不影响登录流程。
// 调用点：App 挂载（chunk 预热）/ Login completeLogin 与 auth callback（数据预取）。
import { writeApiCache } from '../hooks/useApiQuery';
import apiClient, { extractData } from '../utils/api';

let chunksWarm = false;

/** 空闲时预热底部 Tab 页面 chunk；requestIdleCallback 不可用时 setTimeout 兜底 */
export function prefetchCoreChunks(): void {
  if (chunksWarm) {
    return;
  }
  chunksWarm = true;
  const runWhenIdle = (cb: () => void) => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => cb(), { timeout: 3000 });
    } else {
      setTimeout(cb, 1500);
    }
  };
  runWhenIdle(() => {
    void import('../pages/market').catch(() => {});
    void import('../pages/trading').catch(() => {});
    void import('../pages/positions').catch(() => {});
    void import('../pages/community').catch(() => {});
    void import('../pages/profile/index').catch(() => {});
  });
}

let marketPrefetched = false;

/**
 * 登录成功后预取行情首屏（fire-and-forget，失败静默）：
 * token 已由 AuthContext.login 同步写入 localStorage，预取请求会正常携带 Authorization；
 * 写入映射后的 Market[]（与 market 页 writeApiCache 的数据结构完全一致），
 * 行情页挂载时命中缓存直接渲染，不再白屏等接口。
 */
export function prefetchMarketFirstScreen(): void {
  if (marketPrefetched) {
    return;
  }
  marketPrefetched = true;
  void (async () => {
    // 动态 import 复用 market 页的映射函数（同时完成该 chunk 预热），避免复制映射逻辑产生漂移
    const [marketModule, response] = await Promise.all([
      import('../pages/market'),
      apiClient.get('/api/products/quotes', { params: { type: 'Crypto' } }).catch(() => null),
    ]);
    const quotes = response ? extractData(response) : null;
    if (Array.isArray(quotes)) {
      writeApiCache('market:quotes:crypto', quotes.map(marketModule.mapQuoteToMarket));
    }
  })().catch(() => {});
}
