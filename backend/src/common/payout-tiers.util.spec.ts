import { parsePayoutTiers, resolveProfitRate, toPercentRate } from './payout-tiers.util';

describe('payout-tiers.util', () => {
  describe('toPercentRate', () => {
    it('小数比例（0.88）应换算为百分数（88）', () => {
      expect(toPercentRate(0.88)).toBe(88);
      expect(toPercentRate(0.92)).toBe(92);
    });

    it('已是百分数（88）应保持不变', () => {
      expect(toPercentRate(88)).toBe(88);
    });

    it('非法值应返回 NaN', () => {
      expect(Number.isNaN(toPercentRate(0))).toBe(true);
      expect(Number.isNaN(toPercentRate(-0.5))).toBe(true);
      expect(Number.isNaN(toPercentRate(NaN))).toBe(true);
    });
  });

  describe('parsePayoutTiers', () => {
    it('应解析合法分档并按金额下限升序排列，上限留空归一为 null', () => {
      const tiers = parsePayoutTiers(
        JSON.stringify({
          payoutTiers: [
            { minAmount: 500, maxAmount: 1000, payoutRate: 0.82 },
            { minAmount: 1, maxAmount: 100, payoutRate: 0.92 },
            { minAmount: 100, maxAmount: null, payoutRate: 0.88 },
          ],
        }),
      );
      expect(tiers).toEqual([
        { minAmount: 1, maxAmount: 100, ratePercent: 92 },
        { minAmount: 100, maxAmount: null, ratePercent: 88 },
        { minAmount: 500, maxAmount: 1000, ratePercent: 82 },
      ]);
    });

    it('应丢弃非法档位（负下限/赔率非法/上限≤下限）', () => {
      const tiers = parsePayoutTiers(
        JSON.stringify({
          payoutTiers: [
            { minAmount: -1, maxAmount: 100, payoutRate: 0.9 },
            { minAmount: 100, maxAmount: 200, payoutRate: 0 },
            { minAmount: 500, maxAmount: 400, payoutRate: 0.8 },
            { minAmount: 600, maxAmount: 700, payoutRate: 0.7 },
          ],
        }),
      );
      expect(tiers).toEqual([{ minAmount: 600, maxAmount: 700, ratePercent: 70 }]);
    });

    it('extra_config 非法 JSON 或无 payoutTiers 时应返回空数组', () => {
      expect(parsePayoutTiers('not-json')).toEqual([]);
      expect(parsePayoutTiers(JSON.stringify({ dailyLossLimit: 0 }))).toEqual([]);
      expect(parsePayoutTiers(null)).toEqual([]);
    });
  });

  describe('resolveProfitRate', () => {
    const btcSetting = {
      payoutRate: 92,
      extraConfig: JSON.stringify({
        payoutTiers: [
          { minAmount: 1, maxAmount: 100, payoutRate: 0.92 },
          { minAmount: 100, maxAmount: 500, payoutRate: 0.88 },
          { minAmount: 500, maxAmount: 1000, payoutRate: 0.82 },
        ],
      }),
    };

    it('BTC 100 USD 应命中 [100,500) 档返回 88（复现 TR20261110BQ982NVP 事故金额）', () => {
      expect(resolveProfitRate(btcSetting, 100)).toBe(88);
    });

    it('BTC 101 USD 应命中 88 档（复现 TR20261110QK5GAEX2 事故金额）', () => {
      expect(resolveProfitRate(btcSetting, 101)).toBe(88);
    });

    it('500 USD 应命中 82 档（边界金额取下限更大的档）', () => {
      expect(resolveProfitRate(btcSetting, 500)).toBe(82);
    });

    it('超出全部档位（2000 USD）应回退基础赔率 92', () => {
      expect(resolveProfitRate(btcSetting, 2000)).toBe(92);
    });

    it('未配置分档时应返回基础赔率 payout_rate', () => {
      expect(resolveProfitRate({ payoutRate: 85, extraConfig: '' }, 100)).toBe(85);
    });

    it('配置缺失（null）时应回退默认基础赔率 92', () => {
      expect(resolveProfitRate(null, 1000)).toBe(92);
    });

    it('删除分档命中逻辑（恒返回基础赔率）该测试必须失败', () => {
      const broken = { ...btcSetting, extraConfig: '' };
      // 若把 resolveProfitRate 改成无条件返回基础赔率，下面断言即失败
      expect(resolveProfitRate(btcSetting, 101)).not.toBe(
        resolveProfitRate(broken, 101),
      );
    });
  });
});
