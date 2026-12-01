# 行情接入与分发技术方案（AllTick 基础版 → 专业版）

> 状态：待评审　｜　适用版本：第一阶段（100 品种 / 单连接 / 基础版）　｜　演进目标：专业版（10 连接 / 3000 品种）
> 关联代码：`backend/src/quote/*`（现有单体采集）、`backend/src/quote/quote.controller.ts`（现有轮询接口）

---

## 0. 摘要

| 问题 | 结论 |
|---|---|
| 与 AllTick 的对接方式 | 后台**唯一采集进程**独占 1 条 WS 连接（进程主备 + Redis 租约选主）；REST 60 次/分**只做缺口修复**，不参与稳态取价 |
| 如何分发给 APP | APP **不直连 AllTick**；独立 WS 网关集群消费 Redis Streams，内存反向索引 + 聚合后扇出 |
| 结算依据 | 独立权威表 `tick_state` + Stream 中 `ts ≤ 到期时刻` 的最后一条 tick；网关与 APP 均不参与结算 |
| 第一阶段形态 | 无 Kafka、无 Redis Cluster、无连接级热备、无跨机房双活；单 AZ + 冷备，RTO ≤ 5 分钟 |
| 成本结论 | **流量（egress）而非算力是成本主项**；二进制协议 + 自适应聚合 + 网关放裸金属/独服带不限流量，可将 1M 在线月成本从约 $7 万压到约 $4 千 |

---

## 1. 约束清单（第一阶段）

| # | 约束 | 来源 | 影响面 |
|---|---|---|---|
| C1 | WebSocket 仅 **1 个连接**名额 | 基础版 | 无连接级热备，只能进程级主备 |
| C2 | 产品上限 **100** 个 | 基础版 | 无冗余，选品必须一次定死 |
| C3 | API **60 次/分**（Tick/盘口共享） | 基础版 | 100 品种全量一轮 ≥100s，REST 不可用于稳态 |
| C4 | 同连接内调用间隔 **≥1s** | 基础版 | 订阅动作串行阻塞，启动序列必须按结算权重排序 |
| C5 | 重连间隔 **≥3s**（付费版） | 基础版 | 每次重连必然产生 ≥3s 硬空洞 |
| C6 | 心跳 **10s**，30s 无心跳断连 | 基础版 | 应用层必须自行判定“假活” |
| C7 | 重连**不补发**断线期间逐笔 | 基础版 | 正确性依赖补拉 + stale 状态机 |
| C8 | 结算不得依赖 APP 展示路径 | 业务 | 必须独立权威状态 |

### 1.1 最容易被低估的 3 个限制

1. **C3 不是“限流参数”，而是“修复带宽”**——把它当常规取价手段，系统在数学上就不可能实时：100 品种走 REST 一轮就是 100 秒。
2. **C1 + C7 意味着“连接级高可用”买不到**——任何重连都有 3 秒以上硬空洞，靠双连接热备规避属于违规操作（上游会同时踢掉两条），只能靠 stale + 补拉。
3. **C4 让“订阅”本身成为阻塞项**——启动/重连时 tick 与盘口至少 2 次调用、2 秒空窗，所以顺序必须由“结算权重”决定（Tick 先、盘口后）。

> **上线前必须确认**：AllTick 股票/外汇/加密分属不同 WS 端点（现有代码连 `quote-stock-b-ws-api`）。若端点不聚合，「1 个连接」等价于「只能选一个资产大类」，100 个二元期权品种必须落在同一类资产内。这是选品硬约束。

---

## 2. 总体架构

```mermaid
flowchart LR
  subgraph UP["上游 AllTick（基础版）"]
    WSU["WS 1 连接<br/>Tick 22004 / 盘口 22002"]
    RST["REST 60 次/分"]
  end

  subgraph COL["采集域（2 进程 主/备）"]
    A["Collector-A<br/>Leader(持锁+持连接)"]
    B["Collector-B<br/>Follower(仅热状态)"]
  end

  subgraph BUS["总线域"]
    RS["Redis Streams<br/>md:tick:{symbol} × 100<br/>md:events"]
    TS[("MySQL<br/>tick_state / tick_state_log")]
  end

  subgraph SET["结算域"]
    SW["Settlement Worker ×2<br/>(Redis 选主)"]
  end

  subgraph GW["分发域"]
    G1["Gateway-1"]
    G2["Gateway-2"]
    GN["Gateway-N"]
  end

  APP["APP（WebSocket）"]

  WSU --> A
  RST -.补拉.-> A
  A <-->|租约/心跳| RS
  B -. 监视 + 抢占 .-> RS
  A -->|XADD| RS
  A -->|UPSERT| TS
  RS --> G1 & G2 & GN
  RS --> SW
  SW -->|读权威状态| TS
  G1 & G2 & GN --> APP
```

**三条不可跨越的边界**

1. **上游 → 采集**：只有 Leader 一个进程持有连接，Follower 绝不连接。
2. **采集 → 分发**：只通过 `MarketBus` 接口（当前 Redis Streams 实现），网关不直连上游、不读 MySQL。
3. **展示 ⇄ 结算**：网关只做展示；结算只读 `tick_state` + Stream，二者故障互不影响。

---

## 3. 采集域

### 3.1 进程模型与选主

**原则**：Follower **不建立 WS 连接**（否则上游双踢），只保持“热状态”：品种清单、汇率、`md:state:{symbol}` 的最后 ts/seq（每 2s 增量读一次，用于切换后立即判断缺口范围）。

| 项 | 参数 |
|---|---|
| 租约键 | `md:lease:collector`，value `{"id":"collector-a","epoch":7}` |
| 抢锁 | `SET md:lease:collector <json> NX PX 6000` |
| 续约 | `PX 6000`，每 **2000ms** 续；续约返回 nil 立即自降级 |
| 心跳 | `SET md:beat:{id} 1 EX 5`，每 **1000ms** |
| 任期 | 抢锁成功后 `INCR md:epoch`，随每条消息下发 |
| 探针 | Follower 每 **2000ms** 读 Leader beat |

```mermaid
sequenceDiagram
  autonumber
  participant A as Collector-A (Leader)
  participant R as Redis
  participant B as Collector-B (Follower)
  participant U as AllTick WS

  A->>R: SET md:lease:collector NX PX 6000
  R-->>A: OK (epoch=7)
  A->>U: connect + subscribe 22004
  loop 每 2s
    A->>R: PEXPIRE / SET XX PX 6000
    A->>R: SET md:beat:A EX 5
  end
  B->>R: GET md:beat:A
  R-->>B: 1（存活）
  Note over A: 进程崩溃 / 网络断开
  A--xB: 心跳与续约停止
  B->>R: GET md:beat:A → nil（连续 2 次）
  B->>R: SET md:lease:collector NX PX 6000
  R-->>B: OK (epoch=8)
  B->>R: 全部 100 symbol 置 stale(lease_lost)
  B->>R: XADD md:events {type:stale_all}
  B->>U: connect + subscribe 22004（+1s 后订阅 22002）
  B->>R: P0 补拉队列启动
```

**切换触发条件（任一）**

1. 租约过期或被抢占
2. Leader beat 缺失 ≥ **5000ms**（连续 2 次探针）
3. Leader 自身 WS `readyState ≠ OPEN` 持续 **5000ms**（先自降级，防僵尸双写）
4. `/health` 连续 3 次失败（探针 2s）
5. `SIGTERM` 主动 `DEL` 租约（可把真空期压到 1.5s 内）

**真空期预算**

| 阶段 | 期望 | P99 |
|---|---|---|
| 租约/心跳检测 | 3.0s | 6.0s |
| TCP + TLS + Upgrade | 0.4s | 0.9s |
| 订阅 Tick（100 品种 1 次调用） | 0.08s | 0.15s |
| **合计** | **≈3.5s（优雅退出）/ 7–9s（崩溃）** | **11s** |

**真空期三道兜底**

1. 租约一过期，Follower **立即**写 100 条 `state='stale'` + 广播 `md:events` → 网关秒级下发 stale 帧 → APP 置灰下单
2. 结算侧见 stale 一律 `stale_pending`，不出结果
3. 新 Leader 按 P0 优先补拉；P0 品种 **30s** 内未恢复 `live` → 该品种 `halted` 并告警

**防脑裂（fencing）**

- Leader 每 2s 自检 `md:lease:collector` 是否仍为自己，不是则 `ws.close()` 并停止写入
- 所有发布消息携带 `epoch`；消费侧写入 `md:state:{symbol}` 前用 Lua 校验 `epoch`（见 3.7），低 epoch 一律丢弃

### 3.2 采集进程状态机

```mermaid
stateDiagram-v2
  [*] --> FOLLOWER
  FOLLOWER --> CLAIMING: beat 缺失 / 探针失败 / 人工提升
  CLAIMING --> LEADER: 抢锁成功(epoch++)
  CLAIMING --> FOLLOWER: 抢锁失败(他人在位)
  LEADER --> CONNECTING: 启动 / 断线
  CONNECTING --> SUB_TICK: upgrade 完成
  SUB_TICK --> SUB_BOOK: tick 订阅回执完成(+1s)
  SUB_BOOK --> STREAMING: 盘口订阅完成
  STREAMING --> CONNECTING: close / 30s 无报文
  STREAMING --> DEMOTING: 租约丢失 / 续约失败
  DEMOTING --> FOLLOWER: 停写 + 标 stale
```

### 3.3 Tick(22004) 与盘口(22002) 的精确编排

| 时刻 | 动作 | 备注 |
|---|---|---|
| 0 | TCP 建连（token 走 URL，无独立登录调用） | 省一次配额 |
| ~250ms | Upgrade 完成 | 记 `t_open` |
| **+300ms** | 批量订阅 **22004**（100 品种 1 次） | 结算必需，最优先 |
| +300–400ms | 校验回执，逐 symbol 写 `subscribe_ack` | 缺失进补订队列（最多重试 3 次，间隔 5s） |
| **+1300ms** | 批量订阅 **22002** | 满足 ≥1000ms 间隔 |
| **+1400ms** | 启动 REST 修复调度器 | 独立配额，与 WS 并行 |
| 每 10000ms | 心跳 ping，记录 pong 时间 | 固定 10s |
| 任意时刻 | 30s 无任何报文 → 主动 `close()` | 不等上游踢 |

**重连时序**：`close` → 固定等待 **3000ms**（付费版约束）→ 回到 t=0。等待期间该批 symbol 保持 `stale(ws_reconnect)`。

**选品硬校验**：订阅清单来自 `products`（enabled=1），数量必须 **≤100**；超标时按 `未结算订单数 DESC → 当日成交量 DESC → 后台可见 DESC` 截断并告警。上游对超限订阅**静默拒绝**，不会报错，所以必须用 `subscribe_ack` 回执核对，不能信“发送成功”。

### 3.4 缺口检测算法

CAS 只负责“单调前进”，缺口判定在应用层：

```text
输入: 新 tick(ts, seq), 上一状态(lastTs, lastSeq), 该品种 expected_ivl
输出: {accepted, gap, gap_from}

accepted = CAS(symbol, ts, seq, epoch)   // 见 3.7
if !accepted: return {accepted:false}

// 缺口判定（两条任意命中）
gap = false
if lastSeq > 0 && seq > lastSeq + 1:
    gap = true                       // 序列跳变
if lastTs > 0 && ts - lastTs > 2 * expected_ivl:
    gap = true                       // 时间间隔超 2 倍预期

if gap:
    gap_from = lastTs
    写 tick_state: state='stale', reason='gap', stale_since=now
    推入补拉队列(symbol, gap_from, ts, priority=P0/P1)
    发布消息 gap=1, gap_from
```

- `expected_ivl` 按品种配置（默认 1000ms；外汇主货币对 250ms，指数 500ms，加密 500ms）。
- **间歇性缺口不降级为 live**：只有补拉确认区间无空洞后才转 live（P0 要求，见 4.6）。

### 3.5 REST 补拉调度器

**预算**：60 次/分 → 修复 **55**，预留 **5**（健康探测 / 品种同步 / 人工）。节流器为令牌桶：容量 55，每 60s 回满 55，单次消耗 1。

**并发度 = 1（串行）**，间隔 **1100ms ± 80ms 抖动** → 实测 ≤54 次/分。

**优先级**

| 级别 | 定义 | 单轮上限 | 最大允许空洞 |
|---|---|---|---|
| P0 | 有未结算/未平仓订单，或到期 < 60s | 20 | 无条件优先 |
| P1 | APP 有活跃订阅 / admin 监控选中 | 25 | ≤5s |
| P2 | 其余 | 余量 | ≤30s |

排序键：`(time_to_expiry ASC, notional DESC, last_tick_age DESC)`。

```text
while token_available():
    item = heap.pop_max()                    // 跨级别总排序
    if item == null: break
    if state(symbol).ts > item.gap_start:    // 省钱铁律：WS 已补上
        continue
    if item.attempts >= 5: mark_halted(); continue
    resp = REST.getTick(symbol, from=item.gap_start)
    for t in resp.sort_by(ts): CAS_and_publish(t, source='rest')
    if coverage(item.gap_start, now) < 0.99:
        item.attempts++; heap.push(item, backoff=5s*attempts)
    sleep(1100ms + jitter(±80ms))
```

- **省钱铁律**：55 次预算里实际能省 40%–60%，因为 WS 往往在 1–2 个 tick 内自己恢复了。
- 单品种连续 5 分钟修复失败 → `halted` + 值班告警（P0 级别）。

### 3.6 关键参数汇总

| 参数 | 值 | 位置 |
|---|---|---|
| `LEASE_TTL_MS` | 6000 | `collector.env` |
| `LEASE_RENEW_MS` | 2000 | 同上 |
| `HEARTBEAT_MS` | 10000 | 同上 |
| `DEAD_AFTER_MS` | 30000 | 同上 |
| `RECONNECT_DELAY_MS` | 3000 | 同上（付费版 3000，基础版按实测上调） |
| `REST_BUDGET_PER_MIN` | 55 | 同上 |
| `REST_MIN_INTERVAL_MS` | 1100 | 同上 |
| `GAP_FACTOR` | 2.0 | 同上 |
| `STALE_NO_TICK_FACTOR` | 5.0 | 同上（5 × expected_ivl） |

### 3.7 时序乱序防护：Redis Lua CAS（完整脚本）

```lua
-- KEYS[1] = md:state:{symbol}
-- ARGV[1] = ts (上游事件时间, ms)
-- ARGV[2] = seq
-- ARGV[3] = epoch (任期)
-- ARGV[4] = recv_ms (本机接收时间)
-- ARGV[5] = price_raw (原始字符串, 结算权威值)
-- ARGV[6] = source ('ws' | 'rest')
-- 返回: 1=接受  0=重复/乱序  -2=过期任期(丢弃并告警)

local lastTs    = tonumber(redis.call('HGET', KEYS[1], 'ts')    or '0')
local lastSeq   = tonumber(redis.call('HGET', KEYS[1], 'seq')   or '0')
local lastEpoch = tonumber(redis.call('HGET', KEYS[1], 'epoch') or '0')
local ts, seq, epoch = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])

-- 1) 任期回退：旧 Leader 残留数据，直接丢弃
if epoch < lastEpoch then return -2 end

-- 2) 同任期：严格时间序，ts 相同用 seq 兜底
if epoch == lastEpoch then
  if ts < lastTs then return 0 end
  if ts == lastTs and seq <= lastSeq then return 0 end
end

-- 3) 接受，落状态（价格保留原始字符串，禁止 float 回写）
redis.call('HSET', KEYS[1],
  'ts', ts,
  'seq', seq,
  'epoch', epoch,
  'recv', ARGV[4],
  'price_raw', ARGV[5],
  'source', ARGV[6])
redis.call('EXPIRE', KEYS[1], 86400)
return 1
```

调用（Node 侧，`ioredis` 需 `defineCommand` 以走 EVALSHA）：

```ts
// 只在返回 1 时才发布到 Stream；返回 0 静默丢弃，-2 记录 metric 并告警
const r = await redis.evalSha(casSha, 1, `md:state:${symbol}`,
  String(tick.ts), String(tick.seq), String(epoch),
  String(Date.now()), tick.priceRaw, tick.source);
if (r === 1) await bus.publish(envelope);
else if (r === -2) metrics.inc('md.cas.stale_epoch', { symbol });
```

**为什么价格必须存字符串**：二元期权到期价差 1 个 tick 直接决定赔付方向；`DECIMAL(20,8)` → JS `number` 往返会丢精度（1.08432 在 float64 下不精确），因此 `price_raw` 是结算权威值，`price` 数值列仅供计算与展示。

### 3.8 时钟纪律

- 采集机与结算机必须 **NTP 同步**，偏差 > **50ms** 告警；网关偏差 > 500ms 只影响展示，不告警。
- 所有比较统一用 `ts`（上游事件时间），`recv_ts` 只用于 stale 判定与延迟统计。
- 到期判定用**本地单调时钟** + 校准过的 wall clock，避免 NTP 回拨导致重复结算；订单到期时间落库时同时记录 `expire_at_ms`。

---

## 4. 消息总线

### 4.1 为什么第一阶段不用 Kafka

| 维度 | 本阶段实际 | Kafka 3 节点（RF=3） | Redis Streams（已有实例） |
|---|---|---|---|
| 峰值吞吐 | **1000 msg/s** | 设计 10 万+/s | 实测 10 万+/s |
| 消息体 | ~200 B | 同 | 同 |
| 写入带宽 | **200 KB/s** | — | — |
| 10 分钟留存 | **~120 MB** | 磁盘 3 × 200 GB | 内存 ~200 MB |
| 资源 | — | 3 × 8C16G + 600GB SSD ≈ **$1,100/月** | 复用现有 4C8G，增量 **$0** |
| 运维面 | — | 集群/分区/再均衡/磁盘巡检 | 0 新增故障域 |
| 端到端延迟 | 目标 ≤700ms | 5–30ms（批量+刷盘） | `XREAD BLOCK` ≈ 1–2ms |

一个 **0.001 倍**量级的负载配三节点有状态集群，是 1000 倍过度设计，且把“行情故障”与“总线故障”耦合成两个独立故障域。**第一阶段故意不做 Kafka。**

### 4.2 Stream 设计

| 项 | 值 |
|---|---|
| 逐笔流 | `md:tick:{symbol}`（一 symbol 一流） |
| 状态事件流 | `md:events`（stale/halted 迁移、collector 切换） |
| 写入 | `XADD md:tick:{symbol} MAXLEN ~ 3000 * ...` |
| 保留 | ~3000 条 ≈ 10 分钟 @5 tick/s |
| 消费组 | `gateway`（多实例共享）、`settle`（独立，不共享位移） |
| 消息体 | 扁平化字段，避免嵌套 JSON 解析开销 |

字段契约：

```json
{
  "symbol": "EURUSD_otc",
  "seq": 10231,
  "ts": 1763618400123,
  "recv": 1763618400186,
  "src": "ws",
  "gap": 0,
  "gap_from": 0,
  "epoch": 7,
  "pr": "1.08432",
  "bid": "1.08430",
  "ask": "1.08434",
  "v": 1
}
```

- `pr` = price_raw（权威价），`bid/ask` 仅盘口流有值。
- 数值一律字符串，避免跨语言 float 精度差异。

### 4.3 消费位移

- **网关不复用消费组位移**：每个网关从“当前最新”开始读（`XREAD $`），客户端补发靠 `resume` 游标（见 5.7）。原因：网关是无状态水平扩展的，消费组会把消息分给不同实例，导致“某客户端要的 symbol 落在别的网关”。
- **结算用消费组**：`settle` 组，ack 后才推进，保证至少一次；重复由 `(order_id, epoch)` 幂等兜。

### 4.4 MarketBus 抽象

```ts
export interface TickEnvelope {
  symbol: string; seq: number; ts: number; recv: number;
  src: 'ws' | 'rest'; gap: 0 | 1; gapFrom: number;
  epoch: number; priceRaw: string; bid?: string; ask?: string; v: 1;
}

export interface MarketBus {
  publish(t: TickEnvelope): Promise<void>;
  /** cursor 为不透明字符串：Redis=streamId，Kafka=offset */
  read(symbols: string[], cursor: Record<string, string>, count: number): AsyncIterable<TickEnvelope>;
  trim(symbol: string, maxLen: number): Promise<void>;
  lag(symbol: string): Promise<number>;
}
```

语义约定（写进接口注释，两套实现必须一致）：

1. 至少一次投递
2. 单 symbol 内按 `seq` 单调有序
3. 消费者必须按 `seq` 幂等去重
4. `cursor` 为空表示“从最新开始”

| 实现 | 关键点 |
|---|---|
| `RedisStreamBus`（现在） | `XADD MAXLEN ~`；`XREAD BLOCK 1000 COUNT 200`；cursor = streamId |
| `KafkaBus`（以后） | topic `md.tick`，**partition key = symbol** 保证分区内有序；offset 存网关本地或 Redis |

切换只改 `MARKET_BUS_IMPL=redis|kafka`，采集与网关代码零改动。

### 4.5 升级 Kafka 的迁移步骤

1. 双写：`DualBus` 同时写 Redis + Kafka，跑 24h，比对抽样 1000 条的 `seq` 连续性
2. 切换读：网关灰度 10% 实例改读 Kafka，观察 `tick.e2e.p99`
3. 全量切读，Redis 仅保留 `md:events` 与 `md:state`（CAS 仍需 Redis）
4. 停双写，Redis Streams 降级为可选缓存

**为升级预留的抽象**：`MarketBus`、`TickEnvelope`、不透明 `cursor`、`epoch/gap` 字段。

---

## 5. 分发域（Gateway）

### 5.1 选型与单机容量

**选型：独立 Go 网关**（`gnet`/`nbio`）。理由不是语言偏好，是内存：Node 每连接 40–60KB，Go 约 10–20KB，100 万连接差出 30–50GB（约 $400–800/月）。

| 指标（8C16G） | 数值 |
|---|---|
| 设计连接数 | **25,000**（压测上限 30,000，按 83% 水位） |
| 内存 | 25k × 20KB ≈ 500MB + 运行时 ≈ **1.2GB** |
| 推送吞吐 | 25k × 2/s = **50,000 msg/s** |
| 出口带宽（JSON 140B） | ≈ 7 MB/s ≈ **56 Mbps** |
| 出口带宽（二进制 40B，1s 窗口） | ≈ 1 MB/s ≈ **8 Mbps** |
| CPU | 20%–30% |
| 建连能力 | 3,000–5,000 conn/s，**限流 500/s** |

> 若团队必须留在 TS，用 `uWebSockets.js` 可到 2 万/节点，但 GC 抖动需专项压测；不推荐 NestJS 原生 ws 扛 10 万+。

### 5.2 连接生命周期

```mermaid
sequenceDiagram
  autonumber
  participant C as APP
  participant L as LB(NLB)
  participant G as Gateway
  participant R as Redis
  participant S as Redis Streams

  C->>L: wss://quote.example.com?token=xxx
  L->>G: 一致性哈希(connId)
  G->>R: GET auth:token:xxx（本地 LRU 缓存 60s）
  R-->>G: {userId, deviceId, expiry}
  G-->>C: {"type":"ready","connId":"c_8f2a","serverTs":...}
  C->>G: {"type":"sub","symbols":["EURUSD_otc","XAUUSD_otc"]}
  G->>G: 更新 conn→bitset / symbol→set<conn>
  G->>S: XREAD（已在消费，无需按订阅单独拉）
  G-->>C: {"type":"snapshot","symbol":...,"price":...,"ts":...}
  loop 每 500ms 窗口
    S-->>G: 批量 tick
    G-->>C: {"type":"ticks","symbol":...,"seq":...,"price":...}
  end
  Note over C,G: 弱网断开 60s
  C->>G: {"type":"resume","connId":"c_8f2a","last":{...}}
  G->>S: XRANGE md:tick:{symbol} (lastTs + COUNT 200
  alt 在保留窗口内
    G-->>C: 补发 ticks（≤200 条）
  else 超出边界
    G-->>C: {"type":"gap","reason":"trimmed"}
  end
```

### 5.3 内存数据结构

```go
type Session struct {
    ConnID   string
    UserID   int64
    Symbols  [2]uint64        // 100 品种位图：16B/连接
    Window   [2]struct{ ... } // 两个窗口的聚合缓冲（双缓冲）
    OutQ     *RingBuffer      // 写队列，容量 256 条
    LastPush int64
}

type Gateway struct {
    conns    sync.Map               // connId -> *Session
    // symbol -> 订阅者集合（分片降低锁竞争）
    subs     [64]shard              // shard = hash(symbol) & 63
}
```

- 100 万用户位图合计 **≈16MB**，反向索引按 shard 分 64 把锁。
- **不上 Redis Cluster 的理由**：① 重连风暴期每秒数十万次 `SUB/UNSUB`，每次一次 RTT（0.3–1ms）会把 CPU 变成网络等待；② 热门品种是天然热 key，单分片必爆；③ 集群扩缩容重映射 symbol 会触发全量重订阅，自造全站抖动。
- Redis 只存三类小数据：`auth:token:{token}`（TTL 60s，网关本地 LRU 再缓存）、`gw:resume:{userId}:{deviceId}`（TTL 600s）、`gw:alive:{gwId}`（TTL 15s，供 LB 摘除）。

### 5.4 聚合器实现

- **时间轮**：512 槽，槽宽 1ms，每 500ms 触发一次“当前半周期”的 flush。
- **双缓冲**：写入当前 buffer，flush 时交换，避免锁住写入路径。
- **合并策略**：窗口内 last-wins，同时记录 `high/low/first`，便于客户端画分时。
- **自适应窗口**：

| 品种类型 | 窗口 | 理由 |
|---|---|---|
| 有持仓/当前可见（活跃） | **500ms** | 二元期权按秒倒计时，2 帧/秒够用且跟手 |
| 后台/无持仓（被动） | **1000ms** | 直接砍半流量，是成本第一杠杆 |
| 已 `stale` 的品种 | **2000ms**（仅状态帧） | 无价格变化，只保心跳 |

- **心跳帧**：每窗口即使价格未变也发（`stale=false`），客户端据此判断“行情活跃”，而不是超时重连。

### 5.5 慢消费者与背压

| 水位 | 动作 |
|---|---|
| 单连接写队列 > **128 条** | 合并同 symbol 未发送帧（只留最新） |
| > **256 条** | 丢弃低优先级 symbol 的帧（非持仓、非当前页） |
| > **512 条** 或持续 **30s** | 服务端主动 `close(1013)`，客户端退避重连 |
| 全局写阻塞 > **200ms** | 该连接标记 `slow`，降级为 1s 窗口 |

- 绝不做“服务端无界缓冲”，一次热点行情（如非农数据）足以把内存打满。
- 网关不重试推送；可靠性由 `resume` 协议保证。

### 5.6 协议契约

**客户端 → 服务端**

| type | 字段 | 说明 |
|---|---|---|
| `sub` | `symbols: string[]`（≤10） | 订阅；超过 10 个返回 `E_TOO_MANY` |
| `unsub` | `symbols: string[]` | 取消 |
| `resume` | `connId`, `last: {sym:{seq,ts}}` | 断线恢复 |
| `ping` | `t` | 应用层心跳（30s 一次） |

**服务端 → 客户端**

| type | 字段 | 说明 |
|---|---|---|
| `ready` | `connId`, `serverTs`, `heartbeatMs` | 鉴权完成 |
| `snapshot` | `symbol`, `price`, `ts`, `stale` | 订阅后首帧 |
| `ticks` | `symbol`, `seq`, `ts`, `price`, `bid?`, `ask?`, `stale` | 聚合帧 |
| `state` | `symbol`, `stale`, `reason` | 状态变更（ws_down/gap/halted…） |
| `gap` | `symbol`, `fromTs`, `toTs`, `reason` | 补发越界，客户端需拉快照 |
| `error` | `code`, `msg` | 见下表 |

**错误码**

| code | 含义 | 客户端行为 |
|---|---|---|
| `E_AUTH` | token 无效/过期 | 重新登录后重连 |
| `E_TOO_MANY` | 订阅超 10 | 减少订阅 |
| `E_UNKNOWN_SYMBOL` | 品种不存在/下线 | 移除该 symbol |
| `E_RATE` | 订阅频率过高（>20 次/分钟） | 退避 2s |
| `E_SERVER_BUSY` | 网关过载（连接 >28k） | 换节点重连（LB 会摘除） |

### 5.7 重连补发边界

**正常请求**

```json
{
  "type": "resume",
  "connId": "c_8f2a...",
  "last": {
    "EURUSD_otc": { "seq": 10231, "ts": 1763618399000 },
    "XAUUSD_otc": { "seq": 8842,  "ts": 1763618398500 }
  }
}
```

**三条边界（命中任一即回 `gap`，不逐条补齐）**

| # | 条件 | reason |
|---|---|---|
| 1 | `XRANGE md:tick:{symbol} (lastTs +` 为空（早于 `MAXLEN` 裁剪边界） | `trimmed` |
| 2 | `now - lastTs > 5000ms` | `expired` |
| 3 | 单 symbol 补发条数 > **200** | `overflow` |

客户端收到 `gap` 后调用 `GET /api/quote/snapshot?symbols=...` 拿一次全量快照，然后继续接收实时帧。**服务端永不对 >5s 的空洞逐条补齐**，否则一次弱网重连会放大成“200 条 × 订阅数”的下行洪峰。

### 5.8 二进制帧（成本核心手段）

第一版可先用 JSON 上线，但**成本优化必须排在第二阶段**：

```text
帧头（8B）: type(1) | symbolId(2) | flags(1) | tsDelta(2) | len(2)
载荷:       price(fixed-point int64, 1e-8) | bid | ask | seq
```

- 单帧 **≈40B**，相比 JSON 140B **-71%**；100 万在线 × 2 帧/s 即从 280MB/s 降到 80MB/s。
- `tsDelta` 相对帧头基准时间编码，`symbolId` 用 16 位数字（100 品种够用，专业版换 24 位）。
- **关闭 `permessage-deflate`**：CPU 成本高于省下的流量（小包压缩率低）。

---

## 6. 结算权威路径

### 6.1 表结构

```sql
CREATE TABLE tick_state (
  symbol        VARCHAR(32)   NOT NULL PRIMARY KEY,
  price         DECIMAL(20,8) NULL COMMENT '仅用于计算与展示',
  price_raw     VARCHAR(32)   NULL COMMENT '原始字符串，结算权威值',
  ts            BIGINT        NOT NULL DEFAULT 0 COMMENT '上游事件时间(ms)',
  recv_ts       BIGINT        NOT NULL DEFAULT 0 COMMENT '本机接收时间(ms)',
  seq           BIGINT        NOT NULL DEFAULT 0,
  epoch         INT           NOT NULL DEFAULT 0,
  state         VARCHAR(16)   NOT NULL DEFAULT 'stale' COMMENT 'live|stale|halted',
  stale_reason  VARCHAR(32)   NULL,
  stale_since   BIGINT        NULL,
  expected_ivl  INT           NOT NULL DEFAULT 1000 COMMENT '预期tick间隔(ms)',
  updated_at    DATETIME(3)   NOT NULL,
  KEY idx_state (state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE tick_state_log (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  symbol      VARCHAR(32)  NOT NULL,
  from_state  VARCHAR(16)  NOT NULL,
  to_state    VARCHAR(16)  NOT NULL,
  reason      VARCHAR(32)  NULL,
  at_ms       BIGINT       NOT NULL,
  epoch       INT          NOT NULL,
  KEY idx_symbol_at (symbol, at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 6.2 状态机

```mermaid
stateDiagram-v2
  [*] --> stale
  stale --> live: 有效tick(ts>stale_since) 且 P0需连续2条
  live --> stale: 无tick > 5×expected_ivl (no_tick)
  live --> stale: WS close / 租约丢失 (ws_down|lease_lost)
  live --> stale: seq跳变或ts超2倍间隔 (gap)
  stale --> stale: 重连成功但补拉未完成 (repairing)
  stale --> halted: 连续5分钟修复失败 / 人工
  halted --> stale: 人工恢复
  live --> halted: 上游长期不可用
```

### 6.3 结算判定（伪代码）

```text
onOrderExpire(order):
  s = SELECT * FROM tick_state WHERE symbol = order.symbol
  ok = (s.state == 'live')
       && (now - s.recv_ts <= 3000)
       && (s.ts <= order.expire_at_ms)
       && (no gap marker for symbol in last 15000ms)

  if !ok:
     UPDATE orders SET settle_status='stale_pending'
     set symbol -> refuse_new_orders (admin + APP 双向)
     enqueue_retry(order, delays=[5s,15s,45s])
     return

  // 取 ts <= expire_at_ms 的最后一条 tick
  t = SELECT * FROM md_tick WHERE symbol=? AND ts<=? ORDER BY ts DESC LIMIT 1
  // 幂等：唯一键 (order_id, epoch)
  INSERT IGNORE settlement_result(order_id, epoch, price_raw=t.price_raw, ...)
```

**四条硬规则**

1. `state` 必须 `live`（stale/halted 一律不结算）
2. `recv_ts` 距到期 ≤ **3s**（防止用“旧价”结算）
3. 到期价严格取 `ts ≤ expire_at_ms`（**不可用后到价**）
4. 过去 15s 内无 gap 标记

**重试与兜底**：5s / 15s / 45s 三次（总 65s）；仍失败 → `manual_settlement` 人工队列，附带 `tick_state_log` 区间。

**第一阶段故意不做**：不用相邻品种插值、不用 APP 回传价、不取“到期后第一条”。

### 6.4 stale 打标 / 清除时机

**打标（立即，不等重连）**

| 触发 | 时机 | reason |
|---|---|---|
| WS `close` | 0ms | `ws_down` |
| 租约丢失/自降级 | 0ms | `lease_lost` |
| `seq` 跳变 / `ts` 间隔 > 2×expected_ivl | 收到当条 | `gap` |
| 看门狗（1s 粒度）`now - recv_ts > 5×expected_ivl` | ≤1s | `no_tick` |
| 重连成功但 P0 补拉未完成 | 保持 | `repairing` |

**清除（分级，防“假恢复”）**

- P1/P2：收到 `ts > stale_since` 且 CAS=1 → 立即 `live`
- P0（有未结算订单）：连续 **2 条**有效 tick **且** REST 确认 `[stale_since, now]` 无空洞 → `live`
- 每次迁移写 `tick_state_log`，并向 `md:events` 广播状态恢复帧

---

## 7. 部署与容量（成本优先）

### 7.1 成本结构：流量才是主项

以 100 万在线、JSON 140B、500ms 窗口估算：

| 项 | 计算 | 结果 |
|---|---|---|
| 下行帧数 | 100 万 × 2 帧/s | **200 万帧/s** |
| 下行带宽 | 200 万 × 140B | **280 MB/s ≈ 2.24 Gbps** |
| 月流量 | 280MB/s × 86400 × 30 | **≈ 726 TB/月** |
| 云 egress（$0.08/GB） | 726,000 × 0.08 | **≈ $58,000/月** |
| 算力（40 × 8C16G 按需） | 40 × ~$280 | **≈ $11,000/月** |

**结论：流量成本是算力的 5 倍。** 任何“堆机器”的方案都是错的，必须先把帧变小、把窗口调大、把网关放不限流量的独服。

### 7.2 三档规模配置

#### 档位 A：起步（≤1 万在线，验证期）

| 角色 | 数量 | 规格 | 月成本（云按需） |
|---|---|---|---|
| Collector | 2（主备） | 2C 4G | $48 |
| Gateway | 2 | 4C 8G | $96 |
| API Backend | 2 | 4C 8G | $96 |
| Redis（总线+租约） | 1 | 2C 4G | $24 |
| MySQL | 现有 | — | $0 |
| 流量 | ~7 TB/月 | — | $560 |
| **合计** | | | **≈ $820/月** |

> 优化后（二进制 40B + 1s 窗口）：流量 ≈ 2 TB → **总成本 ≈ $400/月**。

#### 档位 B：增长（≤10 万在线）

| 角色 | 数量 | 规格 | 月成本 |
|---|---|---|---|
| Collector | 2 | 2C 4G | $48 |
| Gateway | 5 | 8C 16G | $1,400 |
| API Backend | 3 | 4C 8G | $144 |
| Redis | 1 主 1 从 | 4C 8G | $120 |
| MySQL 主从 | 1 从库 | 4C 16G | $180 |
| 流量（二进制+自适应窗口） | ≈ 20 TB | — | $1,600 |
| **合计** | | | **≈ $3,500/月** |

#### 档位 C：百万在线（目标态）

**方案 C1：全云按需（不推荐）**

| 项 | 数量/量 | 月成本 |
|---|---|---|
| Gateway 8C16G | 34 台（二进制 1s 窗口，单机 30k） | $9,500 |
| Collector/API/Redis/MySQL | — | $1,200 |
| 流量 104 TB | $0.08/GB | $8,300 |
| **合计** | | **≈ $19,000/月** |

**方案 C2：混合（推荐）——控制面在云，网关在独服**

| 项 | 数量/量 | 月成本 |
|---|---|---|
| Gateway 独服 16C32G / 1Gbps 不限流量 | 20 台 × $90 | **$1,800** |
| 云上控制面（collector/API/Redis/MySQL） | — | $1,200 |
| 云 egress（仅 API，非行情） | ≈ 5 TB | $400 |
| **合计** | | **≈ $3,400/月** |

**成本差：$19,000 → $3,400，降低 82%。** 关键差异不在算力，在于“不限流量”的独服把 egress 变成了固定成本。

### 7.3 成本优化清单（按收益排序）

| # | 手段 | 收益 | 代价 |
|---|---|---|---|
| 1 | **二进制帧**（JSON 140B → 40B） | 流量 **-71%** | 客户端需支持二进制解析，发布节奏 +1 迭代 |
| 2 | **自适应窗口**（被动品种 1s） | 流量 **-35%** | 非持仓页更新变慢（用户无感） |
| 3 | **变化才推送 + 合并未发送帧** | 流量 **-15%~-25%** | 需维护“脏 symbol”集合 |
| 4 | **网关放独服/裸金属（不限流量）** | egress **-90%** | 需自建 LB、失去云托管 SLA |
| 5 | **1 年期预留实例覆盖基线 60%** | 算力 **-30%~-40%** | 锁定期，需容量预测 |
| 6 | **网关用抢占式实例 + 优雅摘流** | 算力 **-60%**（仅突发层） | 需 30s 优雅退出、客户端快速重连 |
| 7 | **关闭 permessage-deflate** | CPU **-8%~-12%** | 无（小包压缩不划算） |
| 8 | **单 AZ 部署 + 冷备**（非双 AZ） | 基础设施 **-50%** | RTO 5 分钟，需接受 |
| 9 | **Redis 单实例（非 Cluster）** | 基础设施 **-60%** | 单点，靠主从 + 快速切换 |
| 10 | **日志采样 + 对象存储归档** | 存储 **-70%** | 排查需多一步 |

### 7.4 成本优先的部署决策

1. **第一档绝不预铺**：机器按水位加，不按“预期用户”。触发线：网关单机 > 24k 连接（80%）或 CPU > 65% 持续 10 分钟。
2. **先用单 AZ**：RTO 5 分钟可接受（行情恢复由 collector 主备兜底，网关重启只是重连风暴）。双 AZ 会让网关数 ×2，成本直接翻倍。
3. **网关与采集不同机、不同可用区**：采集是 1 个进程，宕了影响全局；网关宕一台只影响 2.5% 用户。成本上也不冲突。
4. **MySQL 复用现有实例**：`tick_state` 只有 100 行（每 symbol 一行），`tick_state_log` 按天分区，几乎零新增成本。
5. **不建独立监控集群**：Prometheus + VictoriaMetrics 单机（2C4G）足够，指标基数 < 5k。

### 7.5 系统参数（必配）

```conf
# /etc/security/limits.d/quote.conf
* soft nofile 1048576
* hard nofile 1048576
* soft nproc  65535
* hard nproc  65535

# /etc/sysctl.d/99-quote.conf
net.core.somaxconn = 65535
net.ipv4.tcp_max_syn_backlog = 65535
net.ipv4.tcp_tw_reuse = 1
net.ipv4.ip_local_port_range = 10240 65000
net.ipv4.tcp_fin_timeout = 15
net.core.rmem_max = 16777216
net.core.wmem_max = 16777216
net.ipv4.tcp_rmem = 4096 87380 16777216
net.ipv4.tcp_wmem = 4096 65536 16777216
net.ipv4.tcp_keepalive_time = 60
net.ipv4.tcp_keepalive_intvl = 10
net.ipv4.tcp_keepalive_probes = 3
fs.file-max = 2097152
```

### 7.6 压测方法（上线前必做）

| 场景 | 目标 | 通过标准 |
|---|---|---|
| 连接建立 | 500 conn/s/节点持续 5 分钟 | 无 5xx，P99 握手 < 300ms |
| 稳态推送 | 25k 连接 × 2 帧/s 持续 30 分钟 | CPU < 70%，P99 推送 < 300ms |
| 重连风暴 | 1 万客户端同时断连重连（60s 内） | 恢复率 100%，无雪崩 |
| 慢消费者 | 10% 连接人为不读（RST 前） | 服务端内存增长 < 200MB，30s 内踢出 |
| 采集切换 | `kill -9` Leader | P0 品种 30s 内恢复 live |
| 上游断线 | 断开 WS 120s | stale 标记 < 1s，恢复后无重复结算 |

---

## 8. 可观测性

### 8.1 八个必须监控的指标

| # | 指标 | PromQL（简写） | 告警阈值 |
|---|---|---|---|
| 1 | 上游连接状态 | `upstream_ws_state` | `!= 1` 持续 **2s** → P1 |
| 2 | 采集速率 | `rate(md_ingest_total[1m])` | < 基线 **60%** 持续 **30s** → P1 |
| 3 | stale 总数 | `count(tick_state{state="stale"})` | **>3** 持续 **10s** → P2 |
| 4 | P0 stale | `count(tick_state{state="stale",has_open_order="1"})` | **≥1** 持续 **5s** → **P0 电话** |
| 5 | 端到端延迟 | `histogram_quantile(0.99, tick_e2e_seconds)` | **>0.7** 持续 2min → P2 |
| 6 | Stream 滞后 | `redis_stream_lag{symbol=~".+"}` | **>1000** 条或 **>3s** → P1 |
| 7 | 单机连接数 | `gateway_connections` | **>28000** → 扩容 |
| 8 | 推送 P99 / CPU | `gateway_push_p99`, `cpu_usage` | **>300ms** / **>75%** 持续 5min → 扩容 |

补充两项（非 8 项但必看）：补拉配额使用率（>90% 说明修复压力异常）、`settle_status='stale_pending'` 订单数（>0 必须有工单）。

### 8.2 告警规则样例

```yaml
groups:
  - name: market-data
    rules:
      - alert: UpstreamWsDown
        expr: upstream_ws_state != 1
        for: 2s
        labels: { severity: P1 }
        annotations:
          summary: "AllTick WS 连接断开"
          runbook: "docs/runbook/market-data.md#ws-down"

      - alert: P0SymbolStale
        expr: count(tick_state{state="stale",p0="1"}) >= 1
        for: 5s
        labels: { severity: P0 }
        annotations:
          summary: "存在有持仓品种行情中断，结算已拒单"

      - alert: IngestRateDrop
        expr: rate(md_ingest_total[1m]) < 0.6 * avg_over_time(rate(md_ingest_total[1m])[1h:1m])
        for: 30s
        labels: { severity: P1 }

      - alert: GatewayConnHighWater
        expr: gateway_connections / gateway_conn_capacity > 0.8
        for: 5m
        labels: { severity: P2 }
```

### 8.3 值班手册（关键三条）

| 现象 | 首查 | 处置 |
|---|---|---|
| P0 品种全 stale | `curl :9001/collector/status` | ① 看 leader 是否在位 ② 手动提升 Follower ③ 查网络到 `quote.alltick.co` |
| 网关 CPU 打满 | `gateway_connections` / `push_p99` | ① 扩 2 台并注册 LB ② 开被动品种 1s 窗口 ③ 限流新建连 |
| 结算 stale_pending 堆积 | `tick_state_log` 最近迁移 | ① 确认上游是否恢复 ② 人工补结算（带审计）③ 通知风控 |

---

## 9. 升级路径（基础版 → 专业版）

### 9.1 需要变化的组件

| 组件 | 变化 |
|---|---|
| `ConnectionManager` | 1 → **10 连接**，`hash(symbol) % 10` 定长分片；每连接独立心跳与订阅清单 |
| `SymbolRegistry` | 100 → **3000**，新增 `priority / asset_class / conn_shard` |
| `SubscriptionPlanner` | 新增：按连接生成批次、回执核对、失败重订队列 |
| `MarketBus` | 接口不变；若切 Kafka 只换实现 |
| Gateway 消费 | **必须改按 symbol 分片消费**（3000 × 5/s = 1.5 万/s，全量复制到 34 台 = 51 万/s 出口扛不住）；客户端按主订阅品种亲和路由 |
| 网关协议 | **不变**（resume/gap 已预留） |
| `tick_state` | **不变**（`epoch` 已在，用于多连接任期） |

**为升级预留的抽象（第一阶段即落地）**：`MarketBus`、`TickEnvelope{epoch,gap,seq}`、`SymbolRegistry.shard`、`ConnectionManager` 以连接数为配置、`resume/gap` 协议、`tick_state.epoch`。

**第一阶段的故意不做**：多连接分片、Kafka、Redis Cluster、逐笔全量落库（只存结算样本与异常区间）、跨机房双活、客户端 symbol 亲和路由、双 AZ 部署。

### 9.2 最易翻车的环节：订阅启动顺序

3000 品种 × 10 连接，每连接约 300 个 symbol。受“同连接调用间隔 ≥1s”约束，**逐条订阅要 300 秒**，而 300 秒空洞对二元期权不可接受。典型事故：10 连接并发开订 → 上游按 token 维度限流 → **静默部分失败** → 你以为订上了，实际 40% 品种永远无行情，日志里只有 200 没有报错。

**灰度四步**

| 步骤 | 动作 | 通过标准 |
|---|---|---|
| 1 | 影子连接：仅开第 10 条连接订阅 500 个新增品种，与基础版并行 30 分钟 | 重叠抽样 20 个品种 `ts` 偏差 **p99 < 200ms** |
| 2 | 分批切换：100 → 300 → 1000 → 3000，每批 30 分钟，用 `SymbolRegistry.active_conn` 逐品种灰度（不重启采集） | 每批 `stale_rate < 0.1%`、`P0 stale = 0`、`e2e p99 < 700ms` |
| 3 | 回滚闸门：任一批不达标自动回滚到上一批 | 回滚 5 分钟内完成 |
| 4 | 完整性核对：以 `subscribe_ack` 表为准全量校验（期望 = 实际） | 差异 = 0 |

---

## 10. 配置样例

### 10.1 采集器 `collector.env`

```bash
# ── 上游 ──
ALLTICK_WS_URL=wss://quote.alltick.co/quote-stock-b-ws-api
ALLTICK_TOKEN=your_token
ALLTICK_WS_MAX_SYMBOLS=100
ALLTICK_SUB_TICK_MSG=22004
ALLTICK_SUB_BOOK_MSG=22002

# ── 租约与主备 ──
COLLECTOR_ID=collector-a
LEASE_KEY=md:lease:collector
LEASE_TTL_MS=6000
LEASE_RENEW_MS=2000
BEAT_TTL_S=5
BEAT_INTERVAL_MS=1000
PEER_PROBE_MS=2000
DEAD_AFTER_MS=30000

# ── 连接 ──
HEARTBEAT_MS=10000
RECONNECT_DELAY_MS=3000
SUB_GAP_MS=1000
CONNECT_TIMEOUT_MS=5000

# ── 补拉 ──
REST_BASE_URL=https://quote.alltick.co
REST_BUDGET_PER_MIN=55
REST_MIN_INTERVAL_MS=1100
REST_JITTER_MS=80
REST_MAX_ATTEMPTS=5

# ── 缺口与状态 ──
GAP_FACTOR=2.0
STALE_NO_TICK_FACTOR=5
STALE_CONFIRM_TICKS=2

# ── 总线 ──
MARKET_BUS_IMPL=redis
REDIS_URL=redis://127.0.0.1:6379/0
STREAM_MAXLEN=3000
```

### 10.2 网关 `gateway.yaml`

```yaml
server:
  addr: 0.0.0.0:8080
  max_conns: 30000
  accept_rate_per_sec: 500
  read_timeout: 90s
  write_timeout: 10s
  max_msg_size: 4096

session:
  auth_cache_ttl: 60s
  max_symbols_per_conn: 10
  sub_rate_limit: 20/min
  idle_timeout: 120s
  heartbeat_interval: 30s
  write_queue_size: 256
  slow_conn_kick_after: 30s

aggregation:
  window_active_ms: 500
  window_passive_ms: 1000
  window_stale_ms: 2000
  flush_align: true
  emit_on_change_only: true

bus:
  impl: redis
  url: redis://redis:6379/0
  read_block_ms: 1000
  read_count: 200

backfill:
  max_span_ms: 5000
  max_messages: 200
  on_gap: snapshot_hint

tls:
  enabled: true
  cert: /etc/quote/tls/fullchain.pem
  key: /etc/quote/tls/privkey.pem
  session_tickets: true
  deflate: false          # 小包压缩不划算
```

### 10.3 Redis `redis.conf`（关键项）

```conf
bind 127.0.0.1
port 6379
maxmemory 4gb
maxmemory-policy noeviction          # 行情流绝不能被淘汰
appendonly yes
appendfsync everysec
save ""
tcp-keepalive 60
timeout 0
stream-node-max-entries 100
```

### 10.4 systemd（采集器）

```ini
[Unit]
Description=JP Market Collector
After=network-online.target redis.service
Wants=network-online.target

[Service]
Type=simple
User=quote
WorkingDirectory=/opt/jp/collector
EnvironmentFile=/opt/jp/collector/collector.env
ExecStart=/opt/jp/collector/bin/collector
Restart=always
RestartSec=3
LimitNOFILE=1048576
KillSignal=SIGTERM
TimeoutStopSec=5
KillMode=mixed

[Install]
WantedBy=multi-user.target
```

### 10.5 NLB / LB（TCP 直通）

```nginx
# 若自建 Nginx Stream（独服方案）
stream {
    upstream gw {
        hash $remote_addr consistent;   # 同 IP 基本固定落到同一网关
        server 10.0.1.11:8080 max_fails=2 fail_timeout=10s;
        server 10.0.1.12:8080 max_fails=2 fail_timeout=10s;
        server 10.0.1.13:8080 backup;   # 冷备，成本优先
    }
    server {
        listen 443;
        proxy_pass gw;
        proxy_connect_timeout 3s;
        proxy_timeout 90s;
        proxy_buffer_size 16k;
    }
}
```

### 10.6 K8s HPA（若网关跑容器）

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: quote-gateway
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: quote-gateway
  minReplicas: 2
  maxReplicas: 40
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 60
      policies: [{ type: Percent, value: 100, periodSeconds: 60 }]
    scaleDown:
      stabilizationWindowSeconds: 600      # 缩容慢，避免抖动
      policies: [{ type: Pods, value: 2, periodSeconds: 120 }]
  metrics:
    - type: Pods
      pods:
        metric: { name: gateway_connections }
        target: { type: AverageValue, averageValue: "22000" }
```

### 10.7 采集器状态接口（运维必备）

```http
GET /collector/status
{
  "role": "leader",
  "epoch": 7,
  "wsState": "OPEN",
  "wsSince": 1763618400000,
  "symbols": { "subscribed": 100, "ack": 100, "stale": 0 },
  "restBudget": { "remaining": 41, "resetInMs": 22000 },
  "repairQueue": { "p0": 0, "p1": 2, "p2": 17 }
}
```

---

## 11. 实施里程碑与验收

| 阶段 | 内容 | 验收标准 |
|---|---|---|
| M1（第 1 周） | collector 独立进程 + 租约选主 + `MarketBus`（Redis 实现）+ 保持现有 Redis 快照 key | `kill -9` Leader 后 11s 内恢复；APP 零改动无报错 |
| M2（第 2 周） | `tick_state` + stale 状态机 + 结算改读权威表 + P0 拒单开关 | 断网 60s：stale ≤1s 打标，恢复后无重复结算；`stale_pending` 可人工处理 |
| M3（第 3 周） | Go 网关 + 500ms 聚合 + `resume/gap` + APP 灰度 10% 切 WS | 25k 连接压测通过；重连风暴恢复率 100% |
| M4（第 4 周） | 压测 + 8 项告警 + 主备演练 + 成本核算 | P0 品种 30s 恢复；单机 24k 水位自动扩容 |

**上线放行条件（全部满足）**

- [ ] 主备切换演练 3 次，P0 品种恢复 ≤30s
- [ ] 上游断线 120s，stale 打标 ≤1s，结算 0 错单
- [ ] 25k 连接稳态 30 分钟，CPU <70%，P99 <300ms
- [ ] `subscribe_ack` 与配置品种数一致（100/100）
- [ ] 8 项告警全部可触发、告警群可收到
- [ ] 成本看板：单万在线月成本 ≤ $400

---

## 12. 风险登记

| # | 风险 | 影响 | 缓解 |
|---|---|---|---|
| R1 | AllTick 端点不聚合，100 品种跨资产无法同连接 | 阻塞上线 | 选品前确认；必要时缩减为单一资产类 |
| R2 | 上游静默拒订（超 100 品种/限流） | 部分品种永远无行情 | `subscribe_ack` 全量核对 + 告警 |
| R3 | 采集切换 7–9s 空洞 | 期间 P0 拒单 | stale 秒级打标；P0 补拉优先；接受短期拒单 |
| R4 | 重连风暴打满网关 | 全站白屏 | 建连限流 500/s/节点；LB 摘除；客户端退避 |
| R5 | 云 egress 超预算 | 成本失控 | 二进制帧 + 自适应窗口 + 独服不限流量 |
| R6 | 争议订单“到期时到底有没有行情” | 客诉/合规 | `tick_state_log` 全量留痕，可回溯到毫秒 |
| R7 | 专业版订阅顺序踩坑 | 40% 品种静默失效 | 灰度四步 + 回执核对表 |
| R8 | MySQL `tick_state` 行锁竞争 | 结算延迟 | 100 行热表，按 symbol 更新，无跨行事务；必要时改 Redis 主存 + 异步落库 |

---

## 附录 A：术语

| 术语 | 含义 |
|---|---|
| stale | 行情不可信状态，禁止结算与开新单 |
| gap | 逐笔序列或时间出现空洞 |
| epoch | 采集任期号，用于 fencing，防旧主写脏数据 |
| CCU | 同时在线连接数 |
| 补拉 | 断线后通过 REST 拉取缺失区间的逐笔 |
| 扇出 | 一条行情消息复制给 N 个订阅连接 |

## 附录 B：与现有代码的迁移映射

| 现有 | 目标 | 处理 |
|---|---|---|
| `QuoteService`（进程内 WS + 定时任务） | `collector` 独立进程 | 拆出连接/订阅/心跳；Redis 快照写入逻辑保留 |
| `quote.controller.ts` `/api/quote/realtime` | 保留为快照兜底；主路径改 WS 网关 | APP 灰度切换，旧接口至少保留 2 个版本 |
| `RedisService.setAllQuotes` | 保留（网关首帧快照可直接读） | 与 `md:state` 双写，以 `md:state` 为权威 |
| `market-push-engine.service.ts`（策略推送） | 不变 | 与行情分发解耦，读 Redis 快照即可 |
| MySQL `stock_ticks` 落库 | 保留 3 天（≈2,592 万行 / 5.4GB @100 品种 × 1 tick/s），按天分区 + `DROP PARTITION` | 不再无限增长；结算不依赖该表 |
