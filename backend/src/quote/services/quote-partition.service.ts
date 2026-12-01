import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** 分区维护最小间隔：1 小时（避免每次清理任务都查 information_schema） */
const MAINTAIN_INTERVAL_MS = 60 * 60 * 1000;
/** 业务时区固定为东八区，与 APP 展示口径一致 */
const TZ_OFFSET_SECONDS = 8 * 60 * 60;
const DAY_SECONDS = 24 * 60 * 60;

/**
 * 行情历史表的分区维护（S2 分区逻辑，S0.5 先用于 stock_ticks）
 *
 * 分区方案：按天 RANGE (unix_timestamp(<时间列>))，分区边界是东八区日界的 epoch 秒。
 * 注：MySQL 的 RANGE COLUMNS 不接受 TIMESTAMP 列，因此必须用表达式分区。
 *
 * 过期数据用 DROP PARTITION 删除（O(1)、不产生 undo/binlog 洪峰）；
 * 若表不是「按天」分区（例如旧的按月分区）则返回 false，由调用方回退批量 DELETE。
 *
 * 前置条件（一次性 DDL，见 scripts/partition-stock-ticks.mjs）：
 * 主键改为 (id, 时间列)、唯一键改为 (code, seq, 时间列)，否则 MySQL 拒绝分区。
 */
@Injectable()
export class QuotePartitionService {
  private readonly logger = new Logger(QuotePartitionService.name);
  private readonly dailyCache = new Map<string, boolean>();
  private readonly lastRunAt = new Map<string, number>();

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * 维护指定表的分区
   * @returns true=该表已按天分区（过期数据已由 DROP PARTITION 处理，调用方不必再 DELETE）
   */
  async maintain(
    table: string,
    retentionDays: number,
    aheadDays = 2,
  ): Promise<boolean> {
    const now = Date.now();
    const cached = this.dailyCache.get(table);
    const lastRun = this.lastRunAt.get(table) ?? 0;
    if (cached !== undefined && now - lastRun < MAINTAIN_INTERVAL_MS) {
      return cached;
    }

    try {
      const partitions = await this.listPartitions(table);
      const daily = this.looksDaily(partitions);
      this.dailyCache.set(table, daily);
      this.lastRunAt.set(table, now);
      if (!daily) return false;

      await this.ensureAheadPartitions(table, partitions, aheadDays);
      await this.dropExpiredPartitions(table, retentionDays);
      return true;
    } catch (error) {
      this.logger.error(`分区维护失败 ${table}: ${error.message}`);
      return this.dailyCache.get(table) === true;
    }
  }

  private async listPartitions(
    table: string,
  ): Promise<Array<{ name: string; descr: string }>> {
    const rows: Array<{ name: string | null; descr: string | null }> =
      await this.dataSource.query(
        `SELECT PARTITION_NAME AS name, PARTITION_DESCRIPTION AS descr
           FROM information_schema.PARTITIONS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND PARTITION_NAME IS NOT NULL
          ORDER BY PARTITION_ORDINAL_POSITION`,
        [table],
      );
    return rows.map((row) => ({
      name: String(row.name ?? ''),
      descr: String(row.descr ?? ''),
    }));
  }

  /** 是否「按天」分区：存在边界距今 ≤3 天的分区 */
  private looksDaily(partitions: Array<{ name: string; descr: string }>): boolean {
    const nowSec = Math.floor(Date.now() / 1000);
    return partitions.some((p) => {
      const boundary = Number(p.descr);
      return Number.isFinite(boundary) && Math.abs(boundary - nowSec) <= 3 * DAY_SECONDS;
    });
  }

  /** 预建今天 ~ 未来 N 天的分区（存在 pmax 时通过 REORGANIZE 插入） */
  private async ensureAheadPartitions(
    table: string,
    partitions: Array<{ name: string; descr: string }>,
    aheadDays: number,
  ): Promise<void> {
    const names = new Set(partitions.map((p) => p.name));
    const hasMax = names.has('pmax');

    for (let offset = 0; offset <= aheadDays; offset += 1) {
      const name = `p${this.dayKey(offset)}`;
      if (names.has(name)) continue;
      const boundary = this.dayEpoch(offset + 1);
      try {
        if (hasMax) {
          await this.dataSource.query(
            `ALTER TABLE \`${table}\`
               REORGANIZE PARTITION pmax INTO (
                 PARTITION \`${name}\` VALUES LESS THAN (${boundary}),
                 PARTITION pmax VALUES LESS THAN MAXVALUE
               )`,
          );
        } else {
          await this.dataSource.query(
            `ALTER TABLE \`${table}\`
               ADD PARTITION (PARTITION \`${name}\` VALUES LESS THAN (${boundary}))`,
          );
        }
        names.add(name);
        this.logger.log(`已创建分区 ${table}.${name} (< ${boundary})`);
      } catch (error) {
        this.logger.warn(`创建分区失败 ${table}.${name}: ${error.message}`);
      }
    }
  }

  /** 删除上界 ≤ 保留截止日的分区（保留今天 + 前 N-1 天） */
  private async dropExpiredPartitions(table: string, retentionDays: number): Promise<void> {
    const cutoff = this.dayEpoch(-Math.max(0, retentionDays - 1));
    const partitions = await this.listPartitions(table);
    const expired = partitions
      .filter((p) => {
        if (p.name === 'pmax') return false;
        const boundary = Number(p.descr);
        return Number.isFinite(boundary) && boundary <= cutoff;
      })
      .map((p) => p.name);

    if (!expired.length) return;

    const list = expired.map((name) => `\`${name}\``).join(',');
    await this.dataSource.query(`ALTER TABLE \`${table}\` DROP PARTITION ${list}`);
    this.logger.warn(`已删除过期分区 ${table}: ${expired.join(',')}（保留 ${retentionDays} 天）`);
  }

  /** 东八区日期键：20261120 */
  private dayKey(offsetDays: number): string {
    const d = new Date(Date.now() + TZ_OFFSET_SECONDS * 1000 + offsetDays * DAY_SECONDS * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
  }

  /** 东八区日界的 epoch 秒（用于 RANGE(unix_timestamp(col)) 的边界值） */
  private dayEpoch(offsetDays: number): number {
    const d = new Date(Date.now() + TZ_OFFSET_SECONDS * 1000 + offsetDays * DAY_SECONDS * 1000);
    const midnightUtc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000;
    return midnightUtc - TZ_OFFSET_SECONDS;
  }
}
