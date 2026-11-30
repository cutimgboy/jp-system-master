/**
 * 赔率分档解析（服务端权威口径，供下单结算与用户侧 trading-config 共用）
 *
 * 配置存储：trading_settings.extra_config JSON 的 payoutTiers 数组：
 *   [{ minAmount: 1, maxAmount: 100, payoutRate: 0.92 }, ...]
 * - 金额下限/上限均为 USD；上限 null/缺省 = 上不封顶
 * - payoutRate 后台保存为小数（0.92 = 92%）；兼容历史手写的百分数（92）
 *
 * 命中规则（与 APP 端 resolvePayoutRate 展示口径一致）：
 *   金额 ≥ 下限 且 （无上限 或 金额 ≤ 上限），取下限最大的命中档；
 *   未命中任何分档 → 回退基础赔率（trading_settings.payout_rate）
 */

export interface NormalizedPayoutTier {
  minAmount: number;
  /** null = 上不封顶 */
  maxAmount: number | null;
  /** 统一为百分数口径（92 = 92%） */
  ratePercent: number;
}

/** 分档赔率归一：小数（≤1）视为小数比例 ×100，其余视为已是百分数；结果四舍五入到 0.01 消除浮点尾差 */
export function toPercentRate(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) {
    return NaN;
  }
  return Math.round((raw <= 1 ? raw * 100 : raw) * 100) / 100;
}

/** 解析 extra_config 中的 payoutTiers，非法档位丢弃、按下限升序返回 */
export function parsePayoutTiers(extraConfig: string | null | undefined): NormalizedPayoutTier[] {
  let extra: Record<string, unknown> = {};
  try {
    extra = JSON.parse(extraConfig || '') ?? {};
  } catch {
    extra = {};
  }
  const rawTiers = Array.isArray(extra['payoutTiers']) ? extra['payoutTiers'] : [];

  return rawTiers
    .map((tier: Record<string, unknown>) => {
      const minAmount = Number(tier?.minAmount);
      const maxRaw = tier?.maxAmount;
      const maxAmount =
        maxRaw === null || maxRaw === undefined || maxRaw === '' ? null : Number(maxRaw);
      return {
        minAmount,
        maxAmount: Number.isFinite(maxAmount as number) ? (maxAmount as number) : null,
        ratePercent: toPercentRate(Number(tier?.payoutRate)),
      };
    })
    .filter(
      (t) =>
        Number.isFinite(t.minAmount) &&
        t.minAmount >= 0 &&
        Number.isFinite(t.ratePercent) &&
        (t.maxAmount === null || t.maxAmount > t.minAmount),
    )
    .sort((a, b) => a.minAmount - b.minAmount);
}

/**
 * 解析某笔投资金额的最终赔率（百分数口径）：
 * 命中取「下限最大的满足档」（重叠配置时高下限档优先，与 APP 口径一致）；
 * 未命中任何分档回退基础赔率 payout_rate（缺省 92）
 */
export function resolveProfitRate(
  setting: { payoutRate?: number | string | null; extraConfig?: string | null } | null | undefined,
  investmentAmount: number,
): number {
  const base = Number(setting?.payoutRate);
  const basePercent = Number.isFinite(base) && base > 0 ? base : 92;

  if (!Number.isFinite(investmentAmount) || investmentAmount <= 0) {
    return basePercent;
  }

  const tiers = parsePayoutTiers(setting?.extraConfig);
  const matched = tiers
    .filter(
      (t) =>
        investmentAmount >= t.minAmount &&
        (t.maxAmount === null || investmentAmount <= t.maxAmount),
    )
    .sort((a, b) => b.minAmount - a.minAmount)[0];

  return matched ? matched.ratePercent : basePercent;
}
