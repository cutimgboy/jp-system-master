# 行情接入与分发 · 落地实施步骤与代码改造清单

> 配套架构文档：[market-data-alltick-architecture.md](./market-data-alltick-architecture.md)
> 适用仓库：`JP-system-master`（backend: NestJS / admin: Vite / frontend: Vite H5）
> 原则：**先止血、再拆进程、最后做网关**；每一步都可独立上线、独立回滚。

---

## 0. 实施总览

| 步骤 | 目标 | 是否动架构 | 风险 | 可独立上线 |
|---|---|---|---|---|
| **S0 止血** | 结算不再使用过期价；stale 有权威标记 | 否（进程内改造） | 低 | ✅ |
| **S1 采集拆分** | WS 从业务进程剥离，进程主备 + 租约 | 是 | 中 | ✅ |
| **S2 总线化** | 采集 → Redis Streams → 网关 | 是 | 中 | ✅ |
| **S3 网关分发** | APP 由轮询/SSE 切 WebSocket | 是 | 中高 | ✅（灰度） |
| **S4 可观测** | 8 项指标 + 告警 + 值班手册 | 否 | 低 | ✅ |
| **S5 成本优化** | 二进制帧 + 自适应窗口 + 独服网关 | 否 | 中 | ✅ |

依赖关系：`S0 → S1 → S2 → S3`；`S4` 可与 S1 并行；`S5` 必须在 S3 稳定后。

---

## 1. 现状与差距（带代码定位）

| 能力 | 现状 | 目标 | 差距 / 风险 |
|---|---|---|---|
| 采集进程 | [quote.service.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/quote/quote.service.ts#L49-L114) 在业务进程内持有唯一 WS，含重连/心跳/订阅 | 独立 collector 进程 + 租约主备 | 业务进程重启 = 行情中断；无接管者 |
| 订阅时序 | `onOpen()` 内一次性 `subscribe()` | Tick 先、盘口后，回执核对 | 无回执校验，上游静默拒订不可见 |
| 单调性 | `processPriceChange()` 直接覆盖 Redis | Lua CAS 校验 `(ts, seq, epoch)` | REST/WS 并发写入可能回退 |
| 缺口检测 | 无 | `seq` 跳变 / `ts` 超 2 倍间隔判定 | 空洞不可见，也不会补拉 |
| 补拉 | `allQuotesRefreshTimer` 全量刷新 | 优先级队列 + 令牌桶 55 次/分 | 全量刷新会瞬间打满配额 |
| **结算取价** | [getCurrentPrice()](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/user/services/trade-order.service.ts#L1171-L1188) 直接读 `stock:quote:{code}`，**无新鲜度校验** | 读 `tick_state`，4 条件校验 | **最高风险：可用旧价结算** |
| 自动结算 | [autoCloseExpiredOrders()](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/user/services/trade-order.service.ts#L881-L926) 每秒扫描，失败仅告警 | stale 订单挂起 + 拒开新单 | 失败订单无状态，无法追溯 |
| 分发 | HTTP 轮询 `/api/products/quotes` + SSE `/api/quote/stream/:code` | WS 网关 + 500ms 聚合 | 轮询随用户数线性放大 |
| 落库 | 全量 `stock_ticks` + K 线缓冲 | 仅结算样本 + 异常区间 | 存储与写入成本无上限 |
| 可观测 | 有连接状态接口，无指标 | 8 项指标 + 告警 | 故障不可量化 |

---

## 2. 目标代码结构

```text
backend/src/
├── market/                                  # 新增：行情域
│   ├── market.module.ts
│   ├── contracts/
│   │   ├── tick-envelope.ts                 # Tick 契约
│   │   ├── market-bus.interface.ts          # 总线抽象
│   │   └── market.constants.ts              # key 前缀/错误码/默认值
│   ├── bus/
│   │   ├── redis-stream.bus.ts              # 当前实现
│   │   └── bus.provider.ts                  # 按 env 选择实现
│   ├── collector/                           # 仅 collector 进程加载
│   │   ├── collector.module.ts
│   │   ├── collector.service.ts             # 迁移自 QuoteService 的 WS 部分
│   │   ├── leader-election.service.ts
│   │   ├── symbol-registry.service.ts
│   │   ├── subscription-planner.service.ts
│   │   ├── gap-detector.service.ts
│   │   ├── repair-scheduler.service.ts
│   │   └── collector-status.controller.ts
│   ├── state/
│   │   ├── tick-state.entity.ts
│   │   ├── tick-state-log.entity.ts
│   │   └── tick-state.service.ts
│   ├── watch/
│   │   └── stale-watchdog.service.ts        # 1s 粒度扫描（API 进程也跑）
│   └── metrics/
│       └── market.metrics.ts
├── collector.ts                             # 新增：采集进程独立入口
└── quote/                                   # 改造：只保留读侧
    ├── quote.service.ts                     # 去掉 WS，保留快照/K线读
    ├── quote.controller.ts                  # 增加 stale 字段，/snapshot
    └── quote.module.ts

gateway/                                     # 新增：Go 网关（独立部署单元）
├── cmd/gateway/main.go
├── internal/config/config.go
├── internal/auth/auth.go
├── internal/session/session.go
├── internal/hub/hub.go
├── internal/agg/aggregator.go
├── internal/bus/redis_stream.go
├── internal/protocol/frame.go
├── internal/backfill/backfill.go
├── internal/metrics/metrics.go
├── configs/gateway.yaml
└── Dockerfile

ops/
├── prometheus/rules/market-data.yml
├── grafana/market-data.json
└── deploy/gateway-baremetal.md
```

**进程边界**

| 进程 | 入口 | 加载模块 | 数量 |
|---|---|---|---|
| API | `src/main.ts` | `MarketReadModule`（读侧 + watchdog） | 2+ |
| Collector | `src/collector.ts` | `CollectorModule`（WS + 写侧） | 2（主备） |
| Gateway | `gateway/cmd/gateway` | 全量 | N |

> 关键：`CollectorModule` **绝不被 `app.module.ts` 引用**，避免 API 进程意外建立第二条上游连接（违反 C1，会双踢）。

---

## 3. 分步实施

### S0 止血：让结算不再使用过期价

**目标**：不改架构，只在现有 `QuoteService` 内补 stale 标记，结算改读权威状态。**这是唯一必须先做的步骤**。

#### S0-1 新增权威状态表

新增文件：
- `backend/src/market/state/tick-state.entity.ts`
- `backend/src/market/state/tick-state-log.entity.ts`
- `backend/src/market/state/tick-state.service.ts`

`tick-state.entity.ts`：

```ts
@Entity('tick_state')
export class TickStateEntity {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  symbol: string;

  @Column({ type: 'decimal', precision: 20, scale: 8, nullable: true })
  price: string | null;

  @Column({ name: 'price_raw', type: 'varchar', length: 32, nullable: true })
  priceRaw: string | null;

  @Column({ type: 'bigint', default: 0 })
  ts: string;

  @Column({ name: 'recv_ts', type: 'bigint', default: 0 })
  recvTs: string;

  @Column({ type: 'bigint', default: 0 })
  seq: string;

  @Column({ type: 'int', default: 0 })
  epoch: number;

  @Column({ type: 'varchar', length: 16, default: 'stale' })
  state: 'live' | 'stale' | 'halted';

  @Column({ name: 'stale_reason', type: 'varchar', length: 32, nullable: true })
  staleReason: string | null;

  @Column({ name: 'stale_since', type: 'bigint', nullable: true })
  staleSince: string | null;

  @Column({ name: 'expected_ivl', type: 'int', default: 1000 })
  expectedIvl: number;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
```

`tick-state.service.ts` 核心方法：

```ts
/** 上游恢复/收到有效 tick 时调用；P0 品种要求连续 2 条才转 live */
async onValidTick(symbol: string, ts: number, keepStaleUntilConfirmed: boolean): Promise<void>

/** 打标（幂等，已 stale 时不重复写日志） */
async markStale(symbol: string, reason: StaleReason, atMs = Date.now()): Promise<void>

/** 看门狗：扫描超期品种 */
async sweep(nowMs: number): Promise<string[]>   // 返回本次新打标的 symbol

/** 结算读取（唯一入口） */
async getForSettlement(symbol: string, expiryMs: number): Promise<
  | { ok: true; priceRaw: string; ts: number }
  | { ok: false; reason: 'stale' | 'halted' | 'old' | 'future' | 'gap' }
>
```

#### S0-2 现有 QuoteService 接入状态机（最小改动）

修改 `backend/src/quote/quote.service.ts`：

| 位置 | 改动 |
|---|---|
| `handleTickData()` → `processPriceChange()` | 写入 Redis 后调用 `tickState.onValidTick(code, tickTs, hasOpenOrder(code))` |
| `onClose()` | 立即调用 `tickState.markStaleAll('ws_down')`（100 条批量 upsert） |
| `onOpen()` | 不立即恢复 live，等首条 tick |
| 新增 `@Interval(1000) watchdog()` | `tickState.sweep(Date.now())` |
| 新增 CAS 前置 | `processPriceChange` 写 Redis 前先走 Lua CAS（见 S1-4），失败直接 return |

#### S0-3 结算改造（核心业务改动）

新增 `backend/src/user/services/settlement-price.service.ts`：

```ts
@Injectable()
export class SettlementPriceService {
  constructor(private readonly tickState: TickStateService) {}

  /** 结算取价：唯一合法入口，替代 trade-order.service#getCurrentPrice */
  async resolve(symbol: string, expiryMs: number): Promise<SettlementQuote> {
    const st = await this.tickState.getForSettlement(symbol, expiryMs);
    if (!st.ok) {
      throw new StalePriceError(symbol, st.reason);   // 自定义异常，携带 reason
    }
    return { priceRaw: st.priceRaw, price: Number(st.priceRaw), ts: st.ts };
  }
}
```

修改 [trade-order.service.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/user/services/trade-order.service.ts)：

| 位置 | 改动 |
|---|---|
| L433 `closePrice` | 改为 `const q = await this.settlementPrice.resolve(order.stockCode, expiryMs)`；`closePriceOverride` 仍优先 |
| L434 `无法获取平仓价格` | 改为捕获 `StalePriceError` → 订单置 `settle_status='stale_pending'`，**不抛 500** |
| L881 `autoCloseExpiredOrders` | 循环前先批量查 `tick_state`，stale 的订单跳过并打标，不进入 `closeOrderInternal` |
| `createOrder()` | 增加 `assertSymbolLive(stockCode)`，stale 直接 `BadRequestException('该品种行情中断，暂不可下单')` |
| 结算成功 | 写 `settle_status='settled'`、`settle_price_raw`、`settle_epoch` |

实体新增字段（`trade-order.entity.ts`）：

```ts
@Column({ name: 'settle_status', type: 'varchar', length: 16, default: 'pending' })
settleStatus: 'pending' | 'settled' | 'stale_pending' | 'manual';

@Column({ name: 'settle_reason', type: 'varchar', length: 32, nullable: true })
settleReason: string | null;

@Column({ name: 'settle_price_raw', type: 'varchar', length: 32, nullable: true })
settlePriceRaw: string | null;

@Column({ name: 'settle_epoch', type: 'int', nullable: true })
settleEpoch: number | null;
```

重试与人工：

- `stale_pending` 订单进入 `settle_retry_queue`（Redis ZSET，score = 下次重试时间），延迟 5s / 15s / 45s
- 三次失败 → `settle_status='manual'`，并在 `staffAlert.emit({ eventType: 'orders.stale', level: 'P0' })`（复用现有告警通道）
- Admin 订单管理页增加「结算状态」筛选与「人工结算」入口（复用现有 `manualSettle`）

**S0 验收（DoD）**

```bash
# 1) 断网后 stale 打标 ≤1s
mysql -e "SELECT symbol,state,stale_reason,FROM_UNIXTIME(stale_since/1000) FROM tick_state LIMIT 5;"

# 2) 断网 60s 内，到期订单进入 stale_pending 且不产生盈亏
mysql -e "SELECT id,stock_code,status,settle_status FROM trade_orders WHERE settle_status='stale_pending';"

# 3) 恢复后 30s 内全部转 live，且 stale_pending 订单重试成功
mysql -e "SELECT COUNT(*) FROM tick_state WHERE state<>'live';"
```

- [ ] 断网 60s：`tick_state` 全量 stale ≤1s
- [ ] 期间到期订单 0 笔错误结算
- [ ] 恢复后 30s 内 P0 品种 `live`
- [ ] 新下单在 stale 期间被拒（APP 提示文案已就绪）

---

### S1 采集拆分与主备

#### S1-1 新增契约与总线

`backend/src/market/contracts/tick-envelope.ts`：

```ts
export interface TickEnvelope {
  symbol: string;
  seq: number;
  ts: number;          // 上游事件时间 ms
  recv: number;        // 本机接收 ms
  src: 'ws' | 'rest';
  gap: 0 | 1;
  gapFrom: number;
  epoch: number;
  priceRaw: string;
  bid?: string;
  ask?: string;
  v: 1;
}
```

`backend/src/market/contracts/market-bus.interface.ts`：

```ts
export const MARKET_BUS = Symbol('MARKET_BUS');

export interface MarketBus {
  publish(t: TickEnvelope): Promise<void>;
  read(symbols: string[], cursor: Record<string, string>, count: number): AsyncIterable<TickEnvelope>;
  trim(symbol: string, maxLen: number): Promise<void>;
  lag(symbol: string): Promise<number>;
}
```

`backend/src/market/bus/redis-stream.bus.ts`（要点）：

```ts
@Injectable()
export class RedisStreamBus implements MarketBus {
  async publish(t: TickEnvelope): Promise<void> {
    const key = `md:tick:${t.symbol}`;
    await this.redis.xadd(
      key, 'MAXLEN', '~', String(this.maxLen), '*',
      ...Object.entries(flatten(t)).flatMap(([k, v]) => [k, String(v)]),
    );
  }

  async *read(symbols, cursor, count = 200) {
    const keys = symbols.flatMap((s) => [`md:tick:${s}`, cursor[s] ?? '$']);
    const res = await this.redis.xread('BLOCK', 1000, 'COUNT', count, 'STREAMS', ...keys);
    for (const [stream, entries] of res ?? []) {
      const symbol = stream.split(':')[2];
      for (const [id, fields] of entries) yield { ...unflatten(fields), _id: id } as any;
    }
  }
}
```

#### S1-2 采集器剥离

新增 `backend/src/market/collector/collector.service.ts`：
从 `quote.service.ts` **迁移**以下成员（不是复制，是移动后删除原实现）：

| 迁移项 | 原位置 | 说明 |
|---|---|---|
| `ws` / `reconnectTimer` / `heartbeatTimer` | L59-L65 | 连接生命周期 |
| `connect()` / `onOpen()` / `onMessage()` / `onClose()` | L434-L660 | 保留错误分类逻辑 |
| `subscribe()` / `unsubscribe()` / `resubscribe()` | L773-L836 | 改造为批次 + 回执核对 |
| `send()` / `startHeartbeat()` | L741-L772 | 保持不变 |
| `processPriceChange()` | L869-L947 | 改为：CAS → 发布 Stream → 更新 tick_state → 可选落库 |

`quote.service.ts` 保留：`getLatestQuote()`、`getCachedQuote()`、K 线读取、`getConnectionStatus()`（改为读 `md:state` 聚合）。

#### S1-3 选主

`leader-election.service.ts`（要点）：

```ts
@Injectable()
export class LeaderElectionService implements OnApplicationBootstrap, OnApplicationShutdown {
  private epoch = 0;
  private isLeader = false;

  async onApplicationBootstrap() {
    await this.tick();                                  // 立即抢一次
    this.timer = setInterval(() => void this.tick(), 2000);
    this.beat = setInterval(() => void this.beatOnce(), 1000);
  }

  private async tick() {
    if (!this.isLeader) {
      const ok = await this.redis.set(LEASE_KEY, payload(this.id, this.epoch + 1), 'PX', 6000, 'NX');
      if (ok) { this.epoch += 1; this.isLeader = true; this.events.emit('promoted', this.epoch); }
      return;
    }
    const renewed = await this.redis.eval(RENEW_LUA, 1, LEASE_KEY, this.id, '6000');
    if (renewed !== 1) { this.isLeader = false; this.events.emit('demoted'); }
  }
}
```

`RENEW_LUA`：

```lua
-- 仅当 value 仍是自己时续期，避免覆盖新主的锁
local v = redis.call('GET', KEYS[1])
if not v then return 0 end
if string.find(v, ARGV[1], 1, true) == nil then return 0 end
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return 1
```

`collector.service.ts` 订阅 `promoted` / `demoted` 事件：promoted → `connect()`；demoted → `disconnect()` + `markStaleAll('lease_lost')`。

#### S1-4 CAS 与补拉

- CAS 脚本落在 `market/state/tick-state.service.ts`（上下文见架构文档 3.7），用 `defineCommand` 注册，走 EVALSHA
- `gap-detector.service.ts`：输入上一条与新一条，输出 `{gap, gapFrom}`，命中即 `markStale('gap')` + `repair.enqueue(...)`
- `repair-scheduler.service.ts`：最大堆 + 令牌桶（55/分钟）+ 串行 1100ms，**发起前先比对 `md:state.ts > gapFrom` 则跳过**

#### S1-5 独立入口

`backend/src/collector.ts`：

```ts
import { NestFactory } from '@nestjs/core';
import { CollectorModule } from './market/collector/collector.module';

async function bootstrap() {
  const app = await NestFactory.create(CollectorModule, { bufferLogs: true });
  app.enableShutdownHooks();             // SIGTERM 时释放租约
  await app.listen(9001);                // 仅内网，供 /collector/status
}
void bootstrap();
```

`backend/package.json` 增加：

```json
"start:collector": "node dist/collector.js"
```

**部署**：两个进程、不同 `COLLECTOR_ID`，同一台机器即可（成本优先）；用 launchd/systemd 起两份。

**S1 验收（DoD）**

```bash
# 主备切换
kill -9 $(pgrep -f "dist/collector.js" | head -1)
curl -s localhost:9001/collector/status | jq '.role,.epoch,.symbols'
# 期望 11s 内 role=leader、epoch 递增、ack=100
```

- [ ] `kill -9` Leader：≤11s 接管，epoch 递增
- [ ] 切换期间 `tick_state` 全量 stale，无重复结算
- [ ] 订阅回执 100/100
- [ ] REST 配额实测 ≤54 次/分钟（看 `/collector/status` 的 `restBudget`）

---

### S2 总线化（网关消费）

#### S2-1 采集侧发布

`processPriceChange` 改为流水线：

```text
parse → CAS(md:state) → 判定 gap → XADD md:tick:{symbol} → UPSERT tick_state → 条件落库
```

- 全量 `stock_ticks` 落库降级：仅当 `gap=1`、或该 symbol 有 `stale_pending` 订单、或距上次落库 >30s 时写一条
- K 线来源按周期分流，**不存在「tick 再合并成分钟/小时/日线」的路径**：
  - `interval_sec=1`：本地由 tick 聚合（仅实时视图），每批落 `stock_klines`
  - `interval_sec=300/900/3600/86400`：由 AllTick REST 历史 K 线接口按 `kline_type=2/3/5/8` 回源，写入 `stock_klines` 作为缓存（对应 APP 近1周/近1月/近3月/近1年视图）
  - 回源结果落库后由 APP 直接读取，采集侧不做多周期聚合

**K 线周期 ↔ AllTick `kline_type` ↔ APP 视图**

| APP 视图 | `interval_sec` | `stock_klines.interval` | AllTick `kline_type` | 数据来源 |
|---|---|---|---|---|
| 实时（秒级） | 1 | 1s | — | 本地 tick 聚合 |
| 近1周 | 300 | 5m | **2** | REST 历史 K 线回源 |
| 近1月 | 900 | 15m | **3** | REST 历史 K 线回源 |
| 近3月 | 3600 | 1h | **5** | REST 历史 K 线回源 |
| 近1年 | 86400 | 1d | **8** | REST 历史 K 线回源 |

映射代码位置：[quote.service.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/quote/quote.service.ts) 的 `providerKlineTypeByIntervalSec`；真实模式 `klineIntervals=[1]`，即不在本地生成 5m/15m/1h/1d。


**历史表保留与分区（代码已落地，一次性重建需在维护窗口执行）**

| 表 | 数据性质 | 保留 | 清理方式 |
|---|---|---|---|
| `stock_ticks` | 逐笔 tick（22004），高频明细 | **生产 3 天**（`QUOTE_RAW_TICK_RETENTION_DAYS=3`）；**dev 6 小时**（`QUOTE_RAW_TICK_RETENTION_HOURS=6`） | 按天 `RANGE(unix_timestamp(tick_time))` 分区 + `DROP PARTITION`（O(1)）；未按天分区时回退批量 `DELETE` |
| `stock_klines` | K 线聚合，多周期共表 | 1s→24h、60s→48h、300s→8d、900s→32d、3600s→92d、86400s→368d | 索引 `(interval_sec, bucket_time)` 上分批 `DELETE`；S2 拆出 `stock_klines_1s` 后改按天 `DROP PARTITION` |

实测基线（100 品种 × 1 tick/s）：`stock_ticks` 864 万行/天、≈1.8 GB/天（数据 101 B + 索引 113 B/行），3 天 ≈2,592 万行 / 5.4 GB。

分区约定：
- 分区列必须是主键/唯一键的一部分 → `PRIMARY KEY (id, tick_time)`、`UNIQUE KEY (code, seq, tick_time)`。
- MySQL 的 `RANGE COLUMNS` **不接受 TIMESTAMP**，必须用 `RANGE (unix_timestamp(tick_time))`，边界为东八区日界的 epoch 秒。
- 一次性重建用 `backend/scripts/partition-stock-ticks.mjs`（幂等）；重建属于重 DDL（实测本机 2.2M 行耗时 >12 分钟），**必须在维护窗口且停写时执行**，不放进启动迁移。
- 未完成转换期间，`QuotePartitionService` 会识别出「非按天分区」并自动回退为批量 `DELETE`，保留窗口依然生效，不会误删整月数据。
- 运行期由 `QuotePartitionService` 每小时维护：预建今天~+2 天分区、删除早于保留窗口的分区；多实例重复执行安全。
- `stock_klines` 不做整表按天分区（1s 与 1d 保留期相差两个数量级，删一天会误删长期周期），S2 拆表后再分区。

#### S2-2 读侧改造

`quote.service.ts` 改为纯读：

- `getLatestQuote(code)`：读 Redis 快照 + 合并 `md:state` 的 `stale/staleReason`
- `quote.controller.ts` 的 `/realtime`、`/realtime/:code` 响应增加字段：
  ```json
  { "stale": false, "stale_reason": null, "quote_ts": 1763618400123 }
  ```
  （**只增不改**，前端可忽略，保证向后兼容）
- 新增 `GET /api/quote/snapshot?symbols=A,B`：一次返回多个品种的快照 + stale 状态（供 APP 补洞与首屏使用）

#### S2-3 SSE 兼容

`/api/quote/stream/:code` 保留，但内部改为订阅 `MarketBus`（`XREAD` 单 symbol），**不再自己生成价格**。这样 S3 灰度期间新旧路径数据源一致。

**S2 验收**

- [ ] `redis-cli XLEN md:tick:EURUSD_otc` 持续增长
- [ ] `/api/quote/realtime` 响应含 `stale` 字段
- [ ] SSE 与 WS 同 symbol 价格一致（抽样 20 条，`ts` 完全相等）
- [ ] `stock_ticks` 写入量下降 >80%

---

### S3 网关与 APP 接入

#### S3-1 Go 网关文件职责

| 文件 | 职责 | 关键实现 |
|---|---|---|
| `cmd/gateway/main.go` | 启动、信号、健康检查 | `SIGTERM` 优雅摘流 30s |
| `internal/config/config.go` | 读 `gateway.yaml` + env 覆盖 | 见架构文档 10.2 |
| `internal/auth/auth.go` | token → userId（Redis + LRU 60s） | 失败返回 `E_AUTH` |
| `internal/session/session.go` | 连接状态、`[2]uint64` 位图、写队列 | 队列 256，超 512 踢出 |
| `internal/hub/hub.go` | 连接表、`symbol → subs` 64 shard | 注册/注销/广播 |
| `internal/agg/aggregator.go` | 双缓冲 + 512 槽时间轮 | 活跃 500ms / 被动 1000ms |
| `internal/bus/redis_stream.go` | `XREAD BLOCK 1000 COUNT 200` 循环 | 解码 → 扇出 |
| `internal/protocol/frame.go` | JSON 帧 + 二进制帧（S5） | 帧头 8B |
| `internal/backfill/backfill.go` | `XRANGE` 补发与边界判定 | 5s / 200 条 / trimmed |
| `internal/metrics/metrics.go` | Prometheus 指标 | 连接数/推送/延迟 |

**扇出核心**（示意）：

```go
func (h *Hub) Fanout(t TickEnvelope) {
    sh := h.shards[hash(t.Symbol)&63]
    sh.mu.RLock()
    subs := sh.bySymbol[t.Symbol]
    sh.mu.RUnlock()
    for s := range subs {
        s.Enqueue(t)      // 非阻塞；满则按背压策略合并或丢弃
    }
}
```

#### S3-2 APP 接入

新增 `frontend/src/services/marketSocket.ts`：

```ts
type Frame =
  | { type: 'ready'; connId: string; serverTs: number; heartbeatMs: number }
  | { type: 'snapshot'; symbol: string; price: string; ts: number; stale: boolean }
  | { type: 'ticks'; symbol: string; seq: number; ts: number; price: string; stale: boolean }
  | { type: 'gap'; symbol: string; fromTs: number; toTs: number; reason: string }
  | { type: 'state'; symbol: string; stale: boolean; reason: string };

class MarketSocket {
  private last = new Map<string, { seq: number; ts: number }>();
  private backoff = 1000;

  connect(token: string) { /* wss + 指数退避(1s→30s, 抖动 20%) */ }
  subscribe(symbols: string[]) { /* 本地缓存 last，断线后用于 resume */ }

  private onFrame(f: Frame) {
    if (f.type === 'ticks' || f.type === 'snapshot') this.last.set(f.symbol, { seq: f.seq ?? 0, ts: f.ts });
    if (f.type === 'gap') void this.fetchSnapshot([f.symbol]);
    // 分发给订阅者（useSyncExternalStore）
  }

  private async fetchSnapshot(symbols: string[]) {
    const r = await apiClient.get('/api/quote/snapshot', { params: { symbols: symbols.join(',') } });
    // 用快照覆盖本地，再继续接收实时帧
  }
}
```

改造点：

| 文件 | 改动 |
|---|---|
| `frontend/src/pages/market/index.tsx` | `/api/products/quotes` 轮询 → `marketSocket.subscribe([...])`，保留 60s 兜底轮询 |
| `frontend/src/pages/positions/index.tsx` | 持仓列表实时价改订阅（只订阅持仓 + 当前可见） |
| `frontend/src/pages/trading/TradingDetail.tsx` | 实时价改订阅；K 线仍走 `/api/quote/kline` |
| `frontend/src/pages/trading/components/TradingChart.tsx` | SSE 保留（图表逐笔），或改订阅后自绘 |
| `frontend/src/services/tradingConfig.ts` | 增加 `WS_URL` 配置与开关 |

**灰度策略**

1. 网关上线，APP 通过远程开关 `market_transport=ws|poll` 控制（默认 `poll`）
2. 内部账号 → 5% → 20% → 50% → 100%，每档观察 24h
3. 任一项不达标自动回 `poll`：`stale` 帧比例 >5%、推送 P99 >1s、断线率 >3%/分钟

**S3 验收**

- [ ] 25k 连接压测：CPU <70%，P99 <300ms
- [ ] 弱网断开 10s 重连：`gap` 帧 ≤5%，无丢帧
- [ ] 灰度 5% 用户：行情投诉 0、`stale` 比例 <0.1%
- [ ] 回滚开关 60s 内生效

---

### S4 可观测

| 产出 | 文件 |
|---|---|
| 采集指标 | `backend/src/market/metrics/market.metrics.ts`（`upstream_ws_state`、`md_ingest_total`、`md_cas_reject_total`、`rest_budget_used`） |
| 网关指标 | `gateway/internal/metrics/metrics.go`（`gateway_connections`、`gateway_push_seconds`、`gateway_drop_total`） |
| 告警规则 | `ops/prometheus/rules/market-data.yml` |
| 看板 | `ops/grafana/market-data.json` |
| 值班手册 | `docs/runbook/market-data.md` |

同步在 Admin 增加「行情健康」只读页：`admin/src/pages/market/` 下新增 `MarketHealth.tsx`，展示 100 个品种的 `state / stale_reason / 最后 tick 时间 / 补拉排队`。

**S4 验收**：8 项指标全部可查询；人为断网能触发 3 条以上告警；手册中的命令逐条可执行。

---

### S5 成本优化（S3 稳定后）

| 项 | 改动 | 预期收益 |
|---|---|---|
| 二进制帧 | `gateway/internal/protocol/frame.go` 增加 `encodeBinary`；APP `marketSocket.ts` 增加 `ArrayBuffer` 解析；协商 `?fmt=bin` | 流量 -71% |
| 自适应窗口 | 网关按“有持仓/当前可见”动态切换 500ms/1000ms | 流量 -35% |
| 变化才推送 | 聚合器维护脏集合，价格未变只发心跳 | 流量 -15% |
| 独服网关 | `ops/deploy/gateway-baremetal.md`（二进制 + systemd + Nginx Stream） | egress -90% |
| 关闭 deflate | `gateway.yaml: tls.deflate=false` | CPU -10% |

---

## 4. 代码改造清单（按文件）

### 4.1 后端 · 新增

| # | 文件 | 说明 | 依赖 |
|---|---|---|---|
| 1 | `backend/src/market/market.module.ts` | 行情域总模块（读侧） | — |
| 2 | `backend/src/market/contracts/tick-envelope.ts` | Tick 契约 | — |
| 3 | `backend/src/market/contracts/market-bus.interface.ts` | 总线抽象 + DI token | — |
| 4 | `backend/src/market/contracts/market.constants.ts` | key 前缀、错误码、默认阈值 | — |
| 5 | `backend/src/market/bus/redis-stream.bus.ts` | Redis Streams 实现 | 1,3 |
| 6 | `backend/src/market/bus/bus.provider.ts` | `MARKET_BUS_IMPL` 选择实现 | 5 |
| 7 | `backend/src/market/state/tick-state.entity.ts` | 权威状态实体 | — |
| 8 | `backend/src/market/state/tick-state-log.entity.ts` | 状态迁移审计 | — |
| 9 | `backend/src/market/state/tick-state.service.ts` | 状态机 + CAS + 结算读取 | 7,8 |
| 10 | `backend/src/market/watch/stale-watchdog.service.ts` | 1s 扫描（API 进程） | 9 |
| 11 | `backend/src/market/collector/collector.module.ts` | 采集模块（仅 collector 入口） | — |
| 12 | `backend/src/market/collector/collector.service.ts` | WS 连接/订阅/心跳（迁移） | 2,5,9 |
| 13 | `backend/src/market/collector/leader-election.service.ts` | 租约选主 + fencing | — |
| 14 | `backend/src/market/collector/symbol-registry.service.ts` | 100 品种注册与优先级 | — |
| 15 | `backend/src/market/collector/subscription-planner.service.ts` | 批次订阅 + 回执核对 | 14 |
| 16 | `backend/src/market/collector/gap-detector.service.ts` | 缺口检测 | 9 |
| 17 | `backend/src/market/collector/repair-scheduler.service.ts` | 优先级补拉 + 令牌桶 | 5,9,16 |
| 18 | `backend/src/market/collector/collector-status.controller.ts` | `/collector/status` | — |
| 19 | `backend/src/market/metrics/market.metrics.ts` | 采集侧指标 | — |
| 20 | `backend/src/collector.ts` | 采集进程入口 | 11 |
| 21 | `backend/src/user/services/settlement-price.service.ts` | 结算取价唯一入口 | 9 |
| 22 | `backend/src/user/errors/stale-price.error.ts` | `StalePriceError` | — |

### 4.2 后端 · 修改

| # | 文件 | 改动 | 风险 |
|---|---|---|---|
| 23 | `backend/src/quote/quote.service.ts` | 移除 WS/重连/心跳/订阅（迁至 12）；改读快照 + `md:state` | **高** |
| 24 | `backend/src/quote/quote.module.ts` | 移除 WS 相关 provider，注入 `TickStateService` | 中 |
| 25 | `backend/src/quote/quote.controller.ts` | `/realtime*` 增加 `stale/stale_reason/quote_ts`；新增 `/snapshot` | 低 |
| 26 | `backend/src/user/services/trade-order.service.ts` | L433 取价改 `SettlementPriceService`；L881 前置 stale 过滤；`createOrder` 增加 `assertSymbolLive` | **高** |
| 27 | `backend/src/user/entities/trade-order.entity.ts` | 增加 `settle_status/settle_reason/settle_price_raw/settle_epoch` | 低 |
| 28 | `backend/src/admin/admin-order.controller.ts` | 透出结算状态，支持按 `settle_status` 筛选 | 低 |
| 29 | `backend/src/redis/redis.service.ts` | 增加 `evalSha`、`xadd`、`xread`、`xrange` 封装 | 低 |
| 30 | `backend/src/app.module.ts` | 注册 `MarketModule`（读侧）；**不引入 `CollectorModule`** | 低 |
| 31 | `backend/src/migration/migration.service.ts` | 新增迁移步骤 `market_tick_state` | 中 |
| 32 | `backend/src/user/services/trade-order.service.ts` | `closeOrderInternal` 成功后写 `settle_*` 字段 | 低 |
| 33 | `backend/package.json` | 新增 `start:collector` | 低 |
| 34 | `backend/src/quote/market-push-engine.service.ts` | 数据源改读 `md:state`（去掉对 WS 的隐含依赖） | 低 |

### 4.3 网关（新增独立服务）

| # | 文件 | 说明 |
|---|---|---|
| 35 | `gateway/cmd/gateway/main.go` | 入口、优雅退出 |
| 36 | `gateway/internal/config/config.go` | 配置加载 |
| 37 | `gateway/internal/auth/auth.go` | token 校验 + LRU |
| 38 | `gateway/internal/session/session.go` | 连接会话与位图 |
| 39 | `gateway/internal/hub/hub.go` | 连接表与订阅索引 |
| 40 | `gateway/internal/agg/aggregator.go` | 时间轮聚合 |
| 41 | `gateway/internal/bus/redis_stream.go` | Stream 消费 |
| 42 | `gateway/internal/protocol/frame.go` | JSON/二进制帧 |
| 43 | `gateway/internal/backfill/backfill.go` | resume/gap |
| 44 | `gateway/internal/metrics/metrics.go` | Prometheus |
| 45 | `gateway/configs/gateway.yaml` | 配置样例 |
| 46 | `gateway/Dockerfile` | 部署镜像 |

### 4.4 前端 APP

| # | 文件 | 改动 | 风险 |
|---|---|---|---|
| 47 | `frontend/src/services/marketSocket.ts` | 新增 WS 客户端（resume/gap/退避） | 中 |
| 48 | `frontend/src/pages/market/index.tsx` | 轮询 → 订阅（保留兜底轮询） | 中 |
| 49 | `frontend/src/pages/positions/index.tsx` | 持仓实时价改订阅 | 中 |
| 50 | `frontend/src/pages/trading/TradingDetail.tsx` | 实时价改订阅 | 中 |
| 51 | `frontend/src/pages/trading/components/TradingChart.tsx` | SSE 保留或改订阅 | 低 |
| 52 | `frontend/src/services/tradingConfig.ts` | 增加 `WS_URL` 与 `market_transport` 开关 | 低 |
| 53 | `frontend/src/utils/track.ts` | 增加 `market_gap` / `market_stale` 埋点 | 低 |

### 4.5 Admin

| # | 文件 | 改动 |
|---|---|---|
| 54 | `admin/src/pages/market/MarketHealth.tsx` | 新增：100 品种行情健康页（state/stale_reason/最后 tick/补拉队列） |
| 55 | `admin/src/pages/TradeMonitor.tsx` | 顶部增加 stale 品种数与补拉积压提示 |
| 56 | `admin/src/pages/OrderManagement.tsx` | 增加「结算状态」列与筛选（`stale_pending` 标红） |
| 57 | `admin/src/utils/api.ts` | 无改动；复用 `extractData` |

### 4.6 运维

| # | 文件 | 说明 |
|---|---|---|
| 58 | `ops/prometheus/rules/market-data.yml` | 8 项告警 |
| 59 | `ops/grafana/market-data.json` | 看板 |
| 60 | `ops/deploy/gateway-baremetal.md` | 独服部署 runbook |
| 61 | `docs/runbook/market-data.md` | 值班手册 |
| 62 | `backend/collector.env.example` | 采集器配置样例 |

### 4.7 删除 / 废弃

| # | 目标 | 处理 |
|---|---|---|
| 63 | `quote.service.ts` 中 WS 相关私有方法 | 迁移后删除，避免双实现 |
| 64 | `allQuotesRefreshTimer` 全量刷新 | S1 后删除 |
| 65 | `stock_ticks` 全量写入路径 | S2 后改为条件写入 |
| 66 | `GET /api/quote/stream/:code`（SSE） | 保留 2 个版本后下线，先在 Admin 公告 |

---

## 5. 数据库变更清单

新增迁移步骤（`migration.service.ts` 数组末尾追加，id 递增，幂等）：

```ts
{
  id: '20261120_market_tick_state',
  sqls: [
    `CREATE TABLE IF NOT EXISTS tick_state (
      symbol VARCHAR(32) NOT NULL PRIMARY KEY,
      price DECIMAL(20,8) NULL,
      price_raw VARCHAR(32) NULL,
      ts BIGINT NOT NULL DEFAULT 0,
      recv_ts BIGINT NOT NULL DEFAULT 0,
      seq BIGINT NOT NULL DEFAULT 0,
      epoch INT NOT NULL DEFAULT 0,
      state VARCHAR(16) NOT NULL DEFAULT 'stale',
      stale_reason VARCHAR(32) NULL,
      stale_since BIGINT NULL,
      expected_ivl INT NOT NULL DEFAULT 1000,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      KEY idx_state (state)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

    `CREATE TABLE IF NOT EXISTS tick_state_log (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      symbol VARCHAR(32) NOT NULL,
      from_state VARCHAR(16) NOT NULL,
      to_state VARCHAR(16) NOT NULL,
      reason VARCHAR(32) NULL,
      at_ms BIGINT NOT NULL,
      epoch INT NOT NULL,
      KEY idx_symbol_at (symbol, at_ms)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

    `SET @ddl = IF(
       (SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema=DATABASE() AND table_name='trade_orders' AND column_name='settle_status')=0,
       'ALTER TABLE trade_orders ADD COLUMN settle_status VARCHAR(16) NOT NULL DEFAULT ''pending'' COMMENT ''结算状态''',
       'SELECT ''settle_status 已存在，跳过''')`,
    `PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;`,

    `SET @ddl = IF(
       (SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema=DATABASE() AND table_name='trade_orders' AND column_name='settle_reason')=0,
       'ALTER TABLE trade_orders ADD COLUMN settle_reason VARCHAR(32) NULL',
       'SELECT ''settle_reason 已存在，跳过''')`,
    `PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;`,

    `SET @ddl = IF(
       (SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema=DATABASE() AND table_name='trade_orders' AND column_name='settle_price_raw')=0,
       'ALTER TABLE trade_orders ADD COLUMN settle_price_raw VARCHAR(32) NULL',
       'SELECT ''settle_price_raw 已存在，跳过''')`,
    `PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;`,

    `SET @ddl = IF(
       (SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema=DATABASE() AND table_name='trade_orders' AND column_name='settle_epoch')=0,
       'ALTER TABLE trade_orders ADD COLUMN settle_epoch INT NULL',
       'SELECT ''settle_epoch 已存在，跳过''')`,
    `PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;`,

    `ALTER TABLE trade_orders ADD INDEX idx_settle_status (settle_status)`,

    // 100 个品种预热成 stale，避免历史行为空值
    `INSERT IGNORE INTO tick_state (symbol, state, stale_reason, expected_ivl)
     SELECT code, 'stale', 'init', 1000 FROM products WHERE status = 1 LIMIT 100`,
  ],
}
```

> `idx_settle_status` 若已存在会报错，需与其他 DDL 一样走 `information_schema` 判断（示例中为简洁省略，落地时按上方模式补齐）。

**存储评估**

| 表 | 行数 | 增长 | 保留 |
|---|---|---|---|
| `tick_state` | 100 | 不增长 | 永久 |
| `tick_state_log` | 每天约 200–2000 | 线性 | 90 天，按月归档 |
| `trade_orders.settle_*` | 现有行 | — | 永久 |
| `stock_ticks` | 2,592 万（3 天，100 品种 × 1 tick/s） | 864 万行/1.8GB 每天 | 3 天，按天分区 `DROP PARTITION` |
| `stock_klines` | 当前 831 万行 / 1.6GB | 1s 占主体 | 分级保留（见 S2-1），S2 拆 1s 子表 |

---

## 6. 配置变更清单

### 6.1 `backend/.env` 新增

```bash
# 角色：api | collector（collector 进程单独设置）
MARKET_ROLE=api

# 总线
MARKET_BUS_IMPL=redis
MARKET_STREAM_MAXLEN=3000

# 采集（仅 collector 进程读取）
COLLECTOR_ID=collector-a
ALLTICK_WS_URL=wss://quote.alltick.co/quote-stock-b-ws-api
ALLTICK_TOKEN=xxx
ALLTICK_WS_MAX_SYMBOLS=100
LEASE_TTL_MS=6000
LEASE_RENEW_MS=2000
HEARTBEAT_MS=10000
RECONNECT_DELAY_MS=3000
REST_BUDGET_PER_MIN=55
REST_MIN_INTERVAL_MS=1100

# 状态
STALE_NO_TICK_FACTOR=5
GAP_FACTOR=2.0
SETTLEMENT_MAX_AGE_MS=3000

# 开关（灰度/回滚）
SETTLEMENT_PRICE_SOURCE=tick_state     # cache | tick_state
MARKET_WS_ENABLED=true
```

### 6.2 `gateway/configs/gateway.yaml`

见架构文档 10.2（完整样例），新增两项：

```yaml
protocol:
  binary: false            # S5 打开
  prefer_bin_query: true   # ?fmt=bin 协商
aggregation:
  dirty_only: false        # S5 打开
```

### 6.3 前端 env

```bash
VITE_MARKET_WS_URL=wss://quote.example.com
VITE_MARKET_TRANSPORT=poll   # poll | ws（远程开关优先）
```

---

## 7. 接口契约变更

| 类型 | 接口 | 变更 | 兼容性 |
|---|---|---|---|
| 新增 | `GET /api/quote/snapshot?symbols=A,B` | 批量快照 + stale | 新增 |
| 修改 | `GET /api/quote/realtime` | 增加 `stale`、`stale_reason`、`quote_ts` | 只增字段，兼容 |
| 修改 | `GET /api/quote/realtime/:code` | 同上 | 兼容 |
| 修改 | `POST /api/orders` | stale 品种返回 400 `E_MARKET_STALE` | 新增错误码 |
| 新增 | `GET /collector/status`（内网 9001） | 运维状态 | 新增 |
| 新增 | `WS /ws/quote` | 订阅/推送/resume/gap | 新增 |
| 废弃 | `GET /api/quote/stream/:code` | 保留 2 个版本 | 有过渡 |
| 修改 | `GET /admin/orders` | 返回 `settle_status` | 兼容 |

**错误码**

| code | HTTP | 含义 |
|---|---|---|
| `E_MARKET_STALE` | 400 | 该品种行情中断，禁止下单 |
| `E_MARKET_HALTED` | 400 | 该品种已停止交易 |

---

## 8. 测试清单

### 8.1 单元测试（新增）

| 文件 | 用例 |
|---|---|
| `market/state/tick-state.service.spec.ts` | CAS 接受/重复/乱序/旧任期；P0 需连续 2 条才 live；sweep 阈值 |
| `market/collector/gap-detector.service.spec.ts` | seq 跳变、ts 超 2 倍、正常连续 |
| `market/collector/repair-scheduler.service.spec.ts` | 优先级排序、令牌桶耗尽、WS 已补则跳过 |
| `market/collector/leader-election.service.spec.ts` | 抢锁、续约失败降级、epoch 递增 |
| `user/services/settlement-price.service.spec.ts` | 4 条件全组合、`StalePriceError` |

### 8.2 集成测试

| 场景 | 步骤 | 期望 |
|---|---|---|
| 断网 60s | 停 collector 上行代理 | stale ≤1s；到期订单 `stale_pending`；恢复后重试成功 |
| 主备切换 | `kill -9` Leader | ≤11s 接管；epoch+1；无重复结算 |
| 重复投递 | 同一订单投递 3 次结算 | 只产生 1 条结算记录 |
| 乱序数据 | REST 注入旧 tick | CAS 返回 0，不覆盖新价 |
| 缺口 | 人为丢弃 10 个 seq | 打 `gap=1`，补拉后转 live |
| 配额 | 连续补拉 5 分钟 | 实测 ≤54 次/分 |

### 8.3 压测

| 项 | 目标 | 通过标准 |
|---|---|---|
| 连接建立 | 500/s/节点 × 5 分钟 | 无 5xx，握手 P99 <300ms |
| 稳态推送 | 25k × 2 帧/s × 30 分钟 | CPU <70%，P99 <300ms |
| 重连风暴 | 1 万同时重连 | 恢复率 100%，无雪崩 |
| 慢消费者 | 10% 不读 | 内存增长 <200MB，30s 内踢出 |

### 8.4 回归范围（必测）

- 下单 / 平仓 / 手动结算 / 到期自动结算
- 赠金解锁（依赖结算结果）
- 返佣计算（依赖结算盈亏）
- 交易监控页、订单管理页
- APP 行情页、持仓页、交易详情页

---

## 9. 发布与回滚

### 9.1 发布顺序

```text
① DB 迁移（只加表/加列，不改旧字段）
② 后端 API（读侧改造，SETTLEMENT_PRICE_SOURCE=tick_state）
③ Collector 进程（先只跑 A，观察 1 小时；再起 B 做从）
④ 网关（空跑消费，不下发）
⑤ APP 灰度 5% → 20% → 50% → 100%
⑥ 关闭旧全量轮询定时器
```

### 9.2 回滚开关（每步独立）

| 开关 | 默认 | 回滚值 | 影响 |
|---|---|---|---|
| `SETTLEMENT_PRICE_SOURCE` | `tick_state` | `cache` | 结算回到旧路径（仅在 S0 紧急时使用，会恢复旧风险） |
| `MARKET_BUS_IMPL` | `redis` | `noop` | 停止总线发布（网关无数据） |
| `COLLECTOR_MODE` | `new` | `legacy` | 由 API 进程内旧 QuoteService 接管（仅保留至 S2 结束） |
| `VITE_MARKET_TRANSPORT` | `poll` | `ws` / `poll` | APP 传输方式 |

### 9.3 回滚动作

| 现象 | 动作 |
|---|---|
| 结算大面积 `stale_pending` | 先查采集；确认上游问题则维持拒单，禁止切回 `cache` 结算 |
| 网关 P99 恶化 | 灰度开关回 `poll`，网关摘流 |
| 采集切换频繁 | 检查 Redis 网络；临时固定单实例并关闭 Follower 抢锁 |
| DB 迁移失败 | 迁移幂等，可重跑；新增列均为 NULL 默认，不影响旧代码 |

---

## 10. 里程碑验收（可勾选）

**S0**

- [ ] `tick_state` 100 行初始化完成
- [ ] 断网 60s：全量 stale ≤1s
- [ ] 断网期间到期订单 0 笔错误结算
- [ ] 恢复后 30s 内 P0 品种 live
- [ ] stale 期间新下单被拒

**S1**

- [ ] `kill -9` Leader ≤11s 接管
- [ ] 订阅回执 100/100
- [ ] REST 实测 ≤54 次/分
- [ ] API 进程不再持有 WS（`netstat` 验证无到 `quote.alltick.co` 的连接）

**S2**

- [ ] `XLEN` 持续增长，`lag < 3s`
- [ ] `/api/quote/realtime` 含 stale 字段
- [ ] `stock_ticks` 写入量下降 >80%

**S3**

- [ ] 25k 连接压测通过
- [ ] 弱网重连 `gap` 比例 <5%
- [ ] 灰度 100% 后行情投诉为 0
- [ ] 回滚 60s 内生效

**S4**

- [ ] 8 项指标可查，3 条以上告警可触发
- [ ] 值班手册命令逐条可执行

**S5**

- [ ] 二进制帧上线，单帧 ≤40B
- [ ] 单万在线月成本 ≤$400（对比基线下降 >50%）

---

## 11. 风险与依赖

| # | 风险 | 缓解 |
|---|---|---|
| 1 | AllTick 端点不聚合，100 品种跨资产 | 选品前确认；必要时收敛为单一资产类 |
| 2 | 迁移期间新旧两条采集路径并存导致双写 | `MARKET_ROLE` 严格隔离；`legacy` 开关只保留到 S2 结束 |
| 3 | 结算切 `tick_state` 后大面积 stale | 先并行观察（双写双读对比 24h），再切判定 |
| 4 | APP 弱网友好度下降 | 保留 60s 兜底轮询；`resume/gap` 协议 + 快照拉取 |
| 5 | Go 服务增加团队维护成本 | 网关逻辑收敛在 9 个文件，无业务耦合；提供 Node 降级版（uWebSockets.js）备选 |
| 6 | `tick_state` 行锁竞争 | 100 行热表按 symbol 更新，无跨行事务；必要时切 Redis 主存 + 异步落库 |
| 7 | 订阅静默失败 | `subscribe_ack` 表 + 全量核对告警 |
