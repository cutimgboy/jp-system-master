import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './store/auth';
import { detectBootstrapLanguage, LanguageProvider } from './store/language';
import { AccountProvider } from './store/account';
import { CurrencyProvider } from './store/currency';
import { TradeColorProvider } from './store/tradeColor';
import { loadLanguageTable } from './i18n';
import './app.css';

const root = createRoot(document.getElementById('root')!);

// 注册 PWA service worker（仅生产构建，避免开发态缓存干扰热更新）
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js');
  });
}

// 词典异步预取，不阻塞挂载：LanguageProvider 加载完成后会触发重渲染；
// 极端网络下先以中文原文渲染，避免首屏被一个语言包卡住。
void loadLanguageTable(detectBootstrapLanguage());

root.render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <LanguageProvider>
          <AccountProvider>
            <CurrencyProvider>
              <TradeColorProvider>
                <App />
              </TradeColorProvider>
            </CurrencyProvider>
          </AccountProvider>
        </LanguageProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
