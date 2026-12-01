import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StalePriceError } from './stale-price.error';
import { TickStateService } from './tick-state.service';

export interface SettlementQuote {
  /** 原始价格字符串（落库用，避免浮点误差） */
  priceRaw: string;
  /** 数值价格 */
  price: number;
  /** 行情源时间戳（毫秒） */
  ts: number;
  /** 采集任期 */
  epoch: number;
}

/**
 * 结算取价服务：订单结算的唯一合法入口。
 *
 * 严格模式开关 MARKET_SETTLE_STRICT=true 时：
 * - 必须从 tick_state 取到 live 且新鲜的价格，否则抛 StalePriceError；
 * - 结算不再读取 Redis 展示缓存（展示链路可能停更但仍有旧值）。
 *
 * 关闭时保留旧行为（读 Redis 展示缓存），仅用于灰度回滚。
 */
@Injectable()
export class SettlementPriceService {
  constructor(
    private readonly tickState: TickStateService,
    private readonly configService: ConfigService,
  ) {}

  isStrict(): boolean {
    return this.configService.get('MARKET_SETTLE_STRICT', 'false') === 'true';
  }

  /** 结算取价 */
  async resolve(symbol: string, expiryMs: number): Promise<SettlementQuote> {
    const check = await this.tickState.getForSettlement(symbol, expiryMs);
    if (!check.ok) {
      throw new StalePriceError(symbol, check.reason);
    }
    const price = Number(check.priceRaw);
    if (!Number.isFinite(price) || price <= 0) {
      throw new StalePriceError(symbol, 'missing');
    }
    return { priceRaw: check.priceRaw, price, ts: check.ts, epoch: check.epoch };
  }

  /** 开仓前校验：行情必须 live 且新鲜（严格模式生效，关闭时为空操作） */
  async assertTradable(symbol: string): Promise<void> {
    if (!this.isStrict()) return;
    const check = await this.tickState.getForSettlement(symbol, Number.POSITIVE_INFINITY);
    if (!check.ok) {
      throw new StalePriceError(symbol, check.reason);
    }
  }
}
