import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { RedisService } from '../redis/redis.service';
import { NotificationService } from '../notification/notification.service';
import { MarketPushConfigEntity } from './entities/market-push-config.entity';
import { StockKlineEntity } from './entities/stock-kline.entity';
import { ProductEntity } from '../cfd/entities/product.entity';
import { QuoteService } from './quote.service';
import { isPushTradingOpen } from './market-push.defaults';

/** Redis 状态 key 前缀（行情推送策略引擎专用） */
const MP_KEY_PREFIX = 'mp:';
/** 配置失效标记：admin 保存配置后写入，引擎下一轮立即重载（TTL 65 秒兜底自清理） */
const MP_CONFIG_INVALIDATE_KEY = `${MP_KEY_PREFIX}invalidate`;
/** 配置/品种缓存刷新周期（毫秒） */
const CONFIG_CACHE_TTL_MS = 30_000;
/** 群发分批大小（与 NotificationService.sendToUsers 口径一致） */
const BROADCAST_CHUNK_SIZE = 200;
/** S1 Tick 确认秒数：连续 5 个 1 秒样本保持在阈值以上才触发 */
const S1_CONFIRM_SECONDS = 5;
/** S4 点差异常最少持续秒数 */
const S4_CONFIRM_SECONDS = 5;
/** S1 触发后同向静默窗口（供 S2 去重） */
const S1_MUTE_WINDOW_MS = 15 * 60_000;
/** 日线高低缓存时长（秒） */
const S3_HL_CACHE_TTL_SEC = 1800;

/** 引擎处理上下文：品种信息 + 推送配置 */
interface ProductPushContext {
  code: string;
  type: string;
  nameCn: string;
  nameEn: string;
  decimalPlaces: number;
  config: MarketPushConfigEntity;
}

/** S1 Tick 确认锁状态 */
interface MomentumConfirmState {
  count: number;
  dir: 'up' | 'down';
  minute: number;
}

/** S3 假突破状态 */
interface FalseBreakState {
  dir: 'up' | 'down';
  extreme: number;
  since: number;
}

/** S4 点差样本 */
interface SpreadSample {
  t: number;
  v: number;
}

/**
 * 行情推送策略引擎：
 * setInterval 每秒一轮扫描「有任意策略启用」的品种，命中策略后向全部有效用户
 * 分批推送多语言行情提醒。所有计算与推送均 try/catch 容错，失败仅记日志，
 * 绝不影响行情主链路（QuoteService）。运行状态存 Redis（mp: 前缀）。
 */
@Injectable()
export class MarketPushEngineService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MarketPushEngineService.name);
  private tickTimer: NodeJS.Timeout | null = null;
  /** 上一轮计算未完成则跳过本轮（防重入） */
  private ticking = false;
  /** 品种上下文缓存（配置 + 品种信息，30 秒刷新或收到失效标记立即刷新） */
  private contexts: ProductPushContext[] = [];
  private contextsLoadedAt = 0;

  constructor(
    private readonly quoteService: QuoteService,
    private readonly redisService: RedisService,
    private readonly notificationService: NotificationService,
    @InjectRepository(MarketPushConfigEntity)
    private readonly marketPushConfigRepository: Repository<MarketPushConfigEntity>,
    @InjectRepository(StockKlineEntity)
    private readonly stockKlineRepository: Repository<StockKlineEntity>,
    @InjectRepository(ProductEntity)
    private readonly productRepository: Repository<ProductEntity>,
  ) {}

  onModuleInit(): void {
    // 每秒一轮；单轮内自带防重入与全量容错
    this.tickTimer = setInterval(() => {
      void this.runTick();
    }, 1000);
    this.logger.log('行情推送策略引擎已启动（每秒一轮）');
  }

  onModuleDestroy(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
      this.logger.log('行情推送策略引擎已停止');
    }
  }

  // ── 主循环 ──

  private async runTick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.loadContexts();
      const now = Date.now();
      for (const ctx of this.contexts) {
        await this.safeProcessProduct(ctx, now);
      }
    } catch (error) {
      this.logger.warn(`行情推送引擎本轮执行失败: ${this.errText(error)}`);
    } finally {
      this.ticking = false;
    }
  }

  /** 加载品种上下文：30 秒刷新一次，或 admin 保存配置后经 Redis 失效标记立即刷新 */
  private async loadContexts(): Promise<void> {
    const invalidate = await this.redisService
      .get(MP_CONFIG_INVALIDATE_KEY)
      .catch(() => null);
    if (!invalidate && Date.now() - this.contextsLoadedAt < CONFIG_CACHE_TTL_MS) {
      return;
    }

    const [configs, products] = await Promise.all([
      this.marketPushConfigRepository.find(),
      this.productRepository.find({ where: { isActive: true } }),
    ]);
    const productByCode = new Map(products.map((p) => [p.code, p]));

    const next: ProductPushContext[] = [];
    for (const config of configs) {
      const product = productByCode.get(config.code);
      if (!product) continue;
      // 只处理「总开关开启且有任意策略启用」的品种
      if (!this.hasAnyStrategyEnabled(config)) continue;
      next.push({
        code: config.code,
        type: product.type,
        nameCn: product.nameCn || '',
        nameEn: product.nameEn || '',
        decimalPlaces: Number(product.decimalPlaces ?? 2),
        config,
      });
    }
    this.contexts = next;
    this.contextsLoadedAt = Date.now();
    if (invalidate) {
      await this.redisService.del(MP_CONFIG_INVALIDATE_KEY).catch(() => {});
      this.logger.log('行情推送配置已刷新（收到失效标记）');
    }
  }

  private hasAnyStrategyEnabled(config: MarketPushConfigEntity): boolean {
    return Boolean(config.isEnabled) &&
      Boolean(config.s1Enabled || config.s2Enabled || config.s3Enabled || config.s4Enabled);
  }

  /** 单品种处理：任何异常只记日志，不影响其他品种与主链路 */
  private async safeProcessProduct(ctx: ProductPushContext, now: number): Promise<void> {
    try {
      const quote = this.quoteService.getLatestQuote(ctx.code);
      const price = Number(quote?.realtime_price);
      if (!Number.isFinite(price) || price <= 0) return;

      // 品种休市 → 挂起该品种全部计算
      if (!isPushTradingOpen(ctx.type, new Date(now))) return;

      // S4 点差异常：激活标志时阻断 S1/S2/S3
      const spreadAbnormal = await this.processSpread(ctx, quote, now);
      if (spreadAbnormal) return;

      await this.processMomentum(ctx, price, now);
      await this.processStreak(ctx, now);
      await this.processFalseBreak(ctx, price, now);
    } catch (error) {
      this.logger.warn(`行情推送处理失败(${ctx.code}): ${this.errText(error)}`);
    }
  }

  // ── 策略1 极速脉冲（每秒） ──

  private async processMomentum(
    ctx: ProductPushContext,
    price: number,
    now: number,
  ): Promise<void> {
    const c = ctx.config;
    if (!c.s1Enabled) return;
    if (await this.isCoolingDown('s1', ctx.code, now)) return;

    const minuteBucket = Math.floor(now / 60000);
    const minuteStartMs = minuteBucket * 60000;
    const elapsedSec = Math.floor((now - minuteStartMs) / 1000);

    // 当前分钟首次见到该品种 → 记录分钟开盘价（key 过期 2 分钟）
    const openKey = `${MP_KEY_PREFIX}open:${ctx.code}:${minuteBucket}`;
    let openRaw = await this.redisService.get(openKey).catch(() => null);
    if (!openRaw) {
      await this.redisService.set(openKey, String(price), 120).catch(() => {});
      return;
    }
    const open = Number(openRaw);
    if (!Number.isFinite(open) || open <= 0) return;

    // 分钟内已过观察窗口后开始判定
    if (elapsedSec < Math.max(1, Number(c.s1TimeWindow))) return;

    const threshold = Number(c.s1Threshold);
    if (!(threshold > 0)) return;
    const changePct = Math.abs(price - open) / open * 100;
    const confirmKey = `${MP_KEY_PREFIX}s1confirm:${ctx.code}`;

    if (changePct >= threshold) {
      const dir: 'up' | 'down' = price > open ? 'up' : 'down';
      // Tick 确认锁：连续 5 个 1 秒样本保持在阈值以上才触发；方向切换/跨分钟重置
      let count = 1;
      const rawState = await this.redisService.get(confirmKey).catch(() => null);
      if (rawState) {
        try {
          const state = JSON.parse(rawState) as MomentumConfirmState;
          if (state.minute === minuteBucket && state.dir === dir) {
            count = Number(state.count) + 1;
          }
        } catch {
          count = 1;
        }
      }

      if (count >= S1_CONFIRM_SECONDS) {
        await this.redisService.del(confirmKey).catch(() => {});
        await this.setCooldown('s1', ctx.code, Number(c.s1CooldownMin), now);
        // 记录触发时间与方向（供 S2 15 分钟内同向静默）
        await this.redisService
          .set(`${MP_KEY_PREFIX}s1fired:${ctx.code}`, JSON.stringify({ ts: now, dir }), 900)
          .catch(() => {});
        await this.broadcastPush(
          dir === 'up' ? 'MP_MOMENTUM_CALL' : 'MP_MOMENTUM_PUT',
          ctx,
          { pct: this.formatPct(changePct) },
          `mp_s1:${ctx.code}:${minuteBucket}:${dir}`,
          { direction: dir === 'up' ? 'call' : 'put', period: '1m' },
        );
        this.logger.log(
          `[S1 极速脉冲] ${ctx.code} ${dir === 'up' ? '急涨' : '急跌'} ${this.formatPct(changePct)}%（窗口 ${Number(c.s1TimeWindow)}s）`,
        );
      } else {
        await this.redisService
          .set(confirmKey, JSON.stringify({ count, dir, minute: minuteBucket }), 120)
          .catch(() => {});
      }
    } else {
      // 跌回阈值以下 → 重置确认计数
      await this.redisService.del(confirmKey).catch(() => {});
    }
  }

  // ── 策略2 连击形态（每分钟收盘后评估一次） ──

  private async processStreak(ctx: ProductPushContext, now: number): Promise<void> {
    const c = ctx.config;
    if (!c.s2Enabled) return;

    // 上一分钟为最近一根已收盘 1 分钟 K 线；每分钟仅评估一次（Redis 记录已评估分钟戳）
    const targetBucket = Math.floor(now / 60000) - 1;
    const evalKey = `${MP_KEY_PREFIX}s2eval:${ctx.code}`;
    const evaluatedRaw = await this.redisService.get(evalKey).catch(() => null);
    if (evaluatedRaw && Number(evaluatedRaw) >= targetBucket) return;
    await this.redisService.set(evalKey, String(targetBucket), 172800).catch(() => {});

    if (await this.isCoolingDown('s2', ctx.code, now)) return;

    const count = Math.max(2, Number(c.s2Count) || 3);
    const targetTime = new Date(targetBucket * 60000);
    const rows = await this.stockKlineRepository.find({
      where: { code: ctx.code, interval_sec: 60, bucket_time: LessThan(targetTime) },
      order: { bucket_time: 'DESC' },
      take: count,
    });
    if (rows.length < count) return;
    rows.reverse();

    // 最新一根必须就是刚收盘的分钟（K 线缺失/停牌时跳过，避免用陈旧数据误判）
    const lastBucketMs = new Date(rows[rows.length - 1].bucket_time).getTime();
    if (lastBucketMs !== targetBucket * 60000) return;

    // 形态过滤：任一根为十字星或上/下影线超过实体 2 倍 → 判定不成立
    if (!this.streakCandlesValid(rows)) return;

    let allBull = true;
    let allBear = true;
    for (const row of rows) {
      const open = Number(row.open);
      const close = Number(row.close);
      if (close <= open) allBull = false;
      if (close >= open) allBear = false;
    }
    if (!allBull && !allBear) return;

    // 累计涨跌幅 =（最后一根 close - 第一根 open）/ 第一根 open
    const firstOpen = Number(rows[0].open);
    const lastClose = Number(rows[rows.length - 1].close);
    if (!(firstOpen > 0)) return;
    const cumulativePct = Math.abs(lastClose - firstOpen) / firstOpen * 100;
    if (cumulativePct < Number(c.s2Threshold)) return;

    const dir: 'up' | 'down' = allBull ? 'up' : 'down';

    // 频次防抖：S1 在 15 分钟内刚触发过同向信号则静默
    const firedRaw = await this.redisService
      .get(`${MP_KEY_PREFIX}s1fired:${ctx.code}`)
      .catch(() => null);
    if (firedRaw) {
      try {
        const fired = JSON.parse(firedRaw) as { ts: number; dir: string };
        if (now - Number(fired.ts) < S1_MUTE_WINDOW_MS && fired.dir === dir) return;
      } catch {
        // 忽略解析失败
      }
    }

    await this.setCooldown('s2', ctx.code, Number(c.s2CooldownMin), now);
    await this.broadcastPush(
      dir === 'up' ? 'MP_STREAK_BULL' : 'MP_STREAK_BEAR',
      ctx,
      { n: count, pct: this.formatPct(cumulativePct) },
      `mp_s2:${ctx.code}:${targetBucket}`,
      { direction: dir === 'up' ? 'call' : 'put', period: '1m' },
    );
    this.logger.log(
      `[S2 连击形态] ${ctx.code} ${dir === 'up' ? `${count} 连阳` : `${count} 连阴`} 累计 ${this.formatPct(cumulativePct)}%`,
    );
  }

  /** 连击形态过滤：十字星（|close-open| ≤ (high-low)*0.2）或影线 > 实体 2 倍 → 不成立 */
  private streakCandlesValid(rows: StockKlineEntity[]): boolean {
    for (const row of rows) {
      const open = Number(row.open);
      const close = Number(row.close);
      const high = Number(row.high);
      const low = Number(row.low);
      const body = Math.abs(close - open);
      const range = Math.max(0, high - low);
      if (body <= range * 0.2) return false;
      const upperShadow = high - Math.max(open, close);
      const lowerShadow = Math.min(open, close) - low;
      if (upperShadow > body * 2 || lowerShadow > body * 2) return false;
    }
    return true;
  }

  // ── 策略3 假突破（每秒） ──

  private async processFalseBreak(
    ctx: ProductPushContext,
    price: number,
    now: number,
  ): Promise<void> {
    const c = ctx.config;
    if (!c.s3Enabled) return;
    if (await this.isCoolingDown('s3', ctx.code, now)) return;

    const hl = await this.loadDailyHighLow(ctx);
    if (!hl) return; // 无日线数据 → 跳过该策略，避免阻塞

    const stateKey = `${MP_KEY_PREFIX}s3break:${ctx.code}`;
    const rawState = await this.redisService.get(stateKey).catch(() => null);
    if (rawState) {
      let state: FalseBreakState;
      try {
        state = JSON.parse(rawState) as FalseBreakState;
      } catch {
        await this.redisService.del(stateKey).catch(() => {});
        return;
      }
      // 超时未回落 → 视为真突破，清除状态
      if (now - Number(state.since) > Math.max(1, Number(c.s3TimeWindow)) * 1000) {
        await this.redisService.del(stateKey).catch(() => {});
        return;
      }
      // 上破后跌回 High_N 下方 → 向上假突破（看跌文案）
      if (state.dir === 'up' && price < hl.high) {
        await this.redisService.del(stateKey).catch(() => {});
        await this.setCooldown('s3', ctx.code, Number(c.s3CooldownMin), now);
        await this.broadcastPush(
          'MP_FALSE_BREAK_UP',
          ctx,
          { price: this.formatPrice(ctx, state.extreme) },
          `mp_s3:${ctx.code}:${state.since}`,
          { direction: 'put', period: '1m' },
        );
        this.logger.log(`[S3 假突破] ${ctx.code} 向上假突破（极值 ${this.formatPrice(ctx, state.extreme)}）→ 看跌`);
        return;
      }
      // 下破后收复 Low_N 上方 → 向下假突破（看涨文案）
      if (state.dir === 'down' && price > hl.low) {
        await this.redisService.del(stateKey).catch(() => {});
        await this.setCooldown('s3', ctx.code, Number(c.s3CooldownMin), now);
        await this.broadcastPush(
          'MP_FALSE_BREAK_DOWN',
          ctx,
          { price: this.formatPrice(ctx, state.extreme) },
          `mp_s3:${ctx.code}:${state.since}`,
          { direction: 'call', period: '1m' },
        );
        this.logger.log(`[S3 假突破] ${ctx.code} 向下假突破（极值 ${this.formatPrice(ctx, state.extreme)}）→ 看涨`);
        return;
      }
      // 仍在突破方向运行 → 更新极值
      state.extreme = state.dir === 'up' ? Math.max(state.extreme, price) : Math.min(state.extreme, price);
      await this.redisService.set(stateKey, JSON.stringify(state), 3600).catch(() => {});
      return;
    }

    // 无在途状态 → 检测新突破（穿透幅度需达到 s3Penetration）
    const penetration = Number(c.s3Penetration) || 0.1;
    if (price > hl.high) {
      const penPct = (price - hl.high) / hl.high * 100;
      if (penPct >= penetration) {
        await this.redisService
          .set(stateKey, JSON.stringify({ dir: 'up', extreme: price, since: now } satisfies FalseBreakState), 3600)
          .catch(() => {});
      }
    } else if (price < hl.low) {
      const penPct = (hl.low - price) / hl.low * 100;
      if (penPct >= penetration) {
        await this.redisService
          .set(stateKey, JSON.stringify({ dir: 'down', extreme: price, since: now } satisfies FalseBreakState), 3600)
          .catch(() => {});
      }
    }
  }

  /** N 日高/低（日线缓存 30 分钟）；无日线数据时返回 null 并短期负缓存 */
  private async loadDailyHighLow(
    ctx: ProductPushContext,
  ): Promise<{ high: number; low: number } | null> {
    const cacheKey = `${MP_KEY_PREFIX}s3hl:${ctx.code}`;
    const raw = await this.redisService.get(cacheKey).catch(() => null);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { none?: boolean; high?: number; low?: number };
        if (parsed.none) return null;
        if (Number.isFinite(parsed.high) && Number.isFinite(parsed.low)) {
          return { high: Number(parsed.high), low: Number(parsed.low) };
        }
      } catch {
        // 忽略解析失败，重新查询
      }
    }

    const days = Math.max(1, Number(ctx.config.s3Days) || 5);
    const rows = await this.stockKlineRepository.find({
      where: { code: ctx.code, interval_sec: 86400 },
      order: { bucket_time: 'DESC' },
      take: days,
    });
    if (rows.length === 0) {
      // 负缓存 30 分钟，避免每轮重复查库
      await this.redisService.set(cacheKey, JSON.stringify({ none: true }), S3_HL_CACHE_TTL_SEC).catch(() => {});
      return null;
    }
    const high = Math.max(...rows.map((row) => Number(row.high)));
    const low = Math.min(...rows.map((row) => Number(row.low)));
    await this.redisService
      .set(cacheKey, JSON.stringify({ high, low }), S3_HL_CACHE_TTL_SEC)
      .catch(() => {});
    return { high, low };
  }

  // ── 策略4 点差异常（每秒） ──

  /**
   * 返回当前点差异常标志是否激活（激活时阻断 S1/S2/S3）。
   * 点差取值：行情快照含盘口 bid/ask 时用 ask-bid；否则用买卖价（buy_price - sale_price）兜底。
   * 注意：当前行情快照的买卖价由固定价差配置推导（常数），兜底口径下点差不会波动，
   * 因此 S4 默认不启用，需接真实盘口字段后再开启。
   */
  private async processSpread(
    ctx: ProductPushContext,
    quote: Record<string, any> | null,
    now: number,
  ): Promise<boolean> {
    const c = ctx.config;
    const abnormalKey = `${MP_KEY_PREFIX}s4abnormal:${ctx.code}`;
    const abnormalActive = Boolean(await this.redisService.get(abnormalKey).catch(() => null));
    if (!c.s4Enabled) {
      // 策略被关闭时清掉残留异常标志
      if (abnormalActive) await this.redisService.del(abnormalKey).catch(() => {});
      return false;
    }

    // 采样当前点差
    const spread = this.sampleSpread(quote);
    const samplesKey = `${MP_KEY_PREFIX}s4samples:${ctx.code}`;
    if (spread == null) return abnormalActive;

    const windowSec = Math.max(1, Number(c.s4WindowMin) || 10) * 60;
    const samplesKeyRaw = await this.redisService.get(samplesKey).catch(() => null);
    let samples: SpreadSample[] = [];
    if (samplesKeyRaw) {
      try {
        const parsed = JSON.parse(samplesKeyRaw) as Array<[number, number]>;
        samples = Array.isArray(parsed)
          ? parsed.filter(([t]) => Number(t) > 0 && now - Number(t) <= windowSec * 1000)
              .map(([t, v]) => ({ t: Number(t), v: Number(v) }))
          : [];
      } catch {
        samples = [];
      }
    }
    samples = samples.filter((item) => Number.isFinite(item.v) && item.v >= 0);
    samples.push({ t: now, v: spread });
    await this.redisService
      .set(samplesKey, JSON.stringify(samples), windowSec + 60)
      .catch(() => {});

    // 截断均值：剔除最高与最低各 10% 样本（样本不足 10 个时不裁剪）
    const sorted = samples.map((item) => item.v).sort((a, b) => a - b);
    let trimmed = sorted;
    if (sorted.length >= 10) {
      const cut = Math.floor(sorted.length * 0.1);
      trimmed = sorted.slice(cut, sorted.length - cut);
    }
    const mean = trimmed.length > 0 ? trimmed.reduce((a, b) => a + b, 0) / trimmed.length : 0;
    const multiplier = Math.max(1, Number(c.s4Multiplier) || 3);
    const aboveThreshold = mean > 0 && spread > mean * multiplier;

    // 异常标志已激活：点差回落到均值×倍数以下则解除
    if (abnormalActive) {
      if (!aboveThreshold) {
        await this.redisService.del(abnormalKey).catch(() => {});
        await this.redisService.del(`${MP_KEY_PREFIX}s4conf:${ctx.code}`).catch(() => {});
        this.logger.log(`[S4 点差] ${ctx.code} 点差回落至正常区间，解除异常标志`);
        return false;
      }
      return true;
    }

    // 未激活：持续 ≥5 秒且不在冷却 → 触发并设异常标志
    const confKey = `${MP_KEY_PREFIX}s4conf:${ctx.code}`;
    if (aboveThreshold) {
      const confRaw = await this.redisService.get(confKey).catch(() => null);
      const count = confRaw ? Number(confRaw) + 1 : 1;
      await this.redisService.set(confKey, String(count), 120).catch(() => {});
      if (count >= S4_CONFIRM_SECONDS && !(await this.isCoolingDown('s4', ctx.code, now))) {
        await this.redisService.set(abnormalKey, '1', 3600).catch(() => {});
        await this.setCooldown('s4', ctx.code, Number(c.s4CooldownMin), now);
        await this.broadcastPush(
          'MP_SPREAD',
          ctx,
          {},
          `mp_s4:${ctx.code}:${Math.floor(now / 60000)}`,
          { direction: 'info', period: '1m' },
        );
        this.logger.log(`[S4 点差异常] ${ctx.code} 点差 ${spread} > 均值 ${mean.toFixed(4)} × ${multiplier}，持续 ${count}s`);
        return true;
      }
    } else {
      await this.redisService.del(confKey).catch(() => {});
    }
    return false;
  }

  /** 采样点差：优先盘口 bid/ask，否则用买卖价兜底；均不可用时返回 null */
  private sampleSpread(quote: Record<string, any> | null): number | null {
    if (!quote) return null;
    const bid = Number(quote.bid);
    const ask = Number(quote.ask);
    if (Number.isFinite(bid) && Number.isFinite(ask) && ask >= bid && bid > 0) {
      return ask - bid;
    }
    const buy = Number(quote.buy_price);
    const sale = Number(quote.sale_price);
    if (Number.isFinite(buy) && Number.isFinite(sale) && buy >= sale && sale > 0) {
      return buy - sale;
    }
    return null;
  }

  // ── 推送发送 ──

  /** 组装品种相关文案变量：zh 系语言用中文名，其余用英文名 */
  private buildProductVars(
    ctx: ProductPushContext,
    extra: Record<string, string | number>,
  ): {
    vars: Record<string, string | number>;
    varsI18n: Record<string, Record<string, string | number>>;
  } {
    const nameCn = ctx.nameCn || ctx.nameEn || ctx.code;
    const nameEn = ctx.nameEn || ctx.nameCn || ctx.code;
    return {
      vars: { product: nameEn, ...extra },
      varsI18n: { 'zh-CN': { product: nameCn }, 'zh-TW': { product: nameCn } },
    };
  }

  /**
   * 向全部有效用户分批推送（200/批，单批失败不影响后续批次）。
   * bizKey 保证同一触发事件只发送一次（NotificationService 幂等去重）。
   */
  private async broadcastPush(
    templateCode: string,
    ctx: ProductPushContext,
    extraVars: Record<string, string | number>,
    bizKey: string,
    jumpParamsExtra: Record<string, unknown>,
  ): Promise<void> {
    try {
      const { vars, varsI18n } = this.buildProductVars(ctx, extraVars);
      const userIds = await this.notificationService.resolveAudienceIds({ type: 'all' });
      if (!userIds.length) return;
      for (let i = 0; i < userIds.length; i += BROADCAST_CHUNK_SIZE) {
        await this.notificationService.push({
          userIds: userIds.slice(i, i + BROADCAST_CHUNK_SIZE),
          templateCode,
          vars,
          varsI18n,
          jumpParams: { code: ctx.code, ...jumpParamsExtra },
          bizKey,
          triggerType: 'auto',
        });
      }
      this.logger.log(`行情推送 ${templateCode} → ${ctx.code}，覆盖 ${userIds.length} 个用户（bizKey=${bizKey}）`);
    } catch (error) {
      this.logger.warn(`行情推送发送失败(${templateCode}/${ctx.code}): ${this.errText(error)}`);
    }
  }

  // ── 工具 ──

  private cooldownKey(strategy: string, code: string): string {
    return `${MP_KEY_PREFIX}cd:${strategy}:${code}`;
  }

  /** 冷却期内直接丢弃触发 */
  private async isCoolingDown(strategy: string, code: string, now: number): Promise<boolean> {
    const raw = await this.redisService.get(this.cooldownKey(strategy, code)).catch(() => null);
    if (!raw) return false;
    return Number(raw) > now;
  }

  private async setCooldown(strategy: string, code: string, minutes: number, now: number): Promise<void> {
    const mins = Math.max(0, Number(minutes) || 0);
    if (mins <= 0) return;
    await this.redisService
      .set(this.cooldownKey(strategy, code), String(now + mins * 60000), mins * 60 + 60)
      .catch(() => {});
  }

  /** 百分比展示：常规保留 2 位小数，微小值保留 4 位，去尾零 */
  private formatPct(value: number): string {
    const decimals = Math.abs(value) >= 0.01 ? 2 : 4;
    return value.toFixed(decimals).replace(/\.?0+$/, '');
  }

  /** 价格展示：按品种小数位 */
  private formatPrice(ctx: ProductPushContext, value: number): string {
    const decimals = Math.max(0, Math.min(8, ctx.decimalPlaces));
    return value.toFixed(decimals);
  }

  private errText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
