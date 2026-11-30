import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChurnAlertEntity, CHURN_SIGNALS, ChurnSignal } from './entities/churn-alert.entity';
import { TrackService } from './track.service';
import { RedisService } from '../redis/redis.service';

/** 各生命周期阶段的流失判定阈值（天）：最后活跃时间距今天数超过阈值即计入名单 */
const SIGNAL_LABELS: Record<ChurnSignal, string> = {
  no_login_3d: '注册/开户后 3 日未活跃',
  no_login_7d: '模拟交易后 7 日未活跃',
  no_login_14d: '入金/真实交易后 14 日未活跃',
  no_trade_after_deposit: '入金后 72h 未真实下单',
  withdraw_and_gone: '出金后 7 日未回访',
};

const DAY_MS = 86400 * 1000;

interface CandidateRow {
  user_id: number;
  deepest_stage: string;
  registered_at: string | null;
  first_deposit_at: string | null;
  first_withdraw_at: string | null;
  last_at: string | null;
  language: string;
}

/**
 * 流失预警扫描（每日定时 + 后台手动触发）：
 * 基于 user_lifecycle_ds（生命周期）+ event_track_di（最后活跃/最后行为）做分层判定，
 * 产出当日 churn_alert_ds 快照，并回写 churn_signal 事件（沉淀到事件明细表供追踪）。
 */
@Injectable()
export class ChurnService {
  private readonly logger = new Logger(ChurnService.name);
  private scanRunning = false;

  constructor(
    @InjectRepository(ChurnAlertEntity)
    private readonly churnRepository: Repository<ChurnAlertEntity>,
    private readonly trackService: TrackService,
    private readonly redis: RedisService,
  ) {}

  /** 每日 02:40（GMT+7 越南时区）重算当日流失名单（Redis 分布式锁：多实例仅一台执行） */
  @Cron('0 40 2 * * *', { name: 'churn-daily-scan', timeZone: 'Asia/Ho_Chi_Minh' })
  async cronDailyScan(): Promise<void> {
    const lockKey = 'cron:churn:daily-scan';
    if (!(await this.redis.acquireLock(lockKey, 600))) {
      return;
    }
    try {
      const result = await this.runChurnScan();
      this.logger.log(`每日流失扫描完成：${result.total} 人（${JSON.stringify(result.by_signal)}）`);
    } catch (error) {
      this.logger.error(`每日流失扫描失败: ${(error as Error)?.message}`);
    } finally {
      await this.redis.releaseLock(lockKey);
    }
  }

  /** 执行一次流失扫描（幂等：整体替换当日快照），返回名单统计 */
  async runChurnScan(): Promise<{
    signal_date: string;
    total: number;
    by_signal: Record<string, number>;
  }> {
    if (this.scanRunning) {
      throw new Error('流失扫描正在进行中，请稍后再试');
    }
    this.scanRunning = true;
    try {
      const now = new Date();
      const signalDate = this.dateKey(now);

      // 1. 全量候选：生命周期快照 + 最后活跃时间（任意事件即视为活跃）
      const candidates = await this.trackService.qRaw<CandidateRow>(
        `SELECT l.user_id, l.deepest_stage, l.registered_at, l.first_deposit_at, l.first_withdraw_at,
                a.last_at, u.language
         FROM user_lifecycle_ds l
         JOIN users u ON u.id = l.user_id
         LEFT JOIN (
           SELECT user_id, MAX(ts) AS last_at FROM event_track_di
           WHERE user_id IS NOT NULL AND event != 'churn_signal' GROUP BY user_id
         ) a ON a.user_id = l.user_id`,
        [],
      );

      // 2. 分层判定
      const classified: Array<{
        userId: number;
        signal: ChurnSignal;
        stage: string;
        lastAt: Date | null;
        language: string;
      }> = [];
      for (const row of candidates) {
        const signal = this.classify(row, now);
        if (signal) {
          classified.push({
            userId: Number(row.user_id),
            signal,
            stage: row.deepest_stage,
            lastAt: row.last_at ? new Date(row.last_at) : null,
            language: row.language || '',
          });
        }
      }

      // 3. 补充最后行为事件名（同一用户取 ts 最新的事件名）
      const lastActions = await this.fetchLastActions(classified.map((item) => item.userId));

      // 4. 整体替换当日快照（delete + insert，幂等）
      await this.churnRepository.query(`DELETE FROM churn_alert_ds WHERE signal_date = ?`, [signalDate]);
      const nowDate = new Date();
      const rows = classified.map((item) => {
        const entity = new ChurnAlertEntity();
        entity.userId = item.userId;
        entity.signal = item.signal;
        entity.stage = item.stage;
        entity.lastAction = lastActions.get(item.userId) ?? null;
        entity.lastActionAt = item.lastAt;
        entity.language = item.language;
        entity.signalDate = signalDate;
        entity.createdAt = nowDate;
        return entity;
      });
      for (let i = 0; i < rows.length; i += 500) {
        await this.churnRepository.insert(rows.slice(i, i + 500));
      }

      // 5. 回写 churn_signal 事件（服务端事件，沉淀到 event_track_di）
      await this.trackService.trackServerBatch(
        classified.map((item) => ({
          userId: item.userId,
          event: 'churn_signal',
          props: { signal: item.signal, stage: item.stage, signal_date: signalDate },
        })),
      );

      const bySignal = classified.reduce<Record<string, number>>((acc, item) => {
        acc[item.signal] = (acc[item.signal] ?? 0) + 1;
        return acc;
      }, {});
      return { signal_date: signalDate, total: classified.length, by_signal: bySignal };
    } finally {
      this.scanRunning = false;
    }
  }

  /** 分层流失判定（每用户取一个主信号，优先级按阶段） */
  private classify(row: CandidateRow, now: Date): ChurnSignal | null {
    const lastAt = row.last_at ? new Date(row.last_at).getTime() : null;
    const inactiveDays = lastAt ? (now.getTime() - lastAt) / DAY_MS : Number.POSITIVE_INFINITY;
    const regAt = row.registered_at ? new Date(row.registered_at) : null;
    const depAt = row.first_deposit_at ? new Date(row.first_deposit_at) : null;
    const wdAt = row.first_withdraw_at ? new Date(row.first_withdraw_at) : null;

    switch (row.deepest_stage) {
      case 'registered':
      case 'kyc_passed':
        // 仅注册未交易：注册后 3 日无交易（未活跃）
        if (regAt && now.getTime() - regAt.getTime() > 3 * DAY_MS && inactiveDays > 3) {
          return 'no_login_3d';
        }
        return null;
      case 'demo_traded':
        // 模拟交易用户：连续 7 日未活跃
        if (inactiveDays > 7) {
          return 'no_login_7d';
        }
        return null;
      case 'deposited':
        // 已入金未真实交易：入金后 72h 未下单优先；否则连续 14 日未活跃
        if (depAt && now.getTime() - depAt.getTime() > 72 * 3600 * 1000) {
          return 'no_trade_after_deposit';
        }
        if (inactiveDays > 14) {
          return 'no_login_14d';
        }
        return null;
      case 'real_traded':
        // 已真实交易：连续 14 日未活跃
        if (inactiveDays > 14) {
          return 'no_login_14d';
        }
        return null;
      case 'withdrawn':
        // 出金用户：出金后 7 日未回访（出金后无任何新事件）
        if (wdAt && now.getTime() - wdAt.getTime() > 7 * DAY_MS && (!lastAt || lastAt <= wdAt.getTime())) {
          return 'withdraw_and_gone';
        }
        return null;
      default:
        return null;
    }
  }

  /** 候选用户的最后行为事件名（GROUP_CONCAT 按 ts 倒序取第一个，兼容无窗口函数的 MySQL 版本） */
  private async fetchLastActions(userIds: number[]): Promise<Map<number, string>> {
    const result = new Map<number, string>();
    for (let i = 0; i < userIds.length; i += 500) {
      const chunk = userIds.slice(i, i + 500);
      if (!chunk.length) continue;
      const rows = await this.trackService.qRaw<{ user_id: number; last_event: string }>(
        `SELECT t.user_id, SUBSTRING_INDEX(GROUP_CONCAT(t.event ORDER BY t.ts DESC), ',', 1) AS last_event
         FROM event_track_di t
         WHERE t.user_id IN (?) AND t.user_id IS NOT NULL AND t.event != 'churn_signal'
         GROUP BY t.user_id`,
        [chunk],
      );
      for (const row of rows) {
        result.set(Number(row.user_id), row.last_event);
      }
    }
    return result;
  }

  /** 流失名单分页查询（默认取最新快照日，支持信号/语言/国家筛选；国家取开户资料 user_account_open） */
  async listAlerts(params: {
    signal?: string;
    language?: string;
    country?: string;
    page: number;
    limit: number;
  }): Promise<{
    signal_date: string;
    total: number;
    records: Array<{
      user_id: number;
      phone: string | null;
      nickname: string | null;
      signal: string;
      signal_label: string;
      stage: string;
      last_action: string | null;
      last_action_at: string | null;
      language: string;
      country: string;
      signal_date: string;
    }>;
  }> {
    // signal 是 MySQL 保留字，引用列必须加反引号；signal_date 用 DATE_FORMAT 统一为字符串
    const latest = await this.churnRepository.query(
      `SELECT DATE_FORMAT(MAX(signal_date), '%Y-%m-%d') AS signal_date FROM churn_alert_ds`,
    );
    const signalDate = latest?.[0]?.signal_date ?? null;
    if (!signalDate) {
      return {
        signal_date: this.dateKey(new Date()),
        total: 0,
        records: [],
      };
    }
    const where: string[] = [`c.signal_date = ?`];
    const values: unknown[] = [signalDate];
    if (params.signal && CHURN_SIGNALS.includes(params.signal as ChurnSignal)) {
      where.push(`c.\`signal\` = ?`);
      values.push(params.signal);
    }
    if (params.language) {
      where.push(`c.language = ?`);
      values.push(params.language);
    }
    // 国家不在快照表，读时联开户资料表（userId 唯一，联表不影响计数）
    if (params.country) {
      where.push(`o.country = ?`);
      values.push(params.country);
    }
    const joinClause = `LEFT JOIN user_account_open o ON o.userId = c.user_id`;
    const whereClause = `WHERE ${where.join(' AND ')}`;
    const offset = (params.page - 1) * params.limit;
    const totalRows = await this.churnRepository.query(
      `SELECT COUNT(*) AS total FROM churn_alert_ds c ${joinClause} ${whereClause}`,
      values,
    );
    const records = await this.churnRepository.query(
      `SELECT c.user_id, u.phone, u.nickname, c.\`signal\` AS \`signal\`, c.stage, c.last_action,
              c.last_action_at, c.language, COALESCE(o.country, '') AS country,
              DATE_FORMAT(c.signal_date, '%Y-%m-%d') AS signal_date
       FROM churn_alert_ds c
       LEFT JOIN users u ON u.id = c.user_id
       ${joinClause}
       ${whereClause}
       ORDER BY c.\`signal\` ASC, c.user_id ASC
       LIMIT ? OFFSET ?`,
      [...values, params.limit, offset],
    );
    return {
      signal_date: signalDate,
      total: Number(totalRows?.[0]?.total) || 0,
      records: (records ?? []).map((row: Record<string, unknown>) => ({
        user_id: Number(row.user_id),
        phone: (row.phone as string) ?? null,
        nickname: (row.nickname as string) ?? null,
        signal: String(row.signal),
        signal_label: SIGNAL_LABELS[row.signal as ChurnSignal] ?? String(row.signal),
        stage: String(row.stage ?? ''),
        last_action: (row.last_action as string) ?? null,
        last_action_at: (row.last_action_at as string) ?? null,
        language: String(row.language ?? ''),
        country: String(row.country ?? ''),
        signal_date: String(row.signal_date ?? ''),
      })),
    };
  }

  /** 流失名单概览（最新快照按信号分组计数） */
  async alertSummary(): Promise<{
    signal_date: string;
    by_signal: Array<{ signal: string; label: string; total: number }>;
    total: number;
  }> {
    const latest = await this.churnRepository.query(
      `SELECT DATE_FORMAT(MAX(signal_date), '%Y-%m-%d') AS signal_date FROM churn_alert_ds`,
    );
    const signalDate = latest?.[0]?.signal_date ?? null;
    const by_signal = CHURN_SIGNALS.map((signal) => ({
      signal,
      label: SIGNAL_LABELS[signal],
      total: 0,
    }));
    if (!signalDate) {
      return { signal_date: this.dateKey(new Date()), by_signal, total: 0 };
    }
    const rows = await this.churnRepository.query(
      `SELECT \`signal\`, COUNT(*) AS total FROM churn_alert_ds WHERE signal_date = ? GROUP BY \`signal\``,
      [signalDate],
    );
    const map = new Map<string, number>(
      ((rows ?? []) as Array<Record<string, unknown>>).map(
        (row) => [String(row.signal), Number(row.total) || 0] as [string, number],
      ),
    );
    for (const item of by_signal) {
      item.total = map.get(item.signal) ?? 0;
    }
    return {
      signal_date: signalDate,
      by_signal,
      total: by_signal.reduce((acc, item) => acc + item.total, 0),
    };
  }

  private dateKey(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
}
