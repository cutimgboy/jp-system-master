import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  MessageEvent,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan } from 'typeorm';
import WebSocket from 'ws';
import { RedisService } from '../redis/redis.service';
import {
  StockTickData,
  TickPushMessage,
  SubscribeResponse,
  HeartbeatResponse,
  MessageCommandId,
  StockTickEntity,
} from './entities/stock-tick.entity';
import { StockKlineEntity } from './entities/stock-kline.entity';
import { TradingSettingsEntity } from '../cfd/entities/trading-settings.entity';
import { ProductEntity } from '../cfd/entities/product.entity';
import { Observable, Subject } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { StaffAlertService } from '../alert/alert.service';
import { AlertConfigService } from '../alert/alert-config.service';
import { TickStateService } from '../market/state/tick-state.service';
import { QuotePartitionService } from './services/quote-partition.service';

interface KlineAggregationBuffer {
  code: string;
  interval_sec: number;
  bucket_time: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  turnover: number;
  trade_count: number;
  first_tick_time: Date;
  last_tick_time: Date;
}

/**
 * 行情订阅服务
 * 负责连接外部行情数据源 (alltick.co)
 */
@Injectable()
export class QuoteService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QuoteService.name);
  private readonly logMockQuoteTicks: boolean;
  private readonly writeRawTicks: boolean;
  private readonly rawTickRetentionDays: number;
  private readonly rawTickRetentionHours: number;
  private readonly klineRetentionHoursByInterval: Map<number, number>;
  private readonly historyCleanupIntervalMs: number;
  private readonly historyCleanupBatchSize: number;
  private readonly historyCleanupMaxBatches: number;
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private mockDataTimer: NodeJS.Timeout | null = null;
  private dbFlushTimer: NodeJS.Timeout | null = null;
  private quoteHistoryCleanupTimer: NodeJS.Timeout | null = null;
  private allQuotesRefreshTimer: NodeJS.Timeout | null = null;
  private readonly reconnectInterval = 5000; // 5秒重连
  private readonly heartbeatInterval = 10000; // 10秒心跳（按照API要求）
  private readonly allQuotesRefreshInterval = 1000;
  private readonly dbFlushInterval = 1000;
  private readonly dbBatchSize = 200;
  private readonly maxBufferedDbRows = 5000;
  // 写入侧聚合周期在构造器按模式决定：mock 模式无供应商可回源，保留分钟级以上周期本地聚合兜底；
  // 真实模式只聚合 1s（实时视图），分钟级以上历史由 alltick 历史 K 线 API 回源并落库缓存
  private readonly klineIntervals: number[];
  // alltick 历史 K 线 kline_type 映射：1=1分钟 2=5分钟 3=15分钟 4=30分钟 5=1小时 8=日线
  private static readonly providerKlineTypeByIntervalSec = new Map<number, number>([
    [60, 1],
    [300, 2],
    [900, 3],
    [1800, 4],
    [3600, 5],
    [86400, 8],
  ]);
  private readonly mockQuoteData: boolean;
  private readonly providerKlineTimeoutMs: number;
  private providerKlineInflight = new Map<string, Promise<StockKlineEntity[]>>();
  private providerKlineEmptyResultAt = new Map<string, number>();
  private readonly providerKlineEmptyResultTtlMs = 60_000;
  private dbFlushInProgress = false;
  private dbFlushPromise: Promise<void> | null = null;
  private quoteHistoryCleanupInProgress = false;
  private droppedDbRows = 0;
  private lastDroppedRowsWarnAt = 0;

  // ── 行情断联告警状态（后台事件通知 P2）──
  /** 连续连接失败计数（同一次连接的 error+close 顺序触发只计一次） */
  private reconnectFailCount = 0;
  /** 已计数失败的当前连接对象（error/close 都触发时避免重复计数） */
  private countedFailSocket: WebSocket | null = null;
  /** 断联时刻（null=未处于断联态），供恢复通知计算历时 */
  private disconnectedAt: number | null = null;
  /** 最近一次收到心跳响应时刻 */
  private lastHeartbeatAt: number | null = null;

  // 订阅的股票列表 - 从数据库动态获取
  private subscribedSymbols: Set<string> = new Set();

  // 模拟数据相关 - 当前价格
  private mockPrices: Map<string, number> = new Map();

  // 产品列表缓存
  private productsCache: ProductEntity[] = [];
  private tradingSettingsCache: Map<string, TradingSettingsEntity> = new Map();
  private latestQuoteCache: Map<string, any> = new Map();

  /**
   * 行情页情绪指数：近 30 分钟买卖方向成交量滚动分桶（code -> 分钟桶 -> 买卖量）。
   * 在 tick 写入链路上顺带累计，避免对 stock_ticks 做大范围聚合查询
   * （30 分钟全表方向聚合实测 18s+，会拖垮 DB，见 2026-11-10 复盘）。
   */
  private readonly sentimentBuckets: Map<
    string,
    Map<number, { buyVolume: number; sellVolume: number }>
  > = new Map();
  /** 情绪快照预聚合定时器（每 30s） */
  private sentimentSnapshotTimer: NodeJS.Timeout | null = null;
  private sentimentSnapshotRefreshing = false;
  /** 情绪快照刷新间隔与 Redis TTL（秒）：TTL 留出 4 倍冗余，避免偶发失败直接失效 */
  private static readonly SENTIMENT_SNAPSHOT_REFRESH_MS = 30_000;
  private static readonly SENTIMENT_SNAPSHOT_TTL_SEC = 120;
  private readonly sentimentWindowMs = 30 * 60 * 1000;

  private maskSecret(secret: string | undefined): string {
    if (!secret) {
      return '[empty]';
    }

    if (secret.length <= 8) {
      return `${secret.slice(0, 2)}***${secret.slice(-1)}`;
    }

    return `${secret.slice(0, 4)}***${secret.slice(-4)}`;
  }

  private formatErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    if (typeof error === 'string') {
      return error;
    }

    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }

  /**
   * 获取目标股票列表（从数据库）
   */
  private async getTargetSymbols(): Promise<string[]> {
    if (this.productsCache.length === 0) {
      await this.loadProductsFromDatabase();
    }
    return this.productsCache.map((p) => p.code);
  }

  /**
   * 获取行情源订阅代码。内部统一用产品 code 存储，外部行情源使用 tradeCode。
   */
  private async getSubscriptionSymbols(): Promise<string[]> {
    if (this.productsCache.length === 0) {
      await this.loadProductsFromDatabase();
    }

    return this.productsCache.map((product) => product.tradeCode || product.code);
  }

  // 序列号计数器
  private sequenceId: number = 1;

  // 用于去重的最近收到的Tick数据缓存
  private recentTickCache: Map<string, number> = new Map();
  private readonly cacheExpiryTime = 1000; // 1秒内的重复数据将被过滤
  private lastTickCacheCleanupAt = 0;
  private readonly tickCacheCleanupInterval = 5000;
  private readonly maxRecentTickCacheSize = 20000;
  private pendingTicks: Map<string, StockTickData> = new Map();
  private processingTickCodes: Set<string> = new Set();
  private stockTickBuffer: Array<Partial<StockTickEntity>> = [];
  private klineBuffer: Map<string, KlineAggregationBuffer> = new Map();

  // SSE 推送主题
  private tickSubject = new Subject<{ code: string; data: any }>();

  constructor(
    private configService: ConfigService,
    private redisService: RedisService,
    @InjectRepository(StockTickEntity)
    private stockTickRepository: Repository<StockTickEntity>,
    @InjectRepository(StockKlineEntity)
    private stockKlineRepository: Repository<StockKlineEntity>,
    @InjectRepository(TradingSettingsEntity)
    private tradingSettingsRepository: Repository<TradingSettingsEntity>,
    @InjectRepository(ProductEntity)
    private productRepository: Repository<ProductEntity>,
    private readonly staffAlert: StaffAlertService,
    private readonly alertConfig: AlertConfigService,
    private readonly tickState: TickStateService,
    private readonly partitionService: QuotePartitionService,
  ) {
    this.logMockQuoteTicks =
      this.configService.get('LOG_MOCK_QUOTE_TICKS', 'false') === 'true';
    this.mockQuoteData =
      this.configService.get('MOCK_QUOTE_DATA', 'false') === 'true';
    this.providerKlineTimeoutMs = this.getPositiveIntegerConfig(
      'QUOTE_KLINE_HTTP_TIMEOUT_MS',
      8000,
      1000,
    );
    this.klineIntervals = this.mockQuoteData
      ? [1, 60, 300, 900, 3600, 86400]
      : [1];
    this.writeRawTicks =
      this.configService.get('QUOTE_WRITE_RAW_TICKS', 'false') === 'true';
    this.rawTickRetentionDays = this.getPositiveIntegerConfig(
      'QUOTE_RAW_TICK_RETENTION_DAYS',
      1,
    );
    this.rawTickRetentionHours = this.getPositiveIntegerConfig(
      'QUOTE_RAW_TICK_RETENTION_HOURS',
      this.rawTickRetentionDays * 24,
      1,
    );
    // kline 保留窗口支持小时粒度（QUOTE_KLINE_{X}S_RETENTION_HOURS，缺省回退 DAYS*24）：
    // 1s K线按「当日回看」只保留 24h，避免 stock_klines 膨胀至千万行/2GB+，
    // 拖慢 1s K线查询并挤占 buffer pool（2026-11-10 复盘）
    this.klineRetentionHoursByInterval = new Map([
      [
        1,
        this.getPositiveIntegerConfig(
          'QUOTE_KLINE_1S_RETENTION_HOURS',
          this.getPositiveIntegerConfig('QUOTE_KLINE_1S_RETENTION_DAYS', 3) * 24,
          1,
        ),
      ],
      [
        5,
        this.getPositiveIntegerConfig(
          'QUOTE_KLINE_5S_RETENTION_HOURS',
          this.getPositiveIntegerConfig('QUOTE_KLINE_5S_RETENTION_DAYS', 7) * 24,
          1,
        ),
      ],
      [
        15,
        this.getPositiveIntegerConfig(
          'QUOTE_KLINE_15S_RETENTION_HOURS',
          this.getPositiveIntegerConfig('QUOTE_KLINE_15S_RETENTION_DAYS', 7) * 24,
          1,
        ),
      ],
      [
        60,
        this.getPositiveIntegerConfig(
          'QUOTE_KLINE_60S_RETENTION_HOURS',
          this.getPositiveIntegerConfig('QUOTE_KLINE_60S_RETENTION_DAYS', 30) * 24,
          1,
        ),
      ],
      [
        300,
        this.getPositiveIntegerConfig(
          'QUOTE_KLINE_300S_RETENTION_HOURS',
          this.getPositiveIntegerConfig('QUOTE_KLINE_300S_RETENTION_DAYS', 90) * 24,
          1,
        ),
      ],
      [
        900,
        this.getPositiveIntegerConfig(
          'QUOTE_KLINE_900S_RETENTION_HOURS',
          this.getPositiveIntegerConfig('QUOTE_KLINE_900S_RETENTION_DAYS', 120) * 24,
          1,
        ),
      ],
      [
        3600,
        this.getPositiveIntegerConfig(
          'QUOTE_KLINE_3600S_RETENTION_HOURS',
          this.getPositiveIntegerConfig('QUOTE_KLINE_3600S_RETENTION_DAYS', 730) * 24,
          1,
        ),
      ],
      [
        86400,
        this.getPositiveIntegerConfig(
          'QUOTE_KLINE_86400S_RETENTION_HOURS',
          this.getPositiveIntegerConfig('QUOTE_KLINE_86400S_RETENTION_DAYS', 1825) * 24,
          1,
        ),
      ],
    ]);
    this.historyCleanupIntervalMs = this.getPositiveIntegerConfig(
      'QUOTE_HISTORY_CLEANUP_INTERVAL_MS',
      60 * 60 * 1000,
      60 * 1000,
    );
    this.historyCleanupBatchSize = this.getPositiveIntegerConfig(
      'QUOTE_HISTORY_CLEANUP_BATCH_SIZE',
      10000,
      100,
    );
    this.historyCleanupMaxBatches = this.getPositiveIntegerConfig(
      'QUOTE_HISTORY_CLEANUP_MAX_BATCHES',
      20,
      1,
    );
  }

  private getPositiveIntegerConfig(
    key: string,
    defaultValue: number,
    minValue: number = 0,
  ): number {
    const rawValue = this.configService.get(key, `${defaultValue}`);
    const parsed = Number.parseInt(rawValue, 10);

    if (Number.isNaN(parsed)) {
      return defaultValue;
    }

    return Math.max(minValue, parsed);
  }

  /**
   * 从数据库加载产品列表
   */
  private async loadProductsFromDatabase(): Promise<void> {
    try {
      this.productsCache = await this.productRepository.find({
        where: { isActive: true },
      });
      this.logger.log(`从数据库加载了 ${this.productsCache.length} 个产品`);
    } catch (error) {
      this.logger.error('加载产品列表失败:', error);
      this.productsCache = [];
    }
  }

  private normalizeQuoteCodeKey(code: string): string {
    return code.trim().toUpperCase();
  }

  private getHeuristicCanonicalCode(code: string): string {
    const trimmedCode = code.trim();
    const upperCode = trimmedCode.toUpperCase();

    if (upperCode.endsWith('USDT') && upperCode.length > 4) {
      return upperCode.slice(0, -4);
    }

    if (trimmedCode.includes('.')) {
      return trimmedCode.split('.')[0].toUpperCase();
    }

    return trimmedCode;
  }

  private resolveQuoteCodeFromCache(code: string): string | null {
    const quoteCodeKey = this.normalizeQuoteCodeKey(code);

    for (const product of this.productsCache) {
      if (this.normalizeQuoteCodeKey(product.code) === quoteCodeKey) {
        return product.code;
      }

      if (this.normalizeQuoteCodeKey(product.tradeCode) === quoteCodeKey) {
        return product.code;
      }
    }

    return null;
  }

  private async resolveQuoteCode(code: string): Promise<string> {
    if (this.productsCache.length === 0) {
      await this.loadProductsFromDatabase();
    }

    return (
      this.resolveQuoteCodeFromCache(code) || this.getHeuristicCanonicalCode(code)
    );
  }

  private async loadTradingSettingsCache(): Promise<void> {
    try {
      const settings = await this.tradingSettingsRepository.find();
      this.tradingSettingsCache = new Map(
        settings.map((item) => [item.code, item]),
      );
      this.logger.log(`加载了 ${this.tradingSettingsCache.size} 条交易配置`);
    } catch (error) {
      this.logger.error('加载交易配置失败:', error);
      this.tradingSettingsCache.clear();
    }
  }

  async onModuleInit() {
    this.logger.log('QuoteService 初始化...');

    await this.loadTradingSettingsCache();
    this.startDbFlushWorker();
    this.startQuoteHistoryCleanupWorker();
    // 情绪快照预聚合：每 30s 把内存分钟桶写入 Redis，单品种情绪接口只读缓存
    this.startSentimentSnapshotWorker();

    // 检查是否启用模拟模式
    const mockMode =
      this.configService.get('MOCK_QUOTE_DATA', 'false') === 'true';

    if (mockMode) {
      this.logger.warn('⚠️  模拟数据模式已启用');
      // 模拟模式不依赖外部行情源，DISABLE_QUOTE_INIT 仅用于跳过真实 WS 连接
      await this.startMockDataGeneration();
    } else if (
      this.configService.get('DISABLE_QUOTE_INIT', 'false') !== 'true'
    ) {
      // 模块启动时自动连接真实数据源
      await this.connect();
    } else {
      this.logger.warn('QuoteService 真实行情源连接已禁用（DISABLE_QUOTE_INIT=true）');
    }
  }

  async onModuleDestroy() {
    this.logger.log('QuoteService 销毁，断开连接...');
    this.disconnect();
    this.stopMockDataGeneration();
    this.stopDbFlushWorker();
    this.stopQuoteHistoryCleanupWorker();
    this.stopSentimentSnapshotWorker();
    if (this.allQuotesRefreshTimer) {
      clearTimeout(this.allQuotesRefreshTimer);
      this.allQuotesRefreshTimer = null;
    }
    await this.flushDatabaseBuffers(true);
  }

  /**
   * 连接到外部行情数据源
   */
  async connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.logger.warn('WebSocket 已经连接');
      return;
    }

    const token = this.configService.get('QUOTE_WS_TOKEN', 'testtoken');
    this.logger.log(`使用 Token: ${this.maskSecret(token)}`);
    // 股票 API 地址 - 使用正确的 alltick.co 股票 WebSocket API
    const url = `wss://quote.alltick.co/quote-stock-b-ws-api?token=${token}`;

    this.logger.log(
      '正在连接到行情服务器: wss://quote.alltick.co/quote-stock-b-ws-api',
    );

    this.ws = new WebSocket(url);

    if (this.ws) {
      this.ws.on('open', () => this.onOpen());
      this.ws.on('message', (data: WebSocket.Data) => this.onMessage(data));
      this.ws.on('error', (error: Error) => this.onError(error));
      this.ws.on('close', (code: number, reason: Buffer) =>
        this.onClose(code, reason),
      );
    }
  }

  /**
   * 断开连接
   */
  disconnect(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  /**
   * 连接打开回调
   */
  private async onOpen(): Promise<void> {
    this.logger.log('✅ WebSocket 连接成功！');

    // 启动心跳机制
    this.startHeartbeat();
    this.logger.log('心跳机制已启动');

    // 订阅数据库中的行情源代码
    const targetSymbols = await this.getSubscriptionSymbols();
    this.subscribe(targetSymbols);
    this.logger.log(`已订阅目标股票: ${targetSymbols.join(', ')}`);
  }

  /**
   * 接收消息回调
   */
  private onMessage(data: WebSocket.Data): void {
    try {
      const message = JSON.parse(data.toString());

      // 根据命令ID处理不同类型的消息
      switch (message.cmd_id) {
        case MessageCommandId.TICK_PUSH:
          this.handleTickData(message as TickPushMessage);
          break;
        case MessageCommandId.SUBSCRIBE_RESPONSE:
          this.handleSubscribeResponse(message as SubscribeResponse);
          break;
        case MessageCommandId.HEARTBEAT_RESPONSE:
          this.handleHeartbeatResponse(message as HeartbeatResponse);
          break;
        default:
          this.logger.debug(`收到未处理的消息类型: ${message.cmd_id}`);
          this.logger.debug(`完整消息内容:`, message);
      }
    } catch (error) {
      this.logger.error('解析消息失败:', error);
    }
  }

  /**
   * 处理 Tick 数据推送
   */
  private handleTickData(message: TickPushMessage): void {
    const tickData = message.data;

    // 断联恢复检测：open 后首条有效行情消息 → 关闭断联态并 emit 恢复通知（未断联时无副作用）
    this.handleQuoteRecover();

    const uniqueKey = tickData.seq
      ? `${tickData.code}-${tickData.seq}`
      : `${tickData.code}-${tickData.price}-${tickData.tick_time}`;
    const now = Date.now();

    // 检查是否为重复数据
    const cached = this.recentTickCache.get(uniqueKey);
    if (cached && now - cached < this.cacheExpiryTime) {
      // 重复数据，跳过处理
      return;
    }

    // 缓存新的Tick数据
    this.recentTickCache.set(uniqueKey, now);

    // 清理内存中的过期缓存数据，按时间和阈值节流，避免每条 tick 都 O(n) 扫描。
    this.cleanMemoryCacheIfNeeded(now);

    // 同一股票代码仅保留最新一条待处理 tick，避免异步任务堆积
    this.pendingTicks.set(tickData.code, tickData);
    if (!this.processingTickCodes.has(tickData.code)) {
      void this.processPendingTicks(tickData.code);
    }
  }

  private async processPendingTicks(code: string): Promise<void> {
    if (this.processingTickCodes.has(code)) {
      return;
    }

    this.processingTickCodes.add(code);

    try {
      while (true) {
        const tickData = this.pendingTicks.get(code);
        if (!tickData) {
          break;
        }

        this.pendingTicks.delete(code);
        await this.processPriceChange(tickData);
      }
    } finally {
      this.processingTickCodes.delete(code);
      if (this.pendingTicks.has(code)) {
        void this.processPendingTicks(code);
      }
    }
  }

  /**
   * 清理内存中的过期缓存数据
   */
  private cleanMemoryCacheIfNeeded(now: number = Date.now()): void {
    if (
      now - this.lastTickCacheCleanupAt < this.tickCacheCleanupInterval &&
      this.recentTickCache.size < this.maxRecentTickCacheSize
    ) {
      return;
    }

    this.lastTickCacheCleanupAt = now;
    for (const [key, value] of this.recentTickCache.entries()) {
      if (now - value > this.cacheExpiryTime) {
        this.recentTickCache.delete(key);
      }
    }
  }

  /**
   * 处理订阅响应
   */
  private handleSubscribeResponse(message: SubscribeResponse): void {
    if (message.ret === 200) {
      this.logger.log(`订阅成功: ${message.msg}`);
      this.logger.debug(
        `订阅响应 - 序列号: ${message.seq_id}, 跟踪号: ${message.trace}`,
      );
    } else {
      this.logger.error(`订阅失败: ${message.msg}`);
      this.logger.error(
        `订阅响应详情 - 返回码: ${message.ret}, 序列号: ${message.seq_id}, 跟踪号: ${message.trace}`,
      );
    }
  }

  /**
   * 处理心跳响应
   */
  private handleHeartbeatResponse(message: HeartbeatResponse): void {
    this.lastHeartbeatAt = Date.now();
    this.logger.log('收到心跳响应:', JSON.stringify(message, null, 2));
  }

  /**
   * 错误回调
   */
  private onError(error: Error): void {
    this.logger.error('WebSocket 错误:', error.message);
    this.countReconnectFail(error.message);
  }

  /**
   * 连接关闭回调
   */
  private onClose(code: number, reason: Buffer): void {
    this.logger.warn(`WebSocket 连接关闭 [${code}]: ${reason.toString()}`);
    this.countReconnectFail(`close ${code}: ${reason.toString().slice(0, 120)}`);

    // 停止心跳
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    // S0：断链立即全量打标 stale，结算停止取价（不等重连、不等看门狗）
    void this.tickState.markStaleAll('ws_down');

    // 自动重连
    this.scheduleReconnect();
  }

  /**
   * 连接失败计数（后台事件通知埋点）：
   * 同一次连接失败 error/close 会顺序触发，按连接对象去重只计一次；
   * 连续失败达到 events 配置 quote.disconnect.failCount（默认 3）时 emit P0 断联告警
   */
  private countReconnectFail(reason: string): void {
    if (this.countedFailSocket === this.ws) {
      return;
    }
    this.countedFailSocket = this.ws;
    this.reconnectFailCount += 1;
    void this.maybeEmitQuoteDisconnect(reason);
  }

  /** 行情断联告警：连续失败次数 ≥ 阈值时告警一次（断联期间不重复），恢复由首条有效行情触发 */
  private async maybeEmitQuoteDisconnect(lastError: string): Promise<void> {
    try {
      if (this.mockQuoteData) return; // 模拟模式无真实行情源
      if (this.disconnectedAt !== null) return; // 已处于断联态：不重复告警
      let failThreshold = 3;
      const cfg = await this.alertConfig.getEventThreshold('quote.disconnect');
      const parsed = Number(cfg?.['failCount']);
      if (Number.isFinite(parsed) && parsed > 0) failThreshold = Math.floor(parsed);
      if (this.reconnectFailCount < failThreshold) return;

      this.disconnectedAt = Date.now();
      const affectedCount = this.subscribedSymbols.size || this.productsCache.length;
      void this.staffAlert.emit({
        module: 'quote',
        eventType: 'quote.disconnect',
        level: 'P0',
        title: '行情断联',
        summary: `alltick WebSocket 断联，影响 ${affectedCount} 个品种（连续失败 ${this.reconnectFailCount} 次）`,
        payload: {
          vendor: 'alltick',
          failCount: this.reconnectFailCount,
          affectedCount,
          ...(this.lastHeartbeatAt ? { lastHeartbeatAt: new Date(this.lastHeartbeatAt).toISOString() } : {}),
          lastError: lastError.slice(0, 200),
        },
        dedupKey: 'quote:disconnect',
        occurredAt: new Date(),
        mentionRoles: [],
      });
    } catch (error) {
      this.logger.error('行情断联告警失败:', error);
    }
  }

  /**
   * 行情恢复告警（后台事件通知埋点）：
   * WS open 后首条有效行情消息触发；未处于断联态时不 emit
   */
  private handleQuoteRecover(): void {
    if (this.disconnectedAt === null) return;
    const downtimeSec = Math.max(1, Math.round((Date.now() - this.disconnectedAt) / 1000));
    this.disconnectedAt = null;
    this.reconnectFailCount = 0;
    void this.staffAlert.emit({
      module: 'quote',
      eventType: 'quote.recover',
      level: 'P1',
      title: '行情恢复',
      summary: `alltick WebSocket 已恢复，断联历时 ${downtimeSec} 秒`,
      payload: { vendor: 'alltick', downtimeSec },
      dedupKey: 'quote:disconnect',
      recoverOf: 'quote:disconnect',
      occurredAt: new Date(),
    });
  }

  /**
   * 定时重连
   */
  private scheduleReconnect(): void {
    if (this.reconnectTimer) {
      return;
    }

    this.logger.log(`将在 ${this.reconnectInterval}ms 后重连...`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, this.reconnectInterval);
  }

  /**
   * 启动心跳
   */
  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        // 生成 UUID-时间戳格式的trace
        const uuid = '3baaa938-f92c-4a74-a228-fd49d5e2f8bc';
        const timestamp = Date.now();
        const heartbeat = {
          cmd_id: 22000,
          seq_id: 6666,
          trace: `${uuid}-${timestamp}`,
          data: {},
        };
        this.send(heartbeat);
      }
    }, this.heartbeatInterval);
  }

  /**
   * 发送消息
   */
  private send(data: any): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    } else {
      this.logger.warn('WebSocket 未连接，无法发送消息');
    }
  }

  /**
   * 订阅股票行情 - 使用最新成交价批量订阅接口
   * @param symbols 股票代码列表，如 ['700.HK', 'AAPL.US']
   */
  subscribe(symbols: string[]): void {
    if (!symbols || symbols.length === 0) {
      return;
    }

    // 记录订阅
    symbols.forEach((symbol) => this.subscribedSymbols.add(symbol));

    const subscribeMessage = {
      cmd_id: 22004, // 最新成交价批量订阅命令ID
      seq_id: this.sequenceId++,
      trace: `subscribe-${Date.now()}`,
      data: {
        symbol_list: symbols.map((code) => ({
          code,
        })),
      },
    };

    this.logger.log(`订阅股票: ${symbols.join(', ')}`);
    this.logger.debug(
      '订阅消息内容:',
      JSON.stringify(subscribeMessage, null, 2),
    );
    this.send(subscribeMessage);
  }

  /**
   * 取消订阅
   * @param symbols 股票代码列表
   */
  unsubscribe(symbols: string[]): void {
    if (!symbols || symbols.length === 0) {
      return;
    }

    // 移除订阅记录
    symbols.forEach((symbol) => this.subscribedSymbols.delete(symbol));

    const unsubscribeMessage = {
      cmd_id: 22004, // 最新成交价批量订阅命令ID（覆盖式订阅）
      seq_id: this.sequenceId++,
      trace: `unsubscribe-${Date.now()}`,
      data: {
        symbol_list: [], // 发送空列表表示取消所有订阅
      },
    };

    this.logger.log(`取消订阅股票: ${symbols.join(', ')}`);
    this.send(unsubscribeMessage);
  }

  /**
   * 重新订阅所有股票
   */
  private async resubscribe(): Promise<void> {
    if (this.subscribedSymbols.size > 0) {
      const symbols = Array.from(this.subscribedSymbols);
      this.subscribe(symbols);
    }
  }

  /**
   * 获取连接状态
   */
  getConnectionStatus(): string {
    if (!this.ws) {
      return 'CLOSED';
    }

    switch (this.ws.readyState) {
      case WebSocket.CONNECTING:
        return 'CONNECTING';
      case WebSocket.OPEN:
        return 'OPEN';
      case WebSocket.CLOSING:
        return 'CLOSING';
      case WebSocket.CLOSED:
        return 'CLOSED';
      default:
        return 'UNKNOWN';
    }
  }

  /**
   * 获取已订阅股票列表
   * 如果 WebSocket 未连接或订阅列表为空，返回目标股票列表
   */
  async getSubscribedSymbols(): Promise<string[]> {
    const subscribed = Array.from(this.subscribedSymbols);
    return subscribed.length > 0 ? subscribed : await this.getTargetSymbols();
  }

  /**
   * 处理价格变化和缓存更新
   */
  private async processPriceChange(tickData: StockTickData): Promise<void> {
    try {
      const code = await this.resolveQuoteCode(tickData.code);
      const newPrice = parseFloat(tickData.price);

      // S0：写入行情权威状态（结算取价唯一来源），与展示缓存解耦；
      // 展示链路允许旧价，结算链路只认这里（live + 3s 内接收）。
      if (Number.isFinite(newPrice) && newPrice > 0) {
        this.tickState.onValidTick(code, {
          ts: this.parseTickTime(tickData.tick_time).getTime(),
          priceRaw: tickData.price,
          seq: Number(tickData.seq) || 0,
        });
      }

      const cachedQuote = await this.getCachedQuote(code);
      const cachedPrice =
        typeof cachedQuote?.realtime_price === 'number'
          ? cachedQuote.realtime_price
          : cachedQuote?.realtime_price
            ? parseFloat(cachedQuote.realtime_price)
            : null;

      const priceChanged =
        cachedPrice === null || Math.abs(cachedPrice - newPrice) >= 0.0001;

      this.scheduleDatabaseWrite(
        {
          ...tickData,
          code,
        },
        cachedPrice,
        priceChanged,
      );

      if (!priceChanged) {
        return;
      }

      // 获取价差设置
      const tradingSettings = await this.getTradingSettings(code);

      // 计算买卖价格
      const bidSpread = parseFloat(
        tradingSettings?.bidSpread?.toString() || '0',
      );
      const askSpread = parseFloat(
        tradingSettings?.askSpread?.toString() || '0',
      );
      const buyPrice = newPrice + bidSpread;
      const salePrice = newPrice - askSpread;

      // 更新Redis缓存
      const quoteData = {
        code,
        realtime_price: newPrice,
        buy_price: buyPrice,
        sale_price: salePrice,
        bidSpread: bidSpread,
        askSpread: askSpread,
        volume: parseInt(tickData.volume),
        tick_time: tickData.tick_time,
        updated_at: new Date().toISOString(),
      };

      await this.cacheQuoteData(code, quoteData, {
        bidSpread: tradingSettings?.bidSpread || 0,
        askSpread: tradingSettings?.askSpread || 0,
      });
      this.scheduleAllQuotesCacheRefresh();

      // 推送 SSE 事件
      this.tickSubject.next({
        code,
        data: {
          time: Math.floor(
            this.parseTickTime(tickData.tick_time).getTime() / 1000,
          ),
          price: newPrice,
          volume: parseInt(tickData.volume),
        },
      });
    } catch (error) {
      this.logger.error('处理价格变化失败:', error);
    }
  }

  /**
   * 获取交易设置
   */
  private async getTradingSettings(
    code: string,
  ): Promise<TradingSettingsEntity | null> {
    const cached = this.tradingSettingsCache.get(code);
    if (cached) {
      return cached;
    }

    try {
      const settings = await this.tradingSettingsRepository.findOne({
        where: { code },
      });
      if (settings) {
        this.tradingSettingsCache.set(code, settings);
      }
      return settings;
    } catch (error) {
      this.logger.error(`获取 ${code} 交易设置失败:`, error);
      return null;
    }
  }

  private async getCachedQuote(code: string): Promise<any | null> {
    const inMemory = this.latestQuoteCache.get(code);
    if (inMemory) {
      return inMemory;
    }

    const cachedQuote = await this.redisService.getStockQuote(code);
    if (cachedQuote) {
      this.latestQuoteCache.set(code, cachedQuote);
    }

    return cachedQuote;
  }

  /**
   * 获取内存中最新的行情快照（供行情推送策略引擎同步读取，不做回源）。
   * 字段含 realtime_price/buy_price/sale_price/bidSpread/askSpread 等。
   */
  getLatestQuote(code: string): any | null {
    return this.latestQuoteCache.get(code) ?? null;
  }

  private async cacheQuoteData(
    code: string,
    quoteData: any,
    spreadData: { bidSpread: number; askSpread: number },
  ): Promise<void> {
    this.latestQuoteCache.set(code, quoteData);

    await this.redisService.batchSet([
      {
        key: `stock:quote:${code}`,
        value: JSON.stringify(quoteData),
        ttl: 60,
      },
      {
        key: `stock:price:${code}`,
        value: quoteData.realtime_price.toString(),
        ttl: 60,
      },
      {
        key: `stock:spread:${code}`,
        value: JSON.stringify(spreadData),
        ttl: 300,
      },
    ]);
  }

  /**
   * 将 tick 数据加入缓冲区，批量落库避免高频写入撑爆事件循环
   */
  private scheduleDatabaseWrite(
    tickData: StockTickData,
    oldPrice: number | null,
    shouldWriteRealtime: boolean = true,
  ): void {
    const newPrice = parseFloat(tickData.price);
    const tickTime = this.parseTickTime(tickData.tick_time);
    const volume = parseInt(tickData.volume) || 0;
    const turnover = parseFloat(tickData.turnover) || 0;

    this.accumulateSentiment(
      tickData.code,
      tickTime,
      tickData.trade_direction,
      volume,
    );

    if (this.writeRawTicks) {
      this.stockTickBuffer.push({
        code: tickData.code,
        seq:
          tickData.seq ||
          `${tickData.tick_time}-${tickData.price}-${tickData.volume}-${tickData.turnover}`,
        tick_time: tickTime,
        price: newPrice,
        volume,
        turnover,
        trade_direction: tickData.trade_direction ?? null,
      });
    }

    this.addKlineBufferRows(
      tickData.code,
      tickTime,
      newPrice,
      volume,
      turnover,
    );

    this.trimDatabaseBuffers();
  }

  private addKlineBufferRows(
    code: string,
    tickTime: Date,
    price: number,
    volume: number,
    turnover: number,
  ): void {
    for (const intervalSeconds of this.klineIntervals) {
      const bucketTime = this.getKlineBucketTime(tickTime, intervalSeconds);
      const key = this.getKlineBufferKey(code, intervalSeconds, bucketTime);
      const buffered = this.klineBuffer.get(key);

      if (!buffered) {
        this.klineBuffer.set(key, {
          code,
          interval_sec: intervalSeconds,
          bucket_time: bucketTime,
          open: price,
          high: price,
          low: price,
          close: price,
          volume,
          turnover,
          trade_count: 1,
          first_tick_time: tickTime,
          last_tick_time: tickTime,
        });
        continue;
      }

      if (tickTime.getTime() < buffered.first_tick_time.getTime()) {
        buffered.open = price;
        buffered.first_tick_time = tickTime;
      }

      if (tickTime.getTime() >= buffered.last_tick_time.getTime()) {
        buffered.close = price;
        buffered.last_tick_time = tickTime;
      }

      buffered.high = Math.max(buffered.high, price);
      buffered.low = Math.min(buffered.low, price);
      buffered.volume += volume;
      buffered.turnover += turnover;
      buffered.trade_count += 1;
    }
  }

  private getKlineBucketTime(tickTime: Date, intervalSeconds: number): Date {
    const bucketMs =
      Math.floor(tickTime.getTime() / (intervalSeconds * 1000)) *
      intervalSeconds *
      1000;
    return new Date(bucketMs);
  }

  private getKlineBufferKey(
    code: string,
    intervalSeconds: number,
    bucketTime: Date,
  ): string {
    return `${code}:${intervalSeconds}:${bucketTime.getTime()}`;
  }

  private getKlineBufferRows(
    limit: number = this.dbBatchSize,
  ): KlineAggregationBuffer[] {
    const rows: KlineAggregationBuffer[] = [];

    for (const [key, row] of this.klineBuffer.entries()) {
      rows.push(row);
      this.klineBuffer.delete(key);

      if (rows.length >= limit) {
        break;
      }
    }

    return rows;
  }

  private hasDatabaseBuffers(): boolean {
    return this.stockTickBuffer.length > 0 || this.klineBuffer.size > 0;
  }

  private buildKlineUpsertSql(rows: KlineAggregationBuffer[]): {
    sql: string;
    params: any[];
  } {
    const placeholders = rows
      .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .join(', ');

    const params = rows.flatMap((row) => [
      row.code,
      row.interval_sec,
      row.bucket_time,
      row.open,
      row.high,
      row.low,
      row.close,
      row.volume,
      row.turnover,
      row.trade_count,
      row.first_tick_time,
      row.last_tick_time,
    ]);

    return {
      sql: `
        INSERT INTO stock_klines (
          code,
          interval_sec,
          bucket_time,
          open,
          high,
          low,
          close,
          volume,
          turnover,
          trade_count,
          first_tick_time,
          last_tick_time
        )
        VALUES ${placeholders}
        ON DUPLICATE KEY UPDATE
          open = IF(VALUES(first_tick_time) < first_tick_time, VALUES(open), open),
          high = GREATEST(high, VALUES(high)),
          low = LEAST(low, VALUES(low)),
          close = IF(VALUES(last_tick_time) >= last_tick_time, VALUES(close), close),
          volume = volume + VALUES(volume),
          turnover = turnover + VALUES(turnover),
          trade_count = trade_count + VALUES(trade_count),
          first_tick_time = LEAST(first_tick_time, VALUES(first_tick_time)),
          last_tick_time = GREATEST(last_tick_time, VALUES(last_tick_time)),
          updated_at = CURRENT_TIMESTAMP
      `,
      params,
    };
  }

  private async insertStockTicks(
    rows: Array<Partial<StockTickEntity>>,
  ): Promise<void> {
    await this.stockTickRepository
      .createQueryBuilder()
      .insert()
      .into(StockTickEntity)
      .values(rows)
      .orIgnore()
      .execute();
  }

  private async upsertKlineRows(rows: KlineAggregationBuffer[]): Promise<void> {
    const { sql, params } = this.buildKlineUpsertSql(rows);
    await this.stockKlineRepository.query(sql, params);
  }

  private parseTickTime(tickTimeRaw: string): Date {
    try {
      if (/^\d+$/.test(tickTimeRaw)) {
        const timestamp = Number(tickTimeRaw);
        const normalizedTimestamp =
          tickTimeRaw.length <= 10 ? timestamp * 1000 : timestamp;
        const tickTime = new Date(normalizedTimestamp);

        if (!isNaN(tickTime.getTime())) {
          return tickTime;
        }
      }

      const tickTime = new Date(tickTimeRaw);
      if (isNaN(tickTime.getTime())) {
        return new Date();
      }
      return tickTime;
    } catch {
      return new Date();
    }
  }

  private trimDatabaseBuffers(): void {
    const overflowTicks = this.stockTickBuffer.length - this.maxBufferedDbRows;
    if (overflowTicks > 0) {
      this.stockTickBuffer.splice(0, overflowTicks);
      this.droppedDbRows += overflowTicks;
    }

    const overflowKlines = this.klineBuffer.size - this.maxBufferedDbRows;
    if (overflowKlines > 0) {
      const keys = Array.from(this.klineBuffer.keys()).slice(0, overflowKlines);
      keys.forEach((key) => this.klineBuffer.delete(key));
      this.droppedDbRows += overflowKlines;
    }

    const now = Date.now();
    if (this.droppedDbRows > 0 && now - this.lastDroppedRowsWarnAt >= 60000) {
      this.logger.warn(
        `数据库写入缓冲区已满，累计丢弃 ${this.droppedDbRows} 条历史行情数据`,
      );
      this.droppedDbRows = 0;
      this.lastDroppedRowsWarnAt = now;
    }
  }

  private startDbFlushWorker(): void {
    if (this.dbFlushTimer) {
      return;
    }

    this.dbFlushTimer = setInterval(() => {
      void this.flushDatabaseBuffers();
    }, this.dbFlushInterval);
  }

  private stopDbFlushWorker(): void {
    if (this.dbFlushTimer) {
      clearInterval(this.dbFlushTimer);
      this.dbFlushTimer = null;
    }
  }

  private startQuoteHistoryCleanupWorker(): void {
    if (this.quoteHistoryCleanupTimer) {
      return;
    }

    void this.cleanupQuoteHistory();
    this.quoteHistoryCleanupTimer = setInterval(() => {
      void this.cleanupQuoteHistory();
    }, this.historyCleanupIntervalMs);
  }

  private stopQuoteHistoryCleanupWorker(): void {
    if (this.quoteHistoryCleanupTimer) {
      clearInterval(this.quoteHistoryCleanupTimer);
      this.quoteHistoryCleanupTimer = null;
    }
  }

  private async deleteOldRowsInBatches(
    label: string,
    deleteBatch: () => Promise<any>,
  ): Promise<number> {
    let totalDeleted = 0;

    for (let batch = 0; batch < this.historyCleanupMaxBatches; batch += 1) {
      const result = await deleteBatch();
      const deleted = Number(result?.affectedRows || result?.affected || 0);

      if (deleted <= 0) {
        break;
      }

      totalDeleted += deleted;

      // 批间停顿：大批量 DELETE 会在 InnoDB 产生 undo/purge 积压，拖慢全实例一致性读
      // （2026-11-10 实测：连续 DELETE 期间跨表查询可达 9s）。800ms 停顿 + 2 万行批次 ≈ 480 万行/小时，
      // 兼顾清理吞吐与在线查询体验。
      await new Promise((resolve) => setTimeout(resolve, 800));

      if (deleted < this.historyCleanupBatchSize) {
        break;
      }
    }

    if (totalDeleted > 0) {
      this.logger.log(`已清理 ${label} 历史行情 ${totalDeleted} 条`);
    }

    return totalDeleted;
  }

  private async cleanupQuoteHistory(): Promise<void> {
    if (this.quoteHistoryCleanupInProgress) {
      return;
    }

    this.quoteHistoryCleanupInProgress = true;

    try {
      for (const [
        intervalSeconds,
        retentionHours,
      ] of this.klineRetentionHoursByInterval.entries()) {
        const cutoff = new Date(Date.now() - retentionHours * 60 * 60 * 1000);
        await this.deleteOldRowsInBatches(
          `stock_klines ${intervalSeconds}s`,
          () =>
            this.stockKlineRepository.query(
              `
                DELETE FROM stock_klines
                WHERE interval_sec = ?
                  AND bucket_time < ?
                LIMIT ?
              `,
              [intervalSeconds, cutoff, this.historyCleanupBatchSize],
            ),
        );
      }

      // raw tick 保留窗口支持小时/天粒度（QUOTE_RAW_TICK_RETENTION_HOURS / _DAYS）：
      // 生产保留 3 天（≈2,592 万行 / 5.6GB，实测 100 品种 × 1 tick/s），dev 保留 6 小时。
      // 保留 ≥1 天且已按天分区时用 DROP PARTITION 清理（O(1)），否则回退批量 DELETE。
      if (this.rawTickRetentionHours > 0) {
        // 分区粒度是天：保留窗口不足 1 天时（如 dev 的 6 小时）只能走 DELETE，
        // 否则 DROP PARTITION 会把当天数据一起删掉，窗口无法精确到小时。
        const usePartition =
          this.rawTickRetentionHours >= 24
            ? await this.partitionService.maintain(
                'stock_ticks',
                Math.max(1, Math.ceil(this.rawTickRetentionHours / 24)),
              )
            : false;
        if (!usePartition) {
          const rawTickCutoff = new Date(
            Date.now() - this.rawTickRetentionHours * 60 * 60 * 1000,
          );
          await this.deleteOldRowsInBatches('stock_ticks', () =>
            this.stockTickRepository.query(
              `
                DELETE FROM stock_ticks
                WHERE tick_time < ?
                LIMIT ?
              `,
              [rawTickCutoff, this.historyCleanupBatchSize],
            ),
          );
        }
      }
    } catch (error) {
      this.logger.error('清理历史行情失败:', error);
    } finally {
      this.quoteHistoryCleanupInProgress = false;
    }
  }

  private async flushDatabaseBuffers(force: boolean = false): Promise<void> {
    if (this.dbFlushInProgress) {
      if (force && this.dbFlushPromise) {
        await this.dbFlushPromise;
        if (this.hasDatabaseBuffers()) {
          await this.flushDatabaseBuffers(true);
        }
      }
      return;
    }

    if (!this.hasDatabaseBuffers()) {
      return;
    }

    this.dbFlushInProgress = true;

    this.dbFlushPromise = (async () => {
      try {
        do {
          const tickBatch = this.stockTickBuffer.splice(0, this.dbBatchSize);
          if (tickBatch.length > 0) {
            await this.insertStockTicks(tickBatch);
          }

          const klineBatch = this.getKlineBufferRows(this.dbBatchSize);
          if (klineBatch.length > 0) {
            await this.upsertKlineRows(klineBatch);
          }
        } while (force && this.hasDatabaseBuffers());
      } catch (error) {
        this.logger.error('批量保存行情数据失败:', error);
      } finally {
        this.dbFlushInProgress = false;
        this.dbFlushPromise = null;
      }
    })();

    await this.dbFlushPromise;
  }

  /**
   * 节流更新所有股票汇总缓存，避免每条 tick 都全量扫描
   */
  private scheduleAllQuotesCacheRefresh(): void {
    if (this.allQuotesRefreshTimer) {
      return;
    }

    this.allQuotesRefreshTimer = setTimeout(() => {
      this.allQuotesRefreshTimer = null;
      void this.refreshAllQuotesCache();
    }, this.allQuotesRefreshInterval);
  }

  private async refreshAllQuotesCache(): Promise<void> {
    try {
      const targetSymbols = await this.getTargetSymbols();
      const quotes = targetSymbols
        .map((code) => {
          const quote = this.latestQuoteCache.get(code);
          if (!quote) {
            return null;
          }

          return {
            code: quote.code,
            buy_price: quote.buy_price,
            sale_price: quote.sale_price,
          };
        })
        .filter(
          (
            quote,
          ): quote is { code: string; buy_price: number; sale_price: number } =>
            Boolean(quote),
        );

      const allQuotesData = {
        codeList: quotes,
        updated_at: new Date().toISOString(),
      };

      await this.redisService.setAllQuotes(allQuotesData);
      this.logger.debug('已更新所有股票汇总缓存');
    } catch (error) {
      this.logger.error(
        `更新所有股票汇总缓存失败: ${this.formatErrorMessage(error)}`,
      );
    }
  }

  /**
   * 获取所有股票实时行情（供Controller调用）
   */
  async getAllRealtimeQuotes(): Promise<any> {
    try {
      const cachedData = await this.redisService.getAllQuotes();

      if (cachedData) {
        return cachedData;
      }

      if (this.latestQuoteCache.size > 0) {
        const codeList = Array.from(this.latestQuoteCache.values()).map(
          (quote) => ({
            code: quote.code,
            buy_price: quote.buy_price,
            sale_price: quote.sale_price,
          }),
        );

        return {
          codeList,
          updated_at: new Date().toISOString(),
        };
      }

      // 如果缓存不存在，返回空数据
      return {
        codeList: [],
        updated_at: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.error('获取所有股票实时行情失败:', error);
      throw error;
    }
  }

  /**
   * 获取单个股票实时行情（供Controller调用）
   */
  async getRealtimeQuote(code: string): Promise<any> {
    try {
      const resolvedCode = await this.resolveQuoteCode(code);
      const cachedData = await this.getCachedQuote(resolvedCode);

      if (cachedData) {
        return {
          code,
          buy_price: cachedData.buy_price,
          sale_price: cachedData.sale_price,
        };
      }

      // 如果缓存不存在，返回空数据
      return {
        code,
        buy_price: 0,
        sale_price: 0,
      };
    } catch (error) {
      this.logger.error(`获取 ${code} 实时行情失败:`, error);
      throw error;
    }
  }

  /** 按 tick 的成交方向累计到分钟桶（1=买方向，2=卖方向，其余忽略） */
  private accumulateSentiment(
    code: string,
    tickTime: Date,
    direction: number | null | undefined,
    volume: number,
  ): void {
    const dir = Number(direction);
    if (!code || volume <= 0 || (dir !== 1 && dir !== 2)) {
      return;
    }

    const minute = Math.floor(tickTime.getTime() / 60000);
    let buckets = this.sentimentBuckets.get(code);
    if (!buckets) {
      buckets = new Map();
      this.sentimentBuckets.set(code, buckets);
    }

    const slot = buckets.get(minute) ?? { buyVolume: 0, sellVolume: 0 };
    if (dir === 1) {
      slot.buyVolume += volume;
    } else {
      slot.sellVolume += volume;
    }
    buckets.set(minute, slot);
  }

  /**
   * 全部品种近 30 分钟买卖占比（行情页情绪指数批量数据源）。
   * 纯内存读取，不产生任何数据库查询；无成交方向的品种不返回，由前端展示 "--"。
   */
  getAllQuoteSentiment(): Array<{
    code: string;
    hasData: boolean;
    buyVolume: number;
    sellVolume: number;
    buyRatio: number;
    sellRatio: number;
  }> {
    const cutoffMinute = Math.floor(
      (Date.now() - this.sentimentWindowMs) / 60000,
    );
    const result: Array<{
      code: string;
      hasData: boolean;
      buyVolume: number;
      sellVolume: number;
      buyRatio: number;
      sellRatio: number;
    }> = [];

    for (const [code, buckets] of this.sentimentBuckets) {
      let buyVolume = 0;
      let sellVolume = 0;
      for (const [minute, slot] of buckets) {
        if (minute < cutoffMinute) {
          buckets.delete(minute);
          continue;
        }
        buyVolume += slot.buyVolume;
        sellVolume += slot.sellVolume;
      }

      if (buckets.size === 0) {
        this.sentimentBuckets.delete(code);
        continue;
      }

      const total = buyVolume + sellVolume;
      if (total <= 0) {
        continue;
      }

      const buyRatio = Number(((buyVolume / total) * 100).toFixed(2));
      result.push({
        code,
        hasData: true,
        buyVolume,
        sellVolume,
        buyRatio,
        sellRatio: Number((100 - buyRatio).toFixed(2)),
      });
    }

    return result;
  }

  /** 单品种情绪快照的 Redis key */
  private sentimentKeyOf(code: string): string {
    return `quote:sentiment:${code}`;
  }

  private startSentimentSnapshotWorker(): void {
    if (this.sentimentSnapshotTimer) return;
    void this.refreshSentimentSnapshot();
    this.sentimentSnapshotTimer = setInterval(() => {
      void this.refreshSentimentSnapshot();
    }, QuoteService.SENTIMENT_SNAPSHOT_REFRESH_MS);
  }

  private stopSentimentSnapshotWorker(): void {
    if (this.sentimentSnapshotTimer) {
      clearInterval(this.sentimentSnapshotTimer);
      this.sentimentSnapshotTimer = null;
    }
  }

  /**
   * 情绪快照预聚合：每 30s 把内存分钟桶的近 30 分钟买卖量写入 Redis（单品种一个 key）。
   * 接口侧只读缓存，避免每次缓存过期都回源 stock_ticks 做 30 分钟聚合（实测 4s，阻塞连接池）。
   */
  private async refreshSentimentSnapshot(): Promise<void> {
    if (this.sentimentSnapshotRefreshing) return;
    this.sentimentSnapshotRefreshing = true;
    try {
      const list = this.getAllQuoteSentiment();
      const updatedAt = new Date().toISOString();
      // 覆盖全部已知品种（含本窗口无方向成交的品种），避免接口侧因缺 key 回源数据库
      const codes = new Set<string>([...list.map((item) => item.code), ...this.productsCache.map((p) => p.code)]);
      // 一次性批量取实时报价，给快照补最新价（不逐条查询，避免 30s 定时任务产生大量往返）
      const quotes = codes.size
        ? await this.redisService.getBatchStockQuotes([...codes])
        : [];
      const priceByCode = new Map(
        quotes.map((quote) => [
          String(quote.code),
          Number(quote.realtime_price ?? quote.buy_price ?? quote.sale_price ?? 0),
        ]),
      );
      const byCode = new Map(list.map((item) => [item.code, item]));
      await Promise.all(
        [...codes].map((code) => {
          const item = byCode.get(code);
          const payload = {
            code,
            hasData: item?.hasData ?? false,
            buyVolume: item?.buyVolume ?? 0,
            sellVolume: item?.sellVolume ?? 0,
            buyRatio: item?.buyRatio ?? 50,
            sellRatio: item?.sellRatio ?? 50,
            latestPrice: priceByCode.get(code) ?? 0,
            latestTime: null,
            updatedAt,
          };
          return this.redisService.set(
            this.sentimentKeyOf(code),
            JSON.stringify(payload),
            QuoteService.SENTIMENT_SNAPSHOT_TTL_SEC,
          );
        }),
      );
    } catch (error) {
      this.logger.warn(`刷新情绪快照失败: ${error instanceof Error ? error.message : error}`);
    } finally {
      this.sentimentSnapshotRefreshing = false;
    }
  }

  /**
   * 买卖盘情绪（APP 看涨/看跌比例条数据源）：
   * 优先读后台每 30s 预聚合的 Redis 快照；缺失时用内存分钟桶即时计算；
   * 仅当内存窗口无该品种数据（如服务刚启动）才回源 stock_ticks。
   */
  async getQuoteSentiment(code: string): Promise<{
    code: string;
    hasData: boolean;
    buyVolume: number;
    sellVolume: number;
    buyRatio: number;
    sellRatio: number;
    latestPrice: number;
    latestTime: string | null;
    updatedAt: string;
  }> {
    try {
      const resolved = await this.resolveQuoteCode(code);
      const codes = [...new Set([resolved, `${resolved}.US`])];

      // 1) 预聚合快照（单次 GET，不查库）
      for (const candidate of codes) {
        const cached = await this.redisService.get(this.sentimentKeyOf(candidate));
        if (!cached) continue;
        try {
          return JSON.parse(cached);
        } catch {
          // 快照损坏时继续走内存/回源
        }
      }

      // 2) 内存分钟桶（近 30 分钟滚动窗口）
      const inMemory = this.getAllQuoteSentiment().find((item) => codes.includes(item.code));
      if (inMemory) {
        const quote = this.latestQuoteCache.get(inMemory.code);
        return {
          code: inMemory.code,
          hasData: inMemory.hasData,
          buyVolume: inMemory.buyVolume,
          sellVolume: inMemory.sellVolume,
          buyRatio: inMemory.buyRatio,
          sellRatio: inMemory.sellRatio,
          latestPrice: quote ? Number(quote.price ?? 0) : 0,
          latestTime: null,
          updatedAt: new Date().toISOString(),
        };
      }

      // 3) 冷启动兜底：内存窗口尚无该品种时回源 30 分钟聚合（单次 2-6s，会写回同一 key）
      const windowStart = new Date(Date.now() - 30 * 60 * 1000);

      const [aggRow, latestTick] = await Promise.all([
        this.stockTickRepository
          .createQueryBuilder('t')
          .select(
            'COALESCE(SUM(CASE WHEN t.trade_direction = 1 THEN t.volume ELSE 0 END), 0)',
            'buyVolume',
          )
          .addSelect(
            'COALESCE(SUM(CASE WHEN t.trade_direction = 2 THEN t.volume ELSE 0 END), 0)',
            'sellVolume',
          )
          .where('t.code IN (:...codes)', { codes })
          .andWhere('t.tick_time >= :windowStart', { windowStart })
          .getRawOne(),
        this.stockTickRepository
          .createQueryBuilder('t')
          .where('t.code IN (:...codes)', { codes })
          .orderBy('t.tick_time', 'DESC')
          .addOrderBy('t.id', 'DESC')
          .getOne(),
      ]);

      const buyVolume = Number(aggRow?.buyVolume ?? 0);
      const sellVolume = Number(aggRow?.sellVolume ?? 0);
      const total = buyVolume + sellVolume;
      const hasData = total > 0 && Boolean(latestTick);
      const buyRatio = hasData
        ? Number(((buyVolume / total) * 100).toFixed(2))
        : 50;
      const sellRatio = Number((100 - buyRatio).toFixed(2));

      const payload = {
        code: resolved,
        hasData,
        buyVolume,
        sellVolume,
        buyRatio,
        sellRatio,
        latestPrice: latestTick ? Number(latestTick.price) : 0,
        latestTime: latestTick ? latestTick.tick_time.toISOString() : null,
        updatedAt: new Date().toISOString(),
      };

      await this.redisService.set(this.sentimentKeyOf(resolved), JSON.stringify(payload), 30);
      return payload;
    } catch (error) {
      this.logger.error(`获取 ${code} 买卖盘情绪失败:`, error);
      throw error;
    }
  }

  private parseKlineInterval(interval: string | undefined): number {
    const normalized = (interval || '1s').trim().toLowerCase();
    const matched = normalized.match(/^(\d+)(s|m|h|d)$/);

    if (!matched) {
      return 1;
    }

    const value = Math.max(1, parseInt(matched[1], 10));
    const unit = matched[2];
    const seconds =
      unit === 'm'
        ? value * 60
        : unit === 'h'
          ? value * 3600
          : unit === 'd'
            ? value * 86400
            : value;

    return Math.min(seconds, 86400);
  }

  private parseKlineLimit(limit: string | undefined): number {
    const parsed = parseInt(limit || '300', 10);
    if (Number.isNaN(parsed)) {
      return 300;
    }
    return Math.max(1, Math.min(parsed, 1200));
  }

  /**
   * 解析 end_time 查询参数（unix 秒或毫秒时间戳）：分页拉取时取图表最左侧一根的时间戳
   */
  private parseKlineEndTime(raw: string | undefined): Date | undefined {
    if (!raw) {
      return undefined;
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) {
      return undefined;
    }
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? undefined : date;
  }

  /**
   * 查询指定周期 K 线行（bucket_time < endTime，倒序取 limit 根）
   */
  private async findKlineRows(
    code: string,
    intervalSeconds: number,
    limit: number,
    endTime?: Date,
  ): Promise<StockKlineEntity[]> {
    return this.stockKlineRepository.find({
      where: {
        code,
        interval_sec: intervalSeconds,
        ...(endTime ? { bucket_time: LessThan(endTime) } : {}),
      },
      order: {
        bucket_time: 'DESC',
      },
      take: limit,
    });
  }

  /**
   * 历史 K 线回源供应商开关：mock 模式或未配置 QUOTE_WS_TOKEN 时不回源
   */
  private isProviderKlineEnabled(): boolean {
    return !this.mockQuoteData && !!this.configService.get('QUOTE_WS_TOKEN');
  }

  /**
   * 判断本地缓存的 K 线是否足够、无需回源供应商：
   * - end_time 分页（拉更早历史）：旧桶不可变，缓存凑满整页即命中
   * - 最新数据：必须凑满整页 且 最新桶为当前桶或上一桶才命中
   *   （条数不足时必须回源补拉，否则旧数据残留会导致首屏少于请求的 limit 根；
   *     盘中进行中的桶随每次回源刷新）
   */
  private isProviderCacheFresh(
    rows: StockKlineEntity[],
    intervalSeconds: number,
    limit: number,
    endTime?: Date,
  ): boolean {
    if (rows.length < limit) {
      return false;
    }
    if (endTime) {
      return rows.length >= limit;
    }
    const latestMs = Math.max(
      ...rows.map((row) => new Date(row.bucket_time).getTime()),
    );
    return latestMs + intervalSeconds * 2 * 1000 >= Date.now();
  }

  /**
   * 内部 code → 行情源代码（tradeCode 优先），供 alltick HTTP API 使用
   */
  private getProviderQuoteCode(internalCode: string): string {
    for (const product of this.productsCache) {
      if (product.code === internalCode) {
        return product.tradeCode || product.code;
      }
    }
    return internalCode;
  }

  /**
   * 拉取 alltick 历史 K 线（分钟级以上周期）。
   * 相同请求并发合并；空结果短期负缓存，避免拉到历史尽头时反复回源消耗供应商配额。
   */
  private async fetchProviderKlines(
    internalCode: string,
    intervalSeconds: number,
    limit: number,
    endTime?: Date,
  ): Promise<StockKlineEntity[]> {
    const klineType =
      QuoteService.providerKlineTypeByIntervalSec.get(intervalSeconds);
    const token = this.configService.get('QUOTE_WS_TOKEN');
    if (!klineType || !token) {
      return [];
    }

    const query = {
      code: this.getProviderQuoteCode(internalCode),
      kline_type: klineType,
      kline_timestamp_end: endTime ? Math.floor(endTime.getTime() / 1000) : 0,
      query_kline_num: Math.min(limit, 1000),
      adjust_type: 0,
    };
    const url = `https://quote.alltick.co/quote-stock-b-api/kline?token=${encodeURIComponent(token)}&query=${encodeURIComponent(JSON.stringify(query))}`;

    const emptyAt = this.providerKlineEmptyResultAt.get(url);
    if (emptyAt && Date.now() - emptyAt < this.providerKlineEmptyResultTtlMs) {
      return [];
    }

    const inflight = this.providerKlineInflight.get(url);
    if (inflight) {
      return inflight;
    }

    const promise = this.doFetchProviderKlines(
      url,
      internalCode,
      intervalSeconds,
    ).finally(() => this.providerKlineInflight.delete(url));
    this.providerKlineInflight.set(url, promise);
    return promise;
  }

  private async doFetchProviderKlines(
    url: string,
    internalCode: string,
    intervalSeconds: number,
  ): Promise<StockKlineEntity[]> {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(this.providerKlineTimeoutMs),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const payload: any = await response.json();
    if (payload && typeof payload.code === 'number' && payload.code !== 200) {
      throw new Error(`alltick 返回码 ${payload.code}`);
    }

    // 兼容不同返回结构：data.kline_list / data.kline / kline_list / kline
    const list =
      payload?.data?.kline_list ??
      payload?.data?.kline ??
      payload?.kline_list ??
      payload?.kline ??
      [];
    const items = Array.isArray(list) ? list : [];

    const bucketMs = intervalSeconds * 1000;
    const rows: StockKlineEntity[] = [];
    for (const item of items) {
      const ts = Number(item?.timestamp ?? item?.time ?? 0);
      const close = Number(item?.close_price ?? item?.close);
      if (!Number.isFinite(ts) || ts <= 0 || !Number.isFinite(close)) {
        continue;
      }
      const open = Number(item?.open_price ?? item?.open);
      const high = Number(item?.high_price ?? item?.high);
      const low = Number(item?.low_price ?? item?.low);
      const bucketTime = new Date(
        Math.floor((ts * 1000) / bucketMs) * bucketMs,
      );
      const row = new StockKlineEntity();
      row.code = internalCode;
      row.interval_sec = intervalSeconds;
      row.bucket_time = bucketTime;
      row.open = Number.isFinite(open) ? open : close;
      row.high = Number.isFinite(high) ? high : close;
      row.low = Number.isFinite(low) ? low : close;
      row.close = close;
      row.volume = Number(item?.volume ?? 0) || 0;
      row.turnover = Number(item?.turnover ?? 0) || 0;
      row.trade_count = 0;
      row.first_tick_time = bucketTime;
      row.last_tick_time = new Date(bucketTime.getTime() + bucketMs - 1);
      rows.push(row);
    }

    if (rows.length === 0) {
      this.providerKlineEmptyResultAt.set(url, Date.now());
    } else {
      this.providerKlineEmptyResultAt.delete(url);
    }
    return rows;
  }

  /**
   * 供应商历史 K 线回填落库：完整 OHLC 桶覆盖式写入（区别于 tick 聚合的累加语义），
   * 盘中进行中的桶随每次回源刷新为最新值
   */
  private async upsertProviderKlineRows(
    rows: StockKlineEntity[],
  ): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    const placeholders = rows
      .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .join(', ');
    const params = rows.flatMap((row) => [
      row.code,
      row.interval_sec,
      row.bucket_time,
      row.open,
      row.high,
      row.low,
      row.close,
      row.volume,
      row.turnover,
      row.trade_count,
      row.first_tick_time,
      row.last_tick_time,
    ]);

    await this.stockKlineRepository.query(
      `
      INSERT INTO stock_klines (
        code, interval_sec, bucket_time, open, high, low, close,
        volume, turnover, trade_count, first_tick_time, last_tick_time
      )
      VALUES ${placeholders}
      ON DUPLICATE KEY UPDATE
        open = VALUES(open),
        high = VALUES(high),
        low = VALUES(low),
        close = VALUES(close),
        volume = VALUES(volume),
        turnover = VALUES(turnover),
        trade_count = VALUES(trade_count),
        first_tick_time = VALUES(first_tick_time),
        last_tick_time = VALUES(last_tick_time),
        updated_at = CURRENT_TIMESTAMP
      `,
      params,
    );
  }

  /**
   * 获取历史 K 线快照。
   * 分钟级以上周期（>=60s）：真实模式优先读 stock_klines 缓存，未命中/不够新时
   * 回源 alltick 历史 K 线 API 并覆盖式回填落库（接口契约不变）；mock 模式直接读本地聚合。
   * 历史空窗期使用 Redis 最新价生成兜底点；支持 end_time 分页（取上一页最左一根的时间戳）。
   */
  async getKlineSnapshot(
    code: string,
    interval: string = '1s',
    limit: string = '300',
    endTime?: string,
  ): Promise<any> {
    const intervalSeconds = this.parseKlineInterval(interval);
    const limitNumber = this.parseKlineLimit(limit);
    const resolvedCode = await this.resolveQuoteCode(code);
    const endTimeDate = this.parseKlineEndTime(endTime);

    let klineRows = await this.findKlineRows(
      resolvedCode,
      intervalSeconds,
      limitNumber,
      endTimeDate,
    );
    // 分钟级以上周期：缓存未命中或不够新时回源供应商并覆盖式回填，
    // 保证盘中进行中的桶持续刷新；回源失败降级返回本地缓存
    if (
      intervalSeconds >= 60 &&
      this.isProviderKlineEnabled() &&
      !this.isProviderCacheFresh(
        klineRows,
        intervalSeconds,
        limitNumber,
        endTimeDate,
      )
    ) {
      try {
        const providerRows = await this.fetchProviderKlines(
          resolvedCode,
          intervalSeconds,
          limitNumber,
          endTimeDate,
        );
        if (providerRows.length > 0) {
          await this.upsertProviderKlineRows(providerRows);
          klineRows = await this.findKlineRows(
            resolvedCode,
            intervalSeconds,
            limitNumber,
            endTimeDate,
          );
        }
      } catch (error) {
        this.logger.warn(
          `回源 alltick 历史K线失败（${resolvedCode}/${intervalSeconds}s），降级返回本地缓存: ${this.formatErrorMessage(error)}`,
        );
      }
    }

    if (klineRows.length > 0) {
      return {
        // 字段名用 symbol 而非 code：全局响应拦截器会把含 code+data 的对象当 legacy envelope
        // 剥离其余字段（hasMore/interval 丢失），symbol 键保证整个快照对象进入 envelope.data
        symbol: resolvedCode,
        interval: `${intervalSeconds}s`,
        hasMore: klineRows.length >= limitNumber,
        data: klineRows.map((row) => {
          const bucketTime = new Date(row.bucket_time);
          const close = Number(row.close);

          return {
            time: Math.floor(bucketTime.getTime() / 1000),
            open: Number(row.open),
            high: Number(row.high),
            low: Number(row.low),
            close,
            price: close,
            volume: Number(row.volume || 0),
            turnover: Number(row.turnover || 0),
            trade_count: Number(row.trade_count || 0),
          };
        }),
      };
    }

    const latestQuote = await this.getCachedQuote(resolvedCode);
    const fallbackPrice =
      typeof latestQuote?.realtime_price === 'number'
        ? latestQuote.realtime_price
        : latestQuote?.realtime_price
          ? parseFloat(latestQuote.realtime_price)
          : null;

    return {
      symbol: resolvedCode,
      interval: `${intervalSeconds}s`,
      hasMore: false,
      data: fallbackPrice
        ? [
            {
              time: Math.floor(Date.now() / 1000),
              open: fallbackPrice,
              high: fallbackPrice,
              low: fallbackPrice,
              close: fallbackPrice,
              price: fallbackPrice,
              volume: latestQuote?.volume || 0,
              turnover: latestQuote?.turnover || 0,
              trade_count: 1,
            },
          ]
        : [],
    };
  }

  /**
   * 获取缓存统计信息（用于监控）
   */
  async getCacheStats(): Promise<any> {
    try {
      return await this.redisService.getCacheStats('stock:*');
    } catch (error) {
      this.logger.error('获取缓存统计信息失败:', error);
      return null;
    }
  }

  /**
   * 清理过期缓存（用于维护）
   */
  async cleanExpiredCache(): Promise<number> {
    try {
      return await this.redisService.cleanExpiredCache('stock:*');
    } catch (error) {
      this.logger.error('清理过期缓存失败:', error);
      return 0;
    }
  }

  /**
   * 测试价格计算逻辑（用于调试）
   */
  async testPriceCalculation(code: string, price: number): Promise<any> {
    try {
      const tradingSettings = await this.getTradingSettings(code);
      const bidSpread = parseFloat(
        tradingSettings?.bidSpread?.toString() || '0',
      );
      const askSpread = parseFloat(
        tradingSettings?.askSpread?.toString() || '0',
      );
      const buyPrice = price + bidSpread;
      const salePrice = price - askSpread;
      const spread = buyPrice - salePrice;

      return {
        code,
        realtime_price: price,
        bidSpread,
        askSpread,
        buy_price: buyPrice,
        sale_price: salePrice,
        spread: spread,
      };
    } catch (error) {
      this.logger.error(`测试价格计算失败:`, error);
      throw error;
    }
  }

  /**
   * 启动模拟数据生成
   */
  private async startMockDataGeneration(): Promise<void> {
    this.logger.log('🎲 启动模拟数据生成器...');

    // 从数据库加载产品
    await this.loadProductsFromDatabase();

    // 初始化所有产品的缓存和价格
    const targetSymbols = await this.getTargetSymbols();
    for (const code of targetSymbols) {
      const product = this.productsCache.find((p) => p.code === code);
      // 优先使用产品基准价（贴近真实市场），无基准价时按类型随机兜底
      let initialPrice = 100;
      if (product?.basePrice && Number(product.basePrice) > 0) {
        initialPrice = Number(product.basePrice);
      } else if (product) {
        switch (product.type) {
          case '指数':
            initialPrice = Math.random() * 10000 + 5000; // 5000-15000
            break;
          case '股票':
            initialPrice = Math.random() * 500 + 50; // 50-550
            break;
          case '商品':
            initialPrice = Math.random() * 2000 + 500; // 500-2500
            break;
          case 'Crypto':
            initialPrice = Math.random() * 50000 + 10000; // 10000-60000
            break;
          case '外汇':
            initialPrice = Math.random() * 2 + 0.5; // 0.5-2.5
            break;
        }
      }
      this.mockPrices.set(code, initialPrice);
      await this.updateMockQuoteCache(code, initialPrice);
    }

    this.scheduleAllQuotesCacheRefresh();
    this.logger.log(`已初始化 ${targetSymbols.length} 个产品的模拟数据`);

    // 每秒生成一次模拟数据
    this.mockDataTimer = setInterval(() => {
      this.generateMockData();
    }, 1000);
  }

  /**
   * 停止模拟数据生成
   */
  private stopMockDataGeneration(): void {
    if (this.mockDataTimer) {
      clearInterval(this.mockDataTimer);
      this.mockDataTimer = null;
      this.logger.log('🛑 模拟数据生成器已停止');
    }
  }

  /**
   * 生成模拟数据
   */
  private async generateMockData(): Promise<void> {
    const targetSymbols = await this.getTargetSymbols();

    for (const code of targetSymbols) {
      const currentPrice = this.mockPrices.get(code) || 100;

      // 生成随机价格波动 (-0.5% 到 +0.5%)
      const changePercent = (Math.random() - 0.5) * 0.01;
      const newPrice = parseFloat(
        (currentPrice * (1 + changePercent)).toFixed(2),
      );

      // 更新价格
      this.mockPrices.set(code, newPrice);

      // 生成随机成交量
      const volume = Math.floor(Math.random() * 500) + 100;

      // 当前时间戳（毫秒）
      const tickTime = Date.now();

      if (this.logMockQuoteTicks) {
        this.logger.debug(
          `模拟数据: ${code} - ${newPrice} (${changePercent > 0 ? '+' : ''}${(changePercent * 100).toFixed(2)}%)`,
        );
      }

      // 更新缓存
      await this.updateMockQuoteCache(code, newPrice, volume, tickTime);
      // S0：模拟行情同样写入权威状态，便于开发/预发验证 stale 与结算链路
      this.tickState.onValidTick(code, {
        ts: tickTime,
        priceRaw: newPrice.toString(),
        seq: tickTime,
      });
      this.scheduleDatabaseWrite(
        {
          code,
          price: newPrice.toString(),
          volume: volume.toString(),
          turnover: (newPrice * volume).toString(),
          tick_time: tickTime.toString(),
          seq: `mock-${code}-${tickTime}`,
          trade_direction: changePercent >= 0 ? 1 : 2,
        },
        currentPrice,
      );

      // 推送 SSE 事件
      this.tickSubject.next({
        code,
        data: {
          time: Math.floor(tickTime / 1000),
          price: newPrice,
          volume: volume,
        },
      });
    }

    this.scheduleAllQuotesCacheRefresh();
  }

  /**
   * 更新模拟数据的缓存
   */
  private async updateMockQuoteCache(
    code: string,
    price: number,
    volume: number = 100,
    tickTime: number = Date.now(),
  ): Promise<void> {
    try {
      // 获取价差设置
      const tradingSettings = await this.getTradingSettings(code);

      // 计算买卖价格
      const bidSpread = parseFloat(
        tradingSettings?.bidSpread?.toString() || '0',
      );
      const askSpread = parseFloat(
        tradingSettings?.askSpread?.toString() || '0',
      );
      const buyPrice = price + bidSpread;
      const salePrice = price - askSpread;

      // 更新Redis缓存
      const quoteData = {
        code,
        realtime_price: price,
        buy_price: buyPrice,
        sale_price: salePrice,
        bidSpread: bidSpread,
        askSpread: askSpread,
        volume: volume,
        tick_time: tickTime.toString(),
        updated_at: new Date().toISOString(),
      };

      await this.cacheQuoteData(code, quoteData, {
        bidSpread: tradingSettings?.bidSpread || 0,
        askSpread: tradingSettings?.askSpread || 0,
      });
    } catch (error) {
      this.logger.error(
        `更新模拟数据缓存失败 ${code}: ${this.formatErrorMessage(error)}`,
      );
    }
  }

  /**
   * SSE 流式推送实时行情
   */
  streamQuote(code: string): Observable<MessageEvent> {
    this.logger.log(`客户端订阅 SSE 流: ${code}`);

    return new Observable<MessageEvent>((observer) => {
      let active = true;
      let subscription: { unsubscribe: () => void } | null = null;

      const setupSubscription = async () => {
        const resolvedCode = await this.resolveQuoteCode(code);
        if (!active || observer.closed) {
          return;
        }

        // 发送初始连接消息
        observer.next({
          data: {
            type: 'connected',
            code,
            resolvedCode,
            timestamp: new Date().toISOString(),
          },
        } as any);

        // 订阅 tick 数据流
        subscription = this.tickSubject
          .pipe(
            filter((tick) => tick.code === resolvedCode),
            map(
              (tick) =>
                ({
                  data: {
                    type: 'tick',
                    ...tick.data,
                  },
                }) as any,
            ),
          )
          .subscribe({
            next: (event) => observer.next(event),
            error: (err) => {
              this.logger.error(`SSE 流错误 (${code}):`, err);
              observer.error(err);
            },
          });
      };

      void setupSubscription().catch((error) => {
        this.logger.error(`SSE 流初始化失败 (${code}):`, error);
        observer.error(error);
      });

      // 定期发送心跳（每30秒）
      const heartbeatInterval = setInterval(() => {
        if (observer.closed) {
          return;
        }
        observer.next({
          data: { type: 'heartbeat', timestamp: new Date().toISOString() },
        } as any);
      }, 30000);

      // 清理函数
      return () => {
        active = false;
        this.logger.log(`客户端断开 SSE 流: ${code}`);
        subscription?.unsubscribe();
        clearInterval(heartbeatInterval);
      };
    });
  }

  /**
   * 多品种行情推送（SSE 多路复用）：
   * 订阅全部品种的 tick，按 1 秒节流批量下发，供行情列表/自选页替代轮询。
   * 客户端只需维持一条连接，断线由前端自行重连。
   */
  streamAllQuotes(): Observable<MessageEvent> {
    return new Observable<MessageEvent>((observer) => {
      let closed = false;
      let flushTimer: NodeJS.Timeout | null = null;
      const pending = new Map<string, { code: string; price: number; time: number | null }>();

      const flush = () => {
        flushTimer = null;
        if (closed || pending.size === 0) return;
        const ticks = [...pending.values()];
        pending.clear();
        observer.next({ data: { type: 'ticks', ticks } } as any);
      };

      // 握手消息：客户端据此确认通道可用
      observer.next({
        data: { type: 'connected', timestamp: new Date().toISOString() },
      } as any);

      const subscription = this.tickSubject.subscribe({
        next: (tick) => {
          if (closed) return;
          const price = Number(tick.data?.price);
          if (!Number.isFinite(price) || price <= 0) return;
          const time = Number(tick.data?.time);
          pending.set(tick.code, {
            code: tick.code,
            price,
            time: Number.isFinite(time) ? time : null,
          });
          if (flushTimer === null) flushTimer = setTimeout(flush, 1000);
        },
        error: (err) => {
          this.logger.error('多品种 SSE 流错误:', err);
          observer.error(err);
        },
      });

      // 心跳保活，避免代理层空闲断开
      const heartbeat = setInterval(() => {
        if (closed) return;
        observer.next({ data: { type: 'heartbeat', timestamp: new Date().toISOString() } } as any);
      }, 30000);

      return () => {
        closed = true;
        subscription.unsubscribe();
        if (flushTimer) clearTimeout(flushTimer);
        clearInterval(heartbeat);
      };
    });
  }
}
