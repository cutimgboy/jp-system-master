-- =====================================================================
-- 后台事件通知（P1）：告警事件 / 发送流水 / 死信 / 通知配置
-- - admin_alerts        告警事件主表（去重 eventId、open/recovered 状态、恢复链 recover_of）
-- - notify_send_logs    渠道发送流水（success/failed/skipped，含 http 状态与耗时）
-- - notify_dead_letters 重试耗尽后的死信（可人工 resolved_at 结案）
-- - notify_configs      通知配置（routes 路由 / channels 渠道参数 / global 开关 / events 事件开关）
-- 注意：TypeORM synchronize=false，实体列名与这里严格一致（snake_case）。
-- =====================================================================

USE jp_system;

-- ── 1. 告警事件主表 ──
CREATE TABLE IF NOT EXISTS admin_alerts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id VARCHAR(64) NOT NULL COMMENT '事件唯一ID（sha1(module|eventType|dedupKey)），去重键',
  module VARCHAR(32) NOT NULL COMMENT '业务模块：quote/funds/reviews 等',
  event_type VARCHAR(64) NOT NULL COMMENT '事件类型：如 fx.update-fail、quote.disconnect',
  level VARCHAR(8) NOT NULL COMMENT '级别：P0/P1/P2',
  title VARCHAR(200) NOT NULL COMMENT '标题',
  summary VARCHAR(500) NOT NULL COMMENT '摘要',
  payload JSON NULL COMMENT '附加数据（原样存储，发送时脱敏）',
  dedup_key VARCHAR(128) NOT NULL COMMENT '业务去重键（恢复通知时指向原事件 dedup_key）',
  status VARCHAR(16) NOT NULL DEFAULT 'open' COMMENT '状态：open/recovered',
  recover_of VARCHAR(128) NULL COMMENT '恢复指向的原事件 dedup_key（恢复通知专用）',
  occurred_at DATETIME NOT NULL COMMENT '事件发生时间',
  recovered_at DATETIME NULL COMMENT '恢复时间',
  create_time TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_admin_alerts_event (event_id),
  KEY idx_admin_alerts_dedup (dedup_key, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='后台告警事件表';

-- ── 2. 渠道发送流水 ──
CREATE TABLE IF NOT EXISTS notify_send_logs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  alert_id INT UNSIGNED NOT NULL COMMENT '关联 admin_alerts.id',
  channel VARCHAR(16) NOT NULL COMMENT '渠道：telegram/feishu',
  target VARCHAR(200) NOT NULL COMMENT '发送目标标识（chatId 或 webhookKey）',
  status VARCHAR(16) NOT NULL COMMENT '状态：success/failed/skipped',
  skip_reason VARCHAR(64) NULL COMMENT '跳过原因：quiet_hours/event_disabled',
  http_status INT NULL COMMENT '渠道 HTTP 响应码（未发出时为 NULL）',
  resp_summary VARCHAR(300) NULL COMMENT '渠道响应摘要/错误信息',
  latency_ms INT NULL COMMENT '发送耗时（毫秒）',
  attempt INT NOT NULL DEFAULT 1 COMMENT '第几次尝试',
  sent_at DATETIME NOT NULL COMMENT '发送时间',
  create_time TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
  PRIMARY KEY (id),
  KEY idx_notify_send_logs_alert (alert_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='通知发送流水表';

-- ── 3. 死信表 ──
CREATE TABLE IF NOT EXISTS notify_dead_letters (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  alert_id INT UNSIGNED NOT NULL COMMENT '关联 admin_alerts.id',
  channel VARCHAR(16) NOT NULL COMMENT '渠道：telegram/feishu',
  target VARCHAR(200) NOT NULL COMMENT '发送目标标识',
  payload JSON NULL COMMENT '当时的完整消息载荷（便于人工补发）',
  error VARCHAR(500) NOT NULL COMMENT '最终失败原因',
  retry_count INT NOT NULL DEFAULT 0 COMMENT '已重试次数',
  resolved_at DATETIME NULL COMMENT '人工处理完成时间',
  create_time TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
  PRIMARY KEY (id),
  KEY idx_notify_dead_letters_alert (alert_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='通知死信表';

-- ── 4. 通知配置表 ──
CREATE TABLE IF NOT EXISTS notify_configs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `key` VARCHAR(64) NOT NULL COMMENT '配置键：global/channels/routes/events/templates',
  value JSON NOT NULL COMMENT '配置值（JSON）',
  remark VARCHAR(200) NULL COMMENT '备注',
  updated_by VARCHAR(64) NULL COMMENT '最后修改人',
  update_time TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uk_notify_configs_key (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='通知配置表（初始种子由 AlertConfigService 启动时写入）';
