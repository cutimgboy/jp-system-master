import createNextIntlPlugin from 'next-intl/plugin';
import type { NextConfig } from 'next';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// JP-system 后台服务地址（行情管理-品种信息管理的数据源）。
// 通过 rewrites 同源代理，避免跨域，生产环境用 BACKEND_API_BASE 指向真实后台。
const BACKEND_API_BASE = process.env.BACKEND_API_BASE ?? 'http://localhost:3000';

const nextConfig: NextConfig = {
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
  output: 'standalone',
  async rewrites() {
    return [
      // 品种目录与行情接口（含 logo 字段）：GET /backend/products、/backend/products/quotes
      { source: '/backend/products/:path*', destination: `${BACKEND_API_BASE}/api/products/:path*` },
      // 排行榜：GET /backend/community/weekly-board（前端数据配置-本周交易榜配置）
      { source: '/backend/community/:path*', destination: `${BACKEND_API_BASE}/api/community/:path*` },
      // 入金动态：GET /backend/frontend-config/deposit-feed（前端数据配置-用户入金数据配置）
      { source: '/backend/frontend-config/:path*', destination: `${BACKEND_API_BASE}/api/frontend-config/:path*` },
      // 品种 logo 静态资源：/backend/uploads/xxx.svg
      { source: '/backend/uploads/:path*', destination: `${BACKEND_API_BASE}/uploads/:path*` },
      // 历史 K 线（品种详情页价格走势）：GET /backend/quote/kline/:code?interval=1d&limit=N
      { source: '/backend/quote/:path*', destination: `${BACKEND_API_BASE}/api/quote/:path*` },
    ];
  },
};

export default withNextIntl(nextConfig);
