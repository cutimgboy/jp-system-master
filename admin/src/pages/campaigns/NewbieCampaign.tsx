import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Modal,
  StatCard,
  StatusBadge,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData } from '../../utils/api';
import { Link } from 'react-router-dom';
import {
  newbieAssetStatusText,
  newbieAssetStatusTone,
  newbieCategoryText,
  newbieStatusText,
  type CampaignConfig,
  type CampaignRewardRecord,
  type NewbieParticipant,
  type NewbieTaskConfig,
} from '../../mock/operations';
import { CampaignToggleCard, CampaignRuntimeSection, RewardRecordsSection, SectionTabs } from './shared';

type SectionKey = 'participants' | 'rewards' | 'tasks' | 'analytics';

/** Tab 排序：参与用户 / 奖励明细 / 任务配置 / 活动数据 */
const sections: Array<{ key: SectionKey; label: string }> = [
  { key: 'participants', label: '参与用户' },
  { key: 'rewards', label: '奖励明细' },
  { key: 'tasks', label: '任务配置' },
  { key: 'analytics', label: '活动数据' },
];

const inputCls = 'h-9 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500';
const selectCls = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm';

/** 活动数据分析接口返回结构（backend NewbieService.getAdminAnalytics） */
interface NewbieAnalyticsData {
  summary: {
    participants: number;
    registered_total: number;
    participate_rate: number | null;
    full_attendance: number;
    avg_tasks_done: number;
    avg_tasks_reached: number;
    avg_reward_per_user: number | null;
    claimed_amount: number;
    claimable_amount: number;
    expired_amount: number;
    budget_used_rate: number | null;
    net_deposit_total: number;
    roi: number | null;
  };
  funnel: {
    participants: number;
    kyc_passed: number;
    deposited: number;
    real_traded: number;
    kyc_rate: number | null;
    deposit_rate: number | null;
    real_trade_rate: number | null;
  };
  task_stats: Array<{
    id: string;
    category: string;
    name: string;
    reward: number;
    reached: number;
    claimed: number;
    claimable: number;
    expired: number;
    reach_rate: number | null;
    claim_rate: number | null;
  }>;
  category_stats: Array<{
    category: string;
    reached: number;
    claimed: number;
    claimable: number;
    expired: number;
    claimed_amount: number;
    reach_rate: number | null;
    claim_rate: number | null;
  }>;
  daily: Array<{ day: string; new_participants: number; claims: number; claim_amount: number }>;
  country_breakdown: Array<{ country: string; participants: number }>;
}

/** 参与者转化漏斗条（CSS 条形） */
function AnalyticsFunnelBars({ rows }: { rows: Array<{ label: string; users: number; rate: number | null }> }) {
  const max = Math.max(...rows.map((row) => row.users), 1);
  return (
    <div className="space-y-2.5">
      {rows.map((row, index) => (
        <div key={row.label} className="flex items-center gap-3">
          <div className="w-28 shrink-0 text-xs text-slate-600">{row.label}</div>
          <div className="h-6 flex-1 rounded bg-slate-100">
            <div
              className="flex h-6 items-center justify-end rounded bg-blue-500 pr-2 text-[11px] font-medium text-white"
              style={{ width: `${Math.max((row.users / max) * 100, 8)}%` }}
            >
              {row.users.toLocaleString()}
            </div>
          </div>
          <div className="w-16 shrink-0 text-right text-xs text-slate-500">
            {index === 0 ? '—' : row.rate === null ? '—' : `${row.rate}%`}
          </div>
        </div>
      ))}
    </div>
  );
}

/** 活动 SVG：新参与用户（柱）+ 奖励领取金额（线）日趋势 */
function AnalyticsDailyChart({ series }: { series: NewbieAnalyticsData['daily'] }) {
  const width = 720;
  const height = 200;
  const padding = { top: 12, right: 12, bottom: 24, left: 40 };
  if (series.length === 0) {
    return <div className="py-10 text-center text-sm text-slate-400">暂无参与与领取数据</div>;
  }
  const maxUsers = Math.max(...series.map((item) => item.new_participants), 1);
  const maxAmount = Math.max(...series.map((item) => item.claim_amount), 1);
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const barW = Math.max(Math.min(innerW / series.length - 4, 28), 3);
  const x = (index: number) => padding.left + (series.length === 1 ? innerW / 2 : (index / (series.length - 1)) * innerW);
  const yAmount = (value: number) => padding.top + innerH - (value / maxAmount) * innerH;
  const line = series.map((item, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${yAmount(item.claim_amount).toFixed(1)}`).join(' ');
  const tickStep = Math.max(1, Math.ceil(series.length / 10));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      {[0, 0.5, 1].map((ratio) => (
        <g key={ratio}>
          <line x1={padding.left} x2={width - padding.right} y1={yAmount(maxAmount * ratio)} y2={yAmount(maxAmount * ratio)} stroke="#e2e8f0" strokeWidth={1} />
          <text x={padding.left - 6} y={yAmount(maxAmount * ratio) + 3} textAnchor="end" fontSize={10} fill="#94a3b8">
            ${Math.round(maxAmount * ratio)}
          </text>
        </g>
      ))}
      {series.map((item, index) => {
        const barH = (item.new_participants / maxUsers) * innerH;
        return (
          <rect
            key={`bar-${item.day}`}
            x={x(index) - barW / 2}
            y={padding.top + innerH - barH}
            width={barW}
            height={Math.max(barH, item.new_participants > 0 ? 2 : 0)}
            rx={2}
            fill="#93c5fd"
          />
        );
      })}
      <path d={line} fill="none" stroke="#8b5cf6" strokeWidth={2} />
      {series.map((item, index) =>
        index % tickStep === 0 ? (
          <text key={`tick-${item.day}`} x={x(index)} y={height - 8} textAnchor="middle" fontSize={10} fill="#94a3b8">
            {item.day.slice(5)}
          </text>
        ) : null,
      )}
    </svg>
  );
}

export function NewbieCampaign() {
  const [campaign, setCampaign] = useState<CampaignConfig | null>(null);
  const [tasks, setTasks] = useState<NewbieTaskConfig[]>([]);
  const [participants, setParticipants] = useState<NewbieParticipant[]>([]);
  const [records, setRecords] = useState<CampaignRewardRecord[]>([]);
  const [analytics, setAnalytics] = useState<NewbieAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggleTarget, setToggleTarget] = useState<CampaignConfig | null>(null);
  const [editTask, setEditTask] = useState<NewbieTaskConfig | null>(null);
  const [rewardInput, setRewardInput] = useState('');
  const [error, setError] = useState('');
  const [participantDetail, setParticipantDetail] = useState<NewbieParticipant | null>(null);
  const [section, setSection] = useState<SectionKey>('participants');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // 参与用户筛选
  const [participantKeyword, setParticipantKeyword] = useState('');
  const [participantStatus, setParticipantStatus] = useState<'all' | NewbieParticipant['status']>('all');
  const [participantAsset, setParticipantAsset] = useState<'all' | NewbieParticipant['assetStatus']>('all');
  // 奖励明细筛选
  const [rewardKeyword, setRewardKeyword] = useState('');
  const [rewardCategory, setRewardCategory] = useState<string>('all');
  const [rewardStatus, setRewardStatus] = useState<'all' | CampaignRewardRecord['status']>('all');
  // 任务配置筛选
  const [taskKeyword, setTaskKeyword] = useState('');
  const [taskCategory, setTaskCategory] = useState<string>('all');

  useEffect(() => {
    void fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      // 目标接口：GET /admin/campaigns/newbie（配置 + 参与人员 + 奖励明细）+ /analytics（活动数据分析）
      const [response, analyticsResponse] = await Promise.all([
        apiClient.get('/admin/campaigns/newbie'),
        apiClient.get('/admin/campaigns/newbie/analytics').catch(() => null),
      ]);
      const payload = extractData<{
        campaign?: CampaignConfig;
        tasks?: NewbieTaskConfig[];
        participants?: NewbieParticipant[];
        records?: CampaignRewardRecord[];
      }>(response);
      setCampaign(payload?.campaign ?? null);
      setTasks(payload?.tasks ?? []);
      setParticipants(payload?.participants ?? []);
      setRecords(payload?.records ?? []);
      setAnalytics(analyticsResponse ? extractData<NewbieAnalyticsData>(analyticsResponse) : null);
    } catch {
      // 接口失败 → 展示空态，不回退 mock
      setCampaign(null);
      setTasks([]);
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
      completed: participants.filter((item) => item.status === 'completed').length,
      rewardTotal: records.reduce((sum, record) => sum + record.amount, 0),
      // 待领取奖励：已达标未领取（30 天周期结束无宽限期，到期失效）
      pendingTotal: participants.reduce((sum, item) => sum + item.pendingReward, 0),
    }),
    [participants, records],
  );

  // 参与用户：关键词（昵称 / UID）+ 状态 + 资产状态筛选
  const filteredParticipants = useMemo(
    () =>
      participants.filter((item) => {
        if (participantStatus !== 'all' && item.status !== participantStatus) return false;
        if (participantAsset !== 'all' && item.assetStatus !== participantAsset) return false;
        if (!participantKeyword.trim()) return true;
        const text = participantKeyword.trim().toLowerCase();
        return item.nickname.toLowerCase().includes(text) || String(item.userId).includes(text);
      }),
    [participants, participantKeyword, participantStatus, participantAsset],
  );

  // 奖励明细：关键词（用户 / 任务名称）+ 任务分类 + 状态筛选
  const filteredRecords = useMemo(
    () =>
      records.filter((record) => {
        if (rewardCategory !== 'all' && (record.taskCategory ?? 'none') !== rewardCategory) return false;
        if (rewardStatus !== 'all' && record.status !== rewardStatus) return false;
        if (!rewardKeyword.trim()) return true;
        const text = rewardKeyword.trim().toLowerCase();
        return (
          record.nickname.toLowerCase().includes(text) ||
          String(record.userId).includes(text) ||
          (record.taskName ?? record.source).toLowerCase().includes(text)
        );
      }),
    [records, rewardKeyword, rewardCategory, rewardStatus],
  );

  // 任务配置：任务名称 / ID 关键词 + 分类筛选
  const filteredTasks = useMemo(
    () =>
      tasks.filter((task) => {
        if (taskCategory !== 'all' && task.category !== taskCategory) return false;
        if (!taskKeyword.trim()) return true;
        const text = taskKeyword.trim().toLowerCase();
        return task.name.toLowerCase().includes(text) || task.id.toLowerCase().includes(text);
      }),
    [tasks, taskKeyword, taskCategory],
  );

  const toggleCampaign = () => {
    if (!toggleTarget) return;
    // 接口：PUT /admin/campaigns/newbie { enabled }；失败回退本地状态变更（演示模式）
    const nextEnabled = !toggleTarget.enabled;
    void (async () => {
      try {
        await apiClient.put('/admin/campaigns/newbie', { enabled: nextEnabled });
        setToast({ message: `「新手启航计划」已${nextEnabled ? '启用' : '停用'}（已落库）`, type: 'success' });
      } catch {
        setCampaign((prev) => (prev ? { ...prev, enabled: nextEnabled } : prev));
        setToast({ message: `「新手启航计划」已${nextEnabled ? '启用' : '停用'}（本地演示）`, type: 'warning' });
      } finally {
        setToggleTarget(null);
      }
    })();
  };

  const submitEditTask = () => {
    const value = Number(rewardInput);
    if (Number.isNaN(value) || value < 0) {
      setError('奖励金额必须 ≥ 0');
      return;
    }
    if (editTask) {
      // 接口：PUT /admin/campaigns/newbie/tasks/:id { reward }；失败回退本地更新
      void (async () => {
        try {
          await apiClient.put(`/admin/campaigns/newbie/tasks/${editTask.id}`, { reward: value });
          setToast({ message: `任务「${editTask.name}」奖励已调整为 ${value} USD（已落库）`, type: 'success' });
        } catch {
          setTasks((prev) => prev.map((task) => (task.id === editTask.id ? { ...task, reward: value } : task)));
          setToast({ message: `任务「${editTask.name}」奖励已调整为 ${value} USD（本地演示）`, type: 'warning' });
        } finally {
          setEditTask(null);
        }
      })();
      return;
    }
    setEditTask(null);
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
        <StatCard label="已完成" value={stats.completed.toLocaleString()} tone="green" />
        <StatCard label="进行中" value={(stats.participants - stats.completed).toLocaleString()} tone="cyan" />
        <StatCard label="奖励已发放" value={`$${stats.rewardTotal.toLocaleString()}`} tone="violet" />
        <StatCard label="待领取奖励" value={`$${stats.pendingTotal.toLocaleString()}`} tone="yellow" />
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
              value={participantStatus}
              onChange={(event) => setParticipantStatus(event.target.value as typeof participantStatus)}
            >
              <option value="all">全部状态</option>
              <option value="ongoing">进行中</option>
              <option value="completed">已完成</option>
            </select>
            <select
              className={selectCls}
              value={participantAsset}
              onChange={(event) => setParticipantAsset(event.target.value as typeof participantAsset)}
            >
              <option value="all">全部资产状态</option>
              <option value="normal">正常</option>
              <option value="frozen">冻结</option>
              <option value="empty">无资产</option>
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
              { key: 'joinedTime', title: '参与时间', render: (item) => <span className="text-xs">{item.joinedTime}</span> },
              { key: 'expireTime', title: '活动截止', render: (item) => <span className="text-xs text-slate-600">{item.expireTime}</span> },
              {
                key: 'progress',
                title: '任务进度',
                render: (item) => <span className="font-medium text-slate-950">{item.tasksDone} / {item.tasksTotal}</span>,
              },
              { key: 'claimedReward', title: '已领奖励（USD）', render: (item) => <span className="font-medium text-emerald-700">${item.claimedReward.toFixed(2)}</span> },
              {
                key: 'pendingReward',
                title: '待领取奖励（USD）',
                render: (item) =>
                  item.pendingReward > 0 ? (
                    <span className="font-medium text-amber-600">${item.pendingReward.toFixed(2)}</span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  ),
              },
              {
                key: 'asset',
                title: '资产状态',
                render: (item) => (
                  <div className="flex flex-col gap-1">
                    <StatusBadge tone={newbieAssetStatusTone[item.assetStatus]}>{newbieAssetStatusText[item.assetStatus]}</StatusBadge>
                    <span className="text-xs text-slate-600">总资产 ${item.totalAssetsUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                ),
              },
              {
                // 净入金 = 累计入金 − 累计出金（USD）
                key: 'netDeposit',
                title: '净入金（USD）',
                render: (item) => <span className="font-medium text-slate-950">${item.netDepositUsd.toLocaleString()}</span>,
              },
              {
                // 累计客损（去除赠金，账户级勾稽）= 累计入金 − 累计出金 − 当前可取金额（USD）
                key: 'customerLoss',
                title: '累计客损（USD）',
                render: (item) => (
                  <span
                    className={
                      item.customerLossUsd > 0
                        ? 'font-medium text-rose-700'
                        : item.customerLossUsd < 0
                          ? 'font-medium text-emerald-700'
                          : 'font-medium text-slate-950'
                    }
                  >
                    ${item.customerLossUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                ),
              },
              {
                key: 'lastTradeTime',
                title: '最后交易时间',
                render: (item) => <span className="text-xs">{item.lastTradeTime ?? <span className="text-slate-400">未交易</span>}</span>,
              },
              {
                key: 'lastLoginTime',
                title: '最后登录时间',
                render: (item) => <span className="text-xs">{item.lastLoginTime}</span>,
              },
              {
                key: 'status',
                title: '状态',
                render: (item) => (
                  <StatusBadge tone={item.status === 'completed' ? 'green' : 'blue'}>{newbieStatusText[item.status]}</StatusBadge>
                ),
              },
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
            口径：30 天活动周期自注册（老用户自活动发布）起算，到期后已达标未领取的奖励随活动过期失效（无宽限期）；
            历史账号与活动前的订单 / 入金不追溯。
          </p>
        </div>
      )}

      {section === 'rewards' && (
        <div className="space-y-3">
          {/* 列表顶部搜索与筛选 */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-56`}
              placeholder="搜索用户 / 任务名称"
              value={rewardKeyword}
              onChange={(event) => setRewardKeyword(event.target.value)}
            />
            <select
              className={selectCls}
              value={rewardCategory}
              onChange={(event) => setRewardCategory(event.target.value)}
            >
              <option value="all">全部分类</option>
              {(Object.keys(newbieCategoryText) as Array<keyof typeof newbieCategoryText>).map((key) => (
                <option key={key} value={key}>{newbieCategoryText[key]}</option>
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
            </select>
            {filteredRecords.length !== records.length && (
              <span className="text-xs text-slate-400">筛选出 {filteredRecords.length}/{records.length} 条</span>
            )}
            <div className="ml-auto">{refreshAction}</div>
          </div>
          <RewardRecordsSection records={filteredRecords} actions={null} />
        </div>
      )}

      {section === 'tasks' && (
        <div className="space-y-3">
          {/* 活动配置归属「任务配置」分类下 */}
          {campaign && <CampaignToggleCard campaign={campaign} onToggle={setToggleTarget} />}

          {/* 列表顶部搜索与筛选 */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-56`}
              placeholder="搜索任务名称 / ID"
              value={taskKeyword}
              onChange={(event) => setTaskKeyword(event.target.value)}
            />
            <select
              className={selectCls}
              value={taskCategory}
              onChange={(event) => setTaskCategory(event.target.value)}
            >
              <option value="all">全部分类</option>
              {(Object.keys(newbieCategoryText) as Array<keyof typeof newbieCategoryText>).map((key) => (
                <option key={key} value={key}>{newbieCategoryText[key]}</option>
              ))}
            </select>
            {filteredTasks.length !== tasks.length && (
              <span className="text-xs text-slate-400">筛选出 {filteredTasks.length}/{tasks.length} 条</span>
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
                key: 'category',
                title: '分类',
                render: (task) => <StatusBadge tone="blue">{newbieCategoryText[task.category]}</StatusBadge>,
              },
              { key: 'name', title: '任务名称', frozen: 'left', render: (task) => task.name },
              { key: 'reward', title: '奖励（USD）', render: (task) => <span className="font-medium text-emerald-700">${task.reward.toFixed(2)}</span> },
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
            任务口径：单笔入金仅可满足一个新手门槛，累计入金可满足多个；胜率任务需凑满 20 笔（平局计入分母）；
            添加桌面以安装事件为准，分享任务以完整分享链路为准，仅点击按钮即可领取奖励；
            有效交易口径：计入平局、赠金出资、混合出资，模拟交易仅计入模拟任务。
          </p>

          <CampaignRuntimeSection campaignKey="newbie" campaignName="新手启航计划" />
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
                <StatCard label="参与用户" value={analytics.summary.participants.toLocaleString()} tone="blue" />
                <StatCard label="参与率" value={analytics.summary.participate_rate === null ? '—' : `${analytics.summary.participate_rate}%`} tone="cyan" />
                <StatCard label="全勤用户" value={analytics.summary.full_attendance.toLocaleString()} tone="green" />
                <StatCard label="人均完成任务" value={`${analytics.summary.avg_tasks_done} / 37`} tone="violet" />
                <StatCard label="人均奖励成本" value={analytics.summary.avg_reward_per_user === null ? '—' : `$${analytics.summary.avg_reward_per_user.toFixed(2)}`} tone="yellow" />
              </div>
              <div className="grid gap-3 md:grid-cols-5">
                <StatCard label="奖励已发放" value={`$${analytics.summary.claimed_amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone="green" />
                <StatCard label="待领取" value={`$${analytics.summary.claimable_amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone="yellow" />
                <StatCard label="已过期作废" value={`$${analytics.summary.expired_amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone="red" />
                <StatCard label="参与者净入金" value={`$${analytics.summary.net_deposit_total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone="blue" />
                <StatCard label="活动 ROI" value={analytics.summary.roi === null ? '—' : `${analytics.summary.roi}x`} tone={analytics.summary.roi !== null && analytics.summary.roi >= 1 ? 'green' : 'red'} />
              </div>
              <p className="text-xs text-slate-500">
                口径：参与用户 = 有任务台账记录的去重用户；参与率 = 参与用户 / 全部注册用户；全勤 = 领取满 37 个任务；
                ROI = 参与者净入金（真实账户累计入金 − 累计出金，记账币种换算 USD）÷ 已发放奖励，&gt;1 表示活动带来的净入金超过奖励成本；待领取到期未领将作废。
              </p>

              {/* 参与者转化漏斗 + 国别分布 */}
              <div className="grid gap-4 xl:grid-cols-3">
                <div className="rounded-md border border-slate-200 bg-white p-4 xl:col-span-2">
                  <div className="mb-3 text-sm font-semibold text-slate-800">参与者行为转化（活动对开户/入金/交易的带动）</div>
                  <AnalyticsFunnelBars
                    rows={[
                      { label: '参与活动', users: analytics.funnel.participants, rate: null },
                      { label: 'KYC 通过', users: analytics.funnel.kyc_passed, rate: analytics.funnel.kyc_rate },
                      { label: '有入金行为', users: analytics.funnel.deposited, rate: analytics.funnel.deposit_rate },
                      { label: '有真实交易', users: analytics.funnel.real_traded, rate: analytics.funnel.real_trade_rate },
                    ]}
                  />
                  <div className="mt-2 text-xs text-slate-400">口径：user_lifecycle_ds 生命周期快照（首达时间制），相对上一阶段转化率</div>
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-4">
                  <div className="mb-3 text-sm font-semibold text-slate-800">参与者国别分布（Top 20）</div>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                        <th className="py-1.5 font-medium">国家/地区</th>
                        <th className="py-1.5 text-right font-medium">参与人数</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.country_breakdown.map((item) => (
                        <tr key={item.country} className="border-b border-slate-50 last:border-0">
                          <td className="py-1.5 text-slate-700">{item.country}</td>
                          <td className="py-1.5 text-right font-medium text-slate-900">{item.participants.toLocaleString()}</td>
                        </tr>
                      ))}
                      {analytics.country_breakdown.length === 0 && (
                        <tr><td colSpan={2} className="py-4 text-center text-xs text-slate-400">暂无数据</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 日趋势：新参与用户 + 奖励领取金额 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-2 flex items-center gap-4 text-xs text-slate-500">
                  <span className="text-sm font-semibold text-slate-800">参与与领取日趋势</span>
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded bg-blue-300" />新参与用户（柱）</span>
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-violet-500" />奖励领取金额（线）</span>
                </div>
                <AnalyticsDailyChart series={analytics.daily} />
              </div>

              {/* 五大类任务汇总 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 text-sm font-semibold text-slate-800">五大类任务汇总</div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                      <th className="py-2 font-medium">分类</th>
                      <th className="py-2 text-right font-medium">达成人次</th>
                      <th className="py-2 text-right font-medium">达成率</th>
                      <th className="py-2 text-right font-medium">已领取</th>
                      <th className="py-2 text-right font-medium">领取率</th>
                      <th className="py-2 text-right font-medium">待领取</th>
                      <th className="py-2 text-right font-medium">已过期</th>
                      <th className="py-2 text-right font-medium">发放金额</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.category_stats.map((item) => (
                      <tr key={item.category} className="border-b border-slate-50 last:border-0">
                        <td className="py-2"><StatusBadge tone="blue">{newbieCategoryText[item.category as keyof typeof newbieCategoryText] ?? item.category}</StatusBadge></td>
                        <td className="py-2 text-right font-medium text-slate-900">{item.reached.toLocaleString()}</td>
                        <td className="py-2 text-right text-slate-600">{item.reach_rate === null ? '—' : `${item.reach_rate}%`}</td>
                        <td className="py-2 text-right font-medium text-emerald-700">{item.claimed.toLocaleString()}</td>
                        <td className={`py-2 text-right ${item.claim_rate !== null && item.claim_rate < 60 ? 'font-semibold text-red-600' : 'text-slate-600'}`}>
                          {item.claim_rate === null ? '—' : `${item.claim_rate}%`}
                        </td>
                        <td className="py-2 text-right text-amber-600">{item.claimable.toLocaleString()}</td>
                        <td className="py-2 text-right text-slate-500">{item.expired.toLocaleString()}</td>
                        <td className="py-2 text-right font-medium text-emerald-700">${item.claimed_amount.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-2 text-xs text-slate-400">领取率 = 已领取 / 达成人次，&lt;60% 标红提示「达标未领取」流失（可加强领取提醒推送）</div>
              </div>

              {/* 逐任务达成/领取分析 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 text-sm font-semibold text-slate-800">逐任务达成与领取分析（37 个任务）</div>
                <DataTable
                  loading={loading}
                  rows={analytics.task_stats}
                  rowKey={(row) => row.id}
                  emptyText="暂无任务数据"
                  columns={[
                    { key: 'id', title: '任务ID', frozen: 'left', render: (row) => <span className="font-mono text-xs text-slate-500">{row.id}</span> },
                    { key: 'category', title: '分类', render: (row) => <StatusBadge tone="blue">{newbieCategoryText[row.category as keyof typeof newbieCategoryText] ?? row.category}</StatusBadge> },
                    { key: 'name', title: '任务名称', frozen: 'left', render: (row) => row.name },
                    { key: 'reward', title: '奖励（USD）', render: (row) => <span className="font-medium text-emerald-700">${row.reward.toFixed(2)}</span> },
                    { key: 'reached', title: '达成人数', render: (row) => <span className="font-medium text-slate-900">{row.reached.toLocaleString()}</span> },
                    {
                      key: 'reach_rate',
                      title: '达成率',
                      render: (row) => (
                        <span className={row.reach_rate !== null && row.reach_rate < 10 ? 'font-semibold text-red-600' : 'text-slate-600'}>
                          {row.reach_rate === null ? '—' : `${row.reach_rate}%`}
                        </span>
                      ),
                    },
                    { key: 'claimed', title: '已领取', render: (row) => <span className="font-medium text-emerald-700">{row.claimed.toLocaleString()}</span> },
                    {
                      key: 'claim_rate',
                      title: '领取率',
                      render: (row) => (
                        <span className={row.claim_rate !== null && row.claim_rate < 60 ? 'font-semibold text-red-600' : 'text-slate-600'}>
                          {row.claim_rate === null ? '—' : `${row.claim_rate}%`}
                        </span>
                      ),
                    },
                    { key: 'claimable', title: '待领取', render: (row) => <span className="text-amber-600">{row.claimable.toLocaleString()}</span> },
                    { key: 'expired', title: '已过期', render: (row) => <span className="text-slate-500">{row.expired.toLocaleString()}</span> },
                  ]}
                />
                <div className="mt-2 text-xs text-slate-400">
                  达成率 = 达成人数 / 参与用户，&lt;10% 标红提示任务门槛过高（可下调门槛或加大奖励）；领取率 = 已领取 / 达成，&lt;60% 标红提示达标未领取流失
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {toggleTarget && (
        <ConfirmDialog
          title={toggleTarget.enabled ? '停用活动' : '启用活动'}
          message={`确认${toggleTarget.enabled ? '停用' : '启用'}「新手启航计划」？停用后新用户不再可参与，已达成的权益不受影响。`}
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
        <Modal title={`参与明细 · ${participantDetail.nickname}`} onClose={() => setParticipantDetail(null)} widthClass="max-w-md">
          <div className="divide-y divide-slate-100">
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">用户</span>
              <Link to={`/users/${participantDetail.userId}`} className="font-medium text-blue-600 hover:text-blue-700">
                {participantDetail.nickname}（UID {participantDetail.userId}）
              </Link>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">参与时间</span>
              <span className="font-medium text-slate-950">{participantDetail.joinedTime}</span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">活动截止</span>
              <span className="font-medium text-slate-950">{participantDetail.expireTime}</span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">任务进度</span>
              <span className="font-medium text-slate-950">{participantDetail.tasksDone} / {participantDetail.tasksTotal}</span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">已领奖励</span>
              <span className="font-medium text-emerald-700">${participantDetail.claimedReward.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">待领取奖励</span>
              <span className="font-medium text-amber-600">
                ${participantDetail.pendingReward.toFixed(2)}
                {participantDetail.pendingReward > 0 && <span className="ml-1 text-xs font-normal text-slate-500">（到期未领取将失效）</span>}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">资产状态</span>
              <span className="flex items-center gap-2">
                <StatusBadge tone={newbieAssetStatusTone[participantDetail.assetStatus]}>
                  {newbieAssetStatusText[participantDetail.assetStatus]}
                </StatusBadge>
                <span className="font-medium text-slate-950">
                  总资产 ${participantDetail.totalAssetsUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">净入金</span>
              <span className="font-medium text-slate-950">${participantDetail.netDepositUsd.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">最后交易时间</span>
              <span className="font-medium text-slate-950">{participantDetail.lastTradeTime ?? '未交易'}</span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">最后登录时间</span>
              <span className="font-medium text-slate-950">{participantDetail.lastLoginTime}</span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">最近活跃</span>
              <span className="font-medium text-slate-950">{participantDetail.lastActive}</span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">状态</span>
              <span className="font-medium text-slate-950">{newbieStatusText[participantDetail.status]}</span>
            </div>
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
