import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { AccountProvider } from './contexts/AccountContext';
import { TradeColorProvider } from './contexts/TradeColorContext';
import App from './App';
import { normalizeLanguage } from './i18n/text';
import { initI18n } from './i18n/config';
import { initPerfMetrics } from './utils/perfMetrics';
import './app.css';

document.documentElement.classList.add('dark');
document.documentElement.style.colorScheme = 'dark';
document.body.classList.add('dark');

// bfcache 场景兜底：跨文档返回（如刷新/冷加载直达「切换语言」页后返回上一页）时，
// 浏览器可能恢复旧语言的页面快照（React 不重跑）。检测到缓存页语言与当前语言不一致时强制刷新
window.addEventListener('pageshow', (event) => {
  if ((event as PageTransitionEvent).persisted) {
    const stored = localStorage.getItem('i18nextLng') || 'zh-CN';
    if (normalizeLanguage(document.documentElement.lang) !== normalizeLanguage(stored)) {
      window.location.reload();
    }
  }
});

// 首渲染前加载「当前语言 + fallback」语言包（P0-1 i18n 懒加载改造）；
// 加载失败不阻塞启动（语言包为本地静态资源，失败概率极低）
initI18n().catch(() => {}).then(() => {
  // P1 性能埋点：首渲染前注册 FCP/LCP 观察器（buffered 捕获首屏指标，设备级采样）
  initPerfMetrics();
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <BrowserRouter>
        <AuthProvider>
          <AccountProvider>
            <TradeColorProvider>
              <App />
            </TradeColorProvider>
          </AccountProvider>
        </AuthProvider>
      </BrowserRouter>
    </React.StrictMode>
  );
});
