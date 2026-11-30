import { MarketPushConfigEntity } from './entities/market-push-config.entity';

/**
 * 行情推送策略默认参数矩阵（按品种类型）：
 * 新建配置行时按类型预填，运营可在后台调整。
 * 四个策略默认全部启用（s1/s2/s3/s4Enabled=1），参数走运营推荐矩阵。
 */
const MARKET_PUSH_DEFAULTS_BY_TYPE: Record<
  string,
  Partial<MarketPushConfigEntity>
> = {
  外汇: {
    s1Threshold: 0.05,
    s1TimeWindow: 45,
    s1CooldownMin: 15,
    s2Count: 3,
    s2Threshold: 0.1,
    s3TimeWindow: 10,
    s4Multiplier: 3,
  },
  指数: {
    s1Threshold: 0.1,
    s1TimeWindow: 45,
    s1CooldownMin: 15,
    s2Count: 4,
    s2Threshold: 0.2,
    s3TimeWindow: 15,
    s4Multiplier: 2.5,
  },
  商品: {
    s1Threshold: 0.1,
    s1TimeWindow: 45,
    s1CooldownMin: 15,
    s2Count: 3,
    s2Threshold: 0.3,
    s3TimeWindow: 10,
    s4Multiplier: 3,
  },
  股票: {
    s1Threshold: 0.2,
    s1TimeWindow: 45,
    s1CooldownMin: 30,
    s2Count: 3,
    s2Threshold: 0.5,
    s3TimeWindow: 15,
    s4Multiplier: 4,
  },
  Crypto: {
    s1Threshold: 0.3,
    s1TimeWindow: 45,
    s1CooldownMin: 60,
    s2Count: 5,
    s2Threshold: 1.0,
    s3TimeWindow: 5,
    s4Multiplier: 4,
  },
};

/** 通用默认值（矩阵未覆盖的字段） */
const MARKET_PUSH_COMMON_DEFAULTS = {
  isEnabled: 1,
  s1Enabled: 1,
  s2Enabled: 1,
  s3Enabled: 1,
  s4Enabled: 1,
  s2CooldownMin: 30,
  s3Days: 5,
  s3Penetration: 0.1,
  s3CooldownMin: 120,
  s4WindowMin: 10,
  s4CooldownMin: 30,
};

/** 按品种类型生成默认推送配置（新建配置行时预填；未知类型回退通用默认） */
export function buildDefaultPushConfig(
  type: string,
): Omit<MarketPushConfigEntity, 'id' | 'code' | 'createdAt' | 'updatedAt'> {
  const byType = MARKET_PUSH_DEFAULTS_BY_TYPE[type] ?? {};
  return {
    ...MARKET_PUSH_COMMON_DEFAULTS,
    ...byType,
  } as Omit<MarketPushConfigEntity, 'id' | 'code' | 'createdAt' | 'updatedAt'>;
}

/**
 * 是否处于可交易状态（行情推送用，与 admin-market.controller 的 isTradingOpen 口径一致）：
 * Crypto 恒可交易，其余按工作日（周一至周五）判断；休市时引擎挂起该品种全部计算。
 */
export function isPushTradingOpen(type: string, now = new Date()): boolean {
  if (type === 'Crypto') return true;
  const day = now.getDay();
  return day >= 1 && day <= 5;
}
