import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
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
import {
  rewardRecordStatusText,
  type CampaignConfig,
  type CampaignRewardRecord,
  type CheckinParticipant,
} from '../../mock/operations';
import { CampaignToggleCard, CampaignRuntimeSection, SectionTabs } from './shared';

type SectionKey = 'participants' | 'rewards' | 'config' | 'analytics';

/** Tab 排序：参与用户 / 奖励明细 / 活动配置 / 活动数据 */
const sections: Array<{ key: SectionKey; label: string }> = [
  { key: 'participants', label: '参与用户' },
  { key: 'rewards', label: '奖励明细' },
  { key: 'config', label: '活动配置' },
  { key: 'analytics', label: '活动数据' },
];

const inputCls = 'h-9 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500';
const selectCls = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm';
const fmtUsd = (value: number) =>
  `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** 打卡月份展示：2026-10 → 2026 年 10 月 */
const monthText = (month: string) => {
  const [y, m] = month.split('-');
  return `${y} 年 ${Number(m)} 月`;
};

/** 当前挑战月份 / 今日（本页"今日已签到"等口径按实时日期计算） */
const pad2 = (n: number) => String(n).padStart(2, '0');
const _now = new Date();
const CURRENT_MONTH = `${_now.getFullYear()}-${pad2(_now.getMonth() + 1)}`;
const TODAY_KEY = `${CURRENT_MONTH}-${pad2(_now.getDate())}`;

/** 打卡档位配置（与 APP「本月交易打卡挑战」一致，target=0 表示全勤档=当月实际天数） */
const checkinTiers: Array<{ id: string; name: string; targetText: string }> = [
  { id: 'checkin-7', name: '累计签到7天', targetText: '本月累计打卡 ≥ 7 次（含补签）' },
  { id: 'checkin-14', name: '累计签到14天', targetText: '本月累计打卡 ≥ 14 次（含补签）' },
  { id: 'checkin-25', name: '累计签到25天', targetText: '本月累计打卡 ≥ 25 次（含补签）' },
  { id: 'checkin-full', name: '本月全部打卡', targetText: '本月满勤（当月每天均打卡）' },
];

const statusTone: Record<CampaignRewardRecord['status'], 'yellow' | 'green' | 'blue'> = {
  unclaimed: 'yellow',
  claimed: 'green',
  issued: 'blue',
};

/** 打卡活动数据分析接口返回结构（backend CheckinService.getAdminAnalytics） */
interface CheckinAnalyticsData {
  month: string;
  days_in_month: number;
  today: number;
  summary: {
    total_participants: number;
    month_participants: number;
    total_checkins: number;
    month_checkins: number;
    today_checkins: number;
    today_rate: number | null;
    makeup_total: number;
    makeup_rate: number | null;
    claimed_amount_total: number;
    month_claimed_amount: number;
    month_pending_amount: number;
    avg_reward_cost: number | null;
  };
  tiers: Array<{
    id: string;
    name: string;
    targetText: string;
    target: number;
    reward: number;
    achievedUsers: number;
    achievedRate: number | null;
    claimedUsers: number;
    claimable: number;
    claimedAmount: number;
    pendingAmount: number;
  }>;
  daily: Array<{ day: number; checkins: number; makeups: number }>;
  monthly: Array<{
    month: string;
    participants: number;
    checkins: number;
    makeups: number;
    claimedAmount: number;
    claimedCount: number;
    isCurrent: boolean;
  }>;
}

/** 活动 SVG：本月每日打卡趋势（柱=打卡人次，琥珀色叠加部分=补签） */
function CheckinDailyChart({ series }: { series: CheckinAnalyticsData['daily'] }) {
  const width = 720;
  const height = 200;
  const padding = { top: 12, right: 12, bottom: 24, left: 40 };
  if (series.length === 0) {
    return <div className="py-10 text-center text-sm text-slate-400">本月暂无打卡数据</div>;
  }
  const maxCheckins = Math.max(...series.map((item) => item.checkins), 1);
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const slot = innerW / series.length;
  const barW = Math.max(Math.min(slot - 4, 28), 3);
  const x = (index: number) => padding.left + slot * index + slot / 2;
  const y = (value: number) => padding.top + innerH - (value / maxCheckins) * innerH;
  const tickStep = Math.max(1, Math.ceil(series.length / 10));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      {[0, 0.5, 1].map((ratio) => (
        <g key={ratio}>
          <line x1={padding.left} x2={width - padding.right} y1={y(maxCheckins * ratio)} y2={y(maxCheckins * ratio)} stroke="#e2e8f0" strokeWidth={1} />
          <text x={padding.left - 6} y={y(maxCheckins * ratio) + 3} textAnchor="end" fontSize={10} fill="#94a3b8">
            {Math.round(maxCheckins * ratio)}
          </text>
        </g>
      ))}
      {series.map((item, index) => {
        const makeupH = (item.makeups / maxCheckins) * innerH;
        const normalH = ((item.checkins - item.makeups) / maxCheckins) * innerH;
        return (
          <g key={`bar-${item.day}`}>
            {makeupH > 0 && (
              <rect x={x(index) - barW / 2} y={y(item.checkins)} width={barW} height={Math.max(makeupH, 1)} fill="#f59e0b" />
            )}
            <rect x={x(index) - barW / 2} y={y(item.checkins - item.makeups)} width={barW} height={normalH} rx={2} fill="#60a5fa" />
            <text x={x(index)} y={padding.top + innerH + 14} textAnchor="middle" fontSize={10} fill="#94a3b8">
              {index % tickStep === 0 ? `${item.day}日` : ''}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function CheckinCampaign() {
  const [campaign, setCampaign] = useState<CampaignConfig | null>(null);
  const [participants, setParticipants] = useState<CheckinParticipant[]>([]);
  const [records, setRecords] = useState<CampaignRewardRecord[]>([]);
  const [analytics, setAnalytics] = useState<CheckinAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggleTarget, setToggleTarget] = useState<CampaignConfig | null>(null);
  const [participantDetail, setParticipantDetail] = useState<CheckinParticipant | null>(null);
  const [section, setSection] = useState<SectionKey>('participants');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // 参与用户筛选
  const [participantKeyword, setParticipantKeyword] = useState('');
  const [participantToday, setParticipantToday] = useState<'all' | 'checked' | 'not_checked'>('all');
  // 奖励明细筛选
  const [rewardKeyword, setRewardKeyword] = useState('');
  const [rewardMonth, setRewardMonth] = useState<string>('all');
  const [rewardStatus, setRewardStatus] = useState<'all' | CampaignRewardRecord['status']>('all');
  // 打卡档位奖励配置（活动配置 Tab，可编辑）
  const [tierRewardMap, setTierRewardMap] = useState<Record<string, number>>({
    'checkin-7': 1.0,
    'checkin-14': 2.0,
    'checkin-25': 3.0,
    'checkin-full': 5.0,
  });
  const [editTier, setEditTier] = useState<{ id: string; name: string } | null>(null);
  const [rewardInput, setRewardInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    void fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      // 目标接口：GET /admin/campaigns/checkin（总览）+ GET /admin/campaigns/checkin/analytics（活动数据分析）
      const [response, analyticsResponse] = await Promise.all([
        apiClient.get('/admin/campaigns/checkin'),
        apiClient.get('/admin/campaigns/checkin/analytics').catch(() => null),
      ]);
      const payload = extractData<{
        campaign?: CampaignConfig;
        participants?: CheckinParticipant[];
        records?: CampaignRewardRecord[];
        tiers?: Array<{ id: string; reward: number }>;
      }>(response);
      setCampaign(payload?.campaign ?? null);
      setParticipants(payload?.participants ?? []);
      setRecords(payload?.records ?? []);
      setAnalytics(analyticsResponse ? extractData<CheckinAnalyticsData>(analyticsResponse) : null);
      if (payload?.tiers?.length) {
        setTierRewardMap(Object.fromEntries(payload.tiers.map((tier) => [tier.id, tier.reward])));
      }
    } catch {
      // 接口失败 → 展示空态，不回退 mock
      setCampaign(null);
      setParticipants([]);
      setRecords([]);
      setAnalytics(null);
    } finally {
      setLoading(false);
    }
  };

  const stats = useMemo(
    () => ({
      participants: participants.length,
      todayActive: participants.filter((item) => item.lastCheckin.startsWith(TODAY_KEY)).length,
      makeUpTotal: participants.reduce((sum, item) => sum + item.makeUpCount, 0),
      // 累计发放奖励：全部已领取 / 已发放记录（含历史月份）
      rewardTotal: records.filter((record) => record.status !== 'unclaimed').reduce((sum, record) => sum + record.amount, 0),
      // 本月发放奖励：仅当前挑战月份记录
      monthRewardTotal: records
        .filter((record) => record.status !== 'unclaimed' && record.month === CURRENT_MONTH)
        .reduce((sum, record) => sum + record.amount, 0),
    }),
    [participants, records],
  );

  const toggleCampaign = () => {
    if (!toggleTarget) return;
    // 接口：PUT /admin/campaigns/checkin { enabled }；失败回退本地状态变更（演示模式）
    const nextEnabled = !toggleTarget.enabled;
    void (async () => {
      try {
        await apiClient.put('/admin/campaigns/checkin', { enabled: nextEnabled });
        setCampaign((prev) => (prev ? { ...prev, enabled: nextEnabled } : prev));
        setToast({ message: `「本月交易打卡挑战」已${nextEnabled ? '启用' : '停用'}（已落库）`, type: 'success' });
      } catch {
        setCampaign((prev) => (prev ? { ...prev, enabled: nextEnabled } : prev));
        setToast({ message: `「本月交易打卡挑战」已${nextEnabled ? '启用' : '停用'}（本地演示）`, type: 'warning' });
      } finally {
        setToggleTarget(null);
      }
    })();
  };

  const toggleCampaignName = campaign?.name ?? '每日签到打卡';

  // 参与用户：关键词（昵称 / UID）+ 今日签到状态筛选
  const filteredParticipants = useMemo(
    () =>
      participants.filter((item) => {
        const checkedToday = item.lastCheckin.startsWith(TODAY_KEY);
        if (participantToday === 'checked' && !checkedToday) return false;
        if (participantToday === 'not_checked' && checkedToday) return false;
        if (!participantKeyword.trim()) return true;
        const text = participantKeyword.trim().toLowerCase();
        return item.nickname.toLowerCase().includes(text) || String(item.userId).includes(text);
      }),
    [participants, participantKeyword, participantToday],
  );

  // 奖励明细月份选项（有记录的月份倒序）
  const monthOptions = useMemo(
    () => Array.from(new Set(records.map((record) => record.month ?? '').filter(Boolean))).sort().reverse(),
    [records],
  );

  // 奖励明细：关键词（昵称 / UID）+ 打卡月份 + 状态筛选
  const filteredRecords = useMemo(
    () =>
      records.filter((record) => {
        if (rewardMonth !== 'all' && (record.month ?? '') !== rewardMonth) return false;
        if (rewardStatus !== 'all' && record.status !== rewardStatus) return false;
        if (!rewardKeyword.trim()) return true;
        const text = rewardKeyword.trim().toLowerCase();
        return record.nickname.toLowerCase().includes(text) || String(record.userId).includes(text);
      }),
    [records, rewardKeyword, rewardMonth, rewardStatus],
  );

  const submitEditTier = () => {
    const value = Number(rewardInput);
    if (Number.isNaN(value) || value < 0) {
      setError('奖励金额必须 ≥ 0');
      return;
    }
    if (editTier) {
      // 接口：PUT /admin/campaigns/checkin/config { tierId, reward }；失败回退本地更新
      void (async () => {
        try {
          await apiClient.put('/admin/campaigns/checkin/config', { tierId: editTier.id, reward: value });
          setTierRewardMap((prev) => ({ ...prev, [editTier.id]: value }));
          setToast({ message: `「${editTier.name}」奖励已调整为 ${value} USD（已落库）`, type: 'success' });
        } catch {
          setTierRewardMap((prev) => ({ ...prev, [editTier.id]: value }));
          setToast({ message: `「${editTier.name}」奖励已调整为 ${value} USD（本地演示）`, type: 'warning' });
        } finally {
          setEditTier(null);
        }
      })();
    } else {
      setEditTier(null);
    }
  };

  const refreshAction = (
    <Button onClick={() => void fetchData()} disabled={loading}>
      <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
      刷新
    </Button>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-5">
        <StatCard label="参与人数" value={stats.participants.toLocaleString()} tone="blue" />
        <StatCard label="今日已签到" value={stats.todayActive.toLocaleString()} tone="green" />
        <StatCard label="本月补签总次数" value={stats.makeUpTotal.toLocaleString()} tone="yellow" />
        <StatCard label="累计发放奖励" value={fmtUsd(stats.rewardTotal)} tone="violet" />
        <StatCard label="本月发放奖励" value={fmtUsd(stats.monthRewardTotal)} tone="cyan" />
      </div>

      <SectionTabs tabs={sections} active={section} onChange={setSection} />

      {section === 'participants' && (
        <div className="space-y-3">
          {/* 列表顶部搜索与筛选 */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-56`}
              placeholder="搜索昵称 / UID"
              value={participantKeyword}
              onChange={(event) => setParticipantKeyword(event.target.value)}
            />
            <select
              className={selectCls}
              value={participantToday}
              onChange={(event) => setParticipantToday(event.target.value as typeof participantToday)}
            >
              <option value="all">今日签到状态</option>
              <option value="checked">今日已签到</option>
              <option value="not_checked">今日未签到</option>
            </select>
            {filteredParticipants.length !== participants.length && (
              <span className="text-xs text-slate-400">筛选出 {filteredParticipants.length}/{participants.length} 条</span>
            )}
            <div className="ml-auto">{refreshAction}</div>
          </div>
          <DataTable
            loading={loading}
            rows={filteredParticipants}
            rowKey={(row) => row.userId}
            emptyText="暂无参与人员"
            columns={[
              {
                key: 'user',
                title: '参与用户',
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
              { key: 'joinedTime', title: '参与时间', render: (item) => item.joinedTime },
              { key: 'monthCount', title: '本月签到次数', render: (item) => <span className="font-medium text-slate-950">{item.monthCount} 次</span> },
              {
                key: 'makeUpCount',
                title: '本月补签次数',
                render: (item) => (item.makeUpCount > 0 ? <span className="text-amber-600">{item.makeUpCount} 次</span> : <span className="text-slate-400">-</span>),
              },
              {
                key: 'monthClaimed',
                title: '本月已领取奖励（USD）',
                render: (item) => (item.monthClaimedReward > 0 ? fmtUsd(item.monthClaimedReward) : <span className="text-slate-400">-</span>),
              },
              {
                key: 'monthPending',
                title: '本月待领取奖励（USD）',
                render: (item) => (item.monthPendingReward > 0 ? <span className="font-medium text-amber-600">{fmtUsd(item.monthPendingReward)}</span> : <span className="text-slate-400">-</span>),
              },
              { key: 'totalReward', title: '累计获得奖励（USD）', render: (item) => <span className="font-medium text-emerald-700">{fmtUsd(item.totalReward)}</span> },
              { key: 'lastCheckin', title: '最近签到打卡时间', render: (item) => <span className="text-xs">{item.lastCheckin}</span> },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (item) => (
                  <Button className="h-8 px-2 text-xs" onClick={() => setParticipantDetail(item)}>
                    明细
                  </Button>
                ),
              },
            ]}
          />
          <p className="text-xs text-slate-500">
            口径：本月交易打卡挑战按自然月开展、每月自动更新；奖励按本月累计打卡次数统计（含补签），非连续签到；
            补签每天限 1 次且本身无奖励；上月未完成的进度与未领取的奖励随挑战结束过期重置。
          </p>
        </div>
      )}

      {section === 'rewards' && (
        <div className="space-y-3">
          {/* 列表顶部搜索与筛选 */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-56`}
              placeholder="搜索昵称 / UID"
              value={rewardKeyword}
              onChange={(event) => setRewardKeyword(event.target.value)}
            />
            <select
              className={selectCls}
              value={rewardMonth}
              onChange={(event) => setRewardMonth(event.target.value)}
            >
              <option value="all">全部月份</option>
              {monthOptions.map((month) => (
                <option key={month} value={month}>{monthText(month)}</option>
              ))}
            </select>
            <select
              className={selectCls}
              value={rewardStatus}
              onChange={(event) => setRewardStatus(event.target.value as typeof rewardStatus)}
            >
              <option value="all">全部状态</option>
              <option value="unclaimed">待领取</option>
              <option value="claimed">已领取</option>
              <option value="issued">已发放</option>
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
            emptyText="暂无奖励记录"
            columns={[
              { key: 'id', title: '记录号', frozen: 'left', render: (record) => <span className="font-mono text-xs text-slate-500">RW{record.id}</span> },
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
                key: 'month',
                title: '打卡签到月份',
                render: (record) => (record.month ? <StatusBadge tone="cyan">{monthText(record.month)}</StatusBadge> : '-'),
              },
              { key: 'taskName', title: '奖励档位', render: (record) => record.taskName ?? record.source },
              { key: 'amount', title: '金额（USD）', render: (record) => <span className="font-medium text-emerald-700">${record.amount.toFixed(2)}</span> },
              {
                key: 'status',
                title: '状态',
                render: (record) => <StatusBadge tone={statusTone[record.status]}>{rewardRecordStatusText[record.status]}</StatusBadge>,
              },
              { key: 'time', title: '时间', render: (record) => record.time },
              { key: 'note', title: '备注', render: (record) => record.note || '-' },
            ]}
          />
          <p className="text-xs text-slate-500">
            口径：打卡奖励按挑战月份归档（每月一期）；「待领取」为已达标未领取，跨月未领取自动过期作废；
            补签计入累计打卡次数但本身不产生奖励，故无补签奖励记录。
          </p>
        </div>
      )}

      {section === 'analytics' && (
        <div className="space-y-4">
          {!analytics ? (
            <div className="rounded-md border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
              活动数据加载失败或暂无数据
            </div>
          ) : (
            <>
              {/* 参与规模 + 成本效率指标卡 */}
              <div className="grid gap-3 md:grid-cols-5">
                <StatCard label="累计参与用户" value={analytics.summary.total_participants.toLocaleString()} tone="blue" />
                <StatCard label="本月参与用户" value={analytics.summary.month_participants.toLocaleString()} tone="cyan" />
                <StatCard label="本月打卡人次" value={analytics.summary.month_checkins.toLocaleString()} tone="violet" />
                <StatCard
                  label={<>今日打卡率 <InfoTip text="今日打卡率 = 今日打卡人次 ÷ 本月参与用户数，衡量活动当日活跃黏性。打卡是每日行为，健康活动该值应长期保持在较高水平；明显下滑说明用户打卡习惯中断，可结合推送提醒与补签机制召回。" /></>}
                  value={analytics.summary.today_rate === null ? '—' : `${analytics.summary.today_rate}%`}
                  tone="green"
                />
                <StatCard
                  label={<>补签占比 <InfoTip text="补签占比 = 本月补签打卡次数 ÷ 本月全部打卡次数。补签需先完成 1 笔真实交易且每天限 1 次，占比偏高说明用户漏卡较多、但在主动挽回进度（间接拉动真实交易）；占比为 0 则可能说明补签门槛偏高或活跃用户较少。" /></>}
                  value={analytics.summary.makeup_rate === null ? '—' : `${analytics.summary.makeup_rate}%`}
                  tone="yellow"
                />
              </div>
              <div className="grid gap-3 md:grid-cols-5">
                <StatCard label="累计发放奖励" value={fmtUsd(analytics.summary.claimed_amount_total)} tone="green" />
                <StatCard label="本月已发放奖励" value={fmtUsd(analytics.summary.month_claimed_amount)} tone="cyan" />
                <StatCard label="本月达标待领取" value={fmtUsd(analytics.summary.month_pending_amount)} tone="yellow" />
                <StatCard
                  label={<>人均奖励成本 <InfoTip text="人均奖励成本 = 本月已发放奖励 ÷ 本月参与用户数，即活动为每位参与用户支付的奖励均值。结合各档位奖励与达成率评估预算：成本过高可下调奖励或提高门槛，过低说明奖励吸引力不足。" /></>}
                  value={analytics.summary.avg_reward_cost === null ? '—' : fmtUsd(analytics.summary.avg_reward_cost)}
                  tone="red"
                />
                <StatCard label="累计打卡人次" value={analytics.summary.total_checkins.toLocaleString()} tone="slate" />
              </div>
              <p className="text-xs text-slate-500">
                口径：挑战按自然月开展（当前 {monthText(analytics.month)}，本月共 {analytics.days_in_month} 天）；
                打卡次数含补签，补签需先完成 1 笔真实交易且每天限 1 次、本身无奖励；达标待领取跨月未领取自动过期作废；
                人均奖励成本 = 本月已发放奖励 ÷ 本月参与用户数。
              </p>

              {/* 档位达成与领取 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 text-sm font-semibold text-slate-800">档位达成与领取（本月）</div>
                <DataTable
                  rows={analytics.tiers}
                  rowKey={(row) => row.id}
                  columns={[
                    {
                      key: 'tier',
                      title: '奖励档位',
                      frozen: 'left',
                      render: (row) => <StatusBadge tone={row.id === 'checkin-full' ? 'violet' : 'blue'}>{row.name}</StatusBadge>,
                    },
                    { key: 'targetText', title: '达成条件', render: (row) => row.targetText },
                    { key: 'reward', title: '奖励（USD）', render: (row) => fmtUsd(row.reward) },
                    {
                      key: 'achieved',
                      title: '达成人数',
                      render: (row) => (
                        <span className="font-medium text-slate-950">
                          {row.achievedUsers}
                          <span className="ml-1 text-xs text-slate-400">{row.achievedRate === null ? '' : `(${row.achievedRate}%)`}</span>
                        </span>
                      ),
                    },
                    { key: 'claimed', title: '已领取', render: (row) => <span className="font-medium text-emerald-700">{row.claimedUsers}</span> },
                    { key: 'claimable', title: '待领取', render: (row) => <span className="text-amber-600">{row.claimable}</span> },
                    { key: 'claimedAmount', title: '已发放金额', render: (row) => fmtUsd(row.claimedAmount) },
                    { key: 'pendingAmount', title: '待发放金额', render: (row) => <span className="text-amber-600">{fmtUsd(row.pendingAmount)}</span> },
                  ]}
                />
                <div className="mt-2 text-xs text-slate-400">
                  达成率 = 达成人数 ÷ 本月参与用户数：达成率高但领取少说明用户忘记领取，可加强推送提醒；达成率过低说明档位门槛过高（可在「活动配置」调整奖励）。
                </div>
              </div>

              {/* 本月每日打卡趋势 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-2 flex items-center gap-4 text-xs text-slate-500">
                  <span className="text-sm font-semibold text-slate-800">本月每日打卡趋势</span>
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded bg-blue-300" />正常打卡（柱）</span>
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded bg-amber-500" />补签打卡（叠加）</span>
                </div>
                <CheckinDailyChart series={analytics.daily} />
                <div className="mt-1 text-xs text-slate-400">
                  柱高为当日打卡人次（正常 + 补签），琥珀色部分为补签；整体高低反映活动黏性波动，断崖式下跌通常对应推送缺位或激励不足。
                </div>
              </div>

              {/* 跨月对比 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 text-sm font-semibold text-slate-800">跨月对比（每期挑战）</div>
                <DataTable
                  rows={analytics.monthly}
                  rowKey={(row) => row.month}
                  emptyText="暂无历史月份数据"
                  columns={[
                    {
                      key: 'month',
                      title: '挑战月份',
                      frozen: 'left',
                      render: (row) => (
                        <span className="inline-flex items-center gap-2">
                          {monthText(row.month)}
                          {row.isCurrent && <StatusBadge tone="cyan">进行中</StatusBadge>}
                        </span>
                      ),
                    },
                    { key: 'participants', title: '参与用户', render: (row) => row.participants.toLocaleString() },
                    { key: 'checkins', title: '打卡人次', render: (row) => row.checkins.toLocaleString() },
                    { key: 'makeups', title: '补签次数', render: (row) => (row.makeups > 0 ? <span className="text-amber-600">{row.makeups}</span> : row.makeups) },
                    { key: 'claimedCount', title: '奖励领取笔数', render: (row) => row.claimedCount },
                    { key: 'claimedAmount', title: '发放奖励（USD）', render: (row) => <span className="font-medium text-emerald-700">{fmtUsd(row.claimedAmount)}</span> },
                  ]}
                />
                <div className="mt-2 text-xs text-slate-400">
                  参与用户 / 打卡人次逐月对比可评估活动留存黏性趋势；发放奖励为该月已领取档位奖励合计。
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {section === 'config' && campaign && (
        <div className="space-y-3">
          <CampaignToggleCard campaign={campaign} onToggle={setToggleTarget} />

          {/* 打卡档位奖励配置（活动规则可配置项） */}
          <DataTable
            rows={checkinTiers}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'name',
                title: '奖励档位',
                frozen: 'left',
                render: (tier) => <StatusBadge tone={tier.id === 'checkin-full' ? 'violet' : 'blue'}>{tier.name}</StatusBadge>,
              },
              { key: 'target', title: '达成条件', render: (tier) => tier.targetText },
              { key: 'reward', title: '奖励金额（USD）', render: (tier) => <span className="font-medium text-emerald-700">{fmtUsd(tierRewardMap[tier.id] ?? 0)}</span> },
              {
                key: 'rule',
                title: '发放规则',
                render: () => (
                  <span className="text-xs text-slate-600">累计达标即可领取（含补签次数）；奖励为 USD 赠金，需手动领取，每日结算到账</span>
                ),
              },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (tier) => (
                  <Button className="h-8 px-2 text-xs" onClick={() => { setEditTier({ id: tier.id, name: tier.name }); setRewardInput(String(tierRewardMap[tier.id] ?? 0)); setError(''); }}>
                    编辑奖励
                  </Button>
                ),
              },
            ]}
          />

          <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-500">
            <p className="font-medium text-slate-950">其他规则参数（对接后端配置项）</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>挑战周期：按自然月开展，每月自动更新新一期挑战（当前挑战月份：{monthText(CURRENT_MONTH)}）</li>
              <li>进度口径：按本月累计打卡次数统计（含补签），非连续签到，断签不影响已累计进度</li>
              <li>补签规则：仅限过去的日期，每天限补签 1 次；补签本身无奖励，仅计入累计次数</li>
              <li>过期重置：上月未完成的进度随挑战结束重置；上月已达标未领取的奖励同步过期作废</li>
              <li>奖励形式：USD 等值赠金，须用户手动领取，每日结算到账</li>
            </ul>
          </div>

          <CampaignRuntimeSection campaignKey="checkin" campaignName="本月交易打卡挑战" />
        </div>
      )}

      {toggleTarget && (
        <ConfirmDialog
          title={toggleTarget.enabled ? '停用活动' : '启用活动'}
          message={`确认${toggleTarget.enabled ? '停用' : '启用'}「${toggleCampaignName}」？停用后新用户不再可参与，已达成的权益不受影响。`}
          danger={toggleTarget.enabled}
          confirmText="确认"
          onCancel={() => setToggleTarget(null)}
          onConfirm={toggleCampaign}
        />
      )}

      {editTier && (
        <Modal
          title={`编辑档位奖励 · ${editTier.name}`}
          onClose={() => setEditTier(null)}
          widthClass="max-w-sm"
          footer={
            <>
              <Button onClick={() => setEditTier(null)}>取消</Button>
              <Button variant="primary" onClick={submitEditTier}>保存</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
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

      {participantDetail && (
        <Modal title={`签到明细 · ${participantDetail.nickname}`} onClose={() => setParticipantDetail(null)} widthClass="max-w-md">
          <div className="divide-y divide-slate-100">
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">用户</span>
              <Link to={`/users/${participantDetail.userId}`} className="font-medium text-blue-600 hover:text-blue-700">
                {participantDetail.nickname}（UID {participantDetail.userId}）
              </Link>
            </div>
            {[
              ['当前挑战月份', monthText(participantDetail.monthKey)],
              ['参与时间', participantDetail.joinedTime],
              ['本月签到次数（含补签）', `${participantDetail.monthCount} 次`],
              ['本月补签次数', `${participantDetail.makeUpCount} 次`],
              ['本月已领取奖励', participantDetail.monthClaimedReward > 0 ? fmtUsd(participantDetail.monthClaimedReward) : '-'],
              ['本月待领取奖励', participantDetail.monthPendingReward > 0 ? `${fmtUsd(participantDetail.monthPendingReward)}（跨月未领取将过期作废）` : '-'],
              ['累计获得奖励', fmtUsd(participantDetail.totalReward)],
              ['最近签到打卡时间', participantDetail.lastCheckin],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-500">{label}</span>
                <span className="font-medium text-slate-950">{value}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            挑战按自然月重置；奖励按累计打卡次数（含补签）达标后手动领取，补签本身无奖励。
          </p>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
