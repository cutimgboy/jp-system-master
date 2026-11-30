-- =====================================================================
-- #2 分区维护：每月轮转新分区 + 日志归档 + 过期分区清理（MySQL EVENT 自动执行）
-- 执行前提：01_partition_hot_tables.sql 已应用
-- event_scheduler 需 SUPER/SYSTEM_VARIABLES_ADMIN 权限（开发库可用 root 执行本行；
-- 生产建议写入 my.cnf: [mysqld] event_scheduler=ON，重启后仍生效）
-- SET GLOBAL event_scheduler = ON;
-- 手动执行：CALL sp_partition_maintenance();
-- =====================================================================

USE jp_system;

-- SET GLOBAL event_scheduler = ON;   -- 需 SUPER 权限，见文件头说明

DELIMITER $$

-- ── 1. 分区轮转：保证「当前月+2」的分区存在（pmax 空分区 REORGANIZE 为元数据操作，秒级） ──
DROP PROCEDURE IF EXISTS sp_ensure_month_partitions $$
CREATE PROCEDURE sp_ensure_month_partitions(IN p_table VARCHAR(64), IN p_unix TINYINT)
BEGIN
  DECLARE v_month CHAR(6);          -- 目标月，如 202701
  DECLARE v_bound VARCHAR(10);      -- 目标月下月 1 日，如 2027-02-01
  DECLARE v_exists INT DEFAULT 0;

  SET v_month = DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 2 MONTH), '%Y%m');
  SET v_bound = DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 3 MONTH), '%Y-%m-01');
  SET v_exists = (
    SELECT COUNT(*) FROM information_schema.PARTITIONS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = p_table
      AND PARTITION_NAME = CONCAT('p', v_month)
  );
  IF v_exists = 0 THEN
    IF p_unix = 1 THEN
      SET @stmt = CONCAT(
        'ALTER TABLE `', p_table, '` REORGANIZE PARTITION pmax INTO (',
        'PARTITION p', v_month, ' VALUES LESS THAN (UNIX_TIMESTAMP(''', v_bound, ''')), ',
        'PARTITION pmax VALUES LESS THAN MAXVALUE)'
      );
    ELSE
      SET @stmt = CONCAT(
        'ALTER TABLE `', p_table, '` REORGANIZE PARTITION pmax INTO (',
        'PARTITION p', v_month, ' VALUES LESS THAN (TO_DAYS(''', v_bound, ''')), ',
        'PARTITION pmax VALUES LESS THAN MAXVALUE)'
      );
    END IF;
    PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
  END IF;
END $$

-- ── 2. 日志归档：12 个月前的行搬入 *_archive（5000 行一批，避免长事务锁表） ──
DROP PROCEDURE IF EXISTS sp_archive_old_logs $$
CREATE PROCEDURE sp_archive_old_logs()
BEGIN
  DECLARE v_cutoff VARCHAR(19);
  DECLARE v_moved INT DEFAULT 1;
  SET v_cutoff = DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 12 MONTH), '%Y-%m-%d 00:00:00');

  archived_loop: WHILE v_moved > 0 DO
    SET v_moved = 0;
    -- user_messages
    SET @stmt = CONCAT('INSERT IGNORE INTO user_messages_archive SELECT * FROM user_messages WHERE create_time < ''', v_cutoff, ''' LIMIT 5000');
    PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
    SET @stmt = CONCAT('DELETE FROM user_messages WHERE create_time < ''', v_cutoff, ''' LIMIT 5000');
    PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
    SET v_moved = v_moved + ROW_COUNT();
    -- push_records
    SET @stmt = CONCAT('INSERT IGNORE INTO push_records_archive SELECT * FROM push_records WHERE create_time < ''', v_cutoff, ''' LIMIT 5000');
    PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
    SET @stmt = CONCAT('DELETE FROM push_records WHERE create_time < ''', v_cutoff, ''' LIMIT 5000');
    PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
    SET v_moved = v_moved + ROW_COUNT();
    -- user_login_logs
    SET @stmt = CONCAT('INSERT IGNORE INTO user_login_logs_archive SELECT * FROM user_login_logs WHERE create_time < ''', v_cutoff, ''' LIMIT 5000');
    PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
    SET @stmt = CONCAT('DELETE FROM user_login_logs WHERE create_time < ''', v_cutoff, ''' LIMIT 5000');
    PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
    SET v_moved = v_moved + ROW_COUNT();
    -- user_operation_logs
    SET @stmt = CONCAT('INSERT IGNORE INTO user_operation_logs_archive SELECT * FROM user_operation_logs WHERE create_time < ''', v_cutoff, ''' LIMIT 5000');
    PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
    SET @stmt = CONCAT('DELETE FROM user_operation_logs WHERE create_time < ''', v_cutoff, ''' LIMIT 5000');
    PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
    SET v_moved = v_moved + ROW_COUNT();
  END WHILE archived_loop;
END $$

-- ── 3. 过期分区清理：埋点/tick 3 个月前分区直接 DROP（瞬时完成，替代百万行 DELETE） ──
DROP PROCEDURE IF EXISTS sp_drop_old_partitions $$
CREATE PROCEDURE sp_drop_old_partitions()
BEGIN
  DECLARE v_table VARCHAR(64);
  DECLARE v_parts TEXT;
  DECLARE v_cutoff INT;
  DECLARE done INT DEFAULT 0;
  DECLARE cur CURSOR FOR
    SELECT TABLE_NAME, GROUP_CONCAT(PARTITION_NAME ORDER BY PARTITION_NAME)
    FROM information_schema.PARTITIONS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME IN ('event_track_di', 'stock_ticks')
      AND PARTITION_NAME <> 'pmax'
      AND PARTITION_DESCRIPTION <> ''
      AND CAST(PARTITION_DESCRIPTION AS UNSIGNED) < TO_DAYS(DATE_SUB(CURDATE(), INTERVAL 3 MONTH))
    GROUP BY TABLE_NAME;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;

  SET v_cutoff = TO_DAYS(DATE_SUB(CURDATE(), INTERVAL 3 MONTH));

  OPEN cur;
  drop_loop: LOOP
    FETCH cur INTO v_table, v_parts;
    IF done = 1 THEN LEAVE drop_loop; END IF;
    IF v_parts IS NOT NULL AND v_parts <> '' THEN
      SET @stmt = CONCAT('ALTER TABLE `', v_table, '` DROP PARTITION ', v_parts);
      PREPARE s FROM @stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;
  END LOOP drop_loop;
  CLOSE cur;
END $$

-- ── 4. 维护总入口（每月 1 日 03:10 EVENT 调用） ──
DROP PROCEDURE IF EXISTS sp_partition_maintenance $$
CREATE PROCEDURE sp_partition_maintenance()
BEGIN
  -- 轮转：6 张分区表保证未来 2 个月分区存在（stock_ticks 为 TIMESTAMP/UNIX_TIMESTAMP 分区）
  CALL sp_ensure_month_partitions('user_messages', 0);
  CALL sp_ensure_month_partitions('push_records', 0);
  CALL sp_ensure_month_partitions('user_login_logs', 0);
  CALL sp_ensure_month_partitions('user_operation_logs', 0);
  CALL sp_ensure_month_partitions('event_track_di', 0);
  CALL sp_ensure_month_partitions('stock_ticks', 1);
  -- 归档：日志类 12 个月前数据搬 *_archive
  CALL sp_archive_old_logs();
  -- 清理：埋点/tick 3 个月前分区直接丢弃
  CALL sp_drop_old_partitions();
END $$

DELIMITER ;

-- ── 5. 自动调度：每月 1 日 03:10 ──
DELIMITER $$

DROP EVENT IF EXISTS ev_partition_maintenance $$
CREATE EVENT ev_partition_maintenance
  ON SCHEDULE EVERY 1 MONTH
  STARTS CONCAT(DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 1 MONTH), '%Y-%m-01'), ' 03:10:00')
  DO CALL sp_partition_maintenance();
$$

DELIMITER ;

-- 验证：
-- SHOW EVENTS WHERE Db='jp_system';
-- SHOW PARTITIONS FROM user_messages;（MySQL 8+ 用 SHOW CREATE TABLE / information_schema.PARTITIONS）
