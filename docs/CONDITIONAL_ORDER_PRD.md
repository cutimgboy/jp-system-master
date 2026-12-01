# 条件单（限价 / 定时）需求与开发文档

> 版本：v1.0　范围：backend（NestJS）+ web（用户端）+ admin（后台管理）+ DB/API
> 目标：在现有二元期权「市价即时下单」基础上，新增「限价单」「时间单」两类条件单，并在 Web、K 线、订单列表/详情、后台管理全链路贯通，可逐条验收。

---

## 1. 术语与范围

| 术语 | 说明 |
| --- | --- |
| 市价单 market | 现状：点击看涨/看跌立即以最新价开仓 |
| 限价单 limit | 用户预设触发价；看涨：最新价 ≥ 触发价时开仓；看跌：最新价 ≤ 触发价时开仓 |
| 时间单 time | 用户预设触发时刻（精确到分，按所选分钟的整分触发）；到点后按预设方向/金额开仓 |
| 条件单 | 限价单 + 时间单的统称，创建后先进入「待触发」 |
| 触发 | 条件满足后转为正式持仓（进入原有 30s/1m/… 到期结算流程） |

非目标（本期不做）：止损止盈、OCO、部分成交、条件单排队撮合、后台修改用户条件单参数。

兼容原则：所有新增字段/参数均可缺省；不传 `orderType` 等价 `market`，APP 与旧客户端无需改动即可继续使用。

---

## 2. 现状基线（改造锚点）

### 2.1 后端

| 模块 | 位置 | 说明 |
| --- | --- | --- |
| 订单实体 | [trade-order.entity.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/user/entities/trade-order.entity.ts#L29-L47) | 表 `trade_orders`；`OrderStatus` = pending/open/closed/cancelled；`OrderResult` = pending/win/loss/draw；方向 `TradeType` = bull/bear |
| 订单字段 | 同上 L82-L335 | 账号类型、品种、方向、金额、赔率、开/平仓价、盈亏、时长、开/平仓时间、`expectedCloseTime`、资金拆分（`realCashPortion/bonusPortion`）、结算状态等 |
| 下单 DTO | [trade-order.service.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/user/services/trade-order.service.ts#L57-L106) | `stockCode/tradeType/investmentAmount/durationSeconds/accountId/entryChartTime` |
| 下单逻辑 | 同上 L254-L410 | 金额档位→休市→时长→账户解析→禁交易→同品种唯一持仓（`ensureNoOpenOrder` L230）→品种上架→演示/赠金开关→时长档位→行情 stale→取最新价→冻结资金→创建订单（直接 `OPEN`） |
| 取价 | 同上 L1402-L1419 | Redis `stock:quote:{code}` 的 `buy_price/sale_price` |
| 结算 | 同上 L427-L546 | 到期按平仓价判 win/loss/draw，处理真实余额与赠金 |
| 到期任务 | 同上 L980-L1018 | `@Cron(EVERY_SECOND)` + Redis 锁，扫描 `status=open AND expectedCloseTime<=now` |
| 用户接口 | [trade-order.controller.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/user/controllers/trade-order.controller.ts#L30-L163) | `POST /trade/order`、`POST /trade/order/:id/close`、`GET /trade/orders`、`GET /trade/orders/page`、`GET /trade/orders/open`、`GET /trade/order/:id`、`POST /trade/order/:id/acknowledge`、`GET /trade/dashboard` |
| 管理端接口 | [admin-order.controller.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/admin/admin-order.controller.ts#L27-L83) | `GET /admin/orders`（status/accountType/search/userId）、`POST /admin/orders/:id/manual-settle` |
| 资金冻结 | [account.service.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/user/services/account.service.ts#L383-L447) | `freezeForOrder`（真实/赠金按固定比例拆分，行锁+分单位计算） |
| 资金解冻 | 同上 L449-L461 | `unfreezeBalance` 仅减 `frozenBalance`，**未处理赠金**，撤单需新增按拆分金额解冻的方法 |
| 迁移机制 | [migration.service.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/migration/migration.service.ts) | `synchronize:false`；迁移为 `migrations[]` 中登记的 SQL 数组，启动时按 `migrations` 表去重执行 |

### 2.2 Web

| 模块 | 位置 | 说明 |
| --- | --- | --- |
| 下单面板 | [OrderPanel.tsx](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/web/src/pages/trade/OrderPanel.tsx#L19-L80) | `onSubmit(direction, amountUsd, durationSeconds)`；state：`amount/confirming/timePickerOpen/confirmEnabled/skipConfirmNext` |
| 提交校验 | 同上 L142-L183、L342-L383 | `validation` + `placeOrder` + `handleConfirm`，看涨/看跌按钮 |
| 下单请求 | [TradePage.tsx](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/web/src/pages/TradePage.tsx#L648-L681) | `POST /trade/order`，参数含 `durationSeconds/accountId/entryChartTime` |
| 持仓/历史/品种 Tab | [PositionsPanel.tsx](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/web/src/pages/trade/PositionsPanel.tsx#L67-L71) | 持仓字段 L152-L194；历史字段 L209-L253 |
| 订单详情抽屉 | [OrderDrawer.tsx](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/web/src/pages/trade/OrderDrawer.tsx#L12-L114) | `GET /trade/order/{id}`、`POST /trade/order/{id}/close|acknowledge` |
| K 线 | [CandleChart.tsx](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/web/src/pages/trade/CandleChart.tsx) | 纯 SVG 自绘，已有开仓标识/倒计时/结算徽标、缩放控制 |

### 2.3 Admin

| 模块 | 位置 | 现状列 |
| --- | --- | --- |
| 用户详情-交易订单 | [OrdersTab.tsx](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/admin/src/pages/user-management/OrdersTab.tsx#L46-L63) | `GET /admin/orders?userId=`；列：订单号、标的、方向、本金、赔率、出资拆分、时长、开/平仓价、盈亏、状态/结果 |
| 订单管理 | [OrderManagement.tsx](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/admin/src/pages/OrderManagement.tsx#L175-L197) | 仅已平仓/已取消；筛选项：标的、方向、结果、资金源、周期、时间、关键字 |
| 交易监控 | [TradeMonitor.tsx](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/admin/src/pages/TradeMonitor.tsx) | 进行中订单实时结算 |

---

## 3. 功能需求

### 3.1 订单类型与状态机

**订单类型 `orderType`**：`market`（默认）/ `limit` / `time`。

**状态机**（新增 3 个状态，原有 4 个保留）：

```
                 ┌───────────── 撤单 / 过期 ─────────────┐
                 ↓                                        │
[创建] → trigger_pending（待触发） ──触发成功──→ open（交易中）──到期──→ closed（已平仓）
                 │
                 ├──触发失败──→ failed（触发失败，记录 fail_reason）
                 └──过期/撤单──→ cancelled（已撤单）/ expired（已过期）

market 单：创建即 open（现状不变，不经过 trigger_pending）
```

| 状态 | 前端展示 | 是否冻结资金 |
| --- | --- | --- |
| `trigger_pending` | 待触发 | 是（创建时冻结） |
| `open` | 交易中 | 是（沿用现状） |
| `closed` | 已完成 | 否（结算已释放） |
| `cancelled` | 已撤单 | 否（已解冻） |
| `expired` | 已过期 | 否（已解冻） |
| `failed` | 触发失败 | 否（已解冻） |
| `pending` | 保留历史含义（待开仓），新流程不使用 | — |

> **资金策略决策**：条件单创建时即冻结（复用 `freezeForOrder`），保证触发瞬间必然可按预设金额开仓；撤单/过期/触发失败按 `realCashPortion + bonusPortion` 全额解冻。缺点为长期挂单占用资金，因此限价单必须设置有效期（见 3.3.4）。备选方案（创建不冻结、触发时再校验）列入待确认项 Q2。

### 3.2 Web 下单面板

**布局**：在「下单」标题行右侧（与真实/模拟切换同一行或下一行）新增类型切换 Tab：`市价 | 限价 | 时间`，默认市价，沿用现有分段控件样式（`var(--bg-panel-2)` 底 + 选中 `var(--bg-panel)`）。

**控件按类型切换（带 150ms 淡入/高度过渡）：**

| 类型 | 追加控件 | 说明 |
| --- | --- | --- |
| 市价 | 无 | 现有逻辑不变 |
| 限价 | 触发价输入框（数字键盘 `inputMode=decimal`，后缀显示币种/品种单位）+ 有效期选择（默认 24 小时） | 输入框旁显示「当前价」与偏离百分比 |
| 时间 | 日期 + 时间选择（**精确到分**，`HH:mm`，不选择秒；系统按所选分钟的 `:00` 秒触发）+ 有效期自动 = 触发时间 | 展示「距触发 XX:XX」（时:分，不足 1 小时显示 `00:xx`），每分钟刷新 |

**提交按钮文案**：市价 →「看涨/看跌」；限价 →「限价看涨/限价看跌」；时间 →「定时看涨/定时看跌」（新增 i18n key，见 3.7）。

**校验规则（前端 + 后端双重校验）：**

| 编号 | 规则 | 提示 |
| --- | --- | --- |
| V1 | 金额：≥ 品种最低、≤ 最高、≤ 可用余额（含赠金规则） | 沿用现有提示 |
| V2 | 限价：触发价 > 0 且与最新价偏离 ≤ 20%（后端可配置） | 「触发价偏离当前价过大」 |
| V3 | 限价：看涨触发价应 ≥ 当前价，看跌应 ≤ 当前价（方向不符时提示但仍允许？→ 本期禁止，避免即时触发） | 「看涨触发价不能低于当前价」/ 反向同理 |
| V4 | 时间：所选分钟须晚于当前时间（即所选 `HH:mm:00` ≥ 当前时间 + 1 分钟），且 ≤ 当前时间 + 24 小时 | 「触发时间需晚于当前时间」 |
| V5 | 同一账号 + 品种的待触发条件单 ≤ 20 条 | 「条件单数量已达上限，请先撤销部分订单」 |
| V6 | 持仓时间（durationSeconds）仍按品种档位校验 | 沿用现状 |

**二次确认弹窗**：沿用现有确认弹窗，补充一行「订单类型 / 触发条件」；勾选「不再提示」逻辑不变。

### 3.3 触发引擎（后端核心）

新增 `ConditionalOrderService`（或并入 `TradeOrderService`），新增独立 Cron，与现有 `autoCloseExpiredOrders` 解耦。

#### 3.3.1 扫描

```ts
// 每秒执行，Redis 锁 cron:trade-order:conditional，与现有任务同模式
时间单：WHERE status='trigger_pending' AND order_type='time' AND trigger_time <= NOW() LIMIT 100
限价单：WHERE status='trigger_pending' AND order_type='limit' LIMIT 100
        → 按 stock_code 分组，批量取 Redis stock:quote:{resolvedCode}
```

#### 3.3.2 判定

- 时间单：`now >= triggerTime` 即触发；`triggerTime` 为所选分钟的整分（`:00` 秒），即分钟级定时。
- 限价单：`bull → latest >= triggerPrice`；`bear → latest <= triggerPrice`。
- 触发前复核（任一不满足 → 本轮跳过，保持待触发并记录日志；连续失败超阈值 → `failed`）：
  1. 品种仍上架（`ProductEntity.isActive`）；
  2. 行情新鲜（`SettlementPriceService.assertTradable`）；
  3. 非休市（`market_holiday`）；
  4. 用户未被禁交易（真实账户）；
  5. 同品种无进行中持仓（沿用 `ensureNoOpenOrder` 口径）——若存在冲突，本轮跳过、下一轮重试，不直接失败。
- **成交价 = 触发瞬间最新价**（不是触发价），随后 `openPrice=latest`、`openTime=now`、`expectedCloseTime=now+durationSeconds`、`entryChartTime` 由服务端取当前 K 线时间（不再依赖客户端）。

#### 3.3.3 幂等与并发

- 单实例：进程内 `jobRunning` 标志；多实例：Redis 锁（与现有任务一致）。
- 状态迁移必须原子化：
  ```sql
  UPDATE trade_orders SET status='open', open_price=?, open_time=?, expected_close_time=?, triggered_at=?, settle_status='pending'
  WHERE id=? AND status='trigger_pending';
  ```
  受影响行数 = 1 才继续（避免与用户撤单并发重复开仓）。
- 用户撤单同样使用 `WHERE id=? AND user_id=? AND status='trigger_pending'`，两方竞争只有一方成功，失败方返回 409。

#### 3.3.4 过期

- 限价单：`expireAt = createdAt + 有效期`（默认 24h，全局配置/品种配置可覆盖）。
- 时间单：触发后自然结束，无需过期；若创建后未触发且超过 `triggerTime + 24h`（异常兜底）→ 过期。
- Cron 扫描 `status='trigger_pending' AND expire_at <= NOW()` → `expired` + 全额解冻 + 推送通知。

#### 3.3.5 失败处理

`failed` 场景：触发时解冻/写库/开仓异常重试 3 次仍失败；品种下架；账户被禁；余额解冻异常等。写入 `fail_reason`（枚举：`product_inactive / trade_banned / market_closed / price_stale / internal_error`），全额解冻并推送通知。

### 3.4 K 线条件单标记（Web）

- 数据源：新增 `GET /trade/conditional-orders?accountType=&stockCode=`，仅返回该品种 `trigger_pending` 的条件单。
- 渲染（在 `CandleChart` 内新增 `conditionalOrders` prop，仅交易页传入）：
  - **限价单**：在 `triggerPrice` 画水平虚线（看涨 `--up`、看跌 `--down`），右轴价格标签显示「限价 52000.00」，线左端徽标「限价·看涨」。
  - **时间单**：在 `triggerTime` 画垂直虚线（落在可视时间窗内时），X 轴徽标显示触发时刻（`HH:mm`，按分钟定位）；若在窗口外，则在图表右上角列表式徽标展示「⏱ 12:30 看涨」。
  - **已触发**：条件单触发后立即转为正常持仓，**不再保留条件单标记**；由现有开仓标识逻辑接管——在触发瞬间最新价（`openPrice`）处绘制与市价单完全一致的开仓标识（虚线、光晕圆点、方向箭头、右侧价格标签、上方「▲看涨/▼看跌」徽标），并随持仓倒计时/结算结果正常展示。K 线无需为已触发条件单做特殊样式。
- **关闭按钮**：待触发标记右侧出现 16px 圆形 `×`（`pointer-events` 独立于 SVG），点击 → 撤单二次确认（受 3.8 设置控制，关闭确认时直接撤单）→ `POST /trade/order/:id/cancel` → 成功 toast + 刷新标记。
- 刷新：随持仓轮询（现有 3~5s 节奏）同步刷新，或撤单成功后局部移除。
- 交互冲突：标记层 `pointer-events-none`，仅 `×` 可点击，不影响十字光标与缩放。

### 3.5 持仓列表 / 历史订单 / 详情

**持仓中 Tab**：列表新增两列（或行内副标题）：
- 「类型」：市价 / 限价 / 时间；
- 「触发条件」：限价 `≥ 52000.00` / `≤ 48000.00`；时间 `12:30`（精确到分）；市价显示 `—`；
- 待触发条件单置于列表顶部（分组标题「待触发条件单」），状态列显示 `待触发`，操作列显示「撤单」；已触发单正常进入「交易中」。
- 状态标签：待触发（中性/品牌色）、交易中、已完成、已撤单、已过期、触发失败。

**历史订单 Tab**：新增「类型」「触发条件」列，状态过滤增加「已撤单 / 已过期 / 触发失败」。

**详情抽屉（OrderDrawer）**：
- 新增字段：订单类型、触发条件（价格或时间）、触发时间（`triggeredAt`）、撤单/过期原因、撤单时间；
- 待触发订单：底部主按钮为「撤单」（危险色描边），点击后按 3.8 设置决定是否弹二次确认；非待触发订单维持现有「再来一单/确认结果」。

### 3.6 后台管理

| 页面 | 改造点 |
| --- | --- |
| 用户详情 → 交易订单 | 列新增：订单类型、触发条件、触发时间、撤单原因；筛选增加订单类型/状态（含 trigger_pending/cancelled/expired/failed）；详情弹窗同步补字段 |
| 订单管理（历史） | 列新增：订单类型、触发条件、撤单/过期原因；筛选项新增「订单类型」「状态（待触发/已撤单/已过期/触发失败）」；顶部统计口径说明同步更新 |
| 交易监控（进行中） | 列表新增「订单类型」列与筛选；新增独立分组「待触发条件单」（只读展示，不参与结算操作） |
| 通用 | 状态/类型中文映射字典（现有 `orderStatusText/orderResultText` 旁）补充新值；订单号列建议加 `orderType` 小标签 |

> **后台撤单（本期实现）**：`POST /admin/orders/:id/cancel`，仅 `trigger_pending` 可撤，写 `cancel_reason='admin'`，解冻资金、记录操作人审计日志并向用户推送通知。

### 3.7 多语言

新增文案（中文 key，需补齐 17 种语言，沿用 `web/src/i18n/locales/<lang>/*.ts` 结构，预计放 `trade.ts`）：

`市价`、`限价`、`时间`、`订单类型`、`触发条件`、`触发价`、`触发时间`、`持有有效期`、`待触发`、`已触发`、`已过期`、`触发失败`、`撤单`、`撤单确认`、`一键撤单`、`确认撤销该条件单吗？`、`条件单已撤销`、`限价看涨`、`限价看跌`、`定时看涨`、`定时看跌`、`距触发`、`触发价偏离当前价过大`、`看涨触发价不能低于当前价`、`看跌触发价不能高于当前价`、`触发时间需晚于当前时间`、`条件单数量已达上限，请先撤销部分订单`、`触发时行情中断，稍后重试`。

验收要求：运行 i18n 审计脚本，`missing 0 / phBad 0`（日文汉字、品牌词 sameEn 除外）。

### 3.8 撤单二次确认设置（复用现有下单确认偏好体系）

现状：Web 端「下单确认」为纯本地偏好，定义在 [trade-prefs.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/web/src/lib/trade-prefs.ts)（`localStorage: jpm_web_order_confirm`，默认开启，`CustomEvent` 通知订阅者），入口有两处：
- 设置页 → 交易设置 →「下单确认」（每次确认 / 一键开仓）[SettingsPage.tsx](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/web/src/pages/SettingsPage.tsx#L250-L272)
- 交易页图表设置抽屉 →「下单确认」[TradePage.tsx](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/web/src/pages/TradePage.tsx#L1029-L1045)

**新增撤单确认偏好（与下单确认同构）：**

| 项 | 设计 |
| --- | --- |
| 存储 | `localStorage: jpm_web_cancel_confirm`，默认 `on`（弹窗）；关闭后为「一键撤单」 |
| 代码 | `trade-prefs.ts` 新增 `isCancelConfirmEnabled / setCancelConfirmEnabled / subscribeCancelConfirm`，事件名 `jpm-cancel-confirm-change` |
| 设置入口 | 与「下单确认」并排新增「撤单确认」（每次确认 / 一键撤单）；设置页与交易页图表设置抽屉两处同步 |
| 生效范围 | K 线条件单标记 `×`、持仓列表「撤单」、订单详情「撤单」、后台不受影响 |
| 交互 | 开启：弹「确认撤销该条件单吗？」（取消/确认）；关闭：点击即调撤单接口，仅以 toast 反馈结果 |
| 与下单确认关系 | 相互独立，可分别配置（下单每次确认 + 撤单一键撤单是合法组合） |
| 语言 | 新增 key：`撤单确认`、`每次确认`/`一键撤单`（`一键撤单` 新增），其余复用 |

> 说明：本期沿用现有本地偏好实现，不新增后端用户设置字段；若后续要求跨设备同步，再扩展 `PATCH /user/preferences`。

---

## 4. 数据库设计

### 4.1 表结构变更（复用 `trade_orders`，不新建表）

```sql
ALTER TABLE trade_orders
  MODIFY COLUMN status ENUM('pending','trigger_pending','open','closed','cancelled','expired','failed')
    NOT NULL DEFAULT 'pending' COMMENT '订单状态',
  ADD COLUMN order_type ENUM('market','limit','time') NOT NULL DEFAULT 'market' COMMENT '订单类型：市价/限价/时间' AFTER trade_type,
  ADD COLUMN trigger_price DECIMAL(18,6) NULL COMMENT '限价触发价' AFTER order_type,
  ADD COLUMN trigger_time DATETIME NULL COMMENT '时间单触发时刻（分钟级，写入时秒位固定为 00）' AFTER trigger_price,
  ADD COLUMN expire_at DATETIME NULL COMMENT '条件单有效期截止（限价单必填）' AFTER trigger_time,
  ADD COLUMN triggered_at DATETIME NULL COMMENT '实际触发时间' AFTER expire_at,
  ADD COLUMN cancel_reason VARCHAR(32) NULL COMMENT '撤单原因：user/expired/admin/risk',
  ADD COLUMN cancelled_at DATETIME NULL COMMENT '撤单/过期时间',
  ADD COLUMN fail_reason VARCHAR(64) NULL COMMENT '触发失败原因枚举';

CREATE INDEX idx_order_cond_time ON trade_orders (status, order_type, trigger_time);
CREATE INDEX idx_order_cond_price ON trade_orders (stock_code, status, order_type);
CREATE INDEX idx_order_cond_user ON trade_orders (user_id, account_type, order_type, status);
CREATE INDEX idx_order_expire ON trade_orders (status, expire_at);
```

**迁移落地方式**：在 [migration.service.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/migration/migration.service.ts) 的 `migrations[]` 追加一项，如 `{ name: '0xx-trade-order-conditional', sqls: [...] }`，启动时自动执行并记录到 `migrations` 表；禁止依赖 `synchronize`。

**兼容性**：存量订单 `order_type` 自动回填 `market`，`status` 取值不变；`duration_seconds` 仍必填（条件单同样需要，用户下单时选择）。

### 4.2 实体改造

`TradeOrderEntity` 增加上述字段与 `OrderType` 枚举；`status` 类型放宽为新枚举；`orderType` 加索引；不改现有价格/资金字段语义。

### 4.3 数据一致性

- 条件单创建：`insert`（状态 `trigger_pending`）+ 冻结（同一事务或先冻结后插入，失败回滚解冻）。
- 触发：原子 `UPDATE ... WHERE status='trigger_pending'` + 后续开仓字段写入；失败则回滚该次更新并记录重试次数（Redis 或 `updated_at` 计数）。
- 撤单/过期：原子更新状态 → 解冻（`realCashPortion + bonusPortion`，新增 `unfreezeForOrder`）→ 通知；解冻失败进入补偿队列（复用现有重试队列风格）。

---

## 5. 接口设计

### 5.1 创建订单（扩展）

`POST /trade/order`

```jsonc
{
  "stockCode": "XAUUSD",
  "stockName": "黄金",
  "tradeType": "bull",              // bull | bear
  "investmentAmount": 5,
  "durationSeconds": 30,
  "accountId": 123,
  "entryChartTime": 1732700000,
  "orderType": "limit",             // 新增，缺省 market
  "triggerPrice": 52000.00,         // orderType=limit 必填
  "triggerTime": "2026-11-27T12:30:00+08:00" // orderType=time 必填，分钟级（秒位固定 00），ISO 或 unix 秒
}
```

返回新增：`orderType/triggerPrice/triggerTime/expireAt/status=trigger_pending`。
错误码：`400 CONDITIONAL_PRICE_DEVIATION`、`400 CONDITIONAL_DIRECTION_INVALID`、`400 CONDITIONAL_TIME_INVALID`、`400 CONDITIONAL_LIMIT_REACHED`、`400 BALANCE_INSUFFICIENT`、`400 MARKET_CLOSED`、`400 PRICE_STALE`。

### 5.2 撤单（新增）

`POST /trade/order/:id/cancel` → `{ data: order, code: 0 }`

- 仅本人、仅 `trigger_pending`；并发冲突返回 `409 ORDER_STATUS_CHANGED`；
- 成功后 `cancelReason='user'`、`cancelledAt=now`，资金解冻；推送「条件单已撤销」。

### 5.3 条件单列表（新增，K 线用）

`GET /trade/conditional-orders?accountType=demo&stockCode=XAUUSD`

```jsonc
{ "data": [ { "id": 1, "orderNo": "TR...", "orderType": "limit", "tradeType": "bear",
  "triggerPrice": 48000, "triggerTime": null, "status": "trigger_pending",
  "investmentAmount": 5, "expireAt": "..." } ], "code": 0 }
```

### 5.4 列表与详情（扩展）

- `GET /trade/orders/page` 增加 `orderType`、`status` 支持 `trigger_pending/cancelled/expired/failed`；
- `GET /trade/orders/open` 保持仅 `open`（真实持仓）；待触发条件单通过 5.3 或 `orders/page?status=trigger_pending` 获取；
- `GET /trade/order/:id` 返回新增字段；
- `GET /trade/dashboard` 建议新增 `conditionalCount`（待触发数量），供 Tab 角标。

### 5.5 管理端（扩展）

- `GET /admin/orders` 增加 `orderType/status/cancelReason` 过滤与返回字段；
- `POST /admin/orders/:id/manual-settle` 不变（仅 open）；
- （本期实现）`POST /admin/orders/:id/cancel`：管理员撤销待触发条件单，`cancel_reason='admin'`，审计日志记录操作人。

---

## 6. 后端实现要点（伪代码）

```ts
// 创建
async createOrder(userId, dto) {
  const orderType = dto.orderType ?? 'market';
  ...现有校验（金额/休市/时长/禁交易/上架/演示开关/时长档位/stale）...
  if (orderType === 'limit') {
    validateTriggerPrice(dto.triggerPrice, currentPrice, dto.tradeType); // V2/V3
    validateNoDuplicateLimit(userId, accountType, dto);                  // 同价同向去重（可选）
  }
  if (orderType === 'time') validateTriggerTime(dto.triggerTime);        // V4
  if (orderType !== 'market') await ensureConditionalQuota(userId, ...); // V5
  const fundSplit = await accountService.freezeForOrder(...);            // 统一冻结
  const order = buildOrder({ ..., orderType, status: orderType === 'market' ? OPEN : TRIGGER_PENDING,
                             openPrice: orderType === 'market' ? currentPrice : null,
                             triggerPrice, triggerTime, expireAt, expectedCloseTime: market ? now+duration : null });
  return save(order);
}

// 触发任务（每秒，Redis 锁）
async triggerConditionalOrders() {
  const timeOrders = await repo.findPendingTimeDue(now, 100);
  const limitGroups = await repo.findPendingLimitsGroupedBySymbol();
  for (const group of limitGroups) {
    const quote = await getQuote(group.code);              // Redis
    if (!isFresh(quote)) continue;
    for (const order of matchPrice(group.orders, quote)) {
      await triggerOne(order, quote.price);
    }
  }
  for (const order of timeOrders) await triggerOne(order, await getQuote(order.code)?.price);
}

async triggerOne(order, price) {
  if (!price) return retryLater(order, 'price_stale');
  if (!(await canTrigger(order))) return retryLater(order, 'conflict');
  const affected = await repo.createQueryBuilder().update()
    .set({ status: 'open', openPrice: price, openTime: now, expectedCloseTime: addSeconds(now, order.durationSeconds),
           triggeredAt: now, entryChartTime: currentBarTime() })
    .where('id = :id AND status = :s', { id: order.id, s: 'trigger_pending' }).execute();
  if (affected.affected !== 1) return;                     // 已被撤单/其他实例处理
  notification.pushConditionalTriggered(order);
}
```

关键点：
- 所有条件单状态迁移走「条件更新 + 影响行数」；
- 触发时不重复扣款（创建时已冻结）；
- 触发失败不静默：写 `fail_reason`、解冻、推送；
- 复用 `SettlementPriceService.assertTradable` 与休市校验；
- 日志埋点：`trigger_latency_ms = triggeredAt - max(triggerTime, quoteBarTime)`，便于监控。

---

## 7. 风控与安全

| 项 | 规则 |
| --- | --- |
| 偏离限制 | 限价触发价与最新价偏差 ≤ 20%（后端常量/后台可配） |
| 方向限制 | 看涨不得低于现价、看跌不得高于现价（避免创建即触发） |
| 数量限制 | 单账号单品种待触发 ≤ 20 条；可扩展至全局 ≤ 50 |
| 有效期 | 限价单默认 24h，最长 7 天（配置项） |
| 频率 | 条件单创建与撤单共用现有接口限流（如有） |
| 权限 | 撤单/查询强校验 `userId`；管理端撤单需管理员角色 + 审计日志 |
| 行情异常 | 触发时 stale/断链 → 不成交、不失败，保持待触发并记录重试次数 |
| 防重放 | 触发与撤单均使用状态条件更新，天然防止重复开仓 |

---

## 8. 通知与审计

- 触发成功：复用 `notificationService.pushTradeOpened`，标题区分「限价单已触发」「时间单已触发」；
- 撤单成功 / 过期 / 触发失败：新增站内信 + 推送（多语言，按用户语言）；
- 审计字段：`triggeredAt/cancelledAt/cancelReason/failReason`，管理端可查；
- 监控指标：待触发总数、触发成功率、平均触发延迟、过期率、失败率（后台看板或日志聚合）。

---

## 9. 验收用例（可逐条验证）

### 9.1 下单面板

| ID | 前置 | 步骤 | 预期 |
| --- | --- | --- | --- |
| AC-01 | 登录、模拟账户、有余额 | 打开交易页 | 默认「市价」，无触发价/时间控件 |
| AC-02 | 同上 | 切到「限价」 | 出现触发价输入 + 有效期；看涨/看跌按钮文案变为「限价看涨/限价看跌」 |
| AC-03 | 同上 | 切到「时间」 | 出现精确到**分**的时间选择（无秒）；「距触发」按 `时:分` 展示（如 `00:12`），每分钟更新 |
| AC-04 | 限价、看涨 | 输入低于现价的触发价并提交 | 被拦截，提示「看涨触发价不能低于当前价」 |
| AC-05 | 限价 | 输入偏离 > 20% 的价格 | 提示偏离过大，不提交 |
| AC-06 | 时间 | 选择当前分钟或过去分钟 | 提示「触发时间需晚于当前时间」 |
| AC-07 | 限价、看涨、触发价 > 现价、金额合法 | 提交并确认 | 创建成功；持仓 Tab 顶部出现「待触发」；资金冻结增加（可用余额减少） |
| AC-08 | 待触发条件单 | 查看 K 线 | 现价上方出现限价水平虚线 + 标签 + `×` |
| AC-09 | 时间单 | 查看 K 线 | 对应分钟位置出现垂直虚线/徽标（显示 `HH:mm`） |
| AC-10 | 待触发条件单（撤单确认=开启） | 点击 K 线标记 `×` | 弹出「确认撤销该条件单吗？」；取消则无变化 |
| AC-11 | 同上 | 确认撤单 | 标记消失、列表移除、冻结资金全额退回（含赠金）、状态「已撤单」 |
| AC-12 | 待触发条件单（撤单确认=开启） | 在持仓列表点「撤单」→ 确认 | 同上，且二次确认只弹一次 |
| AC-13 | 条件单已触发 | 再次调用撤单 | 返回 409，前端提示状态已变化并刷新 |
| AC-14 | 限价单 | 行情达到触发价 | ≤ 2s 内转为「交易中」，开仓价=触发瞬间最新价，到期正常结算 |
| AC-15 | 时间单 | 到达所选分钟的整分 | 同上，触发时间误差 ≤ 2s，且不因秒级误差提前/延后到下一分钟 |
| AC-16 | 待触发限价单 | 超过有效期 | 自动「已过期」，资金解冻，收到站内信 |
| AC-17 | 真实账户 + 赠金 | 创建条件单 | 冻结按真实/赠金比例拆分；撤单后两部分均解冻 |
| AC-18 | 等待触发时切换「真实/模拟」 | 查看列表 | 两类账户条件单互不串扰 |
| AC-34 | 撤单确认=关闭 | 点击 K 线 `×` / 列表撤单 | 不弹确认，直接撤单成功并 toast |
| AC-35 | 条件单触发后 | 查看 K 线 | 条件单标记消失，触发价位置出现与市价单一致的完整开仓标识（方向箭头、价格标签、徽标），后续倒计时/结算展示一致 |

### 9.2 订单详情与列表

| ID | 步骤 | 预期 |
| --- | --- | --- |
| AC-19 | 打开待触发条件单详情 | 显示订单类型、触发条件、有效期；顶部「撤单」按钮可用 |
| AC-20 | 详情中撤单（确认开启/关闭各测一次） | 开启时弹确认；关闭时直接撤单；均变「已撤单」，字段齐全，列表同步 |
| AC-21 | 历史订单筛选「已过期/触发失败」 | 结果正确，展示触发条件与原因 |
| AC-22 | 市价单详情 | 类型显示「市价」，触发条件 `—`，无撤单按钮 |

### 9.3 后台管理

| ID | 步骤 | 预期 |
| --- | --- | --- |
| AC-23 | 用户详情 → 交易订单 | 出现类型/触发条件/触发时间列，数据与用户端一致 |
| AC-24 | 订单管理按「限价」筛选 | 仅返回限价单；已撤单/过期状态可筛 |
| AC-25 | 交易监控 | 新增订单类型列；进行中订单不混入待触发，待触发单在独立只读分组中展示 |
| AC-26 | 管理端撤单 | 状态变已撤单、解冻成功、审计记录操作人，用户收到撤销通知 |

### 9.4 兼容与回归

| ID | 步骤 | 预期 |
| --- | --- | --- |
| AC-27 | 旧客户端/APP 不传 `orderType` 下单 | 行为与现状完全一致 |
| AC-28 | 复审现有市价单全流程 | 下单、结算、盈亏、资金流水、通知无变化 |
| AC-29 | 多实例部署 | 条件单只触发一次（Redis 锁 + 条件更新） |
| AC-30 | 行情中断时触发 | 不成交、保持待触发、恢复后自动触发；日志有记录 |
| AC-31 | 后端重启 | 待触发条件单仍在，重启后继续扫描触发 |

### 9.5 多语言

| ID | 步骤 | 预期 |
| --- | --- | --- |
| AC-32 | 切换到泰语/阿语 | 新增文案全部本地化，无中文/英文残留；阿语 RTL 布局正常 |
| AC-33 | i18n 审计 | `missing 0 / phBad 0` |

---

## 10. 实施顺序（建议）

1. **DB 迁移 + 实体/DTO**：新增字段、枚举、索引；后端可启动（旧逻辑不受影响）。
2. **后端创建/撤单/触发/过期**：服务与两个 Cron；补 `unfreezeForOrder`；接口 5.1–5.5。
3. **Web 下单面板**：类型切换、控件、校验、提交参数、二次确认文案。
4. **Web 列表/详情/K 线**：字段、状态、撤单交互、标记渲染、触发后复用市价开仓标识；同时新增「撤单确认」偏好（`trade-prefs.ts` + 设置页 + 图表设置抽屉）。
5. **Admin 三处页面**：列、筛选、状态映射、详情。
6. **i18n 全量补齐 + 审计**。
7. **验收**：按第 9 章逐条执行，含多实例与断链场景。

---

## 11. 风险与待确认项

| 编号 | 事项 | 结论 / 建议 |
| --- | --- | --- |
| Q1 | 条件单创建即冻结 vs 触发时冻结 | **已确认：创建即冻结**，撤单/过期/失败全额解冻（含赠金部分） |
| Q2 | 限价有效期默认值与可配置粒度 | **已确认：默认 24h**，后台可按品种覆盖，最长 7 天 |
| Q3 | 是否允许同时存在多个同品种待触发单 | 建议允许（上限 20）；触发时若已有持仓则顺延重试 |
| Q4 | 触发价偏离阈值 | 建议 20%，做成后台配置常量 |
| Q5 | 待触发单是否进入「交易监控」 | **已确认：单独分组只读展示**，不参与结算操作 |
| Q6 | 后台撤单是否本期实现 | **已确认：本期实现**（含审计与通知） |
| Q7 | APP 端新状态映射 | 后端先保证缺省兼容；APP 需同步增加状态文案，否则展示原始值 |
| Q8 | 限价单跳过休市/断链的顺延策略上限 | 建议重试 3 次（间隔 5/15/45s）后保持待触发，直至有效期结束 |
| Q9 | 撤单二次确认默认状态 | 默认开启（与下单确认一致），可在设置页与交易页图表设置抽屉切换 |

---

## 12. 验证清单（交付前自检）

- [ ] 迁移在空库与存量库均可执行，重复启动不报错（`migrations` 表去重）
- [ ] 存量订单 `order_type=market`，页面展示正常
- [ ] 市价单全链路回归通过（AC-27/28）
- [ ] 条件单创建→触发→结算→通知端到端通过
- [ ] 时间单为分钟级：UI 无秒、后端 `trigger_time` 秒位为 00、整分触发
- [ ] 条件单触发后 K 线开仓标识与市价单完全一致（AC-35）
- [ ] 撤单二次确认开关在两处设置入口均生效，关闭后一键撤单（AC-34）
- [ ] 撤单与触发并发测试：仅一方成功，无重复扣款/重复开仓（AC-13/29）
- [ ] 断链、休市、停牌、禁交易、品种下架场景均有明确状态与提示
- [ ] 后台三个页面字段、筛选、状态映射一致
- [ ] 18 种语言审计通过（AC-33）
- [ ] K 线标记不遮挡、不拦截十字光标与缩放，RTL 正常
