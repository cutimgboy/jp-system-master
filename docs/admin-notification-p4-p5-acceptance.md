# 后台事件通知对接 Telegram/飞书机器人 — P4/P5 验收记录

- 日期：2026-11-17
- 范围：P4（后台页面 + 心跳监测）、P5（测试与演练）
- 前序：P1（基础设施 12/12）、P2（事件源接入 31/31）、P3（审批超时升级 12/12）均已验收

## P4 交付

### P4-A HeartbeatMonitor（事件 E24，定时任务失效监测）
- 新增 [heartbeat-monitor.service.ts](../backend/src/alert/heartbeat-monitor.service.ts)：心跳注册表（5 任务）+ 每分钟检查 + 超期 P0 告警 + 恢复自动闭环（recoverOf）
- 注册表：alert-worker-tick(60s) / broadcast-queue-tick(120s) / approval-timeout-scan(120s) / svc-reply-timeout(300s) / fx-stale-scan(1500s)
- 接入点：5 个 cron 入口第一行 `beat()`（心跳=调度存活语义），Redis Hash `alert:heartbeat`
- dedupKey：`cron:stale:{jobName}`；无首次心跳任务有启动宽限；Redis 异常静默不反噬

### P4-B 管理端 API（/admin/alerts，RBAC system 模块）
- `GET config` / `PUT config/:key`：五键（global/channels/routes/events/templates）读写，白名单校验，写后即时失效内存缓存热生效
- `GET heartbeat`：心跳快照（注册表 + 最后心跳 + 超期状态）
- `GET send-logs`：发送流水分页（alertId/channel/status 过滤）
- `GET dead-letters` / `POST dead-letters/:id/resolve`：死信分页查询 + 人工结案（幂等）
- 告警明细 `GET :id/logs`（P1 已有）保持兼容

### P4-C admin 前端
- [通知配置页](../admin/src/pages/system/NotificationConfig.tsx) `/system/notification-config`：心跳监测表（30s 轮询）+ 五键 JSON 配置编辑（保存即热生效，展示最后修改人/时间）
- [通知记录页](../admin/src/pages/system/NotificationAlerts.tsx) `/system/notification-alerts`：告警事件（过滤/明细弹窗含 payload 与发送流水）/ 发送流水 / 死信管理（结案按钮）
- 路由注册：[navigation.tsx](../admin/src/config/navigation.tsx) system 子项「通知配置」「通知记录」，权限 `system:read`；[App.tsx](../admin/src/App.tsx) lazy 路由

## P4 E2E（23/23 PASS）
- 心跳快照 API、伪造心跳回拨 90s → 1~2 个检查周期产生 `heartbeat.stale` P0 告警 + 飞书送达 → 真实心跳恢复后原告警 recovered + 恢复事件闭环
- 配置 API 读写/白名单 400/落库即时可见；routes 全静默热生效 → test-emit P1 skipReason=quiet_hours
- test-emit 全链路落库 + 发送成功 + 飞书送达；死信合成/列表/结案/幂等；列表/明细/流水分页过滤
- 浏览器验收（admin/admin123）：两页面 4/4 PASS（标签栏、心跳 5 行、JSON 编辑、告警明细弹窗、死信状态列）

## P5 演练

| 演练项 | 场景 | 结果 |
|---|---|---|
| 前置 | P4 期间 mock 意外宕机产生的 3 条 `fetch failed` 真死信 → API 结案闭环 | PASS |
| A 渠道 500 | mock 强制 500（backoffSec [2,2,2]）→ attempt 1/2/3 全 failed → 死信落库（error=mock forced failure），故障期间零成功发送 | PASS |
| B 死信自举 | 路由指向未配置的 BAD webhookKey → 必然失败进死信 → deadman 自举走 STAFF_DEADMAN（TEST）→ 飞书收到「通知发送死信告警」P1 | PASS |
| C 断网 | mock 拒连（res.destroy）→ `fetch failed` → attempt 1/2/3 → 死信 | PASS |
| D 断库 | mysqladmin shutdown → `/admin/alerts` HTTP 500、`GET /` 仍 200（通知失败不反噬业务）→ 重启后接口自愈、新事件正常落库发送 | PASS |

### 演练中发现并修复的真实 Bug
1. **worker/扫描 cron `running` 标志永久卡死隐患**：`finally { if (locked) await releaseLock(...) }` 中 releaseLock 抛错（如 Redis 抖动）会跳过 `running=false`，此后 cron 永久跳过 tick 且心跳照常跳动（心跳在 running 判断之前）。已修复 5 处（[alert-worker](../backend/src/alert/alert-worker.service.ts)、[approval](../backend/src/user/services/approval-alert.service.ts)、[fx](../backend/src/exchange-rate/exchange-rate-alert.service.ts)、[svc](../backend/src/customer-service/customer-service.service.ts)、[broadcast](../backend/src/notification/broadcast-queue.service.ts)）：releaseLock 包 try/catch，TTL 兜底。
2. 演练脚本对 routes 的临时规则曾污染配置（match 正则格式不受路由精确匹配支持）——已清理还原；同时确认路由匹配仅支持 `*` / 精确 eventType / `module:level`，不支持正则。

### 演练环境说明
- dev MySQL 与飞书 mock（127.0.0.1:9999）由沙箱会话托管，演练中断后需重启；mysqld shutdown 时产生的运行时临时文件（ibtmp1/temp_*.ibt 等）由启动时自动重建，无数据损失。

## 遗留项
1. `fx.stale` 的 normalPeriodSec 默认 24h —— 汇率正常轮询周期检测待运营参数确认
2. `orders.stale` 使用 5 分钟事件窗口桶（P1 设计如此）
3. 聚合 digest（P2 可聚合）留待后续阶段
4. quote 真实断联演练留待联调环境（本次断网演练已覆盖同链路）
5. 通知发送人工重发（死信 re-dispatch）未实现，当前结案流程为人工补发后结案

## 结论
P4/P5 验收通过。通知系统具备：全链路可观测（流水/死信/心跳可视化）、配置热生效、故障自愈（重试→死信→自举告警→人工结案）、调度失效监测（E24）能力。
