import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiClient, extractData } from '../../utils/api';
import { InfoTip } from '../../components/AdminUI';

/** 总览接口返回结构（backend AdminAnalyticsController.overview） */
interface AnalyticsOverviewData {
  days: number;
  summary: {
    new_users: number;
    kyc_passed: number;
    demo_traded: number;
    deposited_users: number;
    real_traded_users: number;
    withdrawn_users: number;
    weekly_real_active: number;
  };
  /** 指标环比（当前窗口 vs 上一窗口，%），基数为 0 时为 null */
  summary_change: Record<string, number | null>;
  /** 金额口径（fund_flows，USD） */
  amounts: {
    gross_deposit: number;
    withdraw_amount: number;
    withdraw_fee: number;
    net_deposit: number;
    arppu: number | null;
  };
  /** 新增用户 D1/D7 活跃留存（观察期已满分群），无数据时为 null */
  retention: { d1: number | null; d7: number | null };
  /** 注册 → 关键阶段转化率日趋势（按注册日分群） */
  conversion_trend: Array<{ day: string; registered: number; kyc_passed: number; deposited: number; real_traded: number }>;
  trend: Array<{ day: string; event: string; total: number }>;
  funnel: Array<{ stage: string; label: string; users: number; rate_from_prev: number | null }>;
  health: { client_events: number; server_events: number; distinct_events: number };
}

const WINDOW_OPTIONS = [7, 30, 90];

/** 环比小标签：上涨绿、下降红、无基数灰 */
function ChangeBadge({ change }: { change: number | null | undefined }) {
  if (change === null || change === undefined) {
    return <span className="text-[11px] text-slate-400">环比 —</span>;
  }
  const up = change >= 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${up ? 'text-emerald-600' : 'text-red-600'}`}>
      {up ? '▲' : '▼'} {Math.abs(change)}% 环比
    </span>
  );
}

/** 指标卡（支持环比与口径说明） */
function MetricCard({ label, value, sub, warn, change, info }: { label: string; value: number | string; sub?: string; warn?: boolean; change?: number | null; info?: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3">
      <div className="mb-1.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
        {label}
        {info && <InfoTip text={info} />}
      </div>
      <div className={`text-xl font-semibold ${warn ? 'text-red-600' : 'text-slate-950'}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
      {change !== undefined && <div className="mt-0.5"><ChangeBadge change={change} /></div>}
    </div>
  );
}

/** 全链路漏斗（CSS 条形，无图表库依赖）：转化率 < 30% 标红提示断点 */
export function FunnelBars({
  rows,
}: {
  rows: Array<{ stage: string; label: string; users: number; rate_from_prev: number | null }>;
}) {
  const max = Math.max(...rows.map((row) => row.users), 1);
  return (
    <div className="space-y-2.5">
      {rows.map((row, index) => {
        const ratio = row.users / max;
        const rate = row.rate_from_prev;
        return (
          <div key={row.stage} className="flex items-center gap-3">
            <div className="w-28 shrink-0 text-xs text-slate-600">{row.label}</div>
            <div className="h-6 flex-1 rounded bg-slate-100">
              <div
                className="flex h-6 items-center justify-end rounded bg-indigo-500 pr-2 text-[11px] font-medium text-white"
                style={{ width: `${Math.max(ratio * 100, 8)}%` }}
              >
                {row.users.toLocaleString()}
              </div>
            </div>
            <div className={`w-16 shrink-0 text-right text-xs ${index > 0 && rate !== null && rate < 30 ? 'font-semibold text-red-600' : 'text-slate-500'}`}>
              {index === 0 ? '—' : rate === null ? '—' : `${rate}%`}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** 关键事件日趋势（手写 SVG 折线，无图表库依赖） */
function TrendChart({ series }: { series: Array<{ day: string; register: number; deposit: number; trade: number }> }) {
  const width = 720;
  const height = 200;
  const padding = { top: 12, right: 12, bottom: 24, left: 36 };
  if (series.length === 0) {
    return <div className="py-10 text-center text-sm text-slate-400">所选时间窗内暂无事件数据</div>;
  }
  const max = Math.max(...series.flatMap((item) => [item.register, item.deposit, item.trade]), 1);
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const x = (index: number) => padding.left + (series.length === 1 ? innerW / 2 : (index / (series.length - 1)) * innerW);
  const y = (value: number) => padding.top + innerH - (value / max) * innerH;
  const line = (pick: (item: { register: number; deposit: number; trade: number }) => number) =>
    series.map((item, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(pick(item)).toFixed(1)}`).join(' ');
  const dayCount = series.length;
  const tickStep = Math.max(1, Math.ceil(dayCount / 10));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      {[0, 0.5, 1].map((ratio) => (
        <g key={ratio}>
          <line x1={padding.left} x2={width - padding.right} y1={y(max * ratio)} y2={y(max * ratio)} stroke="#e2e8f0" strokeWidth={1} />
          <text x={padding.left - 6} y={y(max * ratio) + 3} textAnchor="end" fontSize={10} fill="#94a3b8">
            {Math.round(max * ratio)}
          </text>
        </g>
      ))}
      <path d={line((item) => item.register)} fill="none" stroke="#6366f1" strokeWidth={2} />
      <path d={line((item) => item.deposit)} fill="none" stroke="#10b981" strokeWidth={2} />
      <path d={line((item) => item.trade)} fill="none" stroke="#f59e0b" strokeWidth={2} />
      {series.map((item, index) =>
        index % tickStep === 0 ? (
          <text key={item.day} x={x(index)} y={height - 8} textAnchor="middle" fontSize={10} fill="#94a3b8">
            {item.day.slice(5)}
          </text>
        ) : null,
      )}
    </svg>
  );
}

/** 注册 → 关键阶段转化率日趋势（百分比折线） */
function ConversionChart({ series }: { series: AnalyticsOverviewData['conversion_trend'] }) {
  const width = 720;
  const height = 200;
  const padding = { top: 12, right: 12, bottom: 24, left: 36 };
  if (series.length === 0) {
    return <div className="py-10 text-center text-sm text-slate-400">所选时间窗内暂无注册数据</div>;
  }
  const rate = (part: number, base: number) => (base > 0 ? Math.round((part / base) * 1000) / 10 : 0);
  const points = series.map((item) => ({
    day: item.day,
    kyc: rate(item.kyc_passed, item.registered),
    deposit: rate(item.deposited, item.registered),
    real: rate(item.real_traded, item.registered),
  }));
  const max = Math.max(...points.flatMap((item) => [item.kyc, item.deposit, item.real]), 1);
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const x = (index: number) => padding.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const y = (value: number) => padding.top + innerH - (value / max) * innerH;
  const line = (pick: (item: { kyc: number; deposit: number; real: number }) => number) =>
    points.map((item, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(pick(item)).toFixed(1)}`).join(' ');
  const tickStep = Math.max(1, Math.ceil(points.length / 10));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      {[0, 0.5, 1].map((ratio) => (
        <g key={ratio}>
          <line x1={padding.left} x2={width - padding.right} y1={y(max * ratio)} y2={y(max * ratio)} stroke="#e2e8f0" strokeWidth={1} />
          <text x={padding.left - 6} y={y(max * ratio) + 3} textAnchor="end" fontSize={10} fill="#94a3b8">
            {Math.round(max * ratio)}%
          </text>
        </g>
      ))}
      <path d={line((item) => item.kyc)} fill="none" stroke="#6366f1" strokeWidth={2} />
      <path d={line((item) => item.deposit)} fill="none" stroke="#10b981" strokeWidth={2} />
      <path d={line((item) => item.real)} fill="none" stroke="#f59e0b" strokeWidth={2} />
      {points.map((item, index) =>
        index % tickStep === 0 ? (
          <text key={item.day} x={x(index)} y={height - 8} textAnchor="middle" fontSize={10} fill="#94a3b8">
            {item.day.slice(5)}
          </text>
        ) : null,
      )}
    </svg>
  );
}

export function AnalyticsOverview() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = async (silent: boolean = false, forceRefresh: boolean = false) => {
    if (forceRefresh) setRefreshing(true);
    else if (!silent) setLoading(true);
    try {
      const response = await apiClient.get('/admin/analytics/overview', { params: { days, refresh: forceRefresh ? 1 : undefined } });
      setData(extractData<AnalyticsOverviewData>(response));
    } catch {
      setData(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  /** 日趋势聚合：多事件按天合并为三条曲线（注册/入金/真实结算） */
  const trendSeries = useMemo(() => {
    const map = new Map<string, { register: number; deposit: number; trade: number }>();
    for (const row of data?.trend ?? []) {
      const item = map.get(row.day) ?? { register: 0, deposit: 0, trade: 0 };
      if (row.event === 'register_success') item.register += row.total;
      if (row.event === 'deposit_success') item.deposit += row.total;
      if (row.event === 'trade_settled') item.trade += row.total;
      map.set(row.day, item);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, item]) => ({ day, ...item }));
  }, [data]);

  const summary = data?.summary;
  const change = data?.summary_change;
  const amounts = data?.amounts;
  const health = data?.health;
  const money = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v}%`);

  return (
    <div className="space-y-4">
      {/* 顶部时间窗切换 + 刷新（绕过缓存重算） */}
      <div className="flex items-center justify-between">
        <div className="flex gap-1.5">
          {WINDOW_OPTIONS.map((option) => (
            <button
              key={option}
              onClick={() => setDays(option)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                days === option ? 'border-indigo-500 bg-indigo-50 text-indigo-600' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              近 {option} 天
            </button>
          ))}
        </div>
        <button
          onClick={() => void loadData(true, true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:border-slate-300"
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} /> 刷新（绕过缓存重算）
        </button>
      </div>

      {!data && !loading && (
        <div className="rounded-md border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
          数据加载失败或暂无埋点数据，请确认后端 track 模块已生效
        </div>
      )}

      {data && (
        <>
          {/* 核心指标卡（含环比） */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <MetricCard
              label="新注册"
              value={(summary?.new_users ?? 0).toLocaleString()}
              sub={`近 ${data.days} 天注册成功`}
              info={`近 ${data.days} 天注册成功的人数（user_lifecycle_ds 注册时间落在窗口内）；环比为与上一个等长时间窗对比。`}
              change={change?.new_users}
            />
            <MetricCard
              label="开户通过"
              value={(summary?.kyc_passed ?? 0).toLocaleString()}
              sub="KYC 审核通过"
              info={`窗口内进入漏斗的用户中，累计通过 KYC 审核的人数（通过时间不限，user_lifecycle_ds 口径）。`}
              change={change?.kyc_passed}
            />
            <MetricCard
              label="模拟交易"
              value={(summary?.demo_traded ?? 0).toLocaleString()}
              sub="完成首笔模拟结算"
              info={`窗口内进入漏斗的用户中，累计完成首笔模拟交易结算的人数（达成时间不限）。`}
              change={change?.demo_traded}
            />
            <MetricCard
              label="入金到账"
              value={(summary?.deposited_users ?? 0).toLocaleString()}
              sub="首笔入金成功"
              info={`窗口内进入漏斗的用户中，累计有首笔入金到账的人数（达成时间不限）。`}
              change={change?.deposited_users}
            />
            <MetricCard
              label="真实交易"
              value={(summary?.real_traded_users ?? 0).toLocaleString()}
              sub="完成首笔真实结算"
              info={`窗口内进入漏斗的用户中，累计完成首笔真实账户交易结算的人数（达成时间不限）。`}
              change={change?.real_traded_users}
            />
            <MetricCard
              label="出金打款"
              value={(summary?.withdrawn_users ?? 0).toLocaleString()}
              sub="首笔出金成功"
              info={`窗口内进入漏斗的用户中，累计完成首笔出金打款的人数（达成时间不限）。`}
              change={change?.withdrawn_users}
            />
            <MetricCard
              label="北极星 W-RTAU"
              value={(summary?.weekly_real_active ?? 0).toLocaleString()}
              sub="近 7 日真实交易活跃用户"
              info="近 7 日有至少 1 笔真实账户交易结算（trade_settled、account_type=real）的去重用户数；固定 7 天滚动窗口，不随上方时间窗切换。"
            />
          </div>

          {/* 金额口径 + 留存指标卡 */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            <MetricCard
              label="总入金"
              value={money(amounts?.gross_deposit)}
              sub="真实账户入金入账+补账（USD）"
              info={`窗口内 fund_flows 真实账户入金金额合计（USD）：入金入账+补账（deposit/deposit_makeup，direction=in，status=success）。`}
            />
            <MetricCard
              label="净入金"
              value={money(amounts?.net_deposit)}
              sub={`总入金 - 出金打款（USD）`}
              info="总入金 − 出金打款额（USD），反映窗口内真实账户净资金流入。"
            />
            <MetricCard
              label="出金打款额"
              value={money(amounts?.withdraw_amount)}
              sub="出金打款成功金额（USD）"
              info={`窗口内 fund_flows 出金打款成功金额合计（USD）：withdrawal_approved，direction=out，status=success。`}
            />
            <MetricCard
              label="出金手续费"
              value={money(amounts?.withdraw_fee)}
              sub="出金打款成功的手续费合计（USD）"
              info="窗口内出金打款成功订单的手续费快照合计（USD），与打款净额同源（withdrawal_records.fee，仅打款成功）；申请中/已拒绝/打款失败不计入。"
            />
            <MetricCard
              label="ARPPU"
              value={money(amounts?.arppu)}
              sub="总入金 / 入金人数（USD）"
              info="窗口内总入金 ÷ 窗口内入金到账人数（USD）；入金人数为 0 时显示 —。"
            />
            <MetricCard
              label="D1 留存"
              value={pct(data.retention?.d1)}
              sub="次日活跃留存（观察期已满分群）"
              info="窗口内注册且注册已满 8 天的分群中，注册次日（D1）有任意活跃事件的用户占比；观察期未满的分群不统计，无可统计分群时显示 —。"
            />
            <MetricCard
              label="D7 留存"
              value={pct(data.retention?.d7)}
              sub="7 日活跃留存（观察期已满分群）"
              info="窗口内注册且注册已满 8 天的分群中，注册第 7 日（D7）有任意活跃事件的用户占比；观察期未满的分群不统计，无可统计分群时显示 —。"
            />
          </div>

          {/* 全链路漏斗 + 埋点健康度 */}
          <div className="grid gap-4 xl:grid-cols-3">
            <div className="rounded-md border border-slate-200 bg-white p-4 xl:col-span-2">
              <div className="mb-3 text-sm font-semibold text-slate-800">全链路转化漏斗（近 {data.days} 天，服务端口径）</div>
              <FunnelBars rows={data.funnel} />
              <div className="mt-2 text-xs text-slate-400">转化率 &lt; 30% 标红提示断点；口径：user_lifecycle_ds 各阶段首次达成时间</div>
            </div>
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <div className="mb-3 text-sm font-semibold text-slate-800">埋点健康度（近 24h）</div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">前端事件量</span>
                  <span className={health && health.client_events === 0 ? 'font-semibold text-red-600' : 'font-medium text-slate-900'}>
                    {(health?.client_events ?? 0).toLocaleString()}{health && health.client_events === 0 ? '（SDK 疑似未上报）' : ''}
                  </span>
                </div>
                <div className="flex justify-between"><span className="text-slate-500">服务端事件量</span>
                  <span className={health && health.server_events === 0 ? 'font-semibold text-red-600' : 'font-medium text-slate-900'}>
                    {(health?.server_events ?? 0).toLocaleString()}{health && health.server_events === 0 ? '（状态机埋点疑似缺失）' : ''}
                  </span>
                </div>
                <div className="flex justify-between"><span className="text-slate-500">去重事件类型</span>
                  <span className="font-medium text-slate-900">{(health?.distinct_events ?? 0).toLocaleString()}</span>
                </div>
              </div>
              <div className="mt-3 text-xs text-slate-400">事件量归零即埋点异常信号（SDK 断链 / 状态机遗漏），需人工排查</div>
            </div>
          </div>

          {/* 关键事件日趋势 */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="mb-2 flex items-center gap-4 text-xs text-slate-500">
              <span className="text-sm font-semibold text-slate-800">关键事件日趋势（近 {data.days} 天）</span>
              <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-indigo-500" />注册</span>
              <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" />入金</span>
              <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber-500" />交易结算</span>
            </div>
            <TrendChart series={trendSeries} />
          </div>

          {/* 注册 → 关键阶段转化率日趋势 */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="mb-2 flex items-center gap-4 text-xs text-slate-500">
              <span className="text-sm font-semibold text-slate-800">注册转化率日趋势（近 {data.days} 天，按注册日分群）</span>
              <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-indigo-500" />KYC 通过率</span>
              <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" />入金率</span>
              <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber-500" />真实交易率</span>
            </div>
            <ConversionChart series={data.conversion_trend ?? []} />
            <div className="mt-2 text-xs text-slate-400">口径：当日注册用户中，最终达成各阶段的比例（分母为当日注册数，随时间回升属正常）</div>
          </div>
        </>
      )}
    </div>
  );
}
