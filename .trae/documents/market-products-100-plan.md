# 行情管理：补充 100 个品种信息 + 交易配置 + 行情数据，打通前后端对接

## Context

- admin 行情管理三个页面（品种信息管理 / 品种交易配置 / 品种行情数据）前端已按 `GET /admin/market/instruments`、`GET /admin/market/trading-configs`、`GET /admin/market/quotes` 发起请求，但后端无这些接口，页面全部回退到本地 mock（仅 5 条演示数据）。
- APP 市场页行情走 `GET /api/products/quotes`（MockQuoteService），交易配置走 `GET /api/products/:code/trading-config`（后端无此接口，回退本地兜底）；APP 本地 mock 品种共 **59** 个（Crypto 15 / 股票 16 / 指数 10 / 商品 7 / 外汇 11），带真实基准价。
- 后端 `products` 表为空（仅测试残留 TESTX），`trading_settings` 为空；行情生成器 `MOCK_QUOTE_DATA=true`，但 `DISABLE_QUOTE_INIT=true` 导致 QuoteService 初始化被整体跳过（含模拟行情生成）；且现有模拟初始价按类型随机生成（如 BTC 随机 1w~6w），不真实。
- 目标：落库 ~100 个品种（与 APP 59 个对齐 + 扩充至 100），含交易配置；行情按真实基准价持续流动；补齐 admin/APP 对接接口。

## 实施步骤

### 1. 实体扩展（TypeORM synchronize 自动加列）
- `backend/src/cfd/entities/product.entity.ts`：新增
  - `base_price` decimal(20,8) nullable，品种基准价（行情初始化用）
  - `icon` varchar(16) nullable，品种图标（emoji，APP 市场列表用）
- `backend/src/cfd/entities/trading-settings.entity.ts`：新增
  - `payout_rate` decimal(5,2)（基础赔率 %，如 92）
  - `min_investment` / `max_investment` decimal(12,2)
  - `duration_options` text（JSON 数组，如 [15,30,60,180,300,600,900,1800]）
  - `default_duration` int
  - `quote_source` varchar(50)
  - `risk_limit` decimal(12,2) nullable

### 2. 种子数据脚本 `backend/scripts/seed-products.js`（node + mysql2，执行一次）
- **品种清单 ~100 个**：
  - 保留 APP mock 全部 59 个 code（BTC/ETH/...、AAPL/TSLA/...、US500/NAS100/...、XAUUSD/...、USDJPY/...），基准价/小数位与 APP mock 一致，保证 APP 端无缝切换真实数据；
  - 扩充 ~41 个：更多美股（NFLX 之外的 V/MA/JNJ/WMT/XOM 等）、外汇货币对（NZDUSD/EURJPY/GBPJPY 等）、加密（ATOM/XLM/ETC 等）、指数（EUSTX50/SPX/HSI 等）、商品（XPTUSD/XPDUSD/咖啡等），用真实市场近似价。
- `products` 字段：order_num/type（'Crypto','股票','指数','商品','外汇'）/code/trade_code/name_cn/name_en/name_vn/currency_type('USD')/margin_currency/decimal_places/bid_spread/ask_spread/contract_size/min_price_change/fixed_leverage/trading_hours/is_active=1/sort_order/base_price/icon/market/company_name。
  - 点差按类型：如 Crypto bid/ask 0.5~1%以内、外汇 0.0001 级别、指数按小数位；小数位沿用 APP mock 的 decimals（SHIB 8 位等）。
  - 删除 TESTX 测试残留。
- `trading_settings` 同步插入 100 条：code/type/三语名/decimal_places/bidSpread/askSpread/contractSize/minPriceChange/fixedLeverage/tradingHours + 新增的 payout_rate=92、min_investment=1、max_investment=5000、duration_options、default_duration=30、quote_source='模拟行情源'、risk_limit=3000。
  - 注意：trading_settings 列名为 camelCase（nameCn/bidSpread...），products 为 snake_case，执行前 SHOW COLUMNS 复核。
- 脚本幂等：`INSERT ... ON DUPLICATE KEY UPDATE`（products.code、trading_settings.code 唯一）。

### 3. 行情生成器改造
- `backend/src/quote/quote.service.ts`：
  - `onModuleInit`：`MOCK_QUOTE_DATA=true` 时始终启动 `startMockDataGeneration()`（`DISABLE_QUOTE_INIT` 仅用于跳过真实 alltick WS 连接）；
  - `startMockDataGeneration()` 初始价改为优先 `product.basePrice`（无则回退类型随机）。
- `backend/src/quote/services/mock-quote.service.ts`：`initializePrices()` 同样优先 `basePrice`；`buildQuote` 保留现有逻辑（已在用 products 表 + 点差）。

### 4. 新增接口
- **新文件 `backend/src/admin/admin-market.controller.ts`**（仿 `admin-order.controller.ts`：JwtAuthGuard+RolesGuard+@Roles('admin')，注册进 `admin.module.ts`）：
  - `GET /admin/market/instruments`：products LEFT JOIN trading_settings → `{id, symbol, category('commodity'|'forex'|'crypto'|'index'|'stock'), icon, sortOrder, tradingEnabled(isActive && 配置存在), holidayStatus:'none', names:{'zh-CN',en}, updatedAt}` + 详情字段（nameVn/descriptionCn/companyName/market/website/basePrice/点差等）。
  - `GET /admin/market/trading-configs`：trading_settings → `InstrumentTradingConfig` 形状 `{symbol, enabled, payoutRate, payoutTiers:[], riskParams:{0,0,0}, effectiveMode:'immediate', updatedAt, updatedBy:'system', durationOptions, minInvestment, maxInvestment, defaultDurationSeconds, priceDecimals, quoteSource, staleAlert:false, quoteStaleSeconds:30, orderCutoffSeconds:5, settlementPrice:'last', allowBonus:true, allowDemo:true}`。
  - `GET /admin/market/quotes`：逐品种读 Redis `stock:quote:{code}`（RedisService.getStockQuote）→ `QuoteSnapshot` 形状 `{symbol, name, tradeStatus(crypto=trading/其余工作日判断), bid=sale_price, ask=buy_price, dayChangePct(对比 base_price), source, updatedTime, intervalMs, status(live/stale 按更新时间), latencyMs, delayStatus}`。
- **APP 对接**：`backend/src/cfd/controllers/product.controller.ts` 新增 `GET /api/products/:code/trading-config` → 前端 `TradingConfig` 形状 `{code, symbol, enabled, payoutRate(%数字), payoutTiers:[{minAmount,rate}], expiryOptions, defaultDuration, minAmount, maxAmount, riskLimit, decimals, quoteSource, quoteStale:false, tradingOpen(crypto 恒 true / 其余工作日判断), tradingHours:[{days,sessions}]}`。

### 5. 前端无需改动
- admin 三个页面已有 fetch + extractData 逻辑，接口就绪后自动脱离 mock 兜底；
- APP `fetchTradingConfig` 已带结构校验，接口返回约定形状即生效。

## 验证
1. backend watch 重启：确认 synchronize 加列成功、日志出现「已初始化 N 个产品的模拟数据」。
2. curl：`/api/products`（100 条）、`/api/products/quotes?type=Crypto`、`/api/products/BTC/trading-config`；带 admin token 调 `/admin/market/instruments|trading-configs|quotes`。
3. node 读 Redis `stock:quote:BTC` 确认逐秒刷新且价格在真实基准价附近。
4. 下单结算链路复测：APP 用 BTC 真实品种下单 → 到期自动结算 → 盈亏/资产联动正常（getCurrentPrice 走 Redis quote）。
5. 浏览器回归：admin 行情管理三页显示 100 个品种真实数据；APP 市场页行情来自后端、交易页配置来自接口。
