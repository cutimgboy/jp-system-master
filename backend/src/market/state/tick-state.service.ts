import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { StaleReason, TickStateEntity } from './tick-state.entity';

export interface ValidTickInput {
  /** 行情源时间戳（毫秒） */
  ts: number;
  /** 本机接收时间戳（毫秒），缺省取 Date.now() */
  recvTs?: number;
  /** 原始价格字符串 */
  priceRaw: string;
  /** 行情源序列号 */
  seq?: number;
  /** 采集任期（S1 引入多采集者后使用） */
  epoch?: number;
  /** 已知的预期 tick 间隔 */
  expectedIvl?: number;
}

export type SettlementCheck =
  | { ok: true; priceRaw: string; ts: number; recvTs: number; epoch: number }
  | { ok: false; reason: 'stale' | 'halted' | 'old' | 'future' | 'gap' | 'missing' };

interface PendingRow {
  symbol: string;
  price: string;
  priceRaw: string;
  ts: number;
  recvTs: number;
  seq: number;
  epoch: number;
  expectedIvl: number;
}

interface ConfirmState {
  count: number;
  lastTs: number;
  ivl: number;
}

/** tick_state 落库节流：100 品种每秒 1 条，按 symbol 去重后 1 秒刷一次 */
const FLUSH_INTERVAL_MS = 1000;
/** 恢复 live 需要连续多少条有效 tick（避免断链后第一条毛刺价被用于结算） */
const CONFIRM_TICKS = 2;
/** 两条 tick 间隔超过该值则重新计数（低频品种也能在 2 个 tick 内恢复） */
const CONFIRM_WINDOW_MS = 10_000;
/** 结算允许的最大「接收年龄」 */
const MAX_RECV_AGE_MS = 3000;
/** 行情源时间戳超前本机时钟的容差 */
const FUTURE_TOLERANCE_MS = 5000;
/** 行情源时间戳超前到期时间的容差（允许到期瞬间到达的 tick） */
const EXPIRY_TOLERANCE_MS = 2000;
/** 看门狗判定超时的下限 */
const MIN_TIMEOUT_MS = 3000;
/** 看门狗按预期间隔的倍数判定超时 */
const TIMEOUT_IVL_MULTIPLIER = 3;
const MAX_SYMBOLS_PER_FLUSH = 500;

/**
 * 行情权威状态机（S0）
 *
 * 职责边界：
 * - 写侧：QuoteService 每收到一条有效 tick 调用 onValidTick；断链调用 markStaleAll。
 * - 读侧：结算只允许通过 getForSettlement 取价，展示链路继续走 Redis（互不影响）。
 *
 * 设计要点：
 * - 逐条写库成本高，按 symbol 去重后 1 秒批量 upsert（100 品种 ≈ 100 行/秒）。
 * - 从 stale 恢复 live 需要连续 2 条有效 tick，避免断链恢复瞬间的异常价直接参与结算。
 * - 状态跃迁写 tick_state_log，tick 本身不写日志（明细在 stock_ticks，可按需关闭）。
 */
@Injectable()
export class TickStateService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TickStateService.name);
  private readonly pending = new Map<string, PendingRow>();
  private readonly confirm = new Map<string, ConfirmState>();
  private flushTimer: NodeJS.Timeout | null = null;
  private sweepTimer: NodeJS.Timeout | null = null;
  private flushing = false;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  onModuleInit(): void {
    this.flushTimer = setInterval(() => {
      void this.flush();
    }, FLUSH_INTERVAL_MS);
    this.flushTimer.unref?.();

    // 看门狗：每秒扫描超期品种（多进程重复执行也安全，UPDATE 带 state='live' 条件）
    this.sweepTimer = setInterval(() => {
      void this.sweep();
    }, FLUSH_INTERVAL_MS);
    this.sweepTimer.unref?.();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    await this.flush();
  }

  /**
   * 收到一条有效 tick（同步、无 IO，直接进内存队列）
   */
  onValidTick(symbol: string, input: ValidTickInput): void {
    const sym = (symbol || '').trim();
    if (!sym) return;

    const price = Number(input.priceRaw);
    if (!Number.isFinite(price) || price <= 0) return;

    const ts = Number.isFinite(input.ts) && input.ts > 0 ? input.ts : Date.now();
    const recvTs = input.recvTs && input.recvTs > 0 ? input.recvTs : Date.now();

    const prev = this.confirm.get(sym);
    let count = 1;
    let ivl = this.clampIvl(input.expectedIvl ?? prev?.ivl ?? 1000);

    if (prev && ts > prev.lastTs && ts - prev.lastTs <= CONFIRM_WINDOW_MS) {
      count = prev.count + 1;
      const delta = ts - prev.lastTs;
      if (delta >= 200 && delta <= 60_000) {
        ivl = this.clampIvl(prev.ivl * 0.7 + delta * 0.3);
      }
    }
    this.confirm.set(sym, { count, lastTs: ts, ivl });

    // 恢复 live 需要连续 2 条有效 tick；首条只更新内存确认计数
    if (count < CONFIRM_TICKS) return;

    this.pending.set(sym, {
      symbol: sym,
      price: String(input.priceRaw),
      priceRaw: String(input.priceRaw),
      ts,
      recvTs,
      seq: Number.isFinite(input.seq) && input.seq! > 0 ? Number(input.seq) : 0,
      epoch: Number.isFinite(input.epoch) ? Number(input.epoch) : 0,
      expectedIvl: ivl,
    });
    if (this.pending.size >= MAX_SYMBOLS_PER_FLUSH) {
      void this.flush();
    }
  }

  /**
   * 单个品种打标（幂等：已 stale 时不重复写日志）
   * @returns 是否发生了状态跃迁
   */
  async markStale(symbol: string, reason: StaleReason, atMs = Date.now()): Promise<boolean> {
    const sym = (symbol || '').trim();
    if (!sym) return false;

    this.pending.delete(sym);
    this.confirm.delete(sym);

    const sql = `
      INSERT INTO tick_state (symbol, state, stale_reason, stale_since, expected_ivl, updated_at)
      VALUES (?, 'stale', ?, ?, 1000, NOW(3))
      ON DUPLICATE KEY UPDATE
        stale_reason = IF(state = 'live', VALUES(stale_reason), stale_reason),
        stale_since  = IF(state = 'live', VALUES(stale_since), stale_since),
        updated_at   = IF(state = 'live', NOW(3), updated_at),
        state        = 'stale'
    `;
    try {
      // 先读旧状态用于判定是否发生跃迁（MySQL 的 affectedRows 在 ON DUPLICATE KEY 语义下不可靠）
      const existing: Array<{ state: string }> = await this.dataSource.query(
        `SELECT state FROM tick_state WHERE symbol = ? LIMIT 1`,
        [sym],
      );
      const fromState = existing.length ? String(existing[0].state) : 'absent';

      await this.dataSource.query(sql, [sym, reason, atMs]);

      if (fromState !== 'stale') {
        await this.insertLog([
          {
            symbol: sym,
            fromState,
            toState: 'stale',
            reason,
            ts: 0,
            recvTs: atMs,
            epoch: 0,
          },
        ]);
        return true;
      }
      return false;
    } catch (error) {
      this.logger.error(`markStale 失败: ${sym}, ${error.message}`);
      return false;
    }
  }

  /**
   * 全量打标（WS 断链、采集进程退出时调用）
   */
  async markStaleAll(reason: StaleReason, atMs = Date.now()): Promise<number> {
    this.pending.clear();
    this.confirm.clear();
    try {
      const rows: Array<{ symbol: string }> = await this.dataSource.query(
        `SELECT symbol FROM tick_state WHERE state = 'live'`,
      );
      if (!rows.length) return 0;

      await this.dataSource.query(
        `UPDATE tick_state
            SET state = 'stale', stale_reason = ?, stale_since = ?, updated_at = NOW(3)
          WHERE state = 'live'`,
        [reason, atMs],
      );
      await this.insertLog(
        rows.map((row) => ({
          symbol: row.symbol,
          fromState: 'live',
          toState: 'stale',
          reason,
          ts: 0,
          recvTs: atMs,
          epoch: 0,
        })),
      );
      this.logger.warn(`行情全量打标 stale: ${rows.length} 个品种，原因=${reason}`);
      return rows.length;
    } catch (error) {
      this.logger.error(`markStaleAll 失败: ${error.message}`);
      return 0;
    }
  }

  /**
   * 看门狗：把超过预期间隔未收到 tick 的品种打标为 stale
   * @returns 本次新打标的品种
   */
  async sweep(nowMs = Date.now()): Promise<string[]> {
    try {
      const rows: Array<{ symbol: string; recv_ts: string; expected_ivl: number }> =
        await this.dataSource.query(
          `SELECT symbol, recv_ts, expected_ivl
             FROM tick_state
            WHERE state = 'live' AND recv_ts < ?`,
          [nowMs - MIN_TIMEOUT_MS],
        );

      const expired = rows.filter((row) => {
        const recvTs = Number(row.recv_ts) || 0;
        const timeout = Math.max(MIN_TIMEOUT_MS, (Number(row.expected_ivl) || 1000) * TIMEOUT_IVL_MULTIPLIER);
        return recvTs <= 0 || nowMs - recvTs > timeout;
      });
      if (!expired.length) return [];

      const symbols = expired.map((row) => row.symbol);
      for (const sym of symbols) {
        this.pending.delete(sym);
        this.confirm.delete(sym);
      }
      const placeholders = symbols.map(() => '?').join(',');
      await this.dataSource.query(
        `UPDATE tick_state
            SET state = 'stale', stale_reason = 'timeout', stale_since = ?, updated_at = NOW(3)
          WHERE state = 'live' AND symbol IN (${placeholders})`,
        [nowMs, ...symbols],
      );
      await this.insertLog(
        symbols.map((sym) => ({
          symbol: sym,
          fromState: 'live',
          toState: 'stale',
          reason: 'timeout' as StaleReason,
          ts: 0,
          recvTs: nowMs,
          epoch: 0,
        })),
      );
      this.logger.warn(`行情超时打标 stale: ${symbols.join(',')}`);
      return symbols;
    } catch (error) {
      this.logger.error(`sweep 失败: ${error.message}`);
      return [];
    }
  }

  /**
   * 结算取价唯一入口：四重校验（状态/接收新鲜度/时间戳不超前/价格存在）
   * @param expiryMs 订单到期时间（毫秒）
   */
  async getForSettlement(symbol: string, expiryMs: number): Promise<SettlementCheck> {
    try {
      const rows: Array<{
        state: string;
        price_raw: string | null;
        ts: string;
        recv_ts: string;
        epoch: number;
      }> = await this.dataSource.query(
        `SELECT state, price_raw, ts, recv_ts, epoch FROM tick_state WHERE symbol = ? LIMIT 1`,
        [(symbol || '').trim()],
      );

      if (!rows.length) return { ok: false, reason: 'missing' };

      const row = rows[0];
      const state = String(row.state);
      if (state === 'halted') return { ok: false, reason: 'halted' };
      if (state !== 'live') return { ok: false, reason: 'stale' };

      const priceRaw = row.price_raw ? String(row.price_raw) : '';
      if (!priceRaw) return { ok: false, reason: 'missing' };

      const now = Date.now();
      const ts = Number(row.ts) || 0;
      const recvTs = Number(row.recv_ts) || 0;

      if (recvTs <= 0 || now - recvTs > MAX_RECV_AGE_MS) return { ok: false, reason: 'stale' };
      if (ts > now + FUTURE_TOLERANCE_MS) return { ok: false, reason: 'future' };
      if (Number.isFinite(expiryMs) && ts > expiryMs + EXPIRY_TOLERANCE_MS) {
        return { ok: false, reason: 'future' };
      }

      return { ok: true, priceRaw, ts, recvTs, epoch: Number(row.epoch) || 0 };
    } catch (error) {
      this.logger.error(`getForSettlement 失败: ${symbol}, ${error.message}`);
      return { ok: false, reason: 'missing' };
    }
  }

  /** 读取单品种状态（后台展示用） */
  async getState(symbol: string): Promise<TickStateEntity | null> {
    const rows: TickStateEntity[] = await this.dataSource.query(
      `SELECT * FROM tick_state WHERE symbol = ? LIMIT 1`,
      [(symbol || '').trim()],
    );
    return rows[0] ?? null;
  }

  /** 批量 upsert 到 MySQL（多行一条 SQL） */
  private async flush(): Promise<void> {
    if (this.flushing || this.pending.size === 0) return;
    this.flushing = true;
    try {
      const rows = Array.from(this.pending.values()).slice(0, MAX_SYMBOLS_PER_FLUSH);
      for (const row of rows) this.pending.delete(row.symbol);

      const placeholders = rows.map(() => '(?,?,?,?,?,?,?,?,?,NOW(3))').join(',');
      const params: Array<string | number> = [];
      for (const row of rows) {
        params.push(
          row.symbol,
          row.price,
          row.priceRaw,
          row.ts,
          row.recvTs,
          row.seq,
          row.epoch,
          'live',
          row.expectedIvl,
        );
      }

      await this.dataSource.query(
        `INSERT INTO tick_state
           (symbol, price, price_raw, ts, recv_ts, seq, epoch, state, expected_ivl, updated_at)
         VALUES ${placeholders}
         ON DUPLICATE KEY UPDATE
           state         = IF(VALUES(recv_ts) >= recv_ts, 'live', state),
           stale_reason  = IF(VALUES(recv_ts) >= recv_ts, NULL, stale_reason),
           stale_since   = IF(VALUES(recv_ts) >= recv_ts, NULL, stale_since),
           price         = IF(VALUES(recv_ts) >= recv_ts, VALUES(price), price),
           price_raw     = IF(VALUES(recv_ts) >= recv_ts, VALUES(price_raw), price_raw),
           ts            = IF(VALUES(recv_ts) >= recv_ts, VALUES(ts), ts),
           seq           = IF(VALUES(recv_ts) >= recv_ts, VALUES(seq), seq),
           epoch         = IF(VALUES(recv_ts) >= recv_ts, VALUES(epoch), epoch),
           recv_ts       = GREATEST(recv_ts, VALUES(recv_ts)),
           expected_ivl  = IF(VALUES(recv_ts) >= recv_ts, VALUES(expected_ivl), expected_ivl),
           updated_at    = NOW(3)`,
        params,
      );
    } catch (error) {
      this.logger.error(`tick_state 批量写入失败（${this.pending.size} 条待写）: ${error.message}`);
    } finally {
      this.flushing = false;
    }
  }

  private async insertLog(
    entries: Array<{
      symbol: string;
      fromState: string;
      toState: string;
      reason: string | null;
      ts: number;
      recvTs: number;
      epoch: number;
    }>,
  ): Promise<void> {
    if (!entries.length) return;
    const placeholders = entries.map(() => '(?,?,?,?,?,?,?,NOW(3))').join(',');
    const params: Array<string | number | null> = [];
    for (const entry of entries) {
      params.push(
        entry.symbol,
        entry.fromState,
        entry.toState,
        entry.reason,
        entry.ts,
        entry.recvTs,
        entry.epoch,
      );
    }
    await this.dataSource.query(
      `INSERT INTO tick_state_log
         (symbol, from_state, to_state, reason, ts, recv_ts, epoch, created_at)
       VALUES ${placeholders}`,
      params,
    );
  }

  private clampIvl(ivl: number): number {
    if (!Number.isFinite(ivl) || ivl <= 0) return 1000;
    return Math.min(60_000, Math.max(200, Math.round(ivl)));
  }
}
