#!/usr/bin/env node
/**
 * 把 stock_ticks 转成「按天」分区表，并把保留窗口收敛到 QUOTE_RAW_TICK_RETENTION_DAYS（默认 3 天）。
 *
 * 背景：早期版本按「月」分区（RANGE(unix_timestamp(tick_time))），
 * 无法支撑 3 天保留（删一个月会连最近几天的数据一起删掉）。
 * 注：MySQL 的 RANGE COLUMNS 不支持 TIMESTAMP 列，因此分区表达式必须用 unix_timestamp()。
 *
 * 为什么需要手工执行：分区要求主键/唯一键包含分区列，且重建整表属于重 DDL，
 * 不能放进启动迁移里阻塞服务启动。脚本幂等，可安全重复执行。
 *
 * 用法（在 backend 目录）：
 *   node scripts/partition-stock-ticks.mjs            # 用 .env.dev
 *   ENV_FILE=.env.production node scripts/partition-stock-ticks.mjs
 */
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

dotenv.config({ path: process.env.ENV_FILE || '.env.dev' });
dotenv.config();

const RETENTION_DAYS = Number(process.env.QUOTE_RAW_TICK_RETENTION_DAYS || 3);
const AHEAD_DAYS = 2;
const TZ_OFFSET_SECONDS = 8 * 60 * 60;
const DAY_SECONDS = 24 * 60 * 60;

const pad = (n) => String(n).padStart(2, '0');
const shanghaiDate = (offset) =>
  new Date(Date.now() + TZ_OFFSET_SECONDS * 1000 + offset * DAY_SECONDS * 1000);
const dayKey = (offset) => {
  const d = shanghaiDate(offset);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
};
const dayEpoch = (offset) => {
  const d = shanghaiDate(offset);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000 - TZ_OFFSET_SECONDS;
};

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWD,
    database: process.env.DB_DATABASE,
    multipleStatements: false,
  });

  try {
    const [parts] = await conn.query(
      `SELECT PARTITION_NAME AS name, PARTITION_METHOD AS method,
              PARTITION_EXPRESSION AS expr, PARTITION_DESCRIPTION AS descr
         FROM information_schema.PARTITIONS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stock_ticks'
          AND PARTITION_NAME IS NOT NULL
        ORDER BY PARTITION_ORDINAL_POSITION`,
    );

    const nowSec = Math.floor(Date.now() / 1000);
    const isDaily =
      parts.length > 0 &&
      parts.some((p) => {
        const n = Number(p.descr);
        return Number.isFinite(n) && Math.abs(n - nowSec) <= 3 * DAY_SECONDS;
      });

    if (!isDaily) {
      const [[{ total }]] = await conn.query('SELECT COUNT(*) AS total FROM stock_ticks');
      const current = parts.length ? `${parts[0].method}(${parts[0].expr})` : '未分区';
      console.log(`stock_ticks 当前为 ${current}（${total} 行），重建为按天分区…`);

      // 分区列必须出现在主键与唯一键中
      const [indexes] = await conn.query('SHOW INDEX FROM stock_ticks');
      const byName = new Map();
      for (const row of indexes) {
        if (!byName.has(row.Key_name)) {
          byName.set(row.Key_name, { unique: Number(row.Non_unique) === 0, columns: [] });
        }
        byName.get(row.Key_name).columns.push(row.Column_name);
      }
      const pk = byName.get('PRIMARY');
      const uk = [...byName.entries()].find(
        ([name, meta]) => name !== 'PRIMARY' && meta.unique,
      );

      const keyClauses = [];
      if (!pk || !pk.columns.includes('tick_time')) {
        keyClauses.push('DROP PRIMARY KEY', 'ADD PRIMARY KEY (id, tick_time)');
      }
      if (uk && !uk[1].columns.includes('tick_time')) {
        keyClauses.push(
          `DROP INDEX \`${uk[0]}\``,
          'ADD UNIQUE KEY uk_stock_ticks_code_seq (code, seq, tick_time)',
        );
      }

      const startOffset = -(RETENTION_DAYS - 1);
      const defs = [`PARTITION p_hist VALUES LESS THAN (${dayEpoch(startOffset)})`];
      for (let offset = startOffset; offset <= AHEAD_DAYS; offset += 1) {
        defs.push(`PARTITION p${dayKey(offset)} VALUES LESS THAN (${dayEpoch(offset + 1)})`);
      }
      defs.push('PARTITION pmax VALUES LESS THAN MAXVALUE');

      const clauses = [
        ...keyClauses,
        `PARTITION BY RANGE (unix_timestamp(tick_time)) (${defs.join(', ')})`,
      ];
      await conn.query(`ALTER TABLE stock_ticks ${clauses.join(', ')}`);
      console.log('重建完成：按天 RANGE(unix_timestamp(tick_time))，p_hist 承接过期数据');
    } else {
      console.log('stock_ticks 已是按天分区，跳过重建');
    }

    // 预建未来分区（pmax 通过 REORGANIZE 拆分）
    for (let offset = 0; offset <= AHEAD_DAYS; offset += 1) {
      const name = `p${dayKey(offset)}`;
      const [exists] = await conn.query(
        `SELECT 1 FROM information_schema.PARTITIONS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stock_ticks' AND PARTITION_NAME = ?`,
        [name],
      );
      if (exists.length) continue;
      const boundary = dayEpoch(offset + 1);
      await conn.query(
        `ALTER TABLE stock_ticks
           REORGANIZE PARTITION pmax INTO (
             PARTITION \`${name}\` VALUES LESS THAN (${boundary}),
             PARTITION pmax VALUES LESS THAN MAXVALUE
           )`,
      );
      console.log(`已创建分区 ${name} (< ${boundary})`);
    }

    // 删除过期分区（保留今天 + 前 N-1 天）
    const cutoff = dayEpoch(-Math.max(0, RETENTION_DAYS - 1));
    const [nowParts] = await conn.query(
      `SELECT PARTITION_NAME AS name, PARTITION_DESCRIPTION AS descr
         FROM information_schema.PARTITIONS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stock_ticks'
          AND PARTITION_NAME IS NOT NULL AND PARTITION_NAME <> 'pmax'`,
    );
    const expired = nowParts
      .filter((p) => {
        const n = Number(p.descr);
        return Number.isFinite(n) && n <= cutoff;
      })
      .map((p) => p.name);
    if (expired.length) {
      await conn.query(
        `ALTER TABLE stock_ticks DROP PARTITION ${expired.map((x) => `\`${x}\``).join(',')}`,
      );
      console.log(`已删除过期分区：${expired.join(',')}`);
    }

    const [final] = await conn.query(
      `SELECT PARTITION_NAME AS name, TABLE_ROWS AS row_count
         FROM information_schema.PARTITIONS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stock_ticks'
          AND PARTITION_NAME IS NOT NULL
        ORDER BY PARTITION_ORDINAL_POSITION`,
    );
    console.log('当前分区：', final.map((p) => `${p.name}(${p.row_count})`).join(', '));
  } finally {
    await conn.end();
  }
}

main().catch((error) => {
  console.error('分区脚本失败:', error.message);
  process.exit(1);
});
