import { notFound } from 'next/navigation';

/**
 * [locale] 下未知路径的兜底路由：渲染本地化 404 页（[locale]/not-found.tsx），
 * 确保返回真实 404 状态码而非软 404。
 */
export default function CatchAllNotFound() {
  notFound();
}
