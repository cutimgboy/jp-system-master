# 出入金全链路串联：APP 发起 → 后台审核 → 资产/记录/明细同步

## Context

后端出入金主干已存在：`deposit_records`（APP 创建→status=0 待审核→PUT /deposit/:id/review 审核联动 REAL 账户 balance/totalDeposit）、`withdrawal_records`（APP POST /withdraw 冻结资金→GET /admin/reviews/withdrawals + :id/approve|reject，通过减冻结加累计出金、驳回解冻退回）、`user_accounts` 资产字段（balance/frozenBalance/totalDeposit/totalWithdrawal，记账币种 VND）。

缺口：
- **无资金流水表**：资金明细只能靠 mock。FundFlowTab 调 `GET /admin/users/:id/flows`（接口不存在）；资产管理-资金明细页纯 mock。
- **入金审核页**（/reviews/deposit，DepositReview.tsx）调 `GET /deposit/acquiring-records` 不存在 → 回退 mock；补账/退款/拒付按钮纯本地。
- **出金审核页**（/reviews/withdraw）列表接口已通，但通过/拒绝按钮纯本地 setState。
- **资产管理-出入金记录页**纯 mock（后端已有 GET /deposit/all 与 GET /admin/reviews/withdrawals 可用）。
- **用户详情-出入金银行信息 tab** 调 `GET /admin/users/:id/deposits`、`GET /admin/users/:id/withdrawals` 不存在（bank-cards 接口已存在）。

## 实施步骤

### 1. 新增资金流水实体 + 写入挂钩
- 新实体 `backend/src/user/entities/fund-flow.entity.ts`（表 fund_flows）：id、userId、accountType(real/demo)、flowNo（FF+时间戳+随机）、flowType(deposit/deposit_makeup/withdrawal_apply/withdrawal_approved/withdrawal_rejected/trade_open/trade_win/trade_loss/trade_draw/bonus/adjust)、direction(in/out)、amount decimal(18,2)、currency('VND')、balanceAfter、relatedNo、status、remark、createdAt（TypeORM synchronize 建表）。
- 写入挂钩（在各资产变动的同一事务后落一条流水，记录 balanceAfter）：
  - [account.service.ts](file:///Users/liujiajun/Desktop/JPMTrading/JP-system-master/backend/src/user/services/account.service.ts)：settleProfitOrder→trade_win(+profit)、settleLossOrder→trade_loss、settleDrawOrder→trade_draw(0变动解冻)、freezeBalance 由 TradeOrderService 开仓后补记 trade_open（关联订单号）；新增内部方法 `recordFlow(...)`。
  - deposit.service.ts review(status=1)→deposit 入账流水（关联 deposit 单号）；补账 action 同。
  - withdrawal.service.ts：创建申请→withdrawal_apply（冻结，direction=out + status 冻结）；approve→withdrawal_approved；reject→withdrawal_rejected。
- 回填脚本 `backend/scripts/backfill-fund-flows.js`：按时间序从已结算 trade_orders、deposit_records(status=1)、withdrawal_records 重建历史流水（先清空 fund_flows 再全量重建，幂等）。

### 2. 后端新增接口
- **fund-flow**（新模块或挂 admin）：`GET /admin/users/:id/flows?page=&limit=`（FundFlowTab 契约：流水号/账户/类型/方向/金额USD/记账金额/记账币种/变动后余额USD/关联单号/状态/时间）；`GET /admin/fund-flows?flowType=&userId=&page=&limit=`（资金明细页，分页+汇总统计）。
- **deposit**（扩展 deposit.controller，均 admin）：
  - `GET /deposit/acquiring-records?page=&limit=&status=`：deposit_records LEFT JOIN users/bank_cards 映射为 DepositReview 页的 AcquiringDeposit 契约（orderNo、userNickname/Phone、amountVnd/Usd 按汇率折算、卡尾号/发卡行、threeDs、gateway='模拟收单网关'、callbackTime、status 映射：0→pending、1→auto、2→failed，退款项见下）。
  - `POST /deposit/:id/actions`：body {action: makeup|refund|chargeback, reason}。makeup=补账（status 0/credit_failed→1，走现有 review 联动加资产）；refund=退款（status→3 已退款，若已入账则扣回 balance/totalDeposit 并记流水）；chargeback=拒付（status→4，留痕+记流水，不改资产，remark 标记风控）。
  - `GET /admin/users/:id/deposits`、`GET /admin/users/:id/withdrawals`：BankTab 所需（按 userId 查两表，映射其期望字段）。
- **withdrawal**：复用现有 approve/reject，不动。

### 3. Admin 页面接线（沿用 apiClient+extractData+catch 回退模式，加 MockFallbackBanner）
- **DepositReview.tsx**：接 `GET /deposit/acquiring-records`（分页/状态筛选参数透传）；补账/退款/拒付按钮调 `POST /deposit/:id/actions`，操作后刷新列表与统计；查看详情弹窗用真实记录。
- **WithdrawReview.tsx**：通过/拒绝调 `POST /admin/reviews/withdrawals/:id/approve|reject`（带 remark），成功后刷新；确认弹窗保留。
- **DepositWithdrawRecords.tsx**：入金 tab→`GET /deposit/all?status=&page=&limit=`；出金 tab→`GET /admin/reviews/withdrawals`；字段映射 + 分页。
- **FundFlowDetails.tsx**：接 `GET /admin/fund-flows`（类型筛选/分页/汇总）。
- **FundFlowTab.tsx**：接口就绪即生效（已在调 /admin/users/:id/flows），核对字段映射。
- **BankTab.tsx**：deposits/withdrawals 接口就绪即生效。
- **AssetOverview.tsx**：已用真实 /admin/users 汇总；核对出入金合计是否体现，缺则补「累计入金/累计出金」卡片（取 totalDeposit/totalWithdrawal 合计）。

### 4. APP 端
已走真实接口（GET /bank-card/list、POST /deposit、POST /withdraw），不改代码，仅回归验证。

## 验证
1. `tsc --noEmit`（backend/admin/frontend）。
2. 执行回填脚本，确认 fund_flows 有历史数据。
3. curl：/deposit/acquiring-records、/deposit/:id/actions、/admin/fund-flows、/admin/users/:id/flows|deposits|withdrawals。
4. 全链路：APP 用户(80000000)用 Visa 卡发起充值 → admin 入金审核「补账」→ REAL 账户 balance/totalDeposit 增加、出入金记录/资金明细/用户详情资金历史同步出现；发起提现 → admin 出金审核「通过」（frozen→totalWithdrawal）/「拒绝」（解冻退回），各页刷新可见。
5. 浏览器回归：审核管理两页、资产管理三页、用户详情三个 tab。
