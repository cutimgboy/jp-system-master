-- =====================================================================
-- #2 表分区（500 万用户承载量 · 热表按月 RANGE 分区）
-- 目标表：user_messages / push_records / user_login_logs / user_operation_logs
--        event_track_di(ts) / stock_ticks(tick_time)
-- 原理：MySQL 分区裁剪（partition pruning）——按时间范围查询只命中目标月分区，
--       5M+ 行大表的时间扫描不再全表；历史数据归档/过期数据清理用 DROP PARTITION
--       瞬时完成（替代百万行 DELETE 长事务）。
-- 约束：分区键必须包含在主键中 → 主键从 (id) 扩展为 (id, <时间列>)；
--       分区表不支持外键（已确认 6 张表均无 FK）。
-- 注意：TypeORM synchronize=false，实体无需改动；id 仍是自增左前缀，按 id 查询不受影响。
-- 配套：02_partition_maintenance.sql（每月轮转分区 + 归档 + 清理过期分区）
-- =====================================================================

USE jp_system;

-- ── 1. 站内信 / 推送记录 / 登录日志 / 操作日志：按 create_time 月分区 ──

ALTER TABLE user_messages
  DROP PRIMARY KEY,
  ADD PRIMARY KEY (id, create_time)
  PARTITION BY RANGE (TO_DAYS(create_time)) (
    PARTITION p_hist  VALUES LESS THAN (TO_DAYS('2026-11-01')),
    PARTITION p202611 VALUES LESS THAN (TO_DAYS('2026-12-01')),
    PARTITION p202612 VALUES LESS THAN (TO_DAYS('2027-01-01')),
    PARTITION pmax    VALUES LESS THAN MAXVALUE
  );

ALTER TABLE push_records
  DROP INDEX uk_push_records_bizkey,
  DROP PRIMARY KEY,
  ADD PRIMARY KEY (id, create_time),
  -- bizKey 唯一键降级为普通索引：分区表唯一索引必须包含分区键。
  -- 去重主路径是 push() 内 bizKey+userId 预查询过滤（notification.service.ts），
  -- 广播已统一走广播队列 + cron 分布式锁，并发同 bizKey 竞态窗口可忽略。
  ADD INDEX idx_push_records_bizkey (user_id, biz_key)
  PARTITION BY RANGE (TO_DAYS(create_time)) (
    PARTITION p_hist  VALUES LESS THAN (TO_DAYS('2026-11-01')),
    PARTITION p202611 VALUES LESS THAN (TO_DAYS('2026-12-01')),
    PARTITION p202612 VALUES LESS THAN (TO_DAYS('2027-01-01')),
    PARTITION pmax    VALUES LESS THAN MAXVALUE
  );

ALTER TABLE user_login_logs
  DROP PRIMARY KEY,
  ADD PRIMARY KEY (id, create_time)
  PARTITION BY RANGE (TO_DAYS(create_time)) (
    PARTITION p_hist  VALUES LESS THAN (TO_DAYS('2026-11-01')),
    PARTITION p202611 VALUES LESS THAN (TO_DAYS('2026-12-01')),
    PARTITION p202612 VALUES LESS THAN (TO_DAYS('2027-01-01')),
    PARTITION pmax    VALUES LESS THAN MAXVALUE
  );

ALTER TABLE user_operation_logs
  DROP PRIMARY KEY,
  ADD PRIMARY KEY (id, create_time)
  PARTITION BY RANGE (TO_DAYS(create_time)) (
    PARTITION p_hist  VALUES LESS THAN (TO_DAYS('2026-11-01')),
    PARTITION p202611 VALUES LESS THAN (TO_DAYS('2026-12-01')),
    PARTITION p202612 VALUES LESS THAN (TO_DAYS('2027-01-01')),
    PARTITION pmax    VALUES LESS THAN MAXVALUE
  );

-- ── 2. 埋点（事件明细）：按 ts 月分区，3 个月前分区直接丢弃 ──

ALTER TABLE event_track_di
  DROP PRIMARY KEY,
  ADD PRIMARY KEY (id, ts)
  PARTITION BY RANGE (TO_DAYS(ts)) (
    PARTITION p_hist  VALUES LESS THAN (TO_DAYS('2026-11-01')),
    PARTITION p202611 VALUES LESS THAN (TO_DAYS('2026-12-01')),
    PARTITION p202612 VALUES LESS THAN (TO_DAYS('2027-01-01')),
    PARTITION pmax    VALUES LESS THAN MAXVALUE
  );

-- ── 3. 行情 tick：按 tick_time 月分区，3 个月前分区直接丢弃（tick 只需近期数据） ──

ALTER TABLE stock_ticks
  DROP INDEX uk_stock_ticks_code_seq,
  DROP PRIMARY KEY,
  ADD PRIMARY KEY (id, tick_time),
  -- tick 去重唯一键扩展分区键：同一 tick 重发时 seq 与 tick_time 均相同，INSERT IGNORE 去重语义保持
  ADD UNIQUE KEY uk_stock_ticks_code_seq_time (code, seq, tick_time)
  -- tick_time 为 TIMESTAMP 类型：分区函数只能用 UNIX_TIMESTAMP（TO_DAYS 对 TIMESTAMP 报 1486）
  PARTITION BY RANGE (UNIX_TIMESTAMP(tick_time)) (
    PARTITION p_hist  VALUES LESS THAN (UNIX_TIMESTAMP('2026-11-01')),
    PARTITION p202611 VALUES LESS THAN (UNIX_TIMESTAMP('2026-12-01')),
    PARTITION p202612 VALUES LESS THAN (UNIX_TIMESTAMP('2027-01-01')),
    PARTITION pmax    VALUES LESS THAN MAXVALUE
  );

-- ── 4. 归档表（日志类 12 个月归档目标；结构与主表一致、无分区） ──
-- 主表分区化后旧数据仍留在 p_hist；本表用于把 12 个月前的数据搬到二级存储（可选低配实例/冷库）

CREATE TABLE IF NOT EXISTS user_messages_archive    LIKE user_messages;
CREATE TABLE IF NOT EXISTS push_records_archive     LIKE push_records;
CREATE TABLE IF NOT EXISTS user_login_logs_archive  LIKE user_login_logs;
CREATE TABLE IF NOT EXISTS user_operation_logs_archive LIKE user_operation_logs;

ALTER TABLE user_messages_archive       REMOVE PARTITIONING;
ALTER TABLE push_records_archive        REMOVE PARTITIONING;
ALTER TABLE user_login_logs_archive     REMOVE PARTITIONING;
ALTER TABLE user_operation_logs_archive REMOVE PARTITIONING;

-- ── 验证 ──
-- SHOW CREATE TABLE user_messages\G                      -- 确认分区定义
-- EXPLAIN SELECT * FROM user_messages WHERE create_time >= '2026-11-01';  -- partitions 列应只显示 p202611/pmax
