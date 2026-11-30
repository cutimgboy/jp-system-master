import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, RefreshCw, Send, ScanSearch } from 'lucide-react';

import { apiClient, extractData } from '../../utils/api';
import { DataTable, Pagination, StatusBadge } from '../../components/AdminUI';
import type { Column } from '../../components/AdminUI';

/** 留存接口返回结构（backend GET /admin/analytics/retention） */
interface RetentionData {
  days: number;
  cohorts: Array<{
    date: string;
    total: number;
    active: Record<string, number | null>;
    strong: Record<string, number | null>;
  }>;
  summary: Record<string, { active: number | null; strong: number | null }>;
  offsets: number[];
  churn: {
    signal_date: string;
    total: number;
    by_signal: Array<{ signal: string; label: string; total: number }>;
  };
}

/** 流失名单接口返回结构（backend GET /admin/analytics/churn-list） */
interface ChurnListData {
  signal_date: string;
  total: number;
  page: number;
  limit: number;
  total_pages: number;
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
}

const STAGE_LABELS: Record<string, string> = {
  registered: '注册成功',
  kyc_passed: 'KYC通过',
  demo_traded: '模拟交易',
  deposited: '已入金',
  real_traded: '真实交易',
  withdrawn: '已出金',
};

const SIGNAL_TONE: Record<string, 'red' | 'yellow' | 'violet' | 'cyan' | 'slate'> = {
  no_login_3d: 'yellow',
  no_login_7d: 'cyan',
  no_login_14d: 'red',
  no_trade_after_deposit: 'violet',
  withdraw_and_gone: 'slate',
};

const WINDOW_OPTIONS = [7, 30, 90];
/** 送入群发 / 导出名单的最大拉取上限 */
const LIST_FETCH_CAP = 5000;

const pct = (value: number | null) => (value === null ? '—' : `${value.toFixed(1)}%`);

/** 留存曲线（手写 SVG，无图表库依赖）：活跃留存 vs 强留存（当日有真实交易） */
function RetentionCurve({ summary, offsets }: { summary: RetentionData['summary']; offsets: number[] }) {
  const width = 720;
  const height = 220;
  const padding = { top: 14, right: 16, bottom: 26, left: 40 };
  const points = [0, ...offsets]; // D0 = 100%
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const x = (day: number) => padding.left + (day / Math.max(offsets[offsets.length - 1], 1)) * innerW;
  const y = (pctValue: number) => padding.top + innerH - (Math.min(Math.max(pctValue, 0), 100) / 100) * innerH;
  const line = (pick: (key: string) => number | null) =>
    points
      .map((day, index) => {
        const value = day === 0 ? 100 : pick(`d${day}`);
        return `${index === 0 ? 'M' : 'L'}${x(day).toFixed(1)},${y(value ?? 0).toFixed(1)}`;
      })
      .join(' ');
  const activeHasData = points.some((day) => day > 0 && summary[`d${day}`]?.active !== null);
  const strongHasData = points.some((day) => day > 0 && summary[`d${day}`]?.strong !== null);
  if (!activeHasData && !strongHasData) {
    return <div className="py-10 text-center text-sm text-slate-400">暂无可观察的留存数据（需注册分群已过观察期）</div>;
  }
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
        {[0, 25, 50, 75, 100].map((ratio) => (
          <g key={ratio}>
            <line x1={padding.left} x2={width - padding.right} y1={y(ratio)} y2={y(ratio)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={padding.left - 6} y={y(ratio) + 3} textAnchor="end" fontSize={10} fill="#94a3b8">
              {ratio}%
            </text>
          </g>
        ))}
        {activeHasData && <path d={line((key) => summary[key]?.active ?? null)} fill="none" stroke="#6366f1" strokeWidth={2} />}
        {strongHasData && <path d={line((key) => summary[key]?.strong ?? null)} fill="none" stroke="#10b981" strokeWidth={2} />}
        {points.map((day) => (
          <text key={day} x={x(day)} y={height - 8} textAnchor="middle" fontSize={10} fill="#94a3b8">
            D{day}
          </text>
        ))}
      </svg>
      <div className="mt-1 flex gap-4 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-indigo-500" />活跃留存（当日任意事件）</span>
        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" />强留存（当日有真实交易）</span>
      </div>
    </div>
  );
}

export function AnalyticsRetention() {
  const navigate = useNavigate();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<RetentionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  // 流失名单筛选
  const [signalFilter, setSignalFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [list, setList] = useState<ChurnListData | null>(null);
  const [listLoading, setListLoading] = useState(true);
  /** 送入群发 / 导出的操作提示（空名单、拉取失败等静默场景的反馈） */
  const [notice, setNotice] = useState('');

  const loadRetention = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await apiClient.get('/admin/analytics/retention', { params: { days } });
      setData(extractData<RetentionData>(response));
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const loadList = async (silent: boolean = false) => {
    if (!silent) setListLoading(true);
    try {
      const response = await apiClient.get('/admin/analytics/churn-list', {
        params: {
          signal: signalFilter === 'all' ? undefined : signalFilter,
          country: countryFilter || undefined,
          page,
          limit,
        },
      });
      setList(extractData<ChurnListData>(response));
    } catch {
      setList(null);
    } finally {
      setListLoading(false);
    }
  };

  useEffect(() => {
    void loadRetention();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  useEffect(() => {
    void loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signalFilter, countryFilter, page, limit]);

  useEffect(() => {
    setPage(1);
  }, [signalFilter, countryFilter, limit]);

  /** 立即重算流失名单（后端整体替换当日快照并清缓存） */
  const runScan = async () => {
    setScanning(true);
    try {
      await apiClient.post('/admin/analytics/churn/run');
      await Promise.all([loadRetention(true), loadList(true)]);
    } catch {
      // 失败静默：留原数据，可再次点击
    } finally {
      setScanning(false);
    }
  };

  /** 按当前筛选拉全量名单（分页循环，上限 5000） */
  const fetchAllRecords = async (): Promise<ChurnListData['records']> => {
    const all: ChurnListData['records'] = [];
    const pageSize = 200;
    for (let target = 1; all.length < LIST_FETCH_CAP; target += 1) {
      const response = await apiClient.get('/admin/analytics/churn-list', {
        params: {
          signal: signalFilter === 'all' ? undefined : signalFilter,
          country: countryFilter || undefined,
          page: target,
          limit: pageSize,
        },
      });
      const payload = extractData<ChurnListData>(response);
      const records = payload?.records ?? [];
      all.push(...records);
      if (records.length < pageSize) break;
    }
    return all;
  };

  /** 导出名单 xlsx（复用 admin 已有 xlsx 依赖） */
  const exportList = async () => {
    try {
      const records = await fetchAllRecords();
      if (!records.length) return;
      // 按需加载 xlsx（约 400KB），避免打进主包
      const XLSX = await import('xlsx');
      const sheet = XLSX.utils.json_to_sheet(
        records.map((row) => ({
          用户ID: row.user_id,
          手机号: row.phone ?? '',
          昵称: row.nickname ?? '',
          流失信号: row.signal,
          信号说明: row.signal_label,
          生命周期阶段: STAGE_LABELS[row.stage] ?? row.stage,
          最后行为: row.last_action ?? '',
          最后活跃时间: row.last_action_at ?? '',
          语言: row.language,
          国家地区: row.country,
          快照日期: row.signal_date,
        })),
      );
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, '流失名单');
      XLSX.writeFile(workbook, `churn_alerts_${list?.signal_date ?? 'export'}.xlsx`);
    } catch {
      // 导出失败静默
    }
  };

  /** 一键送入群发：把当前筛选的名单 userIds 预填到运营群发的自定义人群 */
  const sendToBroadcast = async () => {
    try {
      const records = await fetchAllRecords();
      const userIds = records.map((row) => row.user_id);
      if (!userIds.length) {
        setNotice('当前筛选条件下流失名单为空，未送入群发；可先点击「立即扫描流失名单」重算，或调整筛选条件');
        return;
      }
      setNotice('');
      navigate('/messages/broadcast', { state: { userIds } });
    } catch {
      setNotice('流失名单拉取失败，请稍后重试');
    }
  };

  const cohortColumns: Column<RetentionData['cohorts'][number]>[] = useMemo(
    () => [
      { key: 'date', title: '注册分群', render: (row) => <span className="font-mono text-xs">{row.date}</span> },
      { key: 'total', title: '人数', render: (row) => row.total.toLocaleString() },
      ...(data?.offsets ?? []).map((offset) => ({
        key: `d${offset}`,
        title: `D${offset} 活跃`,
        render: (row: RetentionData['cohorts'][number]) => pct(row.active[String(offset)] ?? null),
      })),
      { key: 'd7strong', title: 'D7 强留存', render: (row) => pct(row.strong['7'] ?? null) },
    ],
    [data],
  );

  const churnColumns: Column<ChurnListData['records'][number]>[] = useMemo(
    () => [
      { key: 'user_id', title: '用户ID', render: (row) => <span className="font-mono text-xs">{row.user_id}</span> },
      { key: 'phone', title: '手机号', render: (row) => row.phone ?? '—' },
      { key: 'nickname', title: '昵称', render: (row) => row.nickname ?? '—' },
      {
        key: 'signal',
        title: '流失信号',
        render: (row) => (
          <StatusBadge tone={SIGNAL_TONE[row.signal] ?? 'slate'}>{row.signal_label}</StatusBadge>
        ),
      },
      { key: 'stage', title: '生命周期阶段', render: (row) => STAGE_LABELS[row.stage] ?? row.stage },
      { key: 'last_action', title: '最后行为', render: (row) => <span className="font-mono text-xs">{row.last_action ?? '—'}</span> },
      {
        key: 'last_action_at',
        title: '最后活跃时间',
        render: (row) => (row.last_action_at ? new Date(row.last_action_at).toLocaleString('zh-CN') : '—'),
      },
      { key: 'language', title: '语言', render: (row) => <span className="font-mono text-xs">{row.language || '—'}</span> },
      { key: 'country', title: '国家/地区', render: (row) => <span className="font-mono text-xs">{row.country || '—'}</span> },
    ],
    [],
  );

  const churn = data?.churn;

  return (
    <div className="space-y-4">
      {/* 顶部：时间窗 + 刷新 + 立即扫描 */}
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
        <div className="flex items-center gap-2">
          <button
            onClick={() => void runScan()}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:border-indigo-300 disabled:opacity-50"
          >
            <ScanSearch size={13} className={scanning ? 'animate-pulse' : ''} />
            {scanning ? '扫描中...' : '立即扫描流失名单'}
          </button>
          <button
            onClick={() => void loadRetention(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:border-slate-300"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> 刷新（接口缓存 5 分钟）
          </button>
        </div>
      </div>

      {!data && !loading && (
        <div className="rounded-md border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
          数据加载失败或暂无留存数据，请确认后端 track 模块已生效
        </div>
      )}

      {data && (
        <>
          {/* 留存曲线 */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="mb-2 flex flex-wrap items-baseline gap-4">
              <span className="text-sm font-semibold text-slate-800">留存曲线（近 {data.days} 天注册分群均值）</span>
              {(Object.entries(data.summary) as Array<[string, { active: number | null; strong: number | null }]>).map(
                ([key, value]) => (
                  <span key={key} className="text-xs text-slate-500">
                    {key.toUpperCase()}：活跃 <b className="text-slate-800">{pct(value.active)}</b> / 强{' '}
                    <b className="text-slate-800">{pct(value.strong)}</b>
                  </span>
                ),
              )}
            </div>
            <RetentionCurve summary={data.summary} offsets={data.offsets} />
          </div>

          {/* 分群留存明细 */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="mb-2 text-sm font-semibold text-slate-800">分群留存明细（按注册日）</div>
            <DataTable
              columns={cohortColumns}
              rows={data.cohorts.slice().reverse()}
              rowKey={(row) => row.date}
              loading={loading}
              emptyText="所选时间窗内暂无注册分群"
            />
          </div>

          {/* 流失概览 */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800">
                流失预警名单概览{churn?.signal_date ? `（快照 ${churn.signal_date}）` : ''}
              </span>
              <span className="text-xs text-slate-400">每日 02:40（越南时区）定时重算，也可手动扫描</span>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              {churn?.by_signal.map((item) => (
                <button
                  key={item.signal}
                  onClick={() => setSignalFilter(signalFilter === item.signal ? 'all' : item.signal)}
                  className={`rounded-md border p-3 text-left transition ${
                    signalFilter === item.signal ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="text-lg font-semibold text-slate-950">{item.total.toLocaleString()}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{item.label}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 流失名单明细：筛选 + 送入群发 / 导出 */}
          <div className="space-y-3">
            <DataTable
              columns={churnColumns}
              rows={list?.records ?? []}
              rowKey={(row) => row.user_id}
              loading={listLoading}
              emptyText="当前筛选条件下暂无流失名单（可点击「立即扫描流失名单」重算）"
              toolbar={
                <>
                  <select
                    className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
                    value={signalFilter}
                    onChange={(e) => setSignalFilter(e.target.value)}
                  >
                    <option value="all">全部信号</option>
                    {churn?.by_signal.map((item) => (
                      <option key={item.signal} value={item.signal}>{item.label}</option>
                    ))}
                  </select>
                  <input
                    className="h-9 w-44 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500"
                    placeholder="按国家/地区筛选（如 越南）"
                    value={countryFilter}
                    onChange={(e) => setCountryFilter(e.target.value)}
                  />
                  {list && <span className="text-xs text-slate-400">共 {list.total.toLocaleString()} 人 · 快照 {list.signal_date}</span>}
                </>
              }
              actions={
                <>
                  <button
                    onClick={() => void sendToBroadcast()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-blue-600 bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    <Send size={14} /> 送入群发
                  </button>
                  <button
                    onClick={() => void exportList()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <Download size={14} /> 导出 xlsx
                  </button>
                </>
              }
            />
            {list && list.total > 0 && (
              <Pagination
                page={list.page}
                totalPages={list.total_pages}
                total={list.total}
                limit={list.limit}
                onPageChange={setPage}
                onLimitChange={setLimit}
              />
            )}
            {notice && (
              <p className="text-xs font-medium text-red-600">{notice}</p>
            )}
            <p className="text-xs text-slate-400">
              「送入群发」会把当前筛选的全部名单（上限 {LIST_FETCH_CAP.toLocaleString()} 人）预填到运营群发的自定义人群，可直接选择模板发送；导出走本地 xlsx 生成。
            </p>
          </div>
        </>
      )}
    </div>
  );
}
