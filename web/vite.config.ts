import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

// Web 交易端开发代理：沿用 APP 的同一套后端接口前缀
const proxy = (prefix: string) => ({
  [prefix]: {
    target: 'http://localhost:3000',
    changeOrigin: true,
  },
});

/** dev / preview 共用的后端代理表（preview 用于生产包的本地性能验证） */
const apiProxy = {
  ...proxy('/api'),
  ...proxy('/auth'),
  ...proxy('/user'),
  ...proxy('/account'),
  // 注意：不能整体代理 /trade，否则前端路由 /trade 会被转发到后端导致刷新 404
  ...proxy('/trade/order'),
  ...proxy('/trade/orders'),
  ...proxy('/trade/conditional-orders'),
  ...proxy('/trade/stats'),
  ...proxy('/trade/dashboard'),
  ...proxy('/deposit'),
  ...proxy('/withdraw'),
  ...proxy('/bank-card'),
  ...proxy('/reward'),
  ...proxy('/community'),
  ...proxy('/upload'),
  ...proxy('/uploads'),
  ...proxy('/payment-channels'),
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // 第三方库独立分包：业务代码发版时用户仍可命中 vendor 缓存
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          icons: ['lucide-react'],
        },
      },
    },
  },
  server: {
    port: 5178,
    proxy: apiProxy,
  },
  preview: {
    port: 4173,
    proxy: apiProxy,
  },
});
