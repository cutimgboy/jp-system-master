-- =====================================================================
-- 【可选】stock_klines（K 线，8.9M 行 / 1.6GB）按月分区
-- 执行前评估：ALTER 会整表重建（拷贝 1.6GB，预计数分钟，期间该表写入阻塞），
-- 建议在低峰维护窗口执行；磁盘剩余空间需 > 2x 表体积。
-- K 线属于行情衍生数据（可由 tick/上游重新生成），通常保留全历史用于图表缩放，
-- 若确认只需近 N 月数据，取消注释执行（分区裁剪 + DROP PARTITION 快速清理）。
-- =====================================================================

USE jp_system;

-- ALTER TABLE stock_klines
--   DROP PRIMARY KEY,
--   ADD PRIMARY KEY (id, bucket_time),
--   PARTITION BY RANGE (TO_DAYS(bucket_time)) (
--     PARTITION p_hist  VALUES LESS THAN (TO_DAYS('2026-11-01')),
--     PARTITION p202611 VALUES LESS THAN (TO_DAYS('2026-12-01')),
--     PARTITION p202612 VALUES LESS THAN (TO_DAYS('2027-01-01')),
--     PARTITION pmax    VALUES LESS THAN MAXVALUE
--   );
--
-- 执行后把 stock_klines 加入 02_partition_maintenance.sql 的两张维护清单：
--   sp_ensure_month_partitions 调用列表（轮转）
--   sp_drop_old_partitions 的 TABLE_NAME IN (...)（若需按 3 个月清理；保留全历史则只轮转不清理）
--
-- 注意：时间列为 bucket_time（已核实）；该表无外键（已核实）。
