import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { apiClient, extractData } from '../../utils/api';
import { Modal } from '../../components/AdminUI';
import { FunnelBars } from './AnalyticsOverview';

/** 漏斗接口返回结构（backend AdminAnalyticsController.funnel） */
interface AnalyticsFunnelData {
  days: number;
  language: string;
  country: string;
  stages: Array<{ stage: string; label: string; users: number; rate_from_prev: number | null }>;
  language_breakdown: Array<{ language: string; users: number }>;
  /** 分国家/地区下钻分布（开户国家口径） */
  country_breakdown: Array<{ country: string; users: number; deposited: number }>;
  /** KYC / 出金审核质量统计 */
  audit: {
    kyc: AuditStats;
    withdrawal: AuditStats;
  };
  verify_code_send: number;
}

interface AuditStats {
  submitted: number;
  approved: number;
  rejected: number;
  pending: number;
  reject_rate: number | null;
  top_reasons: Array<{ reason: string; count: number }>;
}

/** 断点人群明细接口返回结构（backend AdminAnalyticsController.funnelBreakdown） */
interface BreakdownRow {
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
}

const WINDOW_OPTIONS = [7, 30, 90];
const DEEPEST_STAGE_LABELS: Record<string, string> = {
  registered: '注册成功',
  kyc_passed: '开户通过',
  demo_traded: '模拟交易',
  deposited: '已入金',
  real_traded: '真实交易',
  withdrawn: '已出金',
};

/** CSV 导出（带 BOM，Excel 直接打开不乱码） */
function exportCsv(filename: string, rows: BreakdownRow[]) {
  const header = ['用户ID', '手机号', '昵称', '语言', '国家', '当前最深阶段', '注册时间', 'KYC通过时间', '首笔入金时间', '首笔真实交易时间', '首笔出金时间'];
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [header.map(escape).join(',')];
  for (const row of rows) {
    lines.push([
      row.user_id,
      row.phone,
      row.nickname,
      row.language,
      row.country,
      DEEPEST_STAGE_LABELS[row.deepest_stage] ?? row.deepest_stage,
      row.registered_at ?? '',
      row.kyc_passed_at ?? '',
      row.first_deposit_at ?? '',
      row.first_real_trade_at ?? '',
      row.first_withdraw_at ?? '',
    ].map(escape).join(','));
  }
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** 审核质量统计块（KYC / 出金共用） */
function AuditPanel({ title, stats }: { title: string; stats: AuditStats | undefined }) {
  const decided = (stats?.approved ?? 0) + (stats?.rejected ?? 0);
  const rejectRate = stats?.reject_rate;
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <div className="mb-3 text-sm font-semibold text-slate-800">{title}</div>
      <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-5">
        <div><div className="text-xs text-slate-500">提交量</div><div className="font-semibold text-slate-900">{(stats?.submitted ?? 0).toLocaleString()}</div></div>
        <div><div className="text-xs text-slate-500">通过</div><div className="font-semibold text-emerald-600">{(stats?.approved ?? 0).toLocaleString()}</div></div>
        <div><div className="text-xs text-slate-500">驳回</div><div className="font-semibold text-red-600">{(stats?.rejected ?? 0).toLocaleString()}</div></div>
        <div><div className="text-xs text-slate-500">待审核</div><div className="font-medium text-slate-900">{(stats?.pending ?? 0).toLocaleString()}</div></div>
        <div><div className="text-xs text-slate-500">驳回率</div><div className={rejectRate !== null && rejectRate !== undefined && rejectRate > 30 ? 'font-semibold text-red-600' : 'font-medium text-slate-900'}>
          {rejectRate === null || rejectRate === undefined ? '—' : `${rejectRate}%`}
        </div></div>
      </div>
      <div className="mt-2 text-xs text-slate-400">
        驳回率口径：已裁决单据（通过+驳回）中驳回占比，驳回率 &gt; 30% 标红
        {stats && stats.top_reasons.length > 0 && (
          <>；Top 驳回原因：{stats.top_reasons.map((item) => `${item.reason}（${item.count}）`).join('、')}</>
        )}
        {stats && decided === 0 && <>；窗口内暂无已裁决单据</>}
      </div>
    </div>
  );
}

export function AnalyticsFunnel() {
  const [days, setDays] = useState(30);
  const [language, setLanguage] = useState('');
  const [country, setCountry] = useState('');
  const [data, setData] = useState<AnalyticsFunnelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [breakdown, setBreakdown] = useState<{ stage: string; label: string; loading: boolean; rows: BreakdownRow[] } | null>(null);

  const loadData = async (silent: boolean = false, forceRefresh: boolean = false) => {
    if (forceRefresh) setRefreshing(true);
    else if (!silent) setLoading(true);
    try {
      const response = await apiClient.get('/admin/analytics/funnel', { params: { days, language: language || undefined, country: country || undefined, refresh: forceRefresh ? 1 : undefined } });
      setData(extractData<AnalyticsFunnelData>(response));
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
  }, [days, language, country]);

  /** 打开某阶段断点人群明细弹窗（沿用当前时间窗 / 语言 / 国家筛选） */
  const openBreakdown = async (stage: string, label: string) => {
    setBreakdown({ stage, label, loading: true, rows: [] });
    try {
      const response = await apiClient.get('/admin/analytics/funnel-breakdown', {
        params: { stage, days, language: language || undefined, country: country || undefined, limit: 500 },
      });
      const payload = extractData<{ rows: BreakdownRow[] }>(response);
      setBreakdown({ stage, label, loading: false, rows: payload?.rows ?? [] });
    } catch {
      setBreakdown({ stage, label, loading: false, rows: [] });
    }
  };

  return (
    <div className="space-y-4">
      {/* 筛选：时间窗 + 语言/国家维度下钻 */}
      <div className="flex items-center justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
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
          <select
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            className="ml-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none"
          >
            <option value="">全部语言</option>
            {(data?.language_breakdown ?? []).map((item) => (
              <option key={item.language} value={item.language}>
                {item.language}
              </option>
            ))}
          </select>
          <select
            value={country}
            onChange={(event) => setCountry(event.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none"
          >
            <option value="">全部国家/地区</option>
            {(data?.country_breakdown ?? []).map((item) => (
              <option key={item.country} value={item.country}>
                {item.country}（{item.users}）
              </option>
            ))}
          </select>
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
          数据加载失败或暂无埋点数据
        </div>
      )}

      {data && (
        <>
          {/* 分阶段转化明细表 */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="mb-3 text-sm font-semibold text-slate-800">
              转化漏斗明细（近 {data.days} 天{data.language !== 'all' ? ` · 语言 ${data.language}` : ''}{data.country !== 'all' ? ` · 国家 ${data.country}` : ''}）
            </div>
            <FunnelBars rows={data.stages} />
            <table className="mt-4 w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                  <th className="py-2 font-medium">阶段</th>
                  <th className="py-2 text-right font-medium">人数</th>
                  <th className="py-2 text-right font-medium">相对上一阶段转化率</th>
                  <th className="py-2 text-right font-medium">断点人群</th>
                </tr>
              </thead>
              <tbody>
                {data.stages.map((row) => (
                  <tr key={row.stage} className="border-b border-slate-50 last:border-0">
                    <td className="py-2 text-slate-700">{row.label}</td>
                    <td className="py-2 text-right font-medium text-slate-900">{row.users.toLocaleString()}</td>
                    <td className={`py-2 text-right ${row.rate_from_prev !== null && row.rate_from_prev < 30 ? 'font-semibold text-red-600' : 'text-slate-600'}`}>
                      {row.rate_from_prev === null ? '—' : `${row.rate_from_prev}%`}
                    </td>
                    <td className="py-2 text-right">
                      {row.users > 0 ? (
                        <button
                          onClick={() => void openBreakdown(row.stage, row.label)}
                          className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50"
                        >
                          查看明细
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2 text-xs text-slate-400">
              窗口内验证码发送量 {data.verify_code_send.toLocaleString()} 次（verify_code_send 事件，通道质量参考）
            </div>
          </div>

          {/* KYC / 出金审核质量 */}
          <div className="grid gap-4 xl:grid-cols-2">
            <AuditPanel title="KYC 审核质量（近窗口单据）" stats={data.audit?.kyc} />
            <AuditPanel title="出金审核质量（近窗口单据）" stats={data.audit?.withdrawal} />
          </div>

          {/* 分国家/地区下钻分布 */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="mb-3 text-sm font-semibold text-slate-800">分国家/地区分布（近 {data.days} 天，开户国家口径，Top 20）</div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                  <th className="py-2 font-medium">国家/地区</th>
                  <th className="py-2 text-right font-medium">用户数</th>
                  <th className="py-2 text-right font-medium">其中已入金</th>
                  <th className="py-2 text-right font-medium">入金率</th>
                  <th className="py-2 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {data.country_breakdown.map((item) => {
                  const depositRate = item.users > 0 ? Math.round((item.deposited / item.users) * 1000) / 10 : 0;
                  return (
                    <tr key={item.country} className="border-b border-slate-50 last:border-0">
                      <td className="py-2 text-slate-700">{item.country}</td>
                      <td className="py-2 text-right font-medium text-slate-900">{item.users.toLocaleString()}</td>
                      <td className="py-2 text-right text-slate-600">{item.deposited.toLocaleString()}</td>
                      <td className="py-2 text-right text-slate-600">{depositRate}%</td>
                      <td className="py-2 text-right">
                        <button
                          onClick={() => setCountry(item.country)}
                          className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50"
                        >
                          下钻
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {data.country_breakdown.length === 0 && (
                  <tr><td colSpan={5} className="py-4 text-center text-sm text-slate-400">暂无数据</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {/* 注册用户语言分布 */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="mb-3 text-sm font-semibold text-slate-800">注册用户语言分布（近 {data.days} 天）</div>
            <div className="space-y-2">
              {data.language_breakdown.map((item) => {
                const total = data.language_breakdown.reduce((acc, cur) => acc + cur.users, 0) || 1;
                return (
                  <div key={item.language} className="flex items-center gap-3">
                    <div className="w-24 shrink-0 text-xs text-slate-600">{item.language}</div>
                    <div className="h-5 flex-1 rounded bg-slate-100">
                      <div
                        className="h-5 rounded bg-sky-500 pr-2 text-right text-[11px] font-medium text-white"
                        style={{ width: `${Math.max((item.users / total) * 100, 6)}%` }}
                      >
                        {item.users.toLocaleString()}
                      </div>
                    </div>
                    <div className="w-14 shrink-0 text-right text-xs text-slate-500">{Math.round((item.users / total) * 100)}%</div>
                  </div>
                );
              })}
              {data.language_breakdown.length === 0 && <div className="text-sm text-slate-400">暂无数据</div>}
            </div>
          </div>
        </>
      )}

      {/* 断点人群明细弹窗 */}
      {breakdown && (
        <Modal
          title={`「${breakdown.label}」断点人群明细（${breakdown.loading ? '加载中...' : `${breakdown.rows.length} 人`}）`}
          widthClass="max-w-6xl"
          onClose={() => setBreakdown(null)}
          footer={
            <>
              <button
                onClick={() => setBreakdown(null)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 hover:border-slate-300"
              >
                关闭
              </button>
              <button
                onClick={() => exportCsv(`funnel-breakdown-${breakdown.stage}-${days}d.csv`, breakdown.rows)}
                disabled={breakdown.loading || breakdown.rows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download size={14} /> 导出 CSV
              </button>
            </>
          }
        >
          <div className="text-xs text-slate-400">上限 500 条，按阶段达成时间倒序；「当前最深阶段」可看出用户最终卡在哪个环节</div>
          <table className="mt-3 w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-left text-slate-500">
                <th className="py-1.5 font-medium">UID</th>
                <th className="py-1.5 font-medium">手机号</th>
                <th className="py-1.5 font-medium">昵称</th>
                <th className="py-1.5 font-medium">语言</th>
                <th className="py-1.5 font-medium">国家</th>
                <th className="py-1.5 font-medium">最深阶段</th>
                <th className="py-1.5 font-medium">注册时间</th>
                <th className="py-1.5 font-medium">KYC 通过</th>
                <th className="py-1.5 font-medium">首笔入金</th>
                <th className="py-1.5 font-medium">首笔真实交易</th>
              </tr>
            </thead>
            <tbody>
              {breakdown.rows.map((row) => (
                <tr key={row.user_id} className="border-b border-slate-50 last:border-0">
                  <td className="py-1.5 font-medium text-slate-800">{row.user_id}</td>
                  <td className="py-1.5 text-slate-600">{row.phone || '—'}</td>
                  <td className="py-1.5 text-slate-600">{row.nickname || '—'}</td>
                  <td className="py-1.5 text-slate-600">{row.language || '—'}</td>
                  <td className="py-1.5 text-slate-600">{row.country || '—'}</td>
                  <td className="py-1.5 text-slate-600">{DEEPEST_STAGE_LABELS[row.deepest_stage] ?? row.deepest_stage}</td>
                  <td className="py-1.5 text-slate-500">{row.registered_at ? row.registered_at.slice(0, 16).replace('T', ' ') : '—'}</td>
                  <td className="py-1.5 text-slate-500">{row.kyc_passed_at ? row.kyc_passed_at.slice(0, 16).replace('T', ' ') : '—'}</td>
                  <td className="py-1.5 text-slate-500">{row.first_deposit_at ? row.first_deposit_at.slice(0, 16).replace('T', ' ') : '—'}</td>
                  <td className="py-1.5 text-slate-500">{row.first_real_trade_at ? row.first_real_trade_at.slice(0, 16).replace('T', ' ') : '—'}</td>
                </tr>
              ))}
              {!breakdown.loading && breakdown.rows.length === 0 && (
                <tr><td colSpan={10} className="py-6 text-center text-sm text-slate-400">该阶段窗口内暂无用户</td></tr>
              )}
            </tbody>
          </table>
        </Modal>
      )}
    </div>
  );
}
