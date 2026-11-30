# 管理后台测试数据清理方案（JP-system / jp_system 库）

> 状态：**已执行完毕（2026-11-17，本地 dev）**。共删 19,442 行（dry-run 19,391 + 执行期新增/系统级残留）、36 表 TRUNCATE 自增重置、uploads 79 文件清理、Redis 10 键清理、白名单 27 表前后对比无变化 PASS。备份：/tmp/jp_cleanup_backup_20261117/（mysqldump 全量 + uploads tar）；回滚：影子表 t_bak_20261117_*。执行记录见 scripts/clean-test-data/execute-report.md。
> 强制原则：先确认环境 → 先盘点 dry-run → 白名单保护配置 → 按 userId 级联清理业务 → 统计归零重建 → 备份可回滚。

---

## 1. 影响面分析

| 层 | 内容 |
|---|---|
| 数据库 | 单库 `jp_system`（MySQL），70 张表；另有 `*_archive` 空归档表（push_records_archive 等 4 张，随主表同步清理） |
| Redis | 告警去重/队列（alert:*）、心跳（alert:heartbeat）、限流（alert:ratelimit:*）、用户会话/token、行情缓存、排行榜缓存（需按 key 前缀盘点后归类） |
| 对象存储/本地文件 | KYC 证件照与自拍照（user_identities 图片 URL）、入金凭证（deposit_records）、导出对账单文件（导出记录表关联路径）、聊天图片 |
| 定时任务水位 | 用户生命周期 DS（user_lifecycle_ds）、流失预警 DS（churn_alert_ds）、返佣周期（rebate_records.week_label）、挑战/新手任务 period_key、审批 SLA 扫描（approval:timeout:* 去重键） |
| 数仓/埋点 | event_track_di（埋点 DI 表）、user_lifecycle_ds、churn_alert_ds、weekly_leaderboard_snapshots、leaderboard |
| 队列 | Redis alert:queue/alert:retry（通知，业务消息队列目前为 Redis list，按队列名清空） |

## 2. 数据字典与依赖图（核心关联）

```
users(id, inviteCode/inviterId 邀请关系)
 ├─ user_accounts(user_id)          钱包余额/冻结/累计入出金盈亏
 │   ├─ fund_flows(user_id, related_no→订单号/出入金单号)
 │   └─ bonus_flow_records(user_id) 赠金流水
 ├─ user_identities(userId)         KYC（含证件图片 URL）
 ├─ bank_cards(user_id)             银行卡
 ├─ user_login_logs(user_id) / user_operation_logs(user_id)
 ├─ deposit_records(userId) / withdrawal_records(user_id)
 │   └─ payment_channel_logs(渠道操作日志，配置侧)
 ├─ trade_orders(user_id, order_no)
 ├─ rebate_records(inviter_id) / rebate_freezes / rebate_configs(userId 可空=全局默认)
 ├─ checkin_records/claims, newbie_task_claims, challenge_task_claims, invite_reward_claims, reward_claims (user_id)
 ├─ user_messages, push_records, sms_records, email_records (user_id)
 ├─ service_chat_conversations(userId) → service_chat_message
 ├─ feedback_records(user_id) → feedback_replies
 ├─ user_interaction_events, user_lifecycle_ds(user_id), churn_alert_ds(user_id), event_track_di(user_id)
 └─ admin_approvals(业务单号 targetId，审批对象为业务数据)
配置侧（无用户依赖）：payment_channels / trading_settings / exchange_rates(+logs) / campaign_configs /
 rebate_configs(NULL=默认) / funds_reject_reasons / deposit_feed_config / push_templates /
 registration_country_config / market_holiday / learn_* / service_quick_replies / system_configs /
 crypto_info / stock_info / hot_trade_configs / market_push_configs / community_settings / notify_configs
权限侧：admin_accounts / admin_roles
```

## 3. 清理清单（按 userId 集合 + 单号级联，硬删为主）

> 预计行数 = dev 库当前快照（information_schema 估算 + 精确 COUNT 待 dry-run）。

**第 1 批 — 交易与结算（依赖 fund_flows.related_no）**
| 表 | 条件 | 行数(约) | 方式 |
|---|---|---|---|
| trade_orders | user_id IN (:uids) | 193 | 硬删 |
| rebate_records | inviter_id IN (:uids) | 3 | 硬删 |
| rebate_freezes | user_id IN (:uids) | 0 | 硬删 |

**第 2 批 — 出入金**
| deposit_records | userId IN (:uids) | 60 | 硬删（凭证文件同步删） |
| withdrawal_records | user_id IN (:uids) | 39 | 硬删 |

**第 3 批 — 资金（先删流水再清账户）**
| fund_flows | user_id IN (:uids) | 492 | 硬删 |
| bonus_flow_records | user_id IN (:uids) | 137 | 硬删 |
| user_accounts | user_id IN (:uids) | 250 | 硬删（与 users 同批亦可） |

**第 4 批 — 活动营销**
| checkin_records / checkin_claims | user_id IN (:uids) | 78 / 5 | 硬删 |
| newbie_task_claims | user_id | 186 | 硬删 |
| challenge_task_claims | user_id | 23 | 硬删 |
| invite_reward_claims / reward_claims | user_id | 2 / 0 | 硬删 |
| weekly_leaderboard_snapshots / leaderboard | entries 内 userId 或全清 | 84 / 0 | 硬删（快照 JSON 内含 userId，需解析或整期清除） |

**第 5 批 — 消息/互动/客服/评价**
| user_messages(+archive) / push_records(+archive) | user_id | 4322 / 5534 | 硬删 |
| sms_records / email_records | user_id | 186 / 12 | 硬删 |
| service_chat_message → service_chat_conversations | userId | 17 / 6 | 硬删 |
| feedback_replies → feedback_records | user_id | 3 / 5 | 硬删 |
| user_interaction_events | user_id | 15 | 硬删 |

**第 6 批 — 用户主档与画像**
| user_identities | userId | 20 | 硬删（证件/自拍照文件同步删） |
| bank_cards | user_id | 13 | 硬删 |
| user_login_logs(+archive) / user_operation_logs(+archive) | user_id | 752 / 292 | 硬删 |
| user_account_open | user_id | 85 | 硬删 |
| user_lifecycle_ds / churn_alert_ds | user_id | 129 / 24 | 硬删 |
| event_track_di | user_id IN 或 anonymous_id | 343 | 硬删 |
| users | id IN (:uids) | 136 | **最后删**（根表） |

**第 7 批 — 后台伴生数据（需确认，见 §10）**
| admin_approvals | targetId 关联已删业务单的审批 | 49 | 建议：关联已删单据的记录硬删；10 笔真实 pending 与 9 条升级告警已确认删除（2026-11-17） |
| admin_alerts / notify_send_logs / notify_dead_letters | 测试告警（P3/P4/P5 合成数据已清过；余为真实业务告警） | 18 / 30 / 3 | 建议保留或按 create_time 切窗口，**不默认清理** |

## 4. 保留白名单（禁止 DELETE/TRUNCATE，逐表锁定）

| 类别 | 表 |
|---|---|
| 管理员/权限 | admin_accounts、admin_roles（测试管理员单独白名单确认后按 username 删） |
| 支付通道配置 | payment_channels（配置）；payment_channel_logs（操作审计日志，建议保留） |
| 交易品种/参数 | trading_settings、crypto_info、stock_info、hot_trade_configs、market_holiday、market_push_configs |
| 汇率 | exchange_rates；exchange_rate_logs（历史日志，可选保留） |
| 活动模板/规则 | campaign_configs |
| 返佣默认配置 | rebate_configs（注意：userId 非空的"给个别用户配置的行"按 :uids 删，NULL 全局默认保留） |
| 资金/风控配置 | funds_reject_reasons、deposit_feed_config、registration_country_config、community_settings |
| 通知 | notify_configs、push_templates（模板保留；push_records 是发送记录属业务清理） |
| 内容配置 | learn_articles、learn_categories、service_quick_replies、system_configs |
| 审计 | migrations（禁动）、清理批次的审计日志表（若新建 audit 表则保留） |

## 5. 统计重建清单（清理后归零/重建）

| 项 | 操作 |
|---|---|
| user_accounts 累计字段 | 随表删除，重新注册即归零 |
| user_lifecycle_ds / churn_alert_ds / event_track_di | 删除后由 cron 重建（水位随数据删除自然从零） |
| weekly_leaderboard_snapshots / leaderboard | 全清，由排行榜任务按新周期重建 |
| Redis | 业务缓存按前缀删（用户态/排行榜/行情会话）；alert:* 仅删业务告警去重键，保留 notify_configs 相关；**alert:heartbeat 保留**（心跳监测） |
| 搜索索引/数仓分区 | 当前无独立 ES/分区表；event_track_di 按 ts 范围删即等效分区清理 |
| 自增序列 | 已确认重置：ALTER TABLE ... AUTO_INCREMENT=1（users/trade_orders 等清零业务表；order_no 单号生成器不受影响） |
| 审批 SLA | Redis 键 alert:dedup:approval:timeout:* 删除，避免旧 dedup 抑制新一轮验收 |

## 6. 备份与回滚方案

- **备份**：mysqldump 单库全量（含触发器/结构）+ 单独 dump 业务批次涉及的表（更快恢复）；文件存储打包 KYC/凭证目录。
- 命名：`jp_system_pre_clean_YYYYMMDD_HHMM.sql.gz`，存独立磁盘路径，记录 SHA256。
- **恢复步骤**：停写入（低峰/维护模式）→ drop 或 rename 原库（先 rename 保底：`RENAME TABLE` 到 *_bak 不 drop）→ 恢复 dump → 校验行数比对（清理前快照 vs 恢复后 COUNT 完全一致）→ 冒烟（登录/行情/配置页）。
- **轻量回滚**（推荐首选）：不 drop 库，清理前对每张被清理表建影子表 `CREATE TABLE t_bak_20261117 AS SELECT * FROM t`；回滚 = `TRUNCATE t; INSERT INTO t SELECT * FROM t_bak;`，验证后 7 天再删影子表。

## 7. 执行脚本方案（dry-run 先行）

- 产物：`scripts/clean-test-data/`
  - `01_dump_backup.sh`（mysqldump 全量 + 影子表）
  - `02_dry_run.js`（输入 userId 白名单文件 uids.txt，输出每表将删行数报告 JSON，不写库）
  - `03_execute.js`（事务分批：每表每批 500 行，按 id 游标；失败重试 3 次退避；全程写 audit 行）
  - `04_rebuild_stats.js`（缓存清理 + 水位重置 + 自增重置[可选]）
  - `05_verify.js`（§8 验证 SQL）
- 幂等：所有 DELETE 带 `user_id IN (:uids)` 且先 SELECT 确认；重复执行行数=0 即幂等。
- 审计：每批次写 `cleanup_audit(id, batch, operator, table, where_condition, rows, script_version, executed_at)`。
- dry-run 输出模板：
```
表                条件                     将删行数  方式   批次
fund_flows        user_id IN (136)         492      硬删   3
users             id IN (136)              136      硬删   6
...(共 N 表, 合计 M 行)
```

## 8. 验证 SQL / 接口清单

```sql
-- 业务归零（返回应全为 0）
SELECT (SELECT COUNT(*) FROM users) u, (SELECT COUNT(*) FROM trade_orders) o,
       (SELECT COUNT(*) FROM fund_flows) f, (SELECT COUNT(*) FROM deposit_records) d,
       (SELECT COUNT(*) FROM user_accounts) a, (SELECT COUNT(*) FROM event_track_di) e;
-- 配置一致（与清理前快照 COUNT 逐表比对）
SELECT COUNT(*) FROM payment_channels;        -- 159 不变
SELECT COUNT(*) FROM trading_settings;        -- 102 不变
SELECT COUNT(*) FROM exchange_rates;          -- 75 不变
SELECT COUNT(*) FROM campaign_configs;        -- 12 不变
SELECT COUNT(*) FROM admin_accounts;          -- 3 不变
SELECT COUNT(*) FROM admin_roles;             -- 7 不变
-- 孤儿校验（应无行）
SELECT COUNT(*) FROM user_accounts ua LEFT JOIN users u ON u.id=ua.user_id WHERE u.id IS NULL;
```
接口：后台登录、用户列表=空、订单列表=空、资金流水=空、活动配置页可编辑保存、汇率页正常、通知配置页正常（心跳 5 任务正常）。

## 9. 验收清单（清理后重新走全流程）

注册新用户 → 登录 → KYC 提交/审核 → 人工调账 → 入金审核 → 下单（模拟/真实）→ 平仓结算 → 资产展示 → 签到/新手任务/邀请奖励 → 返佣结算 → 出金 → 统计仪表盘从零增长 → 权限（非 admin 角色不可见通知配置）→ 告警链路（test-emit）正常。

## 10. 风险清单与需人工确认项

| # | 事项 | 需确认 |
|---|---|---|
| 1 | 目标环境 | ✅ **已确认：本地 dev**（仅本地开发库，无生产风险） |
| 2 | :uids 集合来源 | dev 全量 136 用户=测试用户，全量圈定 |
| 3 | admin_approvals 10 笔真实 pending + 9 条升级告警 | ✅ **已确认：删除**（连同 P3 保留标记一并清除） |
| 4 | admin_alerts/notify_*（真实业务告警） | 保留（P4/P5 验收记录） |
| 5 | payment_channel_logs / exchange_rate_logs | 保留 |
| 6 | 测试管理员账号 | 全部保留（dev 环境管理员均为本地测试号） |
| 7 | 自增重置 | ✅ **已确认：重置**（users/trade_orders 等业务表清零后 AUTO_INCREMENT=1；order_no 等单号生成器不受影响） |
| 8 | weekly_leaderboard_snapshots | 整期清除 |
| 9 | 文件存储 | ✅ **已查清**：本地磁盘 `backend/uploads/`（multer diskStorage，`UPLOAD_DIR=join(process.cwd(),'uploads')`，见 upload.controller.ts），字段存 `/uploads/{ts}-{uuid}.png` 相对 URL；当前共 79 个文件；deposit_records.receiptImages 当前无非空数据，实际只有 user_identities 三张图字段引用。dev 清理时同步清空 `backend/uploads/` 全目录 |
| 10 | 影子表回滚保留 7 天 | dev 本地磁盘，保留 |

---

**下一步**：① ~~确认~~（已完成 2026-11-17）→ ② 产出 `02_dry_run.js` 跑 dry-run（零写入）→ ③ 审阅 dry-run 报告 → ④ mysqldump 备份 + uploads 打包 → ⑤ 分批执行（`03_execute.js --batch=N`）。
