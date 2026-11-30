// 行情展示工具函数。
// 历史上的模拟行情生成器（getMockQuotes/getMockKline 等）已随服务端行情对接完成而移除，
// 仅保留各页面共用的价格格式化工具。

// 根据价格数量级选择显示精度（小价格品种如 SHIB 需要更多小数位）
export function formatPrice(price: number): string {
  if (!Number.isFinite(price)) {
    return '0.00';
  }
  const abs = Math.abs(price);
  if (abs >= 10) {
    return price.toFixed(2);
  }
  if (abs >= 0.1) {
    return price.toFixed(4);
  }
  return price.toFixed(8);
}
