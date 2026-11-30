import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Button,
  ConfirmDialog,
  DataTable,
  InfoTip,
  Modal,
  StatCard,
  StatusBadge,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData } from '../../utils/api';
import { CampaignToggleCard, SectionTabs } from './shared';

// ── 接口契约（GET /admin/campaigns/challenge）──

type ChallengeMetric = 'tradeCount' | 'deposit' | 'profit' | 'categoryVolume';
type ChallengePeriod = 'week' | 'month';

interface ChallengeTask {
  id: string;
  periodType: ChallengePeriod;
  metric: ChallengeMetric;
  name: string;
  subtitle: string;
  target: number;
  reward: number;
  claimedCount: number;
}

interface ChallengeParticipant {
  userId: number;
  nickname: string;
  joinedTime: string;
  weekClaimedReward: number;
  monthClaimedReward: number;
  pendingReward: number;
  /** 累计客损（去除赠金，USD）= 累计入金 − 累计出金 − 当前可取金额；旧数据无此字段时为 undefined */
  customerLossUsd?: number;
  lastActive: string;
}

interface ChallengeRecord {
  id: number;
  campaign: 'challenge';
  userId: number;
  nickname: string;
  source: string;
  taskCategory: ChallengePeriod;
  taskName: string;
  amount: number;
  status: 'claimed' | 'unclaimed';
  time: string;
  note: string | null;
}

interface ChallengeCampaignConfig {
  key: 'challenge';
  name: string;
  description: string;
  enabled: boolean;
  scope: string;
  budgetNote: string;
  monthlyPool: number;
  rules: string[];
}

const metricText: Record<ChallengeMetric, string> = {
  tradeCount: '交易次数',
  deposit: '累计入金',
  profit: '盈利次数',
  categoryVolume: '品类交易额',
};

const periodText: Record<ChallengePeriod, string> = { week: '本周任务', month: '本月任务' };

const inputCls = 'h-9 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500';
const selectCls = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm';

/** 阈值展示：金额类用 $，次数类用 次 */
const targetText = (metric: ChallengeMetric, target: number) =>
  metric === 'deposit' || metric === 'categoryVolume' ? `$${target.toLocaleString()}` : `${target} 次`;

const money = (value: number) => `$${value.toFixed(2)}`;

/** 交易进阶挑战数据分析接口返回结构（backend ChallengeService.getAdminAnalytics） */
interface ChallengeAnalyticsData {
  week_key: string;
  month_key: string;
  monthly_pool: number;
  summary: {
    total_participants: number;
    week_participants: number;
    month_participants: number;
    total_achieved: number;
    total_claimed_count: number;
    claimed_amount_total: number;
    week_claimed_amount: number;
    month_claimed_amount: number;
    month_pending_amount: number;
    month_pending_count: number;
    expired_count: number;
    expired_amount: number;
    expire_rate: number | null;
    claim_rate: number | null;
    avg_reward_cost: number | null;
  };
  task_types: Array<{
    metric: ChallengeMetric;
    label: string;
    achieved: number;
    claimed: number;
    claimable: number;
    expired: number;
    claimedAmount: number;
  }>;
  tasks: Array<{
    id: string;
    periodType: ChallengePeriod;
    name: string;
    target: number;
    reward: number;
    achieved: number;
    claimed: number;
    claimable: number;
    expired: number;
    claimRate: number | null;
    claimedAmount: number;
  }>;
  weekly: Array<{
    periodKey: string;
    isCurrent: boolean;
    participants: number;
    achieved: number;
    claimedCount: number;
    claimedAmount: number;
    expiredCount: number;
    expiredAmount: number;
    claimRate: number | null;
  }>;
  monthly: Array<{
    periodKey: string;
    isCurrent: boolean;
    participants: number;
    achieved: number;
    claimedCount: number;
    claimedAmount: number;
    expiredCount: number;
    expiredAmount: number;
    claimRate: number | null;
  }>;
  top_users: Array<{
    userId: number;
    nickname: string;
    claimedCount: number;
    claimedAmount: number;
    expiredCount: number;
    expiredAmount: number;
  }>;
}

/** 活动 SVG：周期趋势（柱=已领取金额，玫瑰色叠加=过期作废金额） */
function ChallengePeriodChart({ series }: { series: ChallengeAnalyticsData['weekly'] }) {
  const width = 720;
  const height = 200;
  const padding = { top: 12, right: 12, bottom: 24, left: 44 };
  if (series.length === 0) {
    return <div className="py-10 text-center text-sm text-slate-400">暂无周期数据</div>;
  }
  const maxAmount = Math.max(...series.map((item) => item.claimedAmount + item.expiredAmount), 1);
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const slot = innerW / series.length;
  const barW = Math.max(Math.min(slot - 8, 36), 4);
  const x = (index: number) => padding.left + slot * index + slot / 2;
  const y = (value: number) => padding.top + innerH - (value / maxAmount) * innerH;
  const tickStep = Math.max(1, Math.ceil(series.length / 10));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      {[0, 0.5, 1].map((ratio) => (
        <g key={ratio}>
          <line x1={padding.left} x2={width - padding.right} y1={y(maxAmount * ratio)} y2={y(maxAmount * ratio)} stroke="#e2e8f0" strokeWidth={1} />
          <text x={padding.left - 6} y={y(maxAmount * ratio) + 3} textAnchor="end" fontSize={10} fill="#94a3b8">
            ${Math.round(maxAmount * ratio)}
          </text>
        </g>
      ))}
      {series.map((item, index) => {
        const expiredH = (item.expiredAmount / maxAmount) * innerH;
        const claimedH = (item.claimedAmount / maxAmount) * innerH;
        return (
          <g key={`bar-${item.periodKey}`}>
            {expiredH > 0 && (
              <rect x={x(index) - barW / 2} y={y(item.claimedAmount + item.expiredAmount)} width={barW} height={Math.max(expiredH, 1)} fill="#fb7185" />
            )}
            <rect x={x(index) - barW / 2} y={y(item.claimedAmount)} width={barW} height={claimedH} rx={2} fill="#60a5fa" />
            <text x={x(index)} y={padding.top + innerH + 14} textAnchor="middle" fontSize={10} fill="#94a3b8">
              {index % tickStep === 0 ? item.periodKey.replace('2026-', '') : ''}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function ChallengeCampaign() {
  const [campaign, setCampaign] = useState<ChallengeCampaignConfig | null>(null);
  const [tasks, setTasks] = useState<ChallengeTask[]>([]);
  const [participants, setParticipants] = useState<ChallengeParticipant[]>([]);
  const [records, setRecords] = useState<ChallengeRecord[]>([]);
  const [analytics, setAnalytics] = useState<ChallengeAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggleTarget, setToggleTarget] = useState<ChallengeCampaignConfig | null>(null);
  const [section, setSection] = useState<'participants' | 'rewards' | 'tasks' | 'analytics'>('participants');
  const [taskPeriod, setTaskPeriod] = useState<ChallengePeriod>('week');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const [error, setError] = useState('');

  // 奖励池配置
  const [poolInput, setPoolInput] = useState('');
  const [savingPool, setSavingPool] = useState(false);
  // 任务奖励编辑
  const [editTask, setEditTask] = useState<ChallengeTask | null>(null);
  const [rewardInput, setRewardInput] = useState('');
  // 参与用户搜索
  const [participantKeyword, setParticipantKeyword] = useState('');
  // 奖励明细筛选
  const [rewardKeyword, setRewardKeyword] = useState('');
  const [rewardPeriod, setRewardPeriod] = useState<'all' | ChallengePeriod>('all');
  const [rewardStatus, setRewardStatus] = useState<'all' | ChallengeRecord['status'] | 'expired'>('all');
  // 任务配置筛选
  const [taskKeyword, setTaskKeyword] = useState('');

  useEffect(() => {
    void fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      // 目标接口：GET /admin/campaigns/challenge（总览）+ GET /admin/campaigns/challenge/analytics（活动数据分析）
      const [response, analyticsResponse] = await Promise.all([
        apiClient.get('/admin/campaigns/challenge'),
        apiClient.get('/admin/campaigns/challenge/analytics').catch(() => null),
      ]);
      const payload = extractData<{
        campaign: ChallengeCampaignConfig;
        tasks: ChallengeTask[];
        participants: ChallengeParticipant[];
        records: ChallengeRecord[];
      }>(response);
      setCampaign(payload?.campaign ?? null);
      setPoolInput(String(payload?.campaign?.monthlyPool ?? ''));
      setTasks(payload?.tasks ?? []);
      setParticipants(payload?.participants ?? []);
      setRecords(payload?.records ?? []);
      setAnalytics(analyticsResponse ? extractData<ChallengeAnalyticsData>(analyticsResponse) : null);
    } finally {
      setLoading(false);
    }
  };

  const stats = useMemo(
    () => ({
      participants: participants.length,
      claimedTotal: records
        .filter((record) => record.status === 'claimed')
        .reduce((sum, record) => sum + record.amount, 0),
      // 待领取：本周期内已达标未领取（周期重置后会作废）
      pendingTotal: participants.reduce((sum, item) => sum + item.pendingReward, 0),
      expiredTotal: records
        .filter((record) => (record.note ?? '').includes('过期'))
        .reduce((sum, record) => sum + record.amount, 0),
    }),
    [participants, records],
  );

  const weekTasks = useMemo(() => tasks.filter((task) => task.periodType === 'week'), [tasks]);
  const monthTasks = useMemo(() => tasks.filter((task) => task.periodType === 'month'), [tasks]);

  // 参与用户筛选：昵称 / UID
  const filteredParticipants = useMemo(() => {
    if (!participantKeyword.trim()) return participants;
    const text = participantKeyword.trim().toLowerCase();
    return participants.filter(
      (item) => item.nickname.toLowerCase().includes(text) || String(item.userId).includes(text),
    );
  }, [participants, participantKeyword]);

  // 奖励明细筛选：关键词（用户/任务名）+ 周期 + 状态（已过期按备注区分）
  const filteredRecords = useMemo(
    () =>
      records.filter((record) => {
        if (rewardPeriod !== 'all' && record.taskCategory !== rewardPeriod) return false;
        if (rewardStatus === 'expired') {
          if (!(record.note ?? '').includes('过期')) return false;
        } else if (rewardStatus !== 'all' && record.status !== rewardStatus) {
          return false;
        }
        if (!rewardKeyword.trim()) return true;
        const text = rewardKeyword.trim().toLowerCase();
        return (
          record.nickname.toLowerCase().includes(text) ||
          String(record.userId).includes(text) ||
          record.taskName.toLowerCase().includes(text)
        );
      }),
    [records, rewardKeyword, rewardPeriod, rewardStatus],
  );

  // 任务配置筛选：任务名称 / ID
  const filteredTasks = useMemo(() => {
    const periodTasks = taskPeriod === 'week' ? weekTasks : monthTasks;
    if (!taskKeyword.trim()) return periodTasks;
    const text = taskKeyword.trim().toLowerCase();
    return periodTasks.filter(
      (task) => task.name.toLowerCase().includes(text) || task.id.toLowerCase().includes(text),
    );
  }, [taskPeriod, weekTasks, monthTasks, taskKeyword]);

  const toggleCampaign = () => {
    if (!toggleTarget) return;
    const nextEnabled = !toggleTarget.enabled;
    void (async () => {
      try {
        // 接口：PUT /admin/campaigns/challenge { enabled }
        await apiClient.put('/admin/campaigns/challenge', { enabled: nextEnabled });
        setCampaign((prev) => (prev ? { ...prev, enabled: nextEnabled } : prev));
        setToast({ message: `「交易进阶挑战」已${nextEnabled ? '启用' : '停用'}（已落库）`, type: 'success' });
      } catch {
        setToast({ message: '操作失败，请重试', type: 'error' });
      } finally {
        setToggleTarget(null);
      }
    })();
  };

  const submitPool = async () => {
    const value = Number(poolInput);
    if (Number.isNaN(value) || value < 0) {
      setError('奖励池必须 ≥ 0');
      return;
    }
    setError('');
    setSavingPool(true);
    try {
      // 接口：PUT /admin/campaigns/challenge/config/pool { monthlyPool }
      await apiClient.put('/admin/campaigns/challenge/config/pool', { monthlyPool: value });
      setCampaign((prev) => (prev ? { ...prev, monthlyPool: value } : prev));
      setToast({ message: `每月总奖励池已调整为 ${value} USD`, type: 'success' });
    } catch {
      setToast({ message: '奖励池保存失败，请重试', type: 'error' });
    } finally {
      setSavingPool(false);
    }
  };

  const submitEditTask = () => {
    const value = Number(rewardInput);
    if (!editTask) return;
    if (Number.isNaN(value) || value < 0) {
      setError('奖励金额必须 ≥ 0');
      return;
    }
    void (async () => {
      try {
        // 接口：PUT /admin/campaigns/challenge/tasks/:period/:id { reward }
        await apiClient.put(`/admin/campaigns/challenge/tasks/${editTask.periodType}/${editTask.id}`, { reward: value });
        setTasks((prev) => prev.map((task) => (task.id === editTask.id ? { ...task, reward: value } : task)));
        setToast({ message: `任务「${editTask.name}」奖励已调整为 ${value} USD`, type: 'success' });
      } catch {
        setToast({ message: '任务奖励保存失败，请重试', type: 'error' });
      } finally {
        setEditTask(null);
        setError('');
      }
    })();
  };

  const refreshAction = (
    <Button onClick={() => void fetchData()} disabled={loading}>
      <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
      刷新
    </Button>
  );

  const sections: Array<{ key: 'participants' | 'rewards' | 'tasks' | 'analytics'; label: string }> = [
    { key: 'participants', label: '参与用户' },
    { key: 'rewards', label: '奖励明细' },
    { key: 'tasks', label: '任务配置' },
    { key: 'analytics', label: '活动数据' },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-5">
        <StatCard label="参与人数" value={stats.participants.toLocaleString()} tone="blue" />
        <StatCard label="奖励已领取" value={money(stats.claimedTotal)} tone="violet" />
        <StatCard label="待领取奖励" value={money(stats.pendingTotal)} tone="yellow" />
        <StatCard label="已过期作废" value={money(stats.expiredTotal)} tone="slate" />
        <StatCard label="每月总奖励池" value={money(campaign?.monthlyPool ?? 0)} tone="cyan" />
      </div>

      <SectionTabs tabs={sections} active={section} onChange={setSection} />

      {section === 'analytics' && (
        <div className="space-y-4">
          {!analytics ? (
            <div className="rounded-md border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
              活动数据加载失败或暂无数据
            </div>
          ) : (
            <>
              {/* 参与规模 + 达成效率指标卡 */}
              <div className="grid gap-3 md:grid-cols-5">
                <StatCard label="累计参与用户" value={analytics.summary.total_participants.toLocaleString()} tone="blue" />
                <StatCard label="本周参与用户" value={analytics.summary.week_participants.toLocaleString()} tone="cyan" />
                <StatCard label="本月参与用户" value={analytics.summary.month_participants.toLocaleString()} tone="violet" />
                <StatCard
                  label={<>累计达成人次 <InfoTip text="达成人次 = 历史全部「已达标」记录数（含已领取与已过期作废）。任务达标后系统自动物化一条待领取记录，因此该值反映任务被完成的总量；除以参与用户可得人均达成任务数，衡量活动对交易行为的带动强度。" /></>}
                  value={analytics.summary.total_achieved.toLocaleString()}
                  tone="green"
                />
                <StatCard
                  label={<>奖励领取率 <InfoTip text="领取率 = 已领取 ÷（已领取 + 已过期作废）。达标后需用户手动领取，周期重置（每周一/每月 1 日）未领取即作废不可补领；领取率偏低说明达标推送/周报提醒力度不足，需加强催领。" /></>}
                  value={analytics.summary.claim_rate === null ? '—' : `${analytics.summary.claim_rate}%`}
                  tone={analytics.summary.claim_rate !== null && analytics.summary.claim_rate >= 60 ? 'green' : 'red'}
                />
              </div>
              <div className="grid gap-3 md:grid-cols-5">
                <StatCard label="本周已发放" value={money(analytics.summary.week_claimed_amount)} tone="green" />
                <StatCard label="本月已发放" value={money(analytics.summary.month_claimed_amount)} tone="cyan" />
                <StatCard label="累计发放奖励" value={money(analytics.summary.claimed_amount_total)} tone="blue" />
                <StatCard
                  label={<>本期待领取 <InfoTip text="本期待领取 = 本周 + 本月周期内已达标但用户尚未点击领取的奖励金额。周期重置后未领取部分将直接过期作废，建议在临近重置时（周日/月末）通过推送提醒用户领取。" /></>}
                  value={money(analytics.summary.month_pending_amount)}
                  tone="yellow"
                />
                <StatCard
                  label={<>过期作废金额 <InfoTip text="过期作废金额 = 历史因周期重置未领取而作废的奖励合计；作废率 = 作废记录数 ÷ 全部达成记录数。作废意味着奖励成本未转化为用户留存/活跃，是活动效果损耗的核心指标。" /></>}
                  value={`${money(analytics.summary.expired_amount)}（${analytics.summary.expire_rate === null ? '—' : `${analytics.summary.expire_rate}%`}）`}
                  tone="red"
                />
              </div>
              <p className="text-xs text-slate-500">
                口径：仅统计真实账户数据；挑战为周/月双周期（当前 {analytics.week_key} / {analytics.month_key}），每周一与每月 1 日 00:00（UTC+8）重置；
                交易次数按单笔投入 ≥5USD 的平仓订单、盈利次数按平仓盈利订单、入金按成功入金记录；
                每月奖励池 {money(analytics.monthly_pool)} 为单用户每月累计领取上限；奖励为赠金，需手动领取，过期作废不可补领。
              </p>

              {/* 任务类型偏好 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 text-sm font-semibold text-slate-800">任务类型偏好（用户更愿意完成哪类任务）</div>
                <DataTable
                  rows={analytics.task_types}
                  rowKey={(row) => row.metric}
                  columns={[
                    { key: 'label', title: '任务类型', frozen: 'left', render: (row) => <StatusBadge tone="blue">{row.label}</StatusBadge> },
                    { key: 'achieved', title: '达成人次', render: (row) => <span className="font-medium text-slate-950">{row.achieved}</span> },
                    { key: 'claimed', title: '已领取', render: (row) => <span className="font-medium text-emerald-700">{row.claimed}</span> },
                    { key: 'claimable', title: '本期待领取', render: (row) => <span className="text-amber-600">{row.claimable}</span> },
                    { key: 'expired', title: '已过期作废', render: (row) => (row.expired > 0 ? <span className="text-rose-600">{row.expired}</span> : row.expired) },
                    { key: 'claimedAmount', title: '已发放金额', render: (row) => money(row.claimedAmount) },
                  ]}
                />
                <div className="mt-2 text-xs text-slate-400">
                  某类任务达成占比高说明门槛适中、用户意愿强；占比低可能门槛过高（如大额入金/高品类交易额），可对照「任务配置」调整奖励或目标。
                </div>
              </div>

              {/* 周期趋势：已发放 vs 过期作废 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-2 flex items-center gap-4 text-xs text-slate-500">
                  <span className="text-sm font-semibold text-slate-800">周周期趋势（最近 8 期，柱=已发放金额，玫瑰色叠加=过期作废金额）</span>
                </div>
                <ChallengePeriodChart series={analytics.weekly} />
                <div className="mt-1 text-xs text-slate-400">
                  玫瑰色部分高说明该周期作废严重（用户达标未领取），建议加强周末领取提醒；柱体整体走高说明活动黏性提升。
                </div>
              </div>

              {/* 周期明细：周 + 月 */}
              <div className="grid gap-4 xl:grid-cols-2">
                <div className="rounded-md border border-slate-200 bg-white p-4">
                  <div className="mb-3 text-sm font-semibold text-slate-800">周任务各期明细</div>
                  <DataTable
                    rows={analytics.weekly}
                    rowKey={(row) => row.periodKey}
                    emptyText="暂无周任务数据"
                    columns={[
                      {
                        key: 'periodKey',
                        title: '周期',
                        frozen: 'left',
                        render: (row) => (
                          <span className="inline-flex items-center gap-2">
                            {row.periodKey}
                            {row.isCurrent && <StatusBadge tone="cyan">进行中</StatusBadge>}
                          </span>
                        ),
                      },
                      { key: 'participants', title: '参与', render: (row) => row.participants },
                      { key: 'achieved', title: '达成', render: (row) => row.achieved },
                      { key: 'claimedCount', title: '领取笔数', render: (row) => <span className="font-medium text-emerald-700">{row.claimedCount}</span> },
                      { key: 'claimedAmount', title: '发放金额', render: (row) => money(row.claimedAmount) },
                      { key: 'expiredAmount', title: '作废金额', render: (row) => (row.expiredAmount > 0 ? <span className="text-rose-600">{money(row.expiredAmount)}</span> : money(row.expiredAmount)) },
                      { key: 'claimRate', title: '领取率', render: (row) => (row.claimRate === null ? '—' : `${row.claimRate}%`) },
                    ]}
                  />
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-4">
                  <div className="mb-3 text-sm font-semibold text-slate-800">月任务跨月对比</div>
                  <DataTable
                    rows={analytics.monthly}
                    rowKey={(row) => row.periodKey}
                    emptyText="暂无月任务数据"
                    columns={[
                      {
                        key: 'periodKey',
                        title: '月份',
                        frozen: 'left',
                        render: (row) => (
                          <span className="inline-flex items-center gap-2">
                            {row.periodKey}
                            {row.isCurrent && <StatusBadge tone="cyan">进行中</StatusBadge>}
                          </span>
                        ),
                      },
                      { key: 'participants', title: '参与', render: (row) => row.participants },
                      { key: 'achieved', title: '达成', render: (row) => row.achieved },
                      { key: 'claimedCount', title: '领取笔数', render: (row) => <span className="font-medium text-emerald-700">{row.claimedCount}</span> },
                      { key: 'claimedAmount', title: '发放金额', render: (row) => money(row.claimedAmount) },
                      { key: 'expiredAmount', title: '作废金额', render: (row) => (row.expiredAmount > 0 ? <span className="text-rose-600">{money(row.expiredAmount)}</span> : money(row.expiredAmount)) },
                      { key: 'claimRate', title: '领取率', render: (row) => (row.claimRate === null ? '—' : `${row.claimRate}%`) },
                    ]}
                  />
                  <div className="mt-2 text-xs text-slate-400">
                    逐月对比可评估月任务留存黏性；作废率高说明月度达标用户忘记在月底前领取。
                  </div>
                </div>
              </div>

              {/* 28 项任务逐项统计 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 text-sm font-semibold text-slate-800">任务达成与领取明细（28 项，按达成记录数排序）</div>
                <DataTable
                  rows={[...analytics.tasks].sort((a, b) => b.achieved - a.achieved || b.claimed - a.claimed)}
                  rowKey={(row) => row.id}
                  columns={[
                    { key: 'name', title: '任务', frozen: 'left', render: (row) => <span className="font-medium text-slate-950">{row.name}</span> },
                    { key: 'periodType', title: '周期', render: (row) => <StatusBadge tone={row.periodType === 'week' ? 'blue' : 'violet'}>{periodText[row.periodType]}</StatusBadge> },
                    { key: 'reward', title: '奖励', render: (row) => money(row.reward) },
                    { key: 'achieved', title: '达成', render: (row) => <span className="font-medium text-slate-950">{row.achieved}</span> },
                    { key: 'claimed', title: '已领取', render: (row) => <span className="font-medium text-emerald-700">{row.claimed}</span> },
                    { key: 'claimable', title: '本期待领取', render: (row) => <span className="text-amber-600">{row.claimable}</span> },
                    { key: 'expired', title: '已作废', render: (row) => (row.expired > 0 ? <span className="text-rose-600">{row.expired}</span> : row.expired) },
                    { key: 'claimRate', title: '领取率', render: (row) => (row.claimRate === null ? '—' : `${row.claimRate}%`) },
                    { key: 'claimedAmount', title: '发放金额', render: (row) => money(row.claimedAmount) },
                  ]}
                />
                <div className="mt-2 text-xs text-slate-400">
                  达成多但作废多的任务说明「用户忘记领取」，可加强针对性提醒；长期 0 达成的高门槛任务可考虑下调目标或提高奖励。
                </div>
              </div>

              {/* TOP 领取用户 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 text-sm font-semibold text-slate-800">TOP 领取用户（按累计领取金额，最多 10）</div>
                <DataTable
                  rows={analytics.top_users}
                  rowKey={(row) => row.userId}
                  emptyText="暂无领取数据"
                  columns={[
                    { key: 'rank', title: '#', frozen: 'left', render: (row) => <span className="text-xs font-semibold text-slate-400">{analytics.top_users.indexOf(row) + 1}</span> },
                    {
                      key: 'user',
                      title: '用户',
                      frozen: 'left',
                      render: (row) => (
                        <Link to={`/users/${row.userId}`} className="font-medium text-slate-950 hover:text-blue-700">
                          {row.nickname}
                          <span className="ml-1 text-xs text-slate-500">UID {row.userId}</span>
                        </Link>
                      ),
                    },
                    { key: 'claimedCount', title: '领取笔数', render: (row) => <span className="font-medium text-emerald-700">{row.claimedCount}</span> },
                    { key: 'claimedAmount', title: '累计领取金额', render: (row) => <span className="font-medium text-emerald-700">{money(row.claimedAmount)}</span> },
                    { key: 'expiredCount', title: '作废笔数', render: (row) => (row.expiredCount > 0 ? <span className="text-rose-600">{row.expiredCount}</span> : row.expiredCount) },
                    { key: 'expiredAmount', title: '作废金额', render: (row) => (row.expiredAmount > 0 ? <span className="text-rose-600">{money(row.expiredAmount)}</span> : money(row.expiredAmount)) },
                  ]}
                />
                <div className="mt-2 text-xs text-slate-400">
                  TOP 用户为活动带动的核心活跃交易者（人均奖励成本的主要构成）；作废笔数多的用户提醒触达可能未生效。
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {section === 'participants' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-56`}
              placeholder="搜索昵称 / UID"
              value={participantKeyword}
              onChange={(event) => setParticipantKeyword(event.target.value)}
            />
            {filteredParticipants.length !== participants.length && (
              <span className="text-xs text-slate-400">筛选出 {filteredParticipants.length}/{participants.length} 条</span>
            )}
            <div className="ml-auto">{refreshAction}</div>
          </div>
          <DataTable
            loading={loading}
            rows={filteredParticipants}
            rowKey={(row) => row.userId}
            emptyText="暂无参与用户（用户在 APP 领取首个挑战任务后进入此列表）"
            columns={[
              {
                key: 'user',
                title: '用户',
                frozen: 'left',
                render: (item) => (
                  <div>
                    <Link to={`/users/${item.userId}`} className="font-medium text-slate-950 hover:text-blue-700">
                      {item.nickname}
                    </Link>
                    <div className="text-xs text-slate-500">UID {item.userId}</div>
                  </div>
                ),
              },
              { key: 'joinedTime', title: '参与时间', render: (item) => <span className="text-xs">{item.joinedTime}</span> },
              {
                key: 'weekClaimed',
                title: '本周已领（USD）',
                render: (item) =>
                  item.weekClaimedReward > 0 ? (
                    <span className="font-medium text-emerald-700">{money(item.weekClaimedReward)}</span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  ),
              },
              {
                key: 'monthClaimed',
                title: '本月已领（USD）',
                render: (item) =>
                  item.monthClaimedReward > 0 ? (
                    <span className="font-medium text-emerald-700">{money(item.monthClaimedReward)}</span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  ),
              },
              {
                key: 'pendingReward',
                title: '待领取（USD）',
                render: (item) =>
                  item.pendingReward > 0 ? (
                    <span className="font-medium text-amber-600">{money(item.pendingReward)}</span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  ),
              },
              {
                // 累计客损（去除赠金，账户级勾稽）= 累计入金 − 累计出金 − 当前可取金额（USD）
                key: 'customerLoss',
                title: '累计客损（USD）',
                render: (item) =>
                  item.customerLossUsd === undefined ? (
                    <span className="text-slate-400">-</span>
                  ) : (
                    <span
                      className={
                        item.customerLossUsd > 0
                          ? 'font-medium text-rose-700'
                          : item.customerLossUsd < 0
                            ? 'font-medium text-emerald-700'
                            : 'font-medium text-slate-950'
                      }
                    >
                      {money(item.customerLossUsd)}
                    </span>
                  ),
              },
              { key: 'lastActive', title: '最近活跃', render: (item) => <span className="text-xs">{item.lastActive}</span> },
            ]}
          />
          <p className="text-xs text-slate-500">
            口径：投放人群为已完成新手启航任务的用户；本周/本月已领奖励均为以赠金形式发放到账的金额（待解锁 + 已解锁）。
          </p>
        </div>
      )}

      {section === 'rewards' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-56`}
              placeholder="搜索用户 / 任务名称"
              value={rewardKeyword}
              onChange={(event) => setRewardKeyword(event.target.value)}
            />
            <select className={selectCls} value={rewardPeriod} onChange={(event) => setRewardPeriod(event.target.value as typeof rewardPeriod)}>
              <option value="all">全部周期</option>
              <option value="week">本周任务</option>
              <option value="month">本月任务</option>
            </select>
            <select className={selectCls} value={rewardStatus} onChange={(event) => setRewardStatus(event.target.value as typeof rewardStatus)}>
              <option value="all">全部状态</option>
              <option value="claimed">已领取</option>
              <option value="unclaimed">待领取</option>
              <option value="expired">已过期作废</option>
            </select>
            {filteredRecords.length !== records.length && (
              <span className="text-xs text-slate-400">筛选出 {filteredRecords.length}/{records.length} 条</span>
            )}
            <div className="ml-auto">{refreshAction}</div>
          </div>
          <DataTable
            loading={loading}
            rows={filteredRecords}
            rowKey={(row) => row.id}
            emptyText="暂无奖励发放记录"
            columns={[
              { key: 'id', title: '记录号', frozen: 'left', render: (record) => <span className="font-mono text-xs text-slate-500">CH{record.id}</span> },
              {
                key: 'user',
                title: '用户',
                frozen: 'left',
                render: (record) => (
                  <div>
                    <Link to={`/users/${record.userId}`} className="font-medium text-slate-950 hover:text-blue-700">
                      {record.nickname}
                    </Link>
                    <div className="text-xs text-slate-500">UID {record.userId}</div>
                  </div>
                ),
              },
              {
                key: 'period',
                title: '周期',
                render: (record) => <StatusBadge tone={record.taskCategory === 'week' ? 'cyan' : 'violet'}>{periodText[record.taskCategory]}</StatusBadge>,
              },
              { key: 'taskName', title: '任务名称', render: (record) => record.taskName },
              { key: 'amount', title: '金额（USD）', render: (record) => <span className="font-medium text-emerald-700">{money(record.amount)}</span> },
              {
                key: 'status',
                title: '状态',
                render: (record) => {
                  const expired = (record.note ?? '').includes('过期');
                  return (
                    <StatusBadge tone={expired ? 'slate' : record.status === 'claimed' ? 'green' : 'yellow'}>
                      {expired ? '已过期作废' : record.status === 'claimed' ? '已领取' : '待领取'}
                    </StatusBadge>
                  );
                },
              },
              { key: 'time', title: '时间', render: (record) => <span className="text-xs">{record.time}</span> },
              { key: 'note', title: '备注', render: (record) => record.note || '-' },
            ]}
          />
          <p className="text-xs text-slate-500">
            发放口径：已领取的奖励以赠金形式发放至用户账户（先进入待解锁赠金，可取金额达标后自动解锁），同步写入用户赠金明细；
            周期重置时未领取的奖励直接作废，不可补领。
          </p>
        </div>
      )}

      {section === 'tasks' && (
        <div className="space-y-3">
          {campaign && <CampaignToggleCard campaign={campaign} onToggle={(target) => setToggleTarget(target as ChallengeCampaignConfig)} />}

          {/* 月度奖励池配置 */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="mb-2 text-sm font-semibold text-slate-950">每月总奖励池</div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className={`${inputCls} w-44`}
                placeholder="如 600"
                value={poolInput}
                onChange={(event) => setPoolInput(event.target.value)}
              />
              <span className="text-xs text-slate-500">USD / 月</span>
              <Button variant="primary" disabled={savingPool} onClick={() => void submitPool()}>
                保存
              </Button>
              <span className="text-xs text-slate-500">当前值：{money(campaign?.monthlyPool ?? 0)}（APP 副标题「每月最高可得 {campaign?.monthlyPool ?? 0} USD」随此配置联动）</span>
              {error && <span className="text-xs text-rose-600">{error}</span>}
            </div>
          </div>

          {/* 周期 Tab */}
          <SectionTabs
            tabs={[
              { key: 'week', label: `本周任务（${weekTasks.length}）` },
              { key: 'month', label: `本月任务（${monthTasks.length}）` },
            ]}
            active={taskPeriod}
            onChange={(key) => setTaskPeriod(key)}
          />

          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-56`}
              placeholder="搜索任务名称 / ID"
              value={taskKeyword}
              onChange={(event) => setTaskKeyword(event.target.value)}
            />
            {filteredTasks.length !== (taskPeriod === 'week' ? weekTasks.length : monthTasks.length) && (
              <span className="text-xs text-slate-400">筛选出 {filteredTasks.length}/{taskPeriod === 'week' ? weekTasks.length : monthTasks.length} 条</span>
            )}
            <div className="ml-auto">{refreshAction}</div>
          </div>
          <DataTable
            loading={loading}
            rows={filteredTasks}
            rowKey={(row) => row.id}
            emptyText="暂无任务配置"
            columns={[
              { key: 'id', title: '任务ID', frozen: 'left', render: (task) => <span className="font-mono text-xs text-slate-500">{task.id}</span> },
              {
                key: 'metric',
                title: '类型',
                render: (task) => <StatusBadge tone="blue">{metricText[task.metric]}</StatusBadge>,
              },
              { key: 'name', title: '任务名称', frozen: 'left', render: (task) => task.name },
              { key: 'subtitle', title: '达标口径', render: (task) => <span className="text-xs text-slate-600">{task.subtitle}</span> },
              { key: 'target', title: '达标阈值', render: (task) => <span className="font-medium text-slate-950">{targetText(task.metric, task.target)}</span> },
              { key: 'reward', title: '奖励（USD）', render: (task) => <span className="font-medium text-emerald-700">{money(task.reward)}</span> },
              { key: 'claimedCount', title: '已领人数', render: (task) => task.claimedCount.toLocaleString() },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (task) => (
                  <Button className="h-8 px-2 text-xs" onClick={() => { setEditTask(task); setRewardInput(String(task.reward)); setError(''); }}>
                    编辑奖励
                  </Button>
                ),
              },
            ]}
          />
          <p className="text-xs text-slate-500">
            任务口径：仅统计真实账户数据；本周任务每周一 00:00（UTC+8）重置，本月任务每月 1 日重置；
            已达标未领取的奖励周期重置后作废；奖励以赠金发放，先进入待解锁，可取金额达标后按 1:4 自动解锁。
          </p>
        </div>
      )}

      {toggleTarget && (
        <ConfirmDialog
          title={toggleTarget.enabled ? '停用活动' : '启用活动'}
          message={`确认${toggleTarget.enabled ? '停用' : '启用'}「交易进阶挑战」？停用后 APP 端不再展示该活动，已发放奖励不受影响。`}
          danger={toggleTarget.enabled}
          confirmText="确认"
          onCancel={() => setToggleTarget(null)}
          onConfirm={toggleCampaign}
        />
      )}

      {editTask && (
        <Modal
          title={`编辑任务奖励 · ${editTask.name}`}
          onClose={() => setEditTask(null)}
          widthClass="max-w-sm"
          footer={
            <>
              <Button onClick={() => setEditTask(null)}>取消</Button>
              <Button variant="primary" onClick={submitEditTask}>保存</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <div className="text-xs text-slate-500">周期：{periodText[editTask.periodType]} · 类型：{metricText[editTask.metric]} · 阈值：{targetText(editTask.metric, editTask.target)}</div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">新奖励金额（USD）</label>
              <input
                className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                value={rewardInput}
                onChange={(event) => setRewardInput(event.target.value)}
              />
            </div>
            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
