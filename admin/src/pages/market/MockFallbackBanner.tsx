interface MockFallbackBannerProps {
  visible: boolean;
}

/** 接口失败回退到本地演示数据时的显性提示条 */
export function MockFallbackBanner({ visible }: MockFallbackBannerProps) {
  if (!visible) return null;
  return (
    <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800">
      <span>⚠️ 后端接口不可用或登录已失效，当前展示的是本地演示数据。请以管理员账号重新登录后刷新本页。</span>
    </div>
  );
}
