import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [react(), tailwindcss(), tsconfigPaths()],
  optimizeDeps: {
    // 启动时预构建高频依赖，避免开发期首次访问时才发现依赖再中断转换（冷启动卡顿主因）
    include: ['react', 'react-dom', 'react-dom/client', 'react-router-dom', 'axios', 'lucide-react'],
  },
  server: {
    port: 5176,
    // 预热高频共享模块：登录页/布局/导航/API 客户端在首屏必经，提前按需转换消除瀑布
    warmup: {
      clientFiles: [
        'src/main.tsx',
        'src/App.tsx',
        'src/app.css',
        'src/utils/api.ts',
        'src/components/Toast.tsx',
        'src/components/AdminUI.tsx',
        'src/components/ProtectedRoute.tsx',
        'src/config/navigation.tsx',
        'src/pages/Login.tsx',
      ],
    },
  },
});
