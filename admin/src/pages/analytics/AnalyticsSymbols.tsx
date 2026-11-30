import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiClient, extractData } from '../../utils/api';
import { InfoTip } from '../../components/AdminUI';

/** 交易品种分析接口返回结构（backend AdminAnalyticsController.symbols） */
interface SymbolsData {
  days: number;
  summary: {
    orders: number;
    users: number;
    investment: number;
    user_pnl: number;
    platform_pnl: number;
    real_customer_loss: number;
    /** 毛客损（仅亏损单真实出资扣减，与订单管理页口径一致） */
    real_gross_loss?: number;
    /** 盈利单真实出资利润折算（毛客损 − 此项 = 净客损） */
    real_win_profit_share?: number;
    win_rate: number | null;
    avg_investment: number;
    mode_duration_seconds: number;
    draws: number;
  };
  direction: {
    bulls: number;
    bears: number;
    bull_rate: number | null;
    bull_win_rate: number | null;
    bear_win_rate: number | null;
    bull_user_pnl: number;
    bear_user_pnl: number;
  };
  by_symbol: Array<{
    symbol: string;
    name: string | null;
    orders: number;
    users: number;
    investment: number;
    user_pnl: number;
    platform_pnl: number;
    real_customer_loss: number;
    win_rate: number | null;
    bull_rate: number | null;
    avg_duration_seconds: number;
  }>;
  duration_distribution: Array<{ bucket: string; label: string; orders: number; investment: number; user_pnl: number; win_rate: number | null }>;
  pnl_distribution: Array<{ bucket: string; label: string; orders: number; pnl: number }>;
  hourly: Array<{ hour: number; orders: number; users: number; user_pnl: number }>;
  trend: Array<{ day: string; orders: number; users: number; investment: number; user_pnl: number }>;
}

const WINDOW_OPTIONS = [7, 30, 90];

const money = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v}%`);

/** 秒数 → 人性化时长（二进制期权多为秒级结算） */
function formatDuration(seconds: number): string {
  if (seconds <= 0) return '—';
  if (seconds < 60) return `${seconds} 秒`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} 分钟`;
  return `${Math.round((seconds / 3600) * 10) / 10} 小时`;
}

/** 指标卡：label + 值 + 可选口径说明 */
function MetricCard({ label, value, hint, info }: { label: string; value: string; hint?: string; info?: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <div className="mb-2 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
        {label}
        {info && <InfoTip text={info} />}
      </div>
      <div className="text-xl font-semibold text-slate-950">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

/** 横向占比条形（纯 CSS，无需图表库） */
function BarRow({ label, value, max, tone = 'indigo', sub }: { label: string; value: number; max: number; tone?: 'indigo' | 'emerald' | 'rose'; sub?: string }) {
  const width = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  const toneClass = tone === 'emerald' ? 'bg-emerald-500' : tone === 'rose' ? 'bg-rose-500' : 'bg-indigo-500';
  return (
    <div className="flex items-center gap-3 py-1.5">
      <div className="w-40 shrink-0 truncate text-xs text-slate-600" title={label}>{label}</div>
      <div className="h-4 flex-1 overflow-hidden rounded-sm bg-slate-100">
        <div className={`h-full rounded-sm ${toneClass}`} style={{ width: `${width}%` }} />
      </div>
      <div className="w-16 shrink-0 text-right text-xs font-medium text-slate-700">{value.toLocaleString()}</div>
      {sub && <div className="w-20 shrink-0 text-right text-xs text-slate-400">{sub}</div>}
    </div>
  );
}

/** 极简 SVG 折线图（单序列） */
function MiniLineChart({ points, color = '#6366f1', formatY }: { points: Array<{ x: string; y: number }>; color?: string; formatY?: (v: number) => string }) {
  const width = 720;
  const height = 200;
  const padding = { top: 12, right: 12, bottom: 24, left: 44 };
  if (points.length === 0) {
    return <div className="py-10 text-center text-sm text-slate-400">所选时间窗内暂无数据</div>;
  }
  const max = Math.max(...points.map((point) => point.y), 1);
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const x = (index: number) => padding.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const y = (value: number) => padding.top + innerH - (value / max) * innerH;
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point.y).toFixed(1)}`).join(' ');
  const tickStep = Math.max(1, Math.ceil(points.length / 10));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      {[0, 0.5, 1].map((ratio) => (
        <g key={ratio}>
          <line x1={padding.left} x2={width - padding.right} y1={y(max * ratio)} y2={y(max * ratio)} stroke="#e2e8f0" strokeWidth={1} />
          <text x={padding.left - 6} y={y(max * ratio) + 3} textAnchor="end" fontSize={10} fill="#94a3b8">
            {formatY ? formatY(max * ratio) : Math.round(max * ratio)}
          </text>
        </g>
      ))}
      <path d={path} fill="none" stroke={color} strokeWidth={2} />
      {points.map((point, index) =>
        index % tickStep === 0 ? (
          <text key={point.x} x={x(index)} y={height - 8} textAnchor="middle" fontSize={10} fill="#94a3b8">
            {point.x.slice(5)}
          </text>
        ) : null,
      )}
    </svg>
  );
}

const PAGE_INFO =
  '基于真实账户已平仓交易订单（trade_orders）统计，模拟账户不计入。盈亏均为 USD 口径：用户盈亏为用户视角净额（正 = 用户整体盈利），平台盈亏与其相反；真实客损为剔除赠金出资部分后的平台实际净收益。';

export function AnalyticsSymbols() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<SymbolsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  /** 品种占比模式：按订单数 / 按投资额 */
  const [shareMode, setShareMode] = useState<'orders' | 'investment'>('orders');

  const loadData = async (silent: boolean = false, forceRefresh: boolean = false) => {
    if (forceRefresh) setRefreshing(true);
    else if (!silent) setLoading(true);
    try {
      const response = await apiClient.get('/admin/analytics/symbols', { params: { days, refresh: forceRefresh ? 1 : undefined } });
      setData(extractData<SymbolsData>(response));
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

  const summary = data?.summary;
  const direction = data?.direction;
  const bySymbol = [...(data?.by_symbol ?? [])].sort((a, b) => (shareMode === 'orders' ? b.orders - a.orders : b.investment - a.investment));
  const shareTotal = bySymbol.reduce((sum, item) => sum + (shareMode === 'orders' ? item.orders : item.investment), 0);
  const shareMax = bySymbol[0] ? (shareMode === 'orders' ? bySymbol[0].orders : bySymbol[0].investment) : 0;
  const pnlRows = [...(data?.pnl_distribution ?? [])].sort((a, b) => b.orders - a.orders);
  const pnlMax = pnlRows[0]?.orders ?? 0;
  const durationMax = Math.max(...(data?.duration_distribution ?? []).map((row) => row.orders), 0);
  const hourlyMax = Math.max(...(data?.hourly ?? []).map((row) => row.orders), 0);

  return (
    <div className="space-y-4">
      {/* 顶部：时间窗 + 强制刷新 */}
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
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:border-slate-300 disabled:opacity-50"
        >
          <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} /> 强制重算
        </button>
      </div>

      <div className="rounded-md border border-blue-100 bg-blue-50/60 p-3 text-xs text-slate-600">
        <div className="flex items-center gap-1 font-medium text-slate-700">
          交易品种分析
          <InfoTip text={PAGE_INFO} />
        </div>
        <div className="mt-1">{PAGE_INFO}</div>
      </div>

      {loading ? (
        <div className="py-20 text-center text-sm text-slate-400">加载中…</div>
      ) : !data || !summary ? (
        <div className="py-20 text-center text-sm text-slate-400">数据加载失败，请重试</div>
      ) : (
        <>
          {/* 核心指标 */}
          <div className="grid gap-3 md:grid-cols-4 xl:grid-cols-8">
            <MetricCard label="真实订单数" value={summary.orders.toLocaleString()} info="时间窗内真实账户已平仓订单总数（不含模拟账户与已取消订单）。" />
            <MetricCard label="交易用户数" value={summary.users.toLocaleString()} info="时间窗内至少有 1 笔真实账户已平仓订单的独立用户数。" />
            <MetricCard label="总投资额" value={money(summary.investment)} info="所有已平仓订单的下单投资金额合计（含赠金出资部分）。" />
            <MetricCard
              label="用户胜率"
              value={pct(summary.win_rate)}
              hint={summary.draws > 0 ? `平局 ${summary.draws} 单不计入分母` : undefined}
              info="盈利订单占「盈利 + 亏损」订单的比例（平局单不计入分母）。"
            />
            <MetricCard
              label="平台净盈亏"
              value={money(summary.platform_pnl)}
              hint={`用户净盈亏 ${money(summary.user_pnl)}`}
              info="平台视角净盈亏 = −用户净盈亏：用户整体亏损则为正（平台赚）。含赠金盈亏，未剔除营销成本。"
            />
            <MetricCard
              label="真实客损"
              value={money(summary.real_customer_loss)}
              hint={`净口径：毛客损 ${money(summary.real_gross_loss ?? 0)} − 盈利单真实出资利润 ${money(summary.real_win_profit_share ?? 0)}`}
              info="平台真实净收益 = 亏损单真实出资扣减 − 盈利单真实出资利润（按出资占比折算）。已剔除赠金部分，是运营关注的核心口径。与订单管理页「真实客损」的区别：那边展示毛口径（仅亏损单真实出资扣减，不抵减盈利单利润），用于财务对账；此处为净口径（平台真实净赚），用于运营决策。"
            />
            <MetricCard label="平均单笔投资" value={money(summary.avg_investment)} info="订单投资金额的算术平均值，反映单笔下注力度。" />
            <MetricCard label="最常用到期时长" value={formatDuration(summary.mode_duration_seconds)} info="所有已平仓订单中出现次数最多的到期时长。期权到期时长在下单时固定选择，无实际持仓时长概念。" />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            {/* 品种占比 */}
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="inline-flex items-center gap-1 text-sm font-semibold text-slate-800">
                  品种占比
                  <InfoTip text="各品种订单数 / 投资额占总量的比例，用于识别用户偏好品种与资金集中度。切换下方模式查看不同口径。" />
                </div>
                <div className="flex gap-1">
                  {([
                    { key: 'orders' as const, label: '按订单数' },
                    { key: 'investment' as const, label: '按投资额' },
                  ]).map((mode) => (
                    <button
                      key={mode.key}
                      onClick={() => setShareMode(mode.key)}
                      className={`rounded border px-2 py-1 text-xs transition ${
                        shareMode === mode.key ? 'border-indigo-400 bg-indigo-50 text-indigo-600' : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
              {bySymbol.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-400">暂无交易数据</div>
              ) : (
                bySymbol.slice(0, 10).map((item) => (
                  <BarRow
                    key={item.symbol}
                    label={`${item.name ?? item.symbol}`}
                    value={shareMode === 'orders' ? item.orders : item.investment}
                    max={shareMax}
                    sub={shareTotal > 0 ? `${Math.round(((shareMode === 'orders' ? item.orders : item.investment) / shareTotal) * 1000) / 10}%` : undefined}
                  />
                ))
              )}
            </div>

            {/* 到期时长分布 */}
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <div className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-800">
                到期时长分布
                <InfoTip text="按订单下单时选择的到期时长（期权固定到期）分桶统计订单数，下方为各桶订单数、用户胜率与用户净盈亏。" />
              </div>
              {(data.duration_distribution ?? []).every((row) => row.orders === 0) ? (
                <div className="py-8 text-center text-sm text-slate-400">暂无交易数据</div>
              ) : (
                <>
                  {(data.duration_distribution ?? []).map((row) => (
                    <BarRow key={row.bucket} label={row.label} value={row.orders} max={durationMax} tone="emerald" sub={pct(row.win_rate)} />
                  ))}
                  <table className="mt-2 min-w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-500">
                        <th className="py-1 font-medium">到期时长</th>
                        <th className="py-1 font-medium">订单</th>
                        <th className="py-1 font-medium">投资额</th>
                        <th className="py-1 font-medium">用户盈亏</th>
                        <th className="py-1 font-medium">胜率</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-700">
                      {(data.duration_distribution ?? []).map((row) => (
                        <tr key={row.bucket}>
                          <td className="py-1">{row.label}</td>
                          <td className="py-1">{row.orders}</td>
                          <td className="py-1">{money(row.investment)}</td>
                          <td className={`py-1 ${row.user_pnl > 0 ? 'text-emerald-600' : row.user_pnl < 0 ? 'text-rose-600' : ''}`}>{money(row.user_pnl)}</td>
                          <td className="py-1">{pct(row.win_rate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>

            {/* 单笔盈亏分布 */}
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <div className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-800">
                单笔盈亏分布
                <InfoTip text="按单笔订单盈亏金额（USD）分桶：左侧为亏损区间（红），右侧为盈利区间（绿），平局单独立统计。用于观察盈亏结构是否集中在小亏小盈。" />
              </div>
              {pnlRows.every((row) => row.orders === 0) ? (
                <div className="py-8 text-center text-sm text-slate-400">暂无交易数据</div>
              ) : (
                pnlRows.map((row) => (
                  <BarRow
                    key={row.bucket}
                    label={row.label}
                    value={row.orders}
                    max={pnlMax}
                    tone={row.bucket.startsWith('loss') ? 'rose' : row.bucket === 'draw' ? 'indigo' : 'emerald'}
                    sub={money(row.pnl)}
                  />
                ))
              )}
            </div>

            {/* 多空方向 */}
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <div className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-800">
                多空方向分布
                <InfoTip text="看涨（bull）/ 看跌（bear）订单占比与各自胜率、净盈亏，观察用户方向偏好与平台方向性风险敞口。" />
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {([
                  { key: 'bull', label: '看涨（Buy）', orders: direction?.bulls ?? 0, winRate: direction?.bull_win_rate, pnl: direction?.bull_user_pnl ?? 0 },
                  { key: 'bear', label: '看跌（Sell）', orders: direction?.bears ?? 0, winRate: direction?.bear_win_rate, pnl: direction?.bear_user_pnl ?? 0 },
                ]).map((item) => (
                  <div key={item.key} className="rounded-md border border-slate-100 bg-slate-50/60 p-3">
                    <div className="text-xs font-medium text-slate-600">{item.label}</div>
                    <div className="mt-1 text-lg font-semibold text-slate-950">{item.orders.toLocaleString()} 单</div>
                    <div className="mt-1 text-xs text-slate-500">
                      占比 {pct(item.key === 'bull' ? (direction?.bull_rate ?? null) : (direction?.bull_rate !== null && direction?.bull_rate !== undefined ? Math.round((100 - direction.bull_rate) * 10) / 10 : null))}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      胜率 {pct(item.winRate)} · 用户盈亏 <span className={item.pnl > 0 ? 'text-emerald-600' : item.pnl < 0 ? 'text-rose-600' : ''}>{money(item.pnl)}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* 24 小时时段分布 */}
              <div className="mt-4">
                <div className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-slate-800">
                  24 小时时段分布
                  <InfoTip text="按订单开仓时间（北京时间 UTC+8）统计每小时订单量，用于了解用户活跃交易时段、安排营销推送与客服排班。" />
                </div>
                <div className="flex h-24 items-end gap-1">
                  {(data.hourly ?? []).map((row) => (
                    <div key={row.hour} className="group relative flex flex-1 flex-col items-center justify-end" title={`${row.hour}:00 · ${row.orders} 单 · 用户盈亏 ${money(row.user_pnl)}`}>
                      <div
                        className={`w-full rounded-t-sm ${row.orders > 0 ? 'bg-indigo-500' : 'bg-slate-200'}`}
                        style={{ height: `${hourlyMax > 0 ? Math.max(2, (row.orders / hourlyMax) * 76) : 2}px` }}
                      />
                      <span className="mt-0.5 text-[9px] text-slate-400">{row.hour}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 日趋势 */}
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <div className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-slate-800">
                每日订单数趋势
                <InfoTip text="按平仓日统计的真实订单数走势（品种分析时间窗内）。" />
              </div>
              <MiniLineChart points={(data.trend ?? []).map((row) => ({ x: row.day, y: row.orders }))} color="#6366f1" />
            </div>
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <div className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-slate-800">
                每日投资额趋势
                <InfoTip text="按平仓日统计的订单投资金额合计（USD）走势。" />
              </div>
              <MiniLineChart points={(data.trend ?? []).map((row) => ({ x: row.day, y: row.investment }))} color="#10b981" formatY={(v) => `$${Math.round(v)}`} />
            </div>
          </div>

          {/* 品种明细表 */}
          <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
            <div className="flex items-center gap-1 border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800">
              品种交易明细
              <InfoTip text="品种维度完整指标：订单/用户/投资额/用户盈亏/平台盈亏/真实客损/胜率/看涨占比/平均持仓时长。按订单数降序。" />
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr className="text-left text-xs font-semibold uppercase text-slate-500">
                    <th className="px-4 py-3">品种</th>
                    <th className="px-4 py-3">订单数</th>
                    <th className="px-4 py-3">用户数</th>
                    <th className="px-4 py-3">投资额</th>
                    <th className="px-4 py-3">用户盈亏</th>
                    <th className="px-4 py-3">平台盈亏</th>
                    <th className="px-4 py-3">真实客损</th>
                    <th className="px-4 py-3">胜率</th>
                    <th className="px-4 py-3">看涨占比</th>
                    <th className="px-4 py-3">平均持仓</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
                  {bySymbol.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-slate-400">暂无品种交易数据</td>
                    </tr>
                  ) : (
                    bySymbol.map((item) => (
                      <tr key={item.symbol} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{item.name ?? item.symbol}</div>
                          <div className="text-xs text-slate-400">{item.symbol}</div>
                        </td>
                        <td className="px-4 py-3">{item.orders.toLocaleString()}</td>
                        <td className="px-4 py-3">{item.users.toLocaleString()}</td>
                        <td className="px-4 py-3">{money(item.investment)}</td>
                        <td className={`px-4 py-3 ${item.user_pnl > 0 ? 'text-emerald-600' : item.user_pnl < 0 ? 'text-rose-600' : ''}`}>{money(item.user_pnl)}</td>
                        <td className={`px-4 py-3 ${item.platform_pnl > 0 ? 'text-emerald-600' : item.platform_pnl < 0 ? 'text-rose-600' : ''}`}>{money(item.platform_pnl)}</td>
                        <td className={`px-4 py-3 ${item.real_customer_loss > 0 ? 'text-emerald-600' : item.real_customer_loss < 0 ? 'text-rose-600' : ''}`}>{money(item.real_customer_loss)}</td>
                        <td className="px-4 py-3">{pct(item.win_rate)}</td>
                        <td className="px-4 py-3">{pct(item.bull_rate)}</td>
                        <td className="px-4 py-3">{formatDuration(item.avg_duration_seconds)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
