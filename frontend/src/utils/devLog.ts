// 开发调试日志：仅在 dev 构建输出，且同一标签只输出一次。
// 用于「接口不可用 → 本地兜底」这类预期内降级提示，避免后端未上线时控制台刷屏。
const loggedTags = new Set<string>();

export function devWarnOnce(tag: string, ...args: unknown[]) {
  if (!import.meta.env.DEV) return;
  if (loggedTags.has(tag)) return;
  loggedTags.add(tag);
  console.warn(tag, ...args);
}
