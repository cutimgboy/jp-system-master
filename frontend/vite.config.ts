import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    tsconfigPaths(),
    {
      name: "ignore-chrome-devtools",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith('/.well-known/appspecific/')) {
            res.statusCode = 204;
            res.end();
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    port: 5173,
    // 允许通过内网穿透域名（如 *.trycloudflare.com）访问演示
    allowedHosts: ['.trycloudflare.com'],
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/auth': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/user': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      // 使用正则匹配 /account/xxx，避免误代理前端路由 /account-open
      '^/account/': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/bank-card': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/system-bank-card': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/deposit': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        // 前端页面路由 /deposit 与入金 API 路径同名：浏览器页面访问（Accept: text/html）返回 SPA，接口调用照常代理
        bypass: (req) => {
          if (req.method === 'GET' && (req.headers.accept || '').includes('text/html')) {
            return '/index.html';
          }
        },
      },
      '/trade': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      // 出金申请与出金记录（后端待补齐 /withdraw 接口）
      '/withdraw': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        // 前端页面路由 /withdraw 与出金 API 路径同名：浏览器页面访问（Accept: text/html）返回 SPA，接口调用照常代理
        bypass: (req) => {
          if (req.method === 'GET' && (req.headers.accept || '').includes('text/html')) {
            return '/index.html';
          }
        },
      },
      // 出入金渠道配置（用户侧查询，与后台 /admin/payment-channels 同源数据）
      '/payment-channels': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/reward': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/community': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        // 前端页面路由 /community 与社区 API 路径同名：浏览器页面访问（Accept: text/html）返回 SPA，接口调用照常代理
        bypass: (req) => {
          if (req.method === 'GET' && (req.headers.accept || '').includes('text/html')) {
            return '/index.html';
          }
        },
      },
      // 开户流程图片上传与上传文件静态访问
      '/upload': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    include: ['react-vant'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return;
          }

          if (id.includes('react-vant')) {
            return 'ui-react-vant';
          }

          if (id.includes('framer-motion')) {
            return 'motion';
          }

          // P2-2 vendor 拆分：仅 ShareSheet/InviteCardModal（懒加载模块）使用，
          // 独立成 chunk 后首屏 vendor 不再包含，分享/邀请弹窗打开时按需加载
          if (id.includes('qrcode') || id.includes('html-to-image')) {
            return 'share-libs';
          }

          return 'vendor';
        },
      },
    },
  },
});
