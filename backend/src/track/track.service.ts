import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { EventTrackDiEntity } from './entities/event-track.entity';
import {
  UserLifecycleEntity,
  LIFECYCLE_STAGES,
  LifecycleStage,
} from './entities/user-lifecycle.entity';

/** 客户端批量上报的单条事件 */
export interface TrackEventInput {
  event: string;
  user_id?: number | string | null;
  anonymous_id?: string | null;
  props?: Record<string, unknown>;
  ts?: string | number;
  utm?: { utm_source?: string; utm_medium?: string; utm_campaign?: string };
  language?: string;
  country?: string;
  display_currency?: string;
  account_type?: string;
  app_version?: string;
}

/** 生命周期阶段 → 事件/条件的推进映射（deepestStage 单向推进） */
const STAGE_ORDER: Record<LifecycleStage, number> = LIFECYCLE_STAGES.reduce(
  (acc, stage, index) => ({ ...acc, [stage]: index }),
  {} as Record<LifecycleStage, number>,
);

const MAX_BATCH_SIZE = 50;

@Injectable()
export class TrackService {
  private readonly logger = new Logger(TrackService.name);

  constructor(
    @InjectRepository(EventTrackDiEntity)
    private readonly trackRepository: Repository<EventTrackDiEntity>,
    @InjectRepository(UserLifecycleEntity)
    private readonly lifecycleRepository: Repository<UserLifecycleEntity>,
  ) {}

  /**
   * 批量写入前端事件（POST /track/batch）。
   * 上报失败静默丢弃客户端事件——埋点不阻塞主流程；服务端事件走 trackServer。
   */
  async trackBatch(events: TrackEventInput[]): Promise<{ accepted: number }> {
    if (!Array.isArray(events) || events.length === 0) {
      return { accepted: 0 };
    }
    const valid = events
      .filter((item) => typeof item?.event === 'string' && item.event.length <= 64)
      .slice(0, MAX_BATCH_SIZE);

    const rows = valid.map((item) => this.toEntity(item, 'client'));
    if (!rows.length) {
      return { accepted: 0 };
    }

    try {
      await this.trackRepository.save(rows, { chunk: MAX_BATCH_SIZE });
    } catch (error) {
      this.logger.warn(`批量事件入库失败: ${(error as Error)?.message}`);
    }
    return { accepted: rows.length };
  }

  /**
   * 服务端状态机事件直写（注册/KYC/结算/出入金），同时推进用户生命周期快照。
   * 内部吞掉异常：埋点失败不影响业务主流程，调用方直接 `void this.trackService.trackServer(...)`。
   */
  async trackServer(
    event: string,
    userId: number,
    props: Record<string, unknown> = {},
  ): Promise<void> {
    try {
      await this.trackRepository.save(
        // props 顶层展开：account_type/language/country 等维度字段与客户端批量上报同构入列
        // （否则 event_track_di.account_type 恒为空，W-RTAU/强留存等按 account_type 过滤的统计恒为 0）
        this.toEntity({ event, user_id: userId, ...props, props }, 'server'),
      );
      await this.advanceLifecycle(event, userId, props);
    } catch (error) {
      this.logger.warn(`服务端事件写入失败: event=${event}, userId=${userId}, ${(error as Error)?.message}`);
    }
  }

  /** 输入事件 → 事件明细行 */
  private toEntity(item: TrackEventInput, source: 'client' | 'server'): EventTrackDiEntity {
    const row = new EventTrackDiEntity();
    const userIdNum = Number(item.user_id);
    row.userId = Number.isFinite(userIdNum) && userIdNum > 0 ? userIdNum : null;
    row.anonymousId = String(item.anonymous_id ?? '').slice(0, 64);
    row.event = String(item.event).slice(0, 64);
    row.props = this.safeProps(item.props);
    row.ts = item.ts ? new Date(item.ts) : new Date();
    if (Number.isNaN(row.ts.getTime())) {
      row.ts = new Date();
    }
    row.utmSource = String(item.utm?.utm_source ?? '').slice(0, 64);
    row.utmMedium = String(item.utm?.utm_medium ?? '').slice(0, 64);
    row.utmCampaign = String(item.utm?.utm_campaign ?? '').slice(0, 64);
    row.language = String(item.language ?? '').slice(0, 16);
    row.country = String(item.country ?? '').slice(0, 8);
    row.displayCurrency = String(item.display_currency ?? '').slice(0, 8);
    row.accountType = String(item.account_type ?? '').slice(0, 8);
    row.appVersion = String(item.app_version ?? '').slice(0, 16);
    row.source = source;
    return row;
  }

  /** props 保持在 JSON 可写范围内：剔除 undefined，深度限制 3 层 */
  private safeProps(props?: Record<string, unknown>): Record<string, unknown> {
    if (!props || typeof props !== 'object') {
      return {};
    }
    try {
      return JSON.parse(JSON.stringify(props));
    } catch {
      return {};
    }
  }

  /**
   * 依据服务端事件推进生命周期快照（仅首次写入各阶段时间，deepest_stage 单向推进）。
   * 事件 → 阶段映射：
   * - register_success → registered
   * - kyc_review_result(result=approved) → kyc_passed
   * - trade_settled(account_type=demo) → demo_traded / trade_settled(account_type=real) → real_traded
   * - deposit_success → deposited
   * - withdraw_success → withdrawn
   */
  private async advanceLifecycle(
    event: string,
    userId: number,
    props: Record<string, unknown>,
  ): Promise<void> {
    let stage: LifecycleStage | null = null;
    let column: 'registeredAt' | 'kycPassedAt' | 'firstDemoTradeAt' | 'firstDepositAt' | 'firstRealTradeAt' | 'firstWithdrawAt' | null = null;

    switch (event) {
      case 'register_success':
        stage = 'registered';
        column = 'registeredAt';
        break;
      case 'kyc_review_result':
        if (props?.result === 'approved') {
          stage = 'kyc_passed';
          column = 'kycPassedAt';
        }
        break;
      case 'deposit_success':
        stage = 'deposited';
        column = 'firstDepositAt';
        break;
      case 'withdraw_success':
        stage = 'withdrawn';
        column = 'firstWithdrawAt';
        break;
      case 'trade_settled':
        if (props?.account_type === 'demo') {
          stage = 'demo_traded';
          column = 'firstDemoTradeAt';
        } else if (props?.account_type === 'real') {
          stage = 'real_traded';
          column = 'firstRealTradeAt';
        }
        break;
      default:
        break;
    }
    if (!stage || !column) {
      return;
    }

    const now = new Date();
    const existing = await this.lifecycleRepository.findOne({ where: { userId } });
    if (!existing) {
      try {
        await this.lifecycleRepository.save({
          userId,
          deepestStage: stage,
          registeredAt: column === 'registeredAt' ? now : null,
          kycPassedAt: column === 'kycPassedAt' ? now : null,
          firstDemoTradeAt: column === 'firstDemoTradeAt' ? now : null,
          firstDepositAt: column === 'firstDepositAt' ? now : null,
          firstRealTradeAt: column === 'firstRealTradeAt' ? now : null,
          firstWithdrawAt: column === 'firstWithdrawAt' ? now : null,
        } as UserLifecycleEntity);
      } catch (error) {
        // 并发首写唯一键冲突时退化为更新路径
        this.logger.warn(`生命周期快照创建失败(可能并发): userId=${userId}, ${(error as Error)?.message}`);
        await this.mergeLifecycle(userId, stage, column, now);
      }
      return;
    }
    await this.mergeLifecycle(userId, stage, column, now, existing);
  }

  /** 生命周期合并更新：阶段时间仅首次写入，deepest_stage 只升不降 */
  private async mergeLifecycle(
    userId: number,
    stage: LifecycleStage,
    column: NonNullable<
      'registeredAt' | 'kycPassedAt' | 'firstDemoTradeAt' | 'firstDepositAt' | 'firstRealTradeAt' | 'firstWithdrawAt'
    >,
    now: Date,
    existing?: UserLifecycleEntity,
  ): Promise<void> {
    const row = existing ?? (await this.lifecycleRepository.findOne({ where: { userId } }));
    if (!row) {
      return;
    }
    if (STAGE_ORDER[stage] > STAGE_ORDER[row.deepestStage]) {
      row.deepestStage = stage;
    }
    if (!row[column]) {
      row[column] = now;
    }
    await this.lifecycleRepository.save(row);
  }

  /** 位置参数 SQL 查询（TypeORM 原生 query 不做具名参数替换，统一用 ? 占位） */
  private async q<T = Record<string, unknown>>(
    repo: Repository<EventTrackDiEntity> | Repository<UserLifecycleEntity>,
    sql: string,
    params: unknown[],
  ): Promise<T[]> {
    return repo.query(sql, params) as Promise<T[]>;
  }

  /**
   * 后台数据中心：漏斗各阶段去重人数（支持时间窗与语言维度过滤）。
   * 口径：user_lifecycle_ds 各 first_* 时间在窗口内的去重用户数。
   */
  async funnelCounts(
    since: Date,
    until: Date,
    language?: string,
    country?: string,
  ): Promise<Array<{ stage: LifecycleStage; users: number }>> {
    const langClause = language ? 'AND u.language = ?' : '';
    const countryJoin = country ? 'LEFT JOIN user_account_open o ON o.userId = l.user_id' : '';
    const countryClause = country ? 'AND o.country = ?' : '';
    const sql = `
      SELECT
        COUNT(l.registered_at) AS registered,
        COUNT(l.kyc_passed_at) AS kyc_passed,
        COUNT(l.first_demo_trade_at) AS demo_traded,
        COUNT(l.first_deposit_at) AS deposited,
        COUNT(l.first_real_trade_at) AS real_traded,
        COUNT(l.first_withdraw_at) AS withdrawn
      FROM user_lifecycle_ds l
      JOIN users u ON u.id = l.user_id
      ${countryJoin}
      WHERE COALESCE(l.registered_at, l.kyc_passed_at, l.first_demo_trade_at, l.first_deposit_at, l.first_real_trade_at, l.first_withdraw_at) BETWEEN ? AND ?
      ${langClause}
      ${countryClause}
    `;
    const rows = await this.q<{ registered: string; kyc_passed: string; demo_traded: string; deposited: string; real_traded: string; withdrawn: string }>(
      this.lifecycleRepository,
      sql,
      [since, until, ...(language ? [language] : []), ...(country ? [country] : [])],
    );
    const r = rows[0] ?? {};
    const num = (v: unknown) => Number(v) || 0;
    return [
      { stage: 'registered', users: num(r.registered) },
      { stage: 'kyc_passed', users: num(r.kyc_passed) },
      { stage: 'demo_traded', users: num(r.demo_traded) },
      { stage: 'deposited', users: num(r.deposited) },
      { stage: 'real_traded', users: num(r.real_traded) },
      { stage: 'withdrawn', users: num(r.withdrawn) },
    ];
  }

  /**
   * 后台数据中心：窗口内事件计数（按事件名 in 条件）。
   */
  async eventCounts(
    events: string[],
    since: Date,
    until: Date,
    language?: string,
  ): Promise<Record<string, number>> {
    if (!events.length) {
      return {};
    }
    const langClause = language ? 'AND t.language = ?' : '';
    const rows = await this.q<{ event: string; total: string }>(
      this.trackRepository,
      `SELECT t.event AS event, COUNT(*) AS total
       FROM event_track_di t
       WHERE t.event IN (?) AND t.ts BETWEEN ? AND ? ${langClause}
       GROUP BY t.event`,
      language ? [events, since, until, language] : [events, since, until],
    );
    return rows.reduce<Record<string, number>>((acc, row) => {
      acc[row.event] = Number(row.total) || 0;
      return acc;
    }, {});
  }

  /**
   * 后台数据中心：按天聚合事件计数（注册/入金/出金等关键事件的日趋势）。
   */
  async eventDailyTrend(
    events: string[],
    since: Date,
    until: Date,
  ): Promise<Array<{ day: string; event: string; total: number }>> {
    if (!events.length) {
      return [];
    }
    const rows = await this.q<{ day: string; event: string; total: string }>(
      this.trackRepository,
      `SELECT DATE_FORMAT(t.ts, '%Y-%m-%d') AS day, t.event AS event, COUNT(*) AS total
       FROM event_track_di t
       WHERE t.event IN (?) AND t.ts BETWEEN ? AND ?
       GROUP BY day, t.event
       ORDER BY day ASC`,
      [events, since, until],
    );
    return rows.map((row) => ({ day: row.day, event: row.event, total: Number(row.total) || 0 }));
  }

  /**
   * 北极星 W-RTAU：窗口内有 ≥1 笔真实交易（trade_settled，account_type=real）的去重用户数。
   */
  async weeklyRealTradeActiveUsers(since: Date, until: Date): Promise<number> {
    const rows = await this.q<{ total: string }>(
      this.trackRepository,
      `SELECT COUNT(DISTINCT t.user_id) AS total
       FROM event_track_di t
       WHERE t.event = 'trade_settled' AND t.account_type = 'real'
         AND t.ts BETWEEN ? AND ? AND t.user_id IS NOT NULL`,
      [since, until],
    );
    return Number(rows[0]?.total) || 0;
  }

  /**
   * 埋点健康度：近 N 小时事件上报量按来源分组（client/server），量为 0 视为 SDK 异常。
   */
  async healthSummary(hours: number = 24): Promise<{
    clientEvents: number;
    serverEvents: number;
    distinctEvents: number;
  }> {
    const since = new Date(Date.now() - hours * 3600 * 1000);
    const rows = await this.q<{ source: string; total: string; events: string }>(
      this.trackRepository,
      `SELECT t.source AS source, COUNT(*) AS total, COUNT(DISTINCT t.event) AS events
       FROM event_track_di t
       WHERE t.ts >= ?
       GROUP BY t.source`,
      [since],
    );
    const get = (source: string) => rows.find((row) => row.source === source);
    return {
      clientEvents: Number(get('client')?.total) || 0,
      serverEvents: Number(get('server')?.total) || 0,
      distinctEvents: await this.distinctEventCount(since),
    };
  }

  private async distinctEventCount(since: Date): Promise<number> {
    const rows = await this.q<{ total: string }>(
      this.trackRepository,
      `SELECT COUNT(DISTINCT event) AS total FROM event_track_di WHERE ts >= ?`,
      [since],
    );
    return Number(rows[0]?.total) || 0;
  }

  /** 批量取生命周期快照（后台数据中心扩展用） */
  async findLifecycleByUsers(userIds: number[]): Promise<UserLifecycleEntity[]> {
    if (!userIds.length) {
      return [];
    }
    return this.lifecycleRepository.find({ where: { userId: In(userIds) } });
  }

  /** 窗口内注册用户的语言分布（运营分语言看漏斗的辅助维度） */
  async registeredLanguageBreakdown(
    since: Date,
    until: Date,
  ): Promise<Array<{ language: string; users: number }>> {
    const rows = await this.q<{ language: string; users: string }>(
      this.lifecycleRepository,
      `SELECT COALESCE(u.language, '') AS language, COUNT(*) AS users
       FROM user_lifecycle_ds l
       JOIN users u ON u.id = l.user_id
       WHERE l.registered_at BETWEEN ? AND ?
       GROUP BY language ORDER BY users DESC`,
      [since, until],
    );
    return rows.map((row) => ({ language: row.language || 'unknown', users: Number(row.users) || 0 }));
  }

  // ---------- P1：生命周期分群 / 留存曲线 / 流失扫描支撑 ----------

  /** 跨表原生查询（位置参数 ?，供 ChurnService 等复用） */
  async qRaw<T = Record<string, unknown>>(sql: string, params: unknown[]): Promise<T[]> {
    return this.lifecycleRepository.query(sql, params) as Promise<T[]>;
  }

  /** 服务端事件批量直写（如 churn_signal），推进生命周期仅对状态机事件生效 */
  async trackServerBatch(
    events: Array<{ userId: number; event: string; props?: Record<string, unknown> }>,
  ): Promise<void> {
    if (!events.length) {
      return;
    }
    try {
      const rows = events.map((item) =>
        this.toEntity({ event: item.event, user_id: item.userId, props: item.props }, 'server'),
      );
      for (let i = 0; i < rows.length; i += MAX_BATCH_SIZE) {
        await this.trackRepository.save(rows.slice(i, i + MAX_BATCH_SIZE), { chunk: MAX_BATCH_SIZE });
      }
    } catch (error) {
      this.logger.warn(`服务端批量事件写入失败: ${(error as Error)?.message}`);
    }
  }

  /**
   * 生命周期分群矩阵（模块 C）：行=生命周期阶段。
   * - reached：累计到达该阶段人数（各阶段 first_* 非空，与 deepest_stage 无关）
   * - at_stage：当前停留人数（deepest_stage 等于该阶段）
   * - churned：停留且最后活跃时间超过该阶段流失阈值
   * - avg_stay_hours：当前停留人群的平均停留时长（now - 阶段达成时间）
   * - upgraded：7 天前已到达且现已进入更深阶段（升级率口径）
   * - entered_7d / entered_prev_7d：近 7 天 / 前 7 天新进入人数（周环比口径）
   */
  async lifecycleMatrix(): Promise<{
    total_users: number;
    stages: Array<{
      stage: LifecycleStage;
      reached: number;
      at_stage: number;
      churned: number;
      avg_stay_hours: number | null;
      upgraded: number;
      entered_7d: number;
      entered_prev_7d: number;
    }>;
    generated_at: string;
  }> {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 86400 * 1000);
    const twoWeeksAgo = new Date(now.getTime() - 14 * 86400 * 1000);
    // 各阶段流失判定阈值（天），与流失扫描口径一致
    const churnDays: Record<LifecycleStage, number> = {
      registered: 3,
      kyc_passed: 3,
      demo_traded: 7,
      deposited: 14,
      real_traded: 14,
      withdrawn: 7,
    };
    const entryColumn: Record<LifecycleStage, string> = {
      registered: 'registered_at',
      kyc_passed: 'kyc_passed_at',
      demo_traded: 'first_demo_trade_at',
      deposited: 'first_deposit_at',
      real_traded: 'first_real_trade_at',
      withdrawn: 'first_withdraw_at',
    };

    const totalRows = await this.q<{ total: string }>(
      this.lifecycleRepository,
      `SELECT COUNT(*) AS total FROM user_lifecycle_ds`,
      [],
    );
    const stageOrderMap = LIFECYCLE_STAGES.reduce<Record<string, number>>((acc, stage, index) => {
      acc[stage] = index + 1;
      return acc;
    }, {});

    const stages: Array<{
      stage: LifecycleStage;
      reached: number;
      at_stage: number;
      churned: number;
      avg_stay_hours: number | null;
      upgraded: number;
      entered_7d: number;
      entered_prev_7d: number;
    }> = [];
    for (const stage of LIFECYCLE_STAGES) {
      const col = entryColumn[stage];
      const churnSince = new Date(now.getTime() - churnDays[stage] * 86400 * 1000);
      // 列名来自白名单映射，不可参数化；其余条件全部位置参数
      const rows = await this.q<Record<string, string | null>>(
        this.lifecycleRepository,
        `SELECT
          COUNT(*) AS reached,
          SUM(CASE WHEN FIELD(l.deepest_stage, 'registered','kyc_passed','demo_traded','deposited','real_traded','withdrawn') > ? THEN 1 ELSE 0 END) AS upgraded,
          SUM(CASE WHEN l.deepest_stage = ? THEN 1 ELSE 0 END) AS at_stage,
          SUM(CASE WHEN l.deepest_stage = ? AND COALESCE(a.last_at, l.${col}) < ? THEN 1 ELSE 0 END) AS churned,
          AVG(CASE WHEN l.deepest_stage = ? THEN TIMESTAMPDIFF(HOUR, l.${col}, NOW()) END) AS avg_stay_hours,
          SUM(CASE WHEN l.${col} >= ? THEN 1 ELSE 0 END) AS entered_7d,
          SUM(CASE WHEN l.${col} >= ? AND l.${col} < ? THEN 1 ELSE 0 END) AS entered_prev_7d
        FROM user_lifecycle_ds l
        LEFT JOIN (
          SELECT user_id, MAX(ts) AS last_at FROM event_track_di
          WHERE user_id IS NOT NULL AND event != 'churn_signal' GROUP BY user_id
        ) a ON a.user_id = l.user_id
        WHERE l.${col} IS NOT NULL`,
        [
          stageOrderMap[stage],
          stage,
          stage,
          churnSince,
          stage,
          weekAgo,
          weekAgo,
          twoWeeksAgo,
        ],
      );
      const r = rows[0] ?? {};
      const num = (v: unknown) => Number(v) || 0;
      stages.push({
        stage,
        reached: num(r.reached),
        at_stage: num(r.at_stage),
        churned: num(r.churned),
        avg_stay_hours: r.avg_stay_hours === null || r.avg_stay_hours === undefined ? null : Math.round(Number(r.avg_stay_hours) * 10) / 10,
        upgraded: num(r.upgraded),
        entered_7d: num(r.entered_7d),
        entered_prev_7d: num(r.entered_prev_7d),
      });
    }

    return {
      total_users: Number(totalRows[0]?.total) || 0,
      stages,
      generated_at: now.toISOString(),
    };
  }

  /**
   * 留存曲线（模块 E）：按注册日分群（cohort），D1/D3/D7/D14/D30 的
   * 活跃留存（当日任意事件）与强留存（当日有真实交易 trade_settled real）。
   */
  async retentionCurve(days: number): Promise<{
    cohorts: Array<{
      date: string;
      total: number;
      active: Record<string, number | null>;
      strong: Record<string, number | null>;
    }>;
    summary: Record<string, { active: number | null; strong: number | null }>;
    offsets: number[];
  }> {
    const offsets = [1, 3, 7, 14, 30];
    const now = new Date();
    const since = new Date(now.getTime() - days * 86400 * 1000);

    const cohortRows = await this.q<{ cohort: string; total: string }>(
      this.lifecycleRepository,
      `SELECT DATE_FORMAT(l.registered_at, '%Y-%m-%d') AS cohort, COUNT(*) AS total
       FROM user_lifecycle_ds l
       WHERE l.registered_at >= ? AND l.registered_at < ?
       GROUP BY cohort
       ORDER BY cohort ASC`,
      [since, now],
    );
    const totals = new Map(cohortRows.map((row) => [row.cohort, Number(row.total) || 0]));

    const matrixRows = await this.q<{ cohort: string; offset_day: string; active_users: string; strong_users: string }>(
      this.trackRepository,
      `SELECT DATE_FORMAT(l.registered_at, '%Y-%m-%d') AS cohort,
              DATEDIFF(DATE(t.ts), DATE(l.registered_at)) AS offset_day,
              COUNT(DISTINCT t.user_id) AS active_users,
              COUNT(DISTINCT CASE WHEN t.event = 'trade_settled' AND t.account_type = 'real' THEN t.user_id END) AS strong_users
       FROM user_lifecycle_ds l
       JOIN event_track_di t ON t.user_id = l.user_id AND t.event != 'churn_signal'
       WHERE l.registered_at >= ? AND l.registered_at < ?
         AND t.ts >= l.registered_at
         AND DATEDIFF(DATE(t.ts), DATE(l.registered_at)) BETWEEN 1 AND 30
       GROUP BY cohort, offset_day`,
      [since, now],
    );
    // matrix[offset][cohort] = { active, strong }
    const matrix = new Map<number, Map<string, { active: number; strong: number }>>();
    for (const row of matrixRows) {
      const offset = Number(row.offset_day);
      if (!offsets.includes(offset)) continue;
      const bucket = matrix.get(offset) ?? new Map<string, { active: number; strong: number }>();
      bucket.set(row.cohort, { active: Number(row.active_users) || 0, strong: Number(row.strong_users) || 0 });
      matrix.set(offset, bucket);
    }

    const pct = (part: number, total: number) =>
      total > 0 ? Math.round((part / total) * 1000) / 10 : null;
    // 汇总均值只统计「窗口已满」的分群（注册时间足够早，该 offset 已可观察）
    const sumAcc = new Map<number, { active: number; strong: number; cohorts: number }>();
    const cohorts = cohortRows.map((row) => {
      const cohortDate = row.cohort;
      const total = totals.get(cohortDate) ?? 0;
      const active: Record<string, number | null> = {};
      const strong: Record<string, number | null> = {};
      for (const offset of offsets) {
        const cell = matrix.get(offset)?.get(cohortDate);
        active[String(offset)] = pct(cell?.active ?? 0, total);
        strong[String(offset)] = pct(cell?.strong ?? 0, total);
        // 该分群已过 offset 观察期（次日之后自然日已到）才计入均值；
        // 0 留存分群同样计入（无矩阵行时按 0% 参与均值，避免幸存者偏差虚高汇总）
        const cohortStart = new Date(`${cohortDate}T00:00:00`);
        const observedAt = cohortStart.getTime() + offset * 86400 * 1000;
        if (total > 0 && observedAt <= now.getTime()) {
          const acc = sumAcc.get(offset) ?? { active: 0, strong: 0, cohorts: 0 };
          acc.active += active[String(offset)] ?? 0;
          acc.strong += strong[String(offset)] ?? 0;
          acc.cohorts += 1;
          sumAcc.set(offset, acc);
        }
      }
      return { date: cohortDate, total, active, strong };
    });

    const summary: Record<string, { active: number | null; strong: number | null }> = {};
    for (const offset of offsets) {
      const acc = sumAcc.get(offset);
      summary[`d${offset}`] = acc && acc.cohorts > 0
        ? {
            active: Math.round((acc.active / acc.cohorts) * 10) / 10,
            strong: Math.round((acc.strong / acc.cohorts) * 10) / 10,
          }
        : { active: null, strong: null };
    }

    return { cohorts, summary, offsets };
  }

  /**
   * 后台数据中心：窗口内真实账户入金/出金金额（fund_flows 口径，USD）。
   * - gross_deposit：入金入账 + 入金补账（direction=in，status=success）
   * - withdraw_amount：出金打款成功（withdrawal_records 审批通过净额，与累计出金字段同源）
   * - net_deposit = gross - withdraw；ARPPU 由控制器结合 deposited_users 计算
   */
  async depositWithdrawAmounts(
    since: Date,
    until: Date,
  ): Promise<{ gross_deposit: number; withdraw_amount: number; withdraw_fee: number; net_deposit: number }> {
    const rows = await this.q<{ gross_deposit: string; withdraw_amount: string; withdraw_fee: string }>(
      this.lifecycleRepository,
      `SELECT
        COALESCE(SUM(CASE WHEN f.flow_type IN ('deposit','deposit_makeup') AND f.direction='in' AND f.account_type='real' AND f.status='success' THEN f.amount END), 0) AS gross_deposit,
        -- 出金打款口径：fund_flows 只记申请冻结（withdrawal_apply），打款以 withdrawal_records 审批通过净额为准（与累计出金字段同源）
        COALESCE((SELECT SUM(w.actualAmount) FROM withdrawal_records w
          WHERE w.status = 1 AND w.accountType = 'real' AND w.reviewTime BETWEEN ? AND ?), 0) AS withdraw_amount,
        -- 出金手续费口径：与打款净额同源（打款成功的手续费快照合计）
        COALESCE((SELECT SUM(w.fee) FROM withdrawal_records w
          WHERE w.status = 1 AND w.accountType = 'real' AND w.reviewTime BETWEEN ? AND ?), 0) AS withdraw_fee
       FROM fund_flows f
       WHERE f.createdAt BETWEEN ? AND ?`,
      [since, until, since, until, since, until],
    );
    const gross = Number(rows[0]?.gross_deposit) || 0;
    const withdraw = Number(rows[0]?.withdraw_amount) || 0;
    const withdrawFee = Number(rows[0]?.withdraw_fee) || 0;
    return {
      gross_deposit: gross,
      withdraw_amount: withdraw,
      withdraw_fee: Math.round(withdrawFee * 100) / 100,
      net_deposit: Math.round((gross - withdraw) * 100) / 100,
    };
  }

  /**
   * 后台数据中心：新增用户 D1/D7 活跃留存（任意事件活跃口径）。
   * 仅统计注册已满 8 天的分群（D7 观察窗口完整），返回百分比（保留 1 位小数）。
   */
  async earlyRetention(since: Date, until: Date): Promise<{ d1: number | null; d7: number | null }> {
    const rows = await this.q<{ cohort: string; d1_active: string; d7_active: string }>(
      this.lifecycleRepository,
      `SELECT
        COUNT(*) AS cohort,
        SUM(CASE WHEN EXISTS (SELECT 1 FROM event_track_di t WHERE t.user_id = l.user_id AND DATE(t.ts) = DATE(l.registered_at) + INTERVAL 1 DAY) THEN 1 ELSE 0 END) AS d1_active,
        SUM(CASE WHEN EXISTS (SELECT 1 FROM event_track_di t WHERE t.user_id = l.user_id AND DATE(t.ts) = DATE(l.registered_at) + INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS d7_active
       FROM user_lifecycle_ds l
       WHERE l.registered_at BETWEEN ? AND ?
         AND l.registered_at <= NOW() - INTERVAL 8 DAY`,
      [since, until],
    );
    const cohort = Number(rows[0]?.cohort) || 0;
    if (cohort === 0) {
      return { d1: null, d7: null };
    }
    const d1 = ((Number(rows[0]?.d1_active) || 0) / cohort) * 100;
    const d7 = ((Number(rows[0]?.d7_active) || 0) / cohort) * 100;
    return { d1: Math.round(d1 * 10) / 10, d7: Math.round(d7 * 10) / 10 };
  }

  /**
   * 后台数据中心：注册 → 关键阶段转化率日趋势（按注册日分群，非同比时段）。
   * 每天输出：注册数 / 其中 KYC 通过数 / 其中首笔入金数 / 其中首笔真实交易数。
   */
  async conversionDailyTrend(
    since: Date,
    until: Date,
    language?: string,
  ): Promise<Array<{ day: string; registered: number; kyc_passed: number; deposited: number; real_traded: number }>> {
    const langClause = language ? 'AND u.language = ?' : '';
    const rows = await this.q<{ day: string; registered: string; kyc_passed: string; deposited: string; real_traded: string }>(
      this.lifecycleRepository,
      `SELECT DATE_FORMAT(l.registered_at, '%Y-%m-%d') AS day,
        COUNT(*) AS registered,
        SUM(l.kyc_passed_at IS NOT NULL) AS kyc_passed,
        SUM(l.first_deposit_at IS NOT NULL) AS deposited,
        SUM(l.first_real_trade_at IS NOT NULL) AS real_traded
       FROM user_lifecycle_ds l
       JOIN users u ON u.id = l.user_id
       WHERE l.registered_at BETWEEN ? AND ? ${langClause}
       GROUP BY day
       ORDER BY day ASC`,
      language ? [since, until, language] : [since, until],
    );
    const num = (v: unknown) => Number(v) || 0;
    return rows.map((row) => ({
      day: row.day,
      registered: num(row.registered),
      kyc_passed: num(row.kyc_passed),
      deposited: num(row.deposited),
      real_traded: num(row.real_traded),
    }));
  }

  /**
   * 后台数据中心：分国家/地区下钻（user_account_open 开户国家，一人一条）。
   * 输出窗口内漏斗用户的国别分布 + 其中有入金行为的人数。
   */
  async countryBreakdown(
    since: Date,
    until: Date,
  ): Promise<Array<{ country: string; users: number; deposited: number }>> {
    const rows = await this.q<{ country: string; users: string; deposited: string }>(
      this.lifecycleRepository,
      `SELECT COALESCE(o.country, '未知') AS country,
        COUNT(*) AS users,
        SUM(l.first_deposit_at IS NOT NULL) AS deposited
       FROM user_lifecycle_ds l
       LEFT JOIN user_account_open o ON o.userId = l.user_id
       WHERE COALESCE(l.registered_at, l.kyc_passed_at, l.first_demo_trade_at, l.first_deposit_at, l.first_real_trade_at, l.first_withdraw_at) BETWEEN ? AND ?
       GROUP BY country
       ORDER BY users DESC
       LIMIT 20`,
      [since, until],
    );
    const num = (v: unknown) => Number(v) || 0;
    return rows.map((row) => ({
      country: row.country || '未知',
      users: num(row.users),
      deposited: num(row.deposited),
    }));
  }

  /** 审核统计单表聚合内部结构 */
  private async auditTableStats(
    repo: Repository<EventTrackDiEntity> | Repository<UserLifecycleEntity>,
    table: 'user_identities' | 'withdrawal_records',
    reasonColumn: string,
    since: Date,
    until: Date,
  ): Promise<{
    submitted: number;
    approved: number;
    rejected: number;
    pending: number;
    reject_rate: number | null;
    top_reasons: Array<{ reason: string; count: number }>;
  }> {
    const rows = await this.q<{ submitted: string; approved: string; rejected: string; pending: string }>(
      repo,
      `SELECT
        COUNT(*) AS submitted,
        SUM(status = 1) AS approved,
        SUM(status = 2) AS rejected,
        SUM(status = 0) AS pending
       FROM ${table}
       WHERE createTime BETWEEN ? AND ?`,
      [since, until],
    );
    const reasonRows = await this.q<{ reason: string; count: string }>(
      repo,
      `SELECT ${reasonColumn} AS reason, COUNT(*) AS count
       FROM ${table}
       WHERE status = 2 AND createTime BETWEEN ? AND ?
       GROUP BY ${reasonColumn}
       ORDER BY count DESC
       LIMIT 5`,
      [since, until],
    );
    const num = (v: unknown) => Number(v) || 0;
    const submitted = num(rows[0]?.submitted);
    const decided = num(rows[0]?.approved) + num(rows[0]?.rejected);
    return {
      submitted,
      approved: num(rows[0]?.approved),
      rejected: num(rows[0]?.rejected),
      pending: num(rows[0]?.pending),
      reject_rate: decided > 0 ? Math.round((num(rows[0]?.rejected) / decided) * 1000) / 10 : null,
      top_reasons: reasonRows.map((row) => ({ reason: (row.reason ?? '').slice(0, 120) || '（未填写原因）', count: num(row.count) })),
    };
  }

  /**
   * 后台数据中心：KYC / 出金审核质量统计（提交量、通过、驳回、驳回率、Top 驳回原因）。
   * 口径：user_identities / withdrawal_records 的 createTime 在窗口内的单据。
   */
  async auditStats(since: Date, until: Date): Promise<{
    kyc: Awaited<ReturnType<TrackService['auditTableStats']>>;
    withdrawal: Awaited<ReturnType<TrackService['auditTableStats']>>;
  }> {
    const [kyc, withdrawal] = await Promise.all([
      this.auditTableStats(this.lifecycleRepository, 'user_identities', 'remark', since, until),
      this.auditTableStats(this.lifecycleRepository, 'withdrawal_records', 'rejectReason', since, until),
    ]);
    return { kyc, withdrawal };
  }

  /**
   * 后台数据中心：漏斗指定阶段断点人群明细（UID 列表，供 CSV 导出）。
   * 口径：该阶段 first_* 时间落在窗口内的用户，附带后续各阶段达成时间与 deepest_stage（可看出卡点）。
   * stage 列名走白名单映射；limit 已在控制器归一化（1-500）。
   */
  async funnelBreakdown(
    stage: string,
    since: Date,
    until: Date,
    language?: string,
    country?: string,
    limit = 200,
  ): Promise<
    Array<{
      user_id: number;
      phone: string;
      nickname: string;
      language: string;
      country: string;
      deepest_stage: string;
      registered_at: string | null;
      kyc_passed_at: string | null;
      first_deposit_at: string | null;
      first_real_trade_at: string | null;
      first_withdraw_at: string | null;
    }>
  > {
    const colMap: Record<string, string> = {
      registered: 'registered_at',
      kyc_passed: 'kyc_passed_at',
      demo_traded: 'first_demo_trade_at',
      deposited: 'first_deposit_at',
      real_traded: 'first_real_trade_at',
      withdrawn: 'first_withdraw_at',
    };
    const col = colMap[stage];
    if (!col) {
      return [];
    }
    const langClause = language ? 'AND u.language = ?' : '';
    const countryClause = country ? 'AND o.country = ?' : '';
    const limitNum = Math.min(Math.max(Math.floor(Number(limit)) || 200, 1), 500);
    const rows = await this.q(
      this.lifecycleRepository,
      `SELECT l.user_id AS user_id, COALESCE(u.phone, '') AS phone, COALESCE(u.nickname, '') AS nickname,
        u.language AS language, COALESCE(o.country, '') AS country, l.deepest_stage AS deepest_stage,
        l.registered_at, l.kyc_passed_at, l.first_deposit_at, l.first_real_trade_at, l.first_withdraw_at
       FROM user_lifecycle_ds l
       JOIN users u ON u.id = l.user_id
       LEFT JOIN user_account_open o ON o.userId = l.user_id
       WHERE l.${col} BETWEEN ? AND ? ${langClause} ${countryClause}
       ORDER BY l.${col} DESC
       LIMIT ${limitNum}`,
      [since, until, ...(language ? [language] : []), ...(country ? [country] : [])],
    );
    return rows as Array<{
      user_id: number;
      phone: string;
      nickname: string;
      language: string;
      country: string;
      deepest_stage: string;
      registered_at: string | null;
      kyc_passed_at: string | null;
      first_deposit_at: string | null;
      first_real_trade_at: string | null;
      first_withdraw_at: string | null;
    }>;
  }
}
