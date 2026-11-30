import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiClient, extractData } from '../../utils/api';
import { InfoTip } from '../../components/AdminUI';

/** 生命周期分群接口返回结构（backend GET /admin/analytics/lifecycle） */
interface LifecycleData {
  total_users: number;
  generated_at: string;
  stages: Array<{
    stage: string;
    reached: number;
    at_stage: number;
    churned: number;
    avg_stay_hours: number | null;
    upgraded: number;
    entered_7d: number;
    entered_prev_7d: number;
    share: number;
    week_change: number;
    upgrade_rate: number | null;
    churn_rate: number | null;
  }>;
}

const STAGE_LABELS: Record<string, string> = {
  registered: '注册成功',
  kyc_passed: '开户(KYC)通过',
  demo_traded: '完成模拟交易',
  deposited: '入金到账',
  real_traded: '完成真实交易',
  withdrawn: '出金打款',
};

const STAGE_NOTES: Record<string, string> = {
  registered: '已注册，尚未通过 KYC',
  kyc_passed: 'KYC 通过，尚未交易',
  demo_traded: '完成模拟交易，尚未入金',
  deposited: '已入金，尚未真实交易',
  real_traded: '完成真实交易，尚未出金',
  withdrawn: '完成首笔出金',
};

const pct = (value: number | null, digits = 1) =>
  value === null ? '—' : `${value.toFixed(digits)}%`;

/** 流失率单元格热力：越红表示该层流失越严重 */
function churnCellClass(rate: number | null): string {
  if (rate === null) return '';
  if (rate >= 60) return 'bg-rose-50 text-rose-700 font-semibold';
  if (rate >= 30) return 'bg-amber-50 text-amber-700 font-semibold';
  return 'bg-emerald-50 text-emerald-700';
}

export function AnalyticsLifecycle() {
  const [data, setData] = useState<LifecycleData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await apiClient.get('/admin/analytics/lifecycle');
      setData(extractData<LifecycleData>(response));
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const total = data?.total_users ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500">
          行=生命周期阶段：一眼看清「用户池卡在哪层」（接口缓存 5 分钟）
          {data?.generated_at ? ` · 快照时间 ${new Date(data.generated_at).toLocaleString('zh-CN')}` : ''}
        </p>
        <button
          onClick={() => void loadData(true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:border-slate-300"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> 刷新
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-md border border-slate-200 bg-white p-3">
          <div className="mb-1.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
            生命周期用户总数
            <InfoTip text="user_lifecycle_ds 快照的全部用户数（累计进入生命周期的用户，不限时间）；接口缓存 5 分钟。" />
          </div>
          <div className="text-xl font-semibold text-slate-950">{total.toLocaleString()}</div>
          <div className="mt-0.5 text-xs text-slate-500">user_lifecycle_ds 快照累计</div>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-3">
          <div className="mb-1.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
            已出金用户
            <InfoTip text="累计完成首笔出金打款的人数（user_lifecycle_ds.first_withdraw_at 非空，不限时间），即走完全链路的用户量。" />
          </div>
          <div className="text-xl font-semibold text-slate-950">
            {(data?.stages.find((s) => s.stage === 'withdrawn')?.reached ?? 0).toLocaleString()}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">走完全链路的用户量</div>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-3">
          <div className="mb-1.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
            入金转化率
            <InfoTip text="累计入金到账人数 ÷ 累计注册人数（%），基于 user_lifecycle_ds 全量快照；注册人数为 0 时显示 —。" />
          </div>
          <div className="text-xl font-semibold text-slate-950">
            {pct(
              data && (data.stages.find((s) => s.stage === 'registered')?.reached ?? 0) > 0
                ? ((data.stages.find((s) => s.stage === 'deposited')?.reached ?? 0) /
                    (data.stages.find((s) => s.stage === 'registered')?.reached ?? 0)) *
                  100
                : null,
            )}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">累计入金人数 ÷ 累计注册人数</div>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-3">
          <div className="mb-1.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
            真实交易转化率
            <InfoTip text="累计完成首笔真实交易的人数 ÷ 累计注册人数（%），基于 user_lifecycle_ds 全量快照；注册人数为 0 时显示 —。" />
          </div>
          <div className="text-xl font-semibold text-slate-950">
            {pct(
              data && (data.stages.find((s) => s.stage === 'registered')?.reached ?? 0) > 0
                ? ((data.stages.find((s) => s.stage === 'real_traded')?.reached ?? 0) /
                    (data.stages.find((s) => s.stage === 'registered')?.reached ?? 0)) *
                  100
                : null,
            )}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">累计真实交易人数 ÷ 累计注册人数</div>
        </div>
      </div>

      {!data && !loading && (
        <div className="rounded-md border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
          数据加载失败或暂无生命周期数据，请确认后端 track 模块已生效
        </div>
      )}

      {data && (
        <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  {['生命周期阶段', '当前停留', '占比', '累计到达', '近7日新进入（环比）', '平均停留时长', '升级率（7日口径）', '流失率'].map((title) => (
                    <th key={title} className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.stages.map((row) => (
                  <tr key={row.stage} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="text-sm font-medium text-slate-900">{STAGE_LABELS[row.stage] ?? row.stage}</div>
                      <div className="text-xs text-slate-400">{STAGE_NOTES[row.stage] ?? ''}</div>
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-900">{row.at_stage.toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm text-slate-700">{pct(row.share)}</td>
                    <td className="px-4 py-3 text-sm text-slate-700">{row.reached.toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm text-slate-700">
                      {row.entered_7d.toLocaleString()}
                      <span className={`ml-1.5 text-xs ${row.week_change < 0 ? 'text-rose-600' : row.week_change > 0 ? 'text-emerald-600' : 'text-slate-400'}`}>
                        {row.week_change > 0 ? `+${row.week_change}%` : `${row.week_change}%`}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-700">
                      {row.avg_stay_hours === null ? '—' : row.avg_stay_hours >= 48 ? `${Math.round(row.avg_stay_hours / 24)} 天` : `${row.avg_stay_hours} 小时`}
                    </td>
                    <td className={`px-4 py-3 text-sm ${row.upgrade_rate !== null && row.upgrade_rate < 30 ? 'font-semibold text-rose-600' : 'text-slate-700'}`}>
                      {pct(row.upgrade_rate)}
                    </td>
                    <td className={`px-4 py-3 text-sm ${churnCellClass(row.churn_rate)}`}>
                      {pct(row.churn_rate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-400">
            口径：当前停留=该阶段为最深阶段的人数；占比=停留 ÷ 生命周期用户总数；升级率=7 天前已到达该阶段且现已进入更深阶段的比例（&lt;30% 标红）；
            流失率=停留人群中最后活跃超过阈值（注册/开户 3 日、模拟 7 日、入金/真实 14 日、出金 7 日）的比例，≥60% 深红、≥30% 黄色提示。
          </div>
        </div>
      )}
    </div>
  );
}
