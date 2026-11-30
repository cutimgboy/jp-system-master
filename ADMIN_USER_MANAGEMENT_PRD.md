# 管理后台 - 用户管理模块 功能需求文档

> 版本：v1.0（2026-11-03）
> 依据：前端 APP 已实现功能（开户流程、出入金、资产卡片、交易订单、赠金规则）+ 后端现有实体（users / user_accounts / trade_orders / deposit_records / bank_cards / user_identities）+ 《ACTIVITY_RULES_DECISIONS.md》《NEWBIE_ONBOARDING_PLAN_PRD.md》已定稿口径

---

## 1. 背景与目标

前端 APP 已实现：开户流程（国家→个人信息→就业→适用性→知识→身份→地址）、出入金流程、双账户资产体系（真实/模拟 + 赠金）、二元期权交易（bull/bear，92% 盈利率）、赠金活动体系（新手启航、邀请、签到等）。

现有管理后台（`admin/`）已具备：入金审核、订单管理、收款银行卡、身份信息、奖励设置、社区管理、消息管理。

本模块目标：**以用户为中心**，将现有分散的审核/查看能力整合进「用户管理」一级模块，并补齐开户信息落库管理、出入金银行信息、资产详情、资金历史、交易订单的用户维度视图。

## 2. 模块结构与导航调整

```
用户管理（一级导航）
├── 用户列表（总入口，含游客/注册用户筛选）
├── 用户详情（Tab 式聚合页）
│   ├── Tab1 开户信息管理
│   ├── Tab2 出入金银行信息
│   ├── Tab3 资产详情
│   ├── Tab4 资金历史
│   └── Tab5 交易订单
└── （保留）用户身份审核 → 并入 Tab1 的 KYC 审核区
```

导航调整建议：
- 现有 `/user-identities`（身份信息）页面逻辑并入「开户信息管理」，作为 KYC 审核区（待审核/已通过/已拒绝 三态），原菜单项可保留跳转或移除。
- 现有 `/order-management` 保留为**全平台订单总览**，用户维度订单视图见 Tab5；两处共用同一数据源 `/trade/orders` 与后台接口。
- 现有 `/deposit-review`（入金审核）保留为**跨用户待办**入口；用户详情 Tab4 中可看到该用户的入金审核状态并可快捷跳转。

## 3. 用户列表（总入口）

### 3.1 列表字段

| 字段 | 来源 | 说明 |
|---|---|---|
| 用户ID | users.id | |
| 注册账号 | users.phone / users.email | 展示主账号，副账号灰显 |
| 注册方式 | googleId / facebookId / phone / email 有无 | 标签：手机 / 邮箱 / Google / Facebook / 游客 |
| 昵称/头像 | users.nickname / avatar | |
| 实名状态 | user_identities.status | 未提交 / 待审核 / 已通过 / 已拒绝 |
| 开户进度 | user_account_profiles.currentStep | 未开始 / 进行中(第N步) / 已完成 |
| 账户状态 | users.status | 正常 / 禁用 |
| 真实账户净值 | user_accounts(real) 计算 | 余额+赠金，按币种展示 |
| 模拟账户余额 | user_accounts(demo).balance | |
| 累计入金 | user_accounts(real).totalDeposit | |
| 注册时间 | users.createTime | |
| 最近登录/交易时间 | 建议新增 lastLoginTime / lastTradeTime | 便于识别沉默用户 |

### 3.2 筛选与操作

- 搜索：用户ID / 手机号 / 邮箱 / 昵称 / 证件号（模糊）
- 筛选：注册方式、实名状态、开户进度、账户状态、注册时间区间、是否游客
- 操作：查看详情（进入用户详情页）、启用/禁用账号（二次确认 + 填写原因，写入操作日志）
- **游客口径**：游客数据仅存前端本地（localStorage），不入库；列表默认不展示游客，仅在用户端触发注册/登录后产生后台数据。

## 4. Tab1 用户开户信息管理

### 4.1 功能目标

前端开户流程（`/account-open`，8 步）目前仅存 localStorage 草稿，后端无落库。本 Tab 需要展示完整开户资料并支撑 KYC 审核。

### 4.2 前置条件（后端补齐）

新增 `user_account_profiles` 表（一用户一档），字段与前端 `AccountOpenData` 对齐：

| 分组 | 字段 |
|---|---|
| 国家与合规 | country（居住国）、nationality（国籍）、acceptNotUs、acceptPrivacy、acceptNotPep、inviteCode |
| 个人信息 | fullName、birthDate（年满18校验留痕）、语言偏好 |
| 就业信息 | employmentStatus（受雇/自雇/待业/退休/学生）、industry、jobTitle、sourceOfFunds、companyName |
| 适用性评估 | investAnswers（题目id→选项value JSON）、评估结论（通过/需人工复核） |
| 知识评估 | knowledgeAnswers（两题、默认选证券）、是否全部正确 |
| 身份验证 | idType、idNumber、idFront/idBack 图片、是否跳过、审核状态 |
| 地址验证 | detailAddress、city、zipCode、addressProof 图片、是否跳过、审核状态 |
| 流程状态 | currentStep、completedTime、draftUpdateTime |

提交时机建议：每步完成即 PATCH 增量上报（对应前端已有草稿持久化逻辑），`done` 步标记完成。

### 4.3 页面功能

1. **资料总览**：按上述分组分区展示；图片字段（证件正反面、地址证明）支持点击放大预览。
2. **KYC 审核区**（整合现有身份审核）：
   - 待审核列表：证件照 + 手持照（user_identities.selfieImage）+ 证件号
   - 操作：通过 / 拒绝（必填拒绝原因，推送给用户）、备注
   - 审核通过后：用户方可发起出金申请（与既定规则一致：需先通过身份审核才能发起出金）
3. **评估结果查看**：适用性/知识评估作答明细只读展示，风险等级标记。
4. **信息修改**：本期所有资料字段**只读**，不做后台编辑（合规留痕考虑）；如需修正引导用户重新提交。
5. **操作日志**：记录审核人与审核时间。

## 5. Tab2 出入金银行信息

### 5.1 用户银行卡列表

数据源：`bank_cards`。

| 字段 | 说明 |
|---|---|
| 银行名称 bankName | |
| 账户名称 accountName | 与实名姓名一致性自动比对，不一致标黄提示 |
| 账户号码 accountNumber | 脱敏展示（尾4位），点击查看完整（需权限） |
| SWIFT 代码 | 可空 |
| 状态 | 正常 / 禁用 |
| 添加时间 | |

操作：启用/禁用、删除（软删 + 二次确认 + 原因）、查看该卡关联的入金/出金记录。

### 5.2 系统收款银行卡

现有「收款银行卡」页面（`/bank-cards`，system_bank_card，同一时间只启用一张）挂入本 Tab 作为独立区块或保留一级菜单；入金单据中已快照系统收款账户三方信息（deposit_records.systemBankName 等），支持从入金记录反查。

### 5.3 出金银行信息（后端补齐）

新增 `withdraw_records` 表（本期出金流程不含正式打款，但银行信息与申请记录需落库管理）：

| 字段 | 说明 |
|---|---|
| userId、amount、currency | 出金金额（按 USD 计，展示精确 2 位） |
| bankCardId + 收款账户快照 | 银行/户名/卡号（取用户卡快照，防后续改卡影响） |
| status | 待审核 / 审核通过 / 已打款 / 已拒绝 / 失败解冻 |
| lockedExchangeRate | 操作时点锁定汇率（6位精度） |
| reviewerId、reviewTime、remark | 审核留痕 |
| failReason、unfrozenTime | 拒绝后资金解冻记录 |

> 注意：本期活动**不包含**正式出金的申请、审核、打款、回执及失败解冻流程的实际启用；本表结构与页面先行支持，按后台开关灰度放开。

## 6. Tab3 用户资产详情

### 6.1 展示内容（双账户隔离展示）

数据源：`user_accounts`（demo/real 两行）。**真实账户与模拟账户严格隔离，不得交叉汇总。**

| 区块 | 字段 |
|---|---|
| 真实账户 | 余额 balance、冻结 frozenBalance、可用 = balance - frozen、币种 currency |
| 赠金（真实账户） | 已解锁赠金、冻结赠金、待解锁赠金（需新增字段，见 6.2） |
| 净资产 | 真实余额 + 已解锁赠金（按前端资产卡片公式，最终展示精确 2 位小数） |
| 累计项 | totalDeposit / totalWithdrawal / totalProfit / totalLoss、净盈亏 |
| 模拟账户 | 模拟余额、模拟盈亏、模拟订单统计（仅对应模拟任务口径） |

### 6.2 后端补齐：赠金字段

- `user_accounts` 增加：`bonusUnlocked`（已解锁赠金）、`bonusFrozen`（冻结中赠金）、`bonusDeducted`（累计已扣赠金）。
- **持有规则校验器**：每 1 USD 真实资金最多支撑 4 USD 已解锁赠金（4×B≥C）；下单等比例冻结/扣减赠金，后台展示当前校验状态（达标/需降级），并保留规则触发记录。
- 赠金明细列表沿用前端口径：入账与扣除两类记录，扣除记录红色标识（详见资金历史）。

### 6.3 后台操作（高危，需双人复核）

| 操作 | 说明 |
|---|---|
| 人工调账（真实余额 ±） | 必填原因 + 二级审批 + 资金流水留痕，仅超管角色可用 |
| 赠金发放 | 关联活动来源（新手/邀请/签到/补偿），写入赠金入账流水 |
| 赠金扣减 | 按等比例规则或人工补偿场景，写入赠金扣除流水 |
| 冻结/解冻 | 风控场景手动冻结账户资金，需原因 |

### 6.4 汇率口径

- 展示币种按后台定时任务更新的固定汇率换算（精度 6 位），资产最终展示 2 位小数。
- 入金审核、领取、返佣、提款均**锁定操作时点汇率**，历史记录展示锁定汇率值；无有效汇率时使用后台最后一次配置汇率。

## 7. Tab4 用户资金历史

### 7.1 统一资金流水

后端新增 `fund_flow_records`（所有资金变动单一事实来源，替代散落查询）：

| 字段 | 说明 |
|---|---|
| userId、accountType | demo/real 隔离 |
| bizType | deposit 入金 / withdraw 出金 / bet_freeze 下注冻结 / bet_settle 结算返还 / profit 盈利 / loss 亏损 / bonus_in 赠金入账 / bonus_deduct 赠金扣除 / rebate 返佣 / activity_reward 活动奖励 / adjust 人工调账 |
| direction | in / out |
| amount、currency | 金额与币种 |
| balanceBefore / balanceAfter | 变动前后余额快照 |
| refType、refId | 关联业务单号（订单/入金单/活动记录） |
| lockedRate | 操作时点锁定汇率（涉及换算时） |
| status | 成功 / 处理中 / 失败（与前端 fund-records 状态口径一致） |
| operatorId | 人工操作时记录 |

### 7.2 页面功能

- 筛选：业务类型（复选）、账户类型、时间区间、金额区间、状态
- 列表：时间、类型、金额（+/− 与红绿）、变动后余额、关联单号（可跳转详情）、状态、操作人
- 明细弹窗：完整字段 + 关联对象快照（如入金凭证图、订单结算结果）
- 导出 CSV（受权限控制，导出行为写审计日志）
- **活动口径对齐**：
  - 有效交易口径 = 计入平局、赠金出资、混合出资；撤销/异常交易不计入；
  - 返佣记录按周（客损×15%）结算，展示 待结算/已审核/已发放 三态，拒绝/冲正金额不计入页面统计。

## 8. Tab5 用户交易订单

### 8.1 数据源与字段

数据源：`trade_orders`（全平台订单管理页共用）。

| 字段 | 说明 |
|---|---|
| 订单ID、账户类型 | demo / real |
| 品种 stockCode/stockName | |
| 方向 tradeType | 看涨 bull / 看跌 bear |
| 本金 investmentAmount | 全单本金口径 |
| 盈利率 profitRate | 默认 92% |
| 状态 status | pending / open / closed / cancelled |
| 结果 result | win / loss / draw（平局计入统计分母） |
| 开仓价 openPrice / 平仓价 closePrice | 6 位小数 |
| 盈亏 profitLoss | 盈利 = 本金×92%，亏损 = -本金，平局 = 0 |
| 出资来源（新增） | real_cash / bonus / mixed（对应有效交易口径判定） |
| 赠金扣减额（新增） | 亏损时按比例扣减的赠金金额 |
| 返佣（新增） | 关联返佣单金额与结算状态 |
| durationSeconds、openTime / closeTime / expectedCloseTime | 报价失效场景：以最后更新价位为基准结算，不延期不回退，标记 `price_stale` |

### 8.2 页面功能

- 筛选：账户类型、品种、方向、状态、结果、时间区间、出资来源
- 详情：K线快照（开平仓时点）、结算明细（真实/赠金出资金额拆分、盈亏拆分、赠金扣减明细）
- 操作：
  - **异常订单标记/撤销**（风控）：撤销订单不计入有效交易与活动统计，需原因 + 审计
  - 手动结算补偿（报价断联等场景，超管权限）
- 导出：按用户导出订单明细
- 与活动统计联动视图：该用户的胜率（满 20 笔才展示，平局计入分母）、本周有效交易笔数、客损与返佣预估。

## 9. 后端新增/改造清单

| 项 | 类型 | 说明 |
|---|---|---|
| user_account_profiles | 新表 | 开户流程落库（8 步数据 + 进度） |
| withdraw_records | 新表 | 出金申请与银行信息快照（本期开关灰度） |
| fund_flow_records | 新表 | 统一资金流水 |
| user_accounts 加列 | 改造 | bonusUnlocked / bonusFrozen / bonusDeducted / lastTradeTime |
| trade_orders 加列 | 改造 | fundSource / bonusDeducted / priceStale 标记 |
| /admin/users 接口组 | 新增 | 列表/详情/禁用/调账/赠金操作（含分页筛选） |
| /admin/users/:id/flows | 新增 | 用户维度资金流水 |
| /admin/users/:id/orders | 新增 | 用户维度订单（可复用现有 admin-order.controller 扩 userId 参数） |
| 前端开户步进上报 | 新增 | 每步完成 PATCH /user/account-profile |
| 审计日志 audit_logs | 新表 | 后台所有写操作（调账/审核/禁用/导出）留痕 |

## 10. 权限与安全

1. 角色建议：超管（全部）、财务（资产/调账/出入金审核）、运营（资料/订单只读 + 审核复核）、客服（只读 + 备注禁止敏感字段）。
2. 高危操作（调账、赠金发放/扣减、禁用账号、导出）均需：二次确认 + 原因必填 + 审计日志；调账需二级审批。
3. 敏感信息脱敏：手机号/邮箱/银行卡号/证件号默认脱敏，点击查看完整需独立权限并留痕。
4. 证件图片仅 HTTPS + 权限内可访问，禁止外链直出。
5. 所有列表默认按注册时间倒序，分页上限 100/页。

## 11. 分期建议

| 阶段 | 内容 |
|---|---|
| P0 | 用户列表 + 用户详情聚合页；Tab1 开户信息展示（含 profiles 落库）；Tab2 银行卡管理；Tab3 资产展示（含现有字段）；Tab5 订单查询（复用现有订单接口） |
| P1 | fund_flow_records 统一流水 + Tab4；赠金字段与持有规则校验展示；KYC 审核并入 Tab1；订单异常标记 |
| P2 | 出金管理（withdraw_records + 审核 UI，随出金流程开关启用）；调账二级审批；返佣三态联动；胜率/客损运营视图 |

---

## 附：与前端功能的对应关系

| 前端功能 | 后台支撑点 |
|---|---|
| 开户流程 8 步 + 草稿 | Tab1 资料展示 + profiles 增量上报 |
| 入金（银行卡转账 + 凭证上传） | Tab4 入金流水 + 现有入金审核 |
| 提现流程（身份校验 → 金额） | Tab2 出金银行信息 + withdraw_records |
| 资产卡片（真实/模拟隔离、赠金公式） | Tab3 资产详情 |
| 增金明细（入账/扣除） | Tab3 赠金区块 + Tab4 bonus 流水 |
| 持仓页/订单详情（bull/bear、倒计时结算） | Tab5 订单查询与管理 |
| 资金记录页（全部/入金/提现/交易） | Tab4 统一流水（口径一致） |
| 新手/邀请/签到活动 | Tab4 activity_reward 流水 + Tab3 赠金来源标记 |
