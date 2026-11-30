import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { RedisService } from '../redis/redis.service';
import { TrackService } from '../track/track.service';
import { ChurnService } from '../track/churn.service';

/** 漏斗阶段中文标签（admin 数据中心展示口径） */
const STAGE_LABELS: Record<string, string> = {
  registered: '注册成功',
  kyc_passed: '开户(KYC)通过',
  demo_traded: '完成模拟交易',
  deposited: '入金到账',
  real_traded: '完成真实交易',
  withdrawn: '出金打款',
};

const CACHE_TTL_SECONDS = 300; // Redis 缓存 5 分钟，避免大表实时聚合拖垮接口

/**
 * 管理端 · 数据中心控制器（用户转化看板）
 * - GET /admin/analytics/overview：总览（核心指标卡 + 日趋势 + 全链路漏斗 + 埋点健康度）
 * - GET /admin/analytics/funnel：转化漏斗明细（支持语言维度下钻）
 * 数据来源：event_track_di（行为事件）+ user_lifecycle_ds（生命周期快照，服务端口径）
 */
@Controller('admin/analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminAnalyticsController {
  constructor(
    private readonly trackService: TrackService,
    private readonly churnService: ChurnService,
    private readonly redisService: RedisService,
    private readonly dataSource: DataSource,
  ) {}

  /** 数据中心总览（默认落地页）；refresh=1 绕过 Redis 缓存强制重算 */
  @Get('overview')
  async overview(@Query('days') days?: string, @Query('refresh') refresh?: string) {
    const windowDays = this.parseDays(days);
    const cacheKey = `analytics:overview:v2:${windowDays}`;
    if (refresh !== '1') {
      const cached = await this.redisService.get(cacheKey);
      if (cached) {
        return { data: JSON.parse(cached), code: 0, msg: '请求成功' };
      }
    }

    const until = new Date();
    const since = new Date(until.getTime() - windowDays * 86400 * 1000);
    const prevSince = new Date(since.getTime() - windowDays * 86400 * 1000);
    const weekSince = new Date(until.getTime() - 7 * 86400 * 1000);

    const [funnel, prevFunnel, trend, weeklyRealActive, health, amounts, retention, conversionTrend] = await Promise.all([
      this.trackService.funnelCounts(since, until),
      this.trackService.funnelCounts(prevSince, since),
      this.trackService.eventDailyTrend(
        ['register_success', 'deposit_success', 'withdraw_success', 'trade_settled'],
        since,
        until,
      ),
      this.trackService.weeklyRealTradeActiveUsers(weekSince, until),
      this.trackService.healthSummary(24),
      this.trackService.depositWithdrawAmounts(since, until),
      this.trackService.earlyRetention(since, until),
      this.trackService.conversionDailyTrend(since, until),
    ]);

    const funnelMap = new Map(funnel.map((item) => [item.stage, item.users]));
    const prevMap = new Map(prevFunnel.map((item) => [item.stage, item.users]));
    const buildSummary = (map: Map<string, number>) => ({
      new_users: map.get('registered') ?? 0,
      kyc_passed: map.get('kyc_passed') ?? 0,
      demo_traded: map.get('demo_traded') ?? 0,
      deposited_users: map.get('deposited') ?? 0,
      real_traded_users: map.get('real_traded') ?? 0,
      withdrawn_users: map.get('withdrawn') ?? 0,
    });
    const summary = {
      ...buildSummary(funnelMap),
      /** 北极星指标 W-RTAU：近 7 日真实交易活跃用户数 */
      weekly_real_active: weeklyRealActive,
    };
    /** 环比：当前窗口 vs 上一窗口（%），基数为 0 时返回 null */
    const change = (cur: number, prev: number) =>
      prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null;
    const prev_summary = buildSummary(prevMap);
    const summary_change = {
      new_users: change(summary.new_users, prev_summary.new_users),
      kyc_passed: change(summary.kyc_passed, prev_summary.kyc_passed),
      demo_traded: change(summary.demo_traded, prev_summary.demo_traded),
      deposited_users: change(summary.deposited_users, prev_summary.deposited_users),
      real_traded_users: change(summary.real_traded_users, prev_summary.real_traded_users),
      withdrawn_users: change(summary.withdrawn_users, prev_summary.withdrawn_users),
    };

    const data = {
      days: windowDays,
      summary,
      summary_change,
      prev_summary,
      /** 金额口径（fund_flows，USD）：ARPPU = 总入金 / 入金人数 */
      amounts: {
        ...amounts,
        arppu:
          (funnelMap.get('deposited') ?? 0) > 0
            ? Math.round((amounts.gross_deposit / (funnelMap.get('deposited') ?? 1)) * 100) / 100
            : null,
      },
      /** 新增用户 D1/D7 活跃留存（仅统计观察期已满分群） */
      retention,
      /** 注册 → 关键阶段转化率日趋势（按注册日分群） */
      conversion_trend: conversionTrend,
      trend,
      funnel: this.toFunnelRows(funnel),
      health,
    };
    await this.redisService.set(cacheKey, JSON.stringify(data), CACHE_TTL_SECONDS);
    return { data, code: 0, msg: '请求成功' };
  }

  /** 转化漏斗明细（支持 language / country 维度下钻）；refresh=1 绕过 Redis 缓存强制重算 */
  @Get('funnel')
  async funnel(
    @Query('days') days?: string,
    @Query('language') language?: string,
    @Query('country') country?: string,
    @Query('refresh') refresh?: string,
  ) {
    const windowDays = this.parseDays(days);
    const lang = (language ?? '').trim();
    const countryName = (country ?? '').trim();
    const cacheKey = `analytics:funnel:${windowDays}:${lang || 'all'}:${countryName || 'all'}`;
    if (refresh !== '1') {
      const cached = await this.redisService.get(cacheKey);
      if (cached) {
        return { data: JSON.parse(cached), code: 0, msg: '请求成功' };
      }
    }

    const until = new Date();
    const since = new Date(until.getTime() - windowDays * 86400 * 1000);

    const [rows, languageBreakdown, verifySend, countryRows, audit] = await Promise.all([
      this.trackService.funnelCounts(since, until, lang || undefined, countryName || undefined),
      this.trackService.registeredLanguageBreakdown(since, until),
      this.trackService.eventCounts(['verify_code_send'], since, until, lang || undefined),
      this.trackService.countryBreakdown(since, until),
      this.trackService.auditStats(since, until),
    ]);

    const data = {
      days: windowDays,
      language: lang || 'all',
      country: countryName || 'all',
      stages: this.toFunnelRows(rows),
      language_breakdown: languageBreakdown,
      /** 分国家/地区下钻分布（开户国家口径） */
      country_breakdown: countryRows,
      /** KYC / 出金审核质量统计 */
      audit,
      verify_code_send: verifySend.verify_code_send ?? 0,
    };
    await this.redisService.set(cacheKey, JSON.stringify(data), CACHE_TTL_SECONDS);
    return { data, code: 0, msg: '请求成功' };
  }

  /** 漏斗断点人群明细（UID 列表，供前端展示与 CSV 导出，不分页不缓存，上限 500） */
  @Get('funnel-breakdown')
  async funnelBreakdown(
    @Query('stage') stage?: string,
    @Query('days') days?: string,
    @Query('language') language?: string,
    @Query('country') country?: string,
    @Query('limit') limit?: string,
  ) {
    const windowDays = this.parseDays(days);
    const stageName = (stage ?? '').trim();
    const limitNum = Math.min(Math.max(Number(limit) || 200, 1), 500);
    const until = new Date();
    const since = new Date(until.getTime() - windowDays * 86400 * 1000);
    const rows = await this.trackService.funnelBreakdown(
      stageName,
      since,
      until,
      (language ?? '').trim() || undefined,
      (country ?? '').trim() || undefined,
      limitNum,
    );
    return { data: { stage: stageName, days: windowDays, rows, total: rows.length }, code: 0, msg: '请求成功' };
  }

  /** 生命周期分群矩阵（模块 C）：阶段 × 人数/占比/周环比/停留/升级率/流失率 */
  @Get('lifecycle')
  async lifecycle() {
    const cacheKey = 'analytics:lifecycle';
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      return { data: JSON.parse(cached), code: 0, msg: '请求成功' };
    }
    const matrix = await this.trackService.lifecycleMatrix();
    const total = matrix.total_users;
    const data = {
      ...matrix,
      stages: matrix.stages.map((row) => ({
        ...row,
        /** 占比：当前停留人群占总生命周期用户比例 */
        share: total > 0 ? Math.round((row.at_stage / total) * 1000) / 10 : 0,
        /** 7 日新进入周环比（近 7 天 vs 前 7 天，%） */
        week_change:
          row.entered_prev_7d > 0
            ? Math.round(((row.entered_7d - row.entered_prev_7d) / row.entered_prev_7d) * 1000) / 10
            : row.entered_7d > 0
              ? 100
              : 0,
        /** 升级率：7 天前已到达该阶段且现已更深的比例（%） */
        upgrade_rate:
          row.reached - row.entered_7d > 0
            ? Math.round((row.upgraded / (row.reached - row.entered_7d)) * 1000) / 10
            : null,
        /** 流失率：当前停留人群中超阈值未活跃的比例（%） */
        churn_rate:
          row.at_stage > 0 ? Math.round((row.churned / row.at_stage) * 1000) / 10 : null,
      })),
    };
    await this.redisService.set(cacheKey, JSON.stringify(data), CACHE_TTL_SECONDS);
    return { data, code: 0, msg: '请求成功' };
  }

  /** 留存曲线 + 流失概览（模块 E）：按注册日分群的 D1/D3/D7/D14/D30 活跃留存与强留存 */
  @Get('retention')
  async retention(@Query('days') days?: string) {
    const windowDays = this.parseDays(days);
    const cacheKey = `analytics:retention:${windowDays}`;
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      return { data: JSON.parse(cached), code: 0, msg: '请求成功' };
    }
    const curve = await this.trackService.retentionCurve(windowDays);
    const churnSummary = await this.churnService.alertSummary();
    const data = { days: windowDays, ...curve, churn: churnSummary };
    await this.redisService.set(cacheKey, JSON.stringify(data), CACHE_TTL_SECONDS);
    return { data, code: 0, msg: '请求成功' };
  }

  /** 流失预警名单（最新快照，分页，支持信号/语言/国家筛选） */
  @Get('churn-list')
  async churnList(
    @Query('signal') signal?: string,
    @Query('language') language?: string,
    @Query('country') country?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = Math.max(Number(page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 200);
    const result = await this.churnService.listAlerts({
      signal: (signal ?? '').trim() || undefined,
      language: (language ?? '').trim() || undefined,
      country: (country ?? '').trim() || undefined,
      page: pageNum,
      limit: limitNum,
    });
    return {
      data: {
        ...result,
        page: pageNum,
        limit: limitNum,
        total_pages: Math.max(Math.ceil(result.total / limitNum), 1),
      },
      code: 0,
      msg: '请求成功',
    };
  }

  /** 手动触发一次流失扫描（运营刷新名单，重算后清除相关缓存） */
  @Post('churn/run')
  async churnRun() {
    const result = await this.churnService.runChurnScan();
    await this.redisService.del('analytics:lifecycle');
    await this.redisService.del('analytics:retention:7');
    await this.redisService.del('analytics:retention:30');
    await this.redisService.del('analytics:retention:90');
    return { data: result, code: 0, msg: '请求成功' };
  }

  /**
   * 交易品种分析（数据中心）：基于真实账户已平仓订单（trade_orders）
   * - 品种维度：订单/用户/投资额/盈亏/客损/胜率/多空/平均到期时长 + 占比
   * - 分布维度：到期时长分布（下单时选择的固定到期）、单笔盈亏分布、多空方向、24 小时时段分布（北京时间）、日趋势
   * refresh=1 绕过 Redis 缓存强制重算
   */
  @Get('symbols')
  async symbols(@Query('days') days?: string, @Query('refresh') refresh?: string) {
    const windowDays = this.parseDays(days);
    const cacheKey = `analytics:symbols:v3:${windowDays}`;
    if (refresh !== '1') {
      const cached = await this.redisService.get(cacheKey);
      if (cached) {
        return { data: JSON.parse(cached), code: 0, msg: '请求成功' };
      }
    }

    const until = new Date();
    const since = new Date(until.getTime() - windowDays * 86400 * 1000);
    const n = (v: unknown) => Number(v ?? 0) || 0;

    // 基础口径：真实账户 + 已平仓 + 平仓时间落在窗口内
    const base = `account_type = 'real' AND status = 'closed' AND close_time IS NOT NULL AND close_time >= ?`;

    // 总览 + 多空方向（单行聚合）
    const [summaryRow] = await this.dataSource.query(
      `SELECT
        COUNT(*) AS orders,
        COUNT(DISTINCT user_id) AS users,
        COALESCE(SUM(investment_amount), 0) AS investment,
        COALESCE(SUM(profit_loss), 0) AS user_pnl,
        COALESCE(SUM(CASE WHEN result = 'win' THEN 1 ELSE 0 END), 0) AS wins,
        COALESCE(SUM(CASE WHEN result = 'loss' THEN 1 ELSE 0 END), 0) AS losses,
        COALESCE(SUM(CASE WHEN result = 'draw' THEN 1 ELSE 0 END), 0) AS draws,
        COALESCE(AVG(investment_amount), 0) AS avg_investment,
        COALESCE(SUM(trade_type = 'bull'), 0) AS bulls,
        COALESCE(SUM(trade_type = 'bear'), 0) AS bears,
        -- 真实资金口径：亏损单扣真实出资，盈利单按真实出资占比折算利润（存量订单 real_cash_portion 为 NULL 回退投资额）
        COALESCE(SUM(CASE WHEN result = 'loss' THEN COALESCE(real_cash_portion, investment_amount) ELSE 0 END), 0) AS real_loss,
        COALESCE(SUM(CASE WHEN result = 'win' THEN profit_loss * COALESCE(real_cash_portion, investment_amount) / NULLIF(investment_amount, 0) ELSE 0 END), 0) AS real_win_profit
      FROM trade_orders WHERE ${base}`,
      [since],
    );

    // 最常用到期时长（众数）：订单到期时长为下单时固定选择，取出现次数最多的值
    const [modeRow] = await this.dataSource.query(
      `SELECT duration_seconds, COUNT(*) AS c
      FROM trade_orders WHERE ${base}
      GROUP BY duration_seconds
      ORDER BY c DESC
      LIMIT 1`,
      [since],
    );

    // 品种维度聚合（名称取 products.name_cn 管理后台统一中文展示，订单快照名兜底）
    const symbolRows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT
        t.stock_code,
        COALESCE(MAX(p.name_cn), MAX(t.stock_name)) AS stock_name,
        COUNT(*) AS orders,
        COUNT(DISTINCT t.user_id) AS users,
        COALESCE(SUM(t.investment_amount), 0) AS investment,
        COALESCE(SUM(t.profit_loss), 0) AS user_pnl,
        COALESCE(SUM(t.result = 'win'), 0) AS wins,
        COALESCE(SUM(t.result = 'loss'), 0) AS losses,
        COALESCE(SUM(t.result = 'draw'), 0) AS draws,
        COALESCE(SUM(t.trade_type = 'bull'), 0) AS bulls,
        COALESCE(SUM(t.trade_type = 'bear'), 0) AS bears,
        COALESCE(AVG(t.duration_seconds), 0) AS avg_duration,
        COALESCE(SUM(CASE WHEN t.result = 'loss' THEN COALESCE(t.real_cash_portion, t.investment_amount) ELSE 0 END), 0) AS real_loss,
        COALESCE(SUM(CASE WHEN t.result = 'win' THEN t.profit_loss * COALESCE(t.real_cash_portion, t.investment_amount) / NULLIF(t.investment_amount, 0) ELSE 0 END), 0) AS real_win_profit
      FROM trade_orders t
      LEFT JOIN products p ON p.code = t.stock_code
      WHERE ${base}
      GROUP BY t.stock_code
      ORDER BY orders DESC`,
      [since],
    );

    // 到期时长分布：按订单下单时选择的固定到期时长（duration_seconds）分桶，对齐 DEFAULT_DURATION_OPTIONS（admin-market.controller.ts）
    const durationRows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT
        CASE
          WHEN duration_seconds = 15 THEN '15s'
          WHEN duration_seconds = 30 THEN '30s'
          WHEN duration_seconds = 60 THEN '60s'
          WHEN duration_seconds = 180 THEN '180s'
          WHEN duration_seconds = 300 THEN '300s'
          WHEN duration_seconds = 600 THEN '600s'
          WHEN duration_seconds = 900 THEN '900s'
          WHEN duration_seconds = 1800 THEN '1800s'
          ELSE 'other'
        END AS bucket,
        COUNT(*) AS orders,
        COALESCE(SUM(investment_amount), 0) AS investment,
        COALESCE(SUM(profit_loss), 0) AS user_pnl,
        COALESCE(SUM(result = 'win'), 0) AS wins,
        COALESCE(SUM(result = 'loss'), 0) AS losses
      FROM trade_orders WHERE ${base}
      GROUP BY bucket`,
      [since],
    );

    // 单笔盈亏分布（USD 区间，draw 归为平局）
    const pnlRows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT
        CASE
          WHEN result = 'draw' OR profit_loss = 0 THEN 'draw'
          WHEN profit_loss <= -50 THEN 'loss_50p'
          WHEN profit_loss < -10 THEN 'loss_10_50'
          WHEN profit_loss < 0 THEN 'loss_0_10'
          WHEN profit_loss <= 10 THEN 'win_0_10'
          WHEN profit_loss <= 50 THEN 'win_10_50'
          ELSE 'win_50p'
        END AS bucket,
        COUNT(*) AS orders,
        COALESCE(SUM(profit_loss), 0) AS pnl
      FROM trade_orders WHERE ${base}
      GROUP BY bucket`,
      [since],
    );

    // 24 小时时段分布（开仓时间，数据库时区 = 北京时间 UTC+8）
    const hourlyRows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT
        HOUR(open_time) AS hour,
        COUNT(*) AS orders,
        COALESCE(SUM(profit_loss), 0) AS user_pnl,
        COUNT(DISTINCT user_id) AS users
      FROM trade_orders WHERE ${base}
      GROUP BY HOUR(open_time)`,
      [since],
    );

    // 日趋势（按平仓日）
    const trendRows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT
        DATE_FORMAT(close_time, '%Y-%m-%d') AS day,
        COUNT(*) AS orders,
        COUNT(DISTINCT user_id) AS users,
        COALESCE(SUM(investment_amount), 0) AS investment,
        COALESCE(SUM(profit_loss), 0) AS user_pnl
      FROM trade_orders WHERE ${base}
      GROUP BY day
      ORDER BY day`,
      [since],
    );

    const orders = n(summaryRow?.orders);
    const wins = n(summaryRow?.wins);
    const losses = n(summaryRow?.losses);
    const decided = wins + losses;
    const rate = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
    const round2 = (v: number) => Math.round(v * 100) / 100;

    const bySymbol = symbolRows.map((row) => {
      const w = n(row.wins);
      const l = n(row.losses);
      const realLoss = n(row.real_loss);
      const realWinProfit = n(row.real_win_profit);
      return {
        symbol: String(row.stock_code),
        name: row.stock_name ? String(row.stock_name) : null,
        orders: n(row.orders),
        users: n(row.users),
        investment: round2(n(row.investment)),
        user_pnl: round2(n(row.user_pnl)),
        /** 平台盈亏 = -用户净盈亏（用户亏 → 平台赚） */
        platform_pnl: round2(-n(row.user_pnl)),
        /** 真实资金客损 = 真实出资亏损 − 真实出资利润（正 = 平台真实赚；赠金部分已剔除） */
        real_customer_loss: round2(realLoss - realWinProfit),
        win_rate: rate(w, w + l),
        bull_rate: rate(n(row.bulls), n(row.bulls) + n(row.bears)),
        avg_duration_seconds: Math.round(n(row.avg_duration)),
      };
    });

    const durationOrder = ['15s', '30s', '60s', '180s', '300s', '600s', '900s', '1800s', 'other'];
    const durationLabels: Record<string, string> = {
      '15s': '15秒',
      '30s': '30秒',
      '60s': '1分钟',
      '180s': '3分钟',
      '300s': '5分钟',
      '600s': '10分钟',
      '900s': '15分钟',
      '1800s': '30分钟',
      other: '其他',
    };
    const durationMap = new Map(durationRows.map((row) => [String(row.bucket), row]));
    const durations = durationOrder.map((key) => {
      const row = durationMap.get(key);
      const w = n(row?.wins);
      const l = n(row?.losses);
      return {
        bucket: key,
        label: durationLabels[key],
        orders: n(row?.orders),
        investment: round2(n(row?.investment)),
        user_pnl: round2(n(row?.user_pnl)),
        win_rate: rate(w, w + l),
      };
    });

    const pnlOrder = ['loss_50p', 'loss_10_50', 'loss_0_10', 'draw', 'win_0_10', 'win_10_50', 'win_50p'];
    const pnlLabels: Record<string, string> = {
      loss_50p: '大亏 ≤-50',
      loss_10_50: '中亏 -50~-10',
      loss_0_10: '小亏 -10~0',
      draw: '平局',
      win_0_10: '小盈 0~10',
      win_10_50: '中盈 10~50',
      win_50p: '大盈 >50',
    };
    const pnlMap = new Map(pnlRows.map((row) => [String(row.bucket), row]));
    const pnl_distribution = pnlOrder.map((key) => ({
      bucket: key,
      label: pnlLabels[key],
      orders: n(pnlMap.get(key)?.orders),
      pnl: round2(n(pnlMap.get(key)?.pnl)),
    }));

    const hourly = Array.from({ length: 24 }, (_, hour) => {
      const row = hourlyRows.find((item) => n(item.hour) === hour);
      return {
        hour,
        orders: n(row?.orders),
        users: n(row?.users),
        user_pnl: round2(n(row?.user_pnl)),
      };
    });

    const bulls = n(summaryRow?.bulls);
    const bears = n(summaryRow?.bears);

    const data: Record<string, unknown> = {
      days: windowDays,
      summary: {
        orders,
        users: n(summaryRow?.users),
        investment: round2(n(summaryRow?.investment)),
        /** 用户视角净盈亏（正 = 用户整体盈利） */
        user_pnl: round2(n(summaryRow?.user_pnl)),
        /** 平台视角净盈亏 = -用户净盈亏 */
        platform_pnl: round2(-n(summaryRow?.user_pnl)),
        /** 真实资金客损（剔除赠金出资部分，净口径） */
        real_customer_loss: round2(n(summaryRow?.real_loss) - n(summaryRow?.real_win_profit)),
        /** 毛客损：仅亏损单真实出资扣减（与订单管理页口径一致），供对比展示 */
        real_gross_loss: round2(n(summaryRow?.real_loss)),
        /** 盈利单真实出资利润折算（毛客损 − 此项 = 净客损） */
        real_win_profit_share: round2(n(summaryRow?.real_win_profit)),
        win_rate: rate(wins, decided),
        avg_investment: round2(n(summaryRow?.avg_investment)),
        /** 最常用到期时长（秒）：订单到期时长为下单时固定选择，取众数 */
        mode_duration_seconds: n(modeRow?.duration_seconds),
        draws: n(summaryRow?.draws),
      },
      by_symbol: bySymbol,
      duration_distribution: durations,
      pnl_distribution,
      hourly,
      trend: trendRows.map((row) => ({
        day: String(row.day),
        orders: n(row.orders),
        users: n(row.users),
        investment: round2(n(row.investment)),
        user_pnl: round2(n(row.user_pnl)),
      })),
    };
    // 多空胜率单独计算（bull/bear 各自 win/decided）
    const directionRows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT trade_type,
        COUNT(*) AS orders,
        COALESCE(SUM(result = 'win'), 0) AS wins,
        COALESCE(SUM(result = 'loss'), 0) AS losses,
        COALESCE(SUM(profit_loss), 0) AS user_pnl
      FROM trade_orders WHERE ${base}
      GROUP BY trade_type`,
      [since],
    );
    const bullRow = directionRows.find((row) => String(row.trade_type) === 'bull');
    const bearRow = directionRows.find((row) => String(row.trade_type) === 'bear');
    data.direction = {
      bulls,
      bears,
      bull_rate: rate(bulls, bulls + bears),
      bull_win_rate: rate(n(bullRow?.wins), n(bullRow?.wins) + n(bullRow?.losses)),
      bear_win_rate: rate(n(bearRow?.wins), n(bearRow?.wins) + n(bearRow?.losses)),
      bull_user_pnl: round2(n(bullRow?.user_pnl)),
      bear_user_pnl: round2(n(bearRow?.user_pnl)),
    };
    await this.redisService.set(cacheKey, JSON.stringify(data), CACHE_TTL_SECONDS);
    return { data, code: 0, msg: '请求成功' };
  }

  /** 漏斗行补全：阶段标签 + 相对上一级的转化率 */  private toFunnelRows(rows: Array<{ stage: string; users: number }>) {
    return rows.map((row, index) => {
      const prev = index > 0 ? rows[index - 1].users : row.users;
      return {
        stage: row.stage,
        label: STAGE_LABELS[row.stage] ?? row.stage,
        users: row.users,
        /** 相对上一阶段转化率（首阶段为 100%） */
        rate_from_prev: prev > 0 ? Math.round((row.users / prev) * 1000) / 10 : null,
      };
    });
  }

  /** 时间窗参数解析（默认 30 天，范围 1-180） */
  private parseDays(days?: string): number {
    const n = Number(days);
    if (!Number.isFinite(n) || n <= 0) {
      return 30;
    }
    return Math.min(Math.max(Math.floor(n), 1), 180);
  }
}
