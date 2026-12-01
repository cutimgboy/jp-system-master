/** 结算被拒原因（用于订单 settle_reason 与后台展示） */
export type SettlementBlockReason = 'stale' | 'halted' | 'old' | 'future' | 'gap' | 'missing';

/**
 * 行情不可用于结算。
 * 注意：这是业务态错误而非系统错误，调用方应把订单置为 stale_pending 并重试，
 * 不能返回 5xx，也不能用旧缓存价强行结算。
 */
export class StalePriceError extends Error {
  constructor(
    public readonly symbol: string,
    public readonly reason: SettlementBlockReason,
  ) {
    super(`行情不可用于结算: ${symbol} (${reason})`);
    this.name = 'StalePriceError';
  }
}
