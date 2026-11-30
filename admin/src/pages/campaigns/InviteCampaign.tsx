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
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import {
  type CampaignConfig,
  type CampaignRewardRecord,
  type InviteParticipant,
  type InviteRiskChain,
} from '../../mock/operations';
import { inviteLevelRewards } from '../../mock/userManagement';
import { CampaignRuntimeSection, SectionTabs } from './shared';

type SectionKey = 'participants' | 'rewards' | 'risk' | 'config' | 'analytics';

/** Tab 排序：参与用户 / 奖励明细 / 邀请风控 / 活动配置 / 活动数据 */
const sections: Array<{ key: SectionKey; label: string }> = [
  { key: 'participants', label: '参与用户' },
  { key: 'rewards', label: '奖励明细' },
  { key: 'risk', label: '邀请风控' },
  { key: 'config', label: '活动配置' },
  { key: 'analytics', label: '活动数据' },
];

const levelTone = (level: number): 'slate' | 'blue' | 'violet' | 'green' =>
  level === 3 ? 'green' : level === 2 ? 'violet' : level === 1 ? 'blue' : 'slate';

const fmtUsd = (value: number) =>
  `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const inputCls = 'h-9 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500';
const selectCls = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm';

/** 档位达成条件（与 APP 邀请活动规则一致，可配置奖励金额） */
const levelConditions: Record<number, string> = {
  1: '单笔入金 ≥ 50 USD 且有效交易 ≥ 5 笔',
  2: '单笔入金 ≥ 200 USD 且有效交易 ≥ 30 笔',
  3: '单笔入金 ≥ 500 USD 且有效交易 ≥ 100 笔',
};

/** 邀请活动数据分析接口返回结构（backend RebateService.getInviteCampaignAnalytics） */
interface InviteAnalyticsData {
  summary: {
    inviters: number;
    invited_total: number;
    k_factor: number | null;
    valid_total: number;
    valid_rate: number | null;
    claimed_amount: number;
    claimable_amount: number;
    deposit_rate: number | null;
    real_trade_rate: number | null;
    friends_deposit_total: number;
    friends_net_deposit_total: number;
    roi: number | null;
  };
  funnel: {
    invited: number;
    kyc_passed: number;
    deposited: number;
    real_traded: number;
    kyc_rate: number | null;
    deposit_rate: number | null;
    real_trade_rate: number | null;
  };
  level_stats: Array<{
    level: number;
    name: string;
    reward: number;
    achieved: number;
    achieved_rate: number | null;
    claimed: number;
    claimable: number;
    claimed_amount: number;
  }>;
  daily: Array<{ day: string; new_invited: number; claims: number; claim_amount: number }>;
  top_inviters: Array<{
    userId: number;
    nickname: string;
    inviteCode: string | null;
    invitedCount: number;
    validCount: number;
    friendsDeposit: number;
    claimedReward: number;
    claimableReward: number;
  }>;
}

/** 被邀用户转化漏斗条（CSS 条形） */
function InviteFunnelBars({ rows }: { rows: Array<{ label: string; users: number; rate: number | null }> }) {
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

/** 活动 SVG：被邀注册（柱）+ 档位奖励领取金额（线）日趋势 */
function InviteDailyChart({ series }: { series: InviteAnalyticsData['daily'] }) {
  const width = 720;
  const height = 200;
  const padding = { top: 12, right: 12, bottom: 24, left: 40 };
  if (series.length === 0) {
    return <div className="py-10 text-center text-sm text-slate-400">暂无邀请与领取数据</div>;
  }
  const maxInvited = Math.max(...series.map((item) => item.new_invited), 1);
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
        const barH = (item.new_invited / maxInvited) * innerH;
        return (
          <rect
            key={`bar-${item.day}`}
            x={x(index) - barW / 2}
            y={padding.top + innerH - barH}
            width={barW}
            height={Math.max(barH, item.new_invited > 0 ? 2 : 0)}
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

export function InviteCampaign() {
  const [campaign, setCampaign] = useState<CampaignConfig | null>(null);
  const [participants, setParticipants] = useState<InviteParticipant[]>([]);
  const [records, setRecords] = useState<CampaignRewardRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [toggleTarget, setToggleTarget] = useState<CampaignConfig | null>(null);
  const [participantDetail, setParticipantDetail] = useState<InviteParticipant | null>(null);
  const [section, setSection] = useState<SectionKey>('participants');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // 参与用户筛选
  const [participantKeyword, setParticipantKeyword] = useState('');
  const [participantLevel, setParticipantLevel] = useState<'all' | 'l1' | 'l2' | 'l3' | 'none'>('all');
  // 奖励明细筛选
  const [rewardKeyword, setRewardKeyword] = useState('');
  const [rewardLevel, setRewardLevel] = useState<'all' | 'l1' | 'l2' | 'l3'>('all');
  const [rewardStatus, setRewardStatus] = useState<'all' | CampaignRewardRecord['status']>('all');
  // 档位奖励配置（活动配置 Tab，可编辑）
  const [levelRewardMap, setLevelRewardMap] = useState<Record<number, number>>({ ...inviteLevelRewards });
  const [editLevel, setEditLevel] = useState<number | null>(null);
  const [rewardInput, setRewardInput] = useState('');
  const [error, setError] = useState('');
  // 邀请风控（可疑邀请链路）
  const [riskChains, setRiskChains] = useState<InviteRiskChain[]>([]);
  const [frozenIds, setFrozenIds] = useState<number[]>([]);
  const [riskLoading, setRiskLoading] = useState(false);
  const [freezeTarget, setFreezeTarget] = useState<{ chain: InviteRiskChain; freeze: boolean } | null>(null);
  // 活动数据分析（活动数据 Tab）
  const [analytics, setAnalytics] = useState<InviteAnalyticsData | null>(null);

  useEffect(() => {
    void fetchData();
  }, []);

  // 邀请风控 Tab 首次进入时加载
  useEffect(() => {
    if (section !== 'risk' || riskChains.length > 0) return;
    void loadRisk();
  }, [section]);

  const fetchData = async () => {
    setLoading(true);
    try {
      // 目标接口：GET /admin/campaigns/invite（campaign 配置 + participants + records + 档位奖励配置）+ /analytics（活动数据分析）
      const [response, analyticsResponse] = await Promise.all([
        apiClient.get('/admin/campaigns/invite'),
        apiClient.get('/admin/campaigns/invite/analytics').catch(() => null),
      ]);
      const payload = extractData<{
        campaign?: CampaignConfig;
        participants?: InviteParticipant[];
        records?: CampaignRewardRecord[];
        levelRewards?: Record<string, number>;
      }>(response);
      setCampaign(payload?.campaign ?? null);
      setParticipants(payload?.participants ?? []);
      setRecords(payload?.records ?? []);
      setAnalytics(analyticsResponse ? extractData<InviteAnalyticsData>(analyticsResponse) : null);
      if (payload?.levelRewards) {
        setLevelRewardMap(
          Object.fromEntries(Object.entries(payload.levelRewards).map(([key, value]) => [Number(key.replace('L', '')), Number(value)])),
        );
      }
    } catch {
      // 接口失败 → 展示空态，不回退 mock
      setCampaign(null);
      setParticipants([]);
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  const loadRisk = async () => {
    setRiskLoading(true);
    // 接口：GET /admin/campaigns/invite/risk（同IP/同设备/证件重复，基于邀请关系+登录日志+实名记录计算；
    // 无对应真实数据的维度返回空，接口失败 → 空态，不回退 mock）
    try {
      const response = await apiClient.get('/admin/campaigns/invite/risk');
      const payload = extractData<InviteRiskChain[]>(response);
      setRiskChains(Array.isArray(payload) ? payload : []);
    } catch {
      setRiskChains([]);
    }
    try {
      // 接口：GET /admin/rebates/frozen（冻结名单，邀请风控处置与「审核管理-交易返佣审核」联动拦截）
      const response = await apiClient.get('/admin/rebates/frozen');
      const payload = extractData<{ ids: number[] }>(response);
      setFrozenIds(Array.isArray(payload?.ids) ? payload.ids.map(Number) : []);
    } catch {
      setFrozenIds([]);
    }
    setRiskLoading(false);
  };

  const toggleFreeze = async () => {
    if (!freezeTarget) return;
    const { chain, freeze } = freezeTarget;
    try {
      // 接口：POST /admin/rebates/freeze { inviterId, frozen }（冻结后审核页拦截通过与发放，响应返回最新冻结名单）
      const response = await apiClient.post('/admin/rebates/freeze', { inviterId: chain.inviterId, frozen: freeze });
      const payload = extractData<{ ids: number[] }>(response);
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response, '操作失败，请重试'));
      if (Array.isArray(payload?.ids)) setFrozenIds(payload.ids.map(Number));
      setToast({
        message: freeze
          ? `邀请人 ${chain.inviterNickname} 已冻结：其名下返佣单禁止审核通过与发放`
          : `邀请人 ${chain.inviterNickname} 已解除冻结`,
        type: freeze ? 'warning' : 'success',
      });
    } catch {
      setToast({ message: '操作失败，请重试', type: 'error' });
    }
    setFreezeTarget(null);
  };

  // 好友贡献返佣已整体移至「返佣管理」模块，此处仅统计邀请奖励与参与情况
  const stats = useMemo(
    () => ({
      inviters: participants.length,
      friends: participants.reduce((sum, item) => sum + item.invitedCount, 0),
      validFriends: participants.reduce((sum, item) => sum + item.validCount, 0),
      depositFriends: participants.reduce((sum, item) => sum + item.depositFriends, 0),
      rewardTotal: records.reduce((sum, record) => sum + record.amount, 0),
      pendingTotal: participants.reduce((sum, item) => sum + item.claimableReward, 0),
    }),
    [participants, records],
  );

  const toggleCampaign = () => {
    if (!toggleTarget) return;
    // 后端无 invite 启停配置数据源（campaign_configs 仅 newbie/challenge/checkin 支持 enabled），
    // 禁止前端假装切换成功，明确告知运营
    setToast({ message: '「邀请好友奖励」暂不支持在线启停（后端无启停配置）', type: 'warning' });
    setToggleTarget(null);
  };

  // 参与用户：关键词（昵称 / UID）+ 档位筛选
  const filteredParticipants = useMemo(
    () =>
      participants.filter((item) => {
        if (participantLevel === 'none' && item.maxLevel !== 0) return false;
        if (participantLevel !== 'all' && participantLevel !== 'none' && item.maxLevel !== Number(participantLevel.slice(1))) return false;
        if (!participantKeyword.trim()) return true;
        const text = participantKeyword.trim().toLowerCase();
        return item.nickname.toLowerCase().includes(text) || String(item.userId).includes(text);
      }),
    [participants, participantKeyword, participantLevel],
  );

  // 奖励明细：关键词（邀请人 / 好友 / UID）+ 档位 + 状态筛选
  const filteredRecords = useMemo(
    () =>
      records.filter((record) => {
        if (rewardLevel !== 'all') {
          const match = /邀请档位 L(\d)/.exec(record.taskName ?? record.source);
          if (!match || Number(match[1]) !== Number(rewardLevel.slice(1))) return false;
        }
        if (rewardStatus !== 'all' && record.status !== rewardStatus) return false;
        if (!rewardKeyword.trim()) return true;
        const text = rewardKeyword.trim().toLowerCase();
        return (
          record.nickname.toLowerCase().includes(text) ||
          String(record.userId).includes(text) ||
          (record.friendNickname ?? '').toLowerCase().includes(text) ||
          String(record.friendId ?? '').includes(text)
        );
      }),
    [records, rewardKeyword, rewardLevel, rewardStatus],
  );

  const submitEditLevel = async () => {
    const value = Number(rewardInput);
    if (Number.isNaN(value) || value < 0) {
      setError('奖励金额必须 ≥ 0');
      return;
    }
    if (editLevel) {
      try {
        // 接口：PUT /admin/campaigns/invite/config { level, reward }（档位奖励金额持久化）
        const response = await apiClient.put('/admin/campaigns/invite/config', { level: editLevel, reward: value });
        const payload = extractData<Record<string, number>>(response);
        if (payload) {
          setLevelRewardMap(
            Object.fromEntries(Object.entries(payload).map(([key, v]) => [Number(key.replace('L', '')), Number(v)])),
          );
        } else {
          setLevelRewardMap((prev) => ({ ...prev, [editLevel]: value }));
        }
      } catch {
        setLevelRewardMap((prev) => ({ ...prev, [editLevel]: value }));
      }
      setToast({ message: `L${editLevel} 档位奖励已调整为 ${value} USD`, type: 'success' });
    }
    setEditLevel(null);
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
        <StatCard
          label="参与用户（全部注册）"
          value={stats.inviters.toLocaleString()}
          tone="blue"
          info="平台全部已注册用户数；每个注册用户自动生成邀请码、默认参与邀请活动，无需报名。"
        />
        <StatCard
          label="累计邀请好友"
          value={stats.friends.toLocaleString()}
          tone="cyan"
          info="全部邀请人名下通过邀请码绑定的被邀好友总数（users.inviterId 邀请关系求和），不限是否达成档位。"
        />
        <StatCard
          label="归因有效好友"
          value={stats.validFriends.toLocaleString()}
          tone="violet"
          info="注册时绑定了邀请码且归因仍在有效期（自绑定起 10 年）内的好友数；无绑定时间或超期归因不计入。"
        />
        <StatCard
          label="入金用户（邀请）"
          value={stats.depositFriends.toLocaleString()}
          tone="green"
          info="名下被邀好友中累计成功入金金额 > 0 的人数（按成功入金单聚合、折算 USD），未入金好友不计入。"
        />
        <StatCard
          label="邀请奖励已发放"
          value={`$${stats.rewardTotal.toLocaleString()}`}
          tone="slate"
          info="档位奖励记录金额合计 = 邀请人已领取（落库记录）+ 当前达成待领取（好友已达档位且未领取的动态合成），含未领取部分。"
        />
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
              value={participantLevel}
              onChange={(event) => setParticipantLevel(event.target.value as typeof participantLevel)}
            >
              <option value="all">全部档位</option>
              <option value="l3">L3</option>
              <option value="l2">L2</option>
              <option value="l1">L1</option>
              <option value="none">未达成</option>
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
            emptyText="暂无注册用户"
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
              {
                key: 'inviteCode',
                title: '邀请码',
                frozen: 'left',
                render: (item) =>
                  item.inviteCode ? (
                    <span className="font-mono text-xs font-medium text-slate-800">{item.inviteCode}</span>
                  ) : (
                    <span className="text-xs text-slate-400">-</span>
                  ),
              },
              { key: 'joinedTime', title: '注册时间', render: (item) => item.joinedTime },
              { key: 'invited', title: '邀请好友', render: (item) => <span className="font-medium text-slate-950">{item.invitedCount} 人</span> },
              { key: 'valid', title: '归因有效好友', render: (item) => `${item.validCount} 人` },
              { key: 'deposit', title: '入金用户（邀请）', render: (item) => `${item.depositFriends} 人` },
              {
                key: 'level',
                title: '最高档位',
                render: (item) => (
                  <StatusBadge tone={levelTone(item.maxLevel)}>
                    {item.maxLevel > 0 ? `L${item.maxLevel}` : '未达成'}
                  </StatusBadge>
                ),
              },
              { key: 'claimed', title: '已领取奖励（USD）', render: (item) => <span className="font-medium text-emerald-700">{fmtUsd(item.claimedReward)}</span> },
              {
                key: 'claimable',
                title: '待领取奖励（USD）',
                render: (item) =>
                  item.claimableReward > 0 ? (
                    <span className="font-medium text-amber-600">{fmtUsd(item.claimableReward)}</span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  ),
              },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (item) => (
                  <div className="flex gap-1">
                    <Button className="h-8 px-2 text-xs" onClick={() => setParticipantDetail(item)}>明细</Button>
                    <Link
                      to={`/users/${item.userId}`}
                      className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 transition hover:bg-slate-50"
                    >
                      好友列表
                    </Link>
                  </div>
                ),
              },
            ]}
          />
          <p className="text-xs text-slate-500">
            口径：好友贡献返佣属交易返佣，已在「返佣管理」模块统计；邀请奖励须邀请人手动领取（每日结算到账），
            各档领取有效期为自达成日起 1 年，超期未领自动作废。
          </p>
        </div>
      )}

      {section === 'rewards' && (
        <div className="space-y-3">
          {/* 列表顶部搜索与筛选 */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-60`}
              placeholder="搜索邀请人 / 好友 / UID"
              value={rewardKeyword}
              onChange={(event) => setRewardKeyword(event.target.value)}
            />
            <select
              className={selectCls}
              value={rewardLevel}
              onChange={(event) => setRewardLevel(event.target.value as typeof rewardLevel)}
            >
              <option value="all">全部档位</option>
              <option value="l3">L3</option>
              <option value="l2">L2</option>
              <option value="l1">L1</option>
            </select>
            <select
              className={selectCls}
              value={rewardStatus}
              onChange={(event) => setRewardStatus(event.target.value as typeof rewardStatus)}
            >
              <option value="all">全部状态</option>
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
                title: '邀请人',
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
                key: 'friend',
                title: '达成好友',
                render: (record) =>
                  record.friendId ? (
                    <Link to={`/users/${record.friendId}`} className="block hover:underline">
                      <div className="font-medium text-blue-700 hover:text-blue-800">{record.friendNickname}</div>
                      <div className="text-xs text-slate-500">UID {record.friendId}</div>
                    </Link>
                  ) : (
                    <span className="text-slate-400">-</span>
                  ),
              },
              { key: 'taskName', title: '奖励档位', render: (record) => record.taskName ?? record.source },
              { key: 'amount', title: '金额（USD）', render: (record) => <span className="font-medium text-emerald-700">${record.amount.toFixed(2)}</span> },
              {
                key: 'friendNetDeposit',
                title: '好友净入金（USD）',
                render: (record) => (record.friendNetDepositUsd != null ? fmtUsd(record.friendNetDepositUsd) : '-'),
              },
              {
                key: 'friendTotalDeposit',
                title: '好友累计入金（USD）',
                render: (record) => (record.friendTotalDepositUsd != null ? fmtUsd(record.friendTotalDepositUsd) : '-'),
              },
              {
                key: 'friendTotalWithdrawal',
                title: '好友累计出金（USD）',
                render: (record) => (record.friendTotalWithdrawalUsd != null ? fmtUsd(record.friendTotalWithdrawalUsd) : '-'),
              },
              {
                key: 'friendPl',
                title: '好友累计总盈亏（USD·含赠金出资）',
                render: (record) =>
                  record.friendTotalProfitLossUsd != null ? (
                    <span className={record.friendTotalProfitLossUsd >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                      {record.friendTotalProfitLossUsd >= 0 ? '+' : '-'}
                      {fmtUsd(Math.abs(record.friendTotalProfitLossUsd))}
                    </span>
                  ) : (
                    '-'
                  ),
              },
              {
                key: 'friendCustomerLoss',
                title: '好友真实客损（USD·去除赠金）',
                render: (record) =>
                  record.friendCustomerLossUsd != null && record.friendCustomerLossUsd > 0 ? (
                    <span className="text-rose-700">{fmtUsd(record.friendCustomerLossUsd)}</span>
                  ) : (
                    '-'
                  ),
              },
              {
                key: 'status',
                title: '状态',
                render: (record) => (
                  <StatusBadge tone={record.status === 'unclaimed' ? 'yellow' : record.status === 'claimed' ? 'green' : 'blue'}>
                    {record.status === 'unclaimed' ? '待领取' : record.status === 'claimed' ? '已领取' : '已发放'}
                  </StatusBadge>
                ),
              },
              { key: 'time', title: '时间', render: (record) => record.time },
            ]}
          />
          <p className="text-xs text-slate-500">
            口径：好友资产字段与用户详情「邀请好友-交易奖励」一致——净入金 = 累计入金 − 累计出金；累计总盈亏为订单层面口径（开仓出资含赠金）；
            真实客损仅统计亏损单中真实出资扣减部分（去除赠金）。好友交易返佣（15% 周结算）已在「返佣管理」模块统计。
          </p>
        </div>
      )}

      {section === 'risk' && (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-4">
            <StatCard label="可疑邀请链路" value={riskChains.length.toLocaleString()} tone="yellow" />
            <StatCard label="高风险链路" value={riskChains.filter((chain) => chain.riskLevel === 'high').length.toLocaleString()} tone="red" />
            <StatCard label="已冻结邀请人" value={frozenIds.length.toLocaleString()} tone="cyan" />
            <StatCard
              label="可疑被邀请人"
              value={riskChains.reduce((sum, chain) => sum + chain.suspiciousFriends, 0).toLocaleString()}
              tone="blue"
            />
          </div>

          <DataTable
            loading={riskLoading}
            rows={riskChains}
            rowKey={(chain) => chain.inviterId}
            emptyText="暂无可疑邀请链路"
            columns={[
              {
                key: 'inviter',
                title: '邀请人',
                frozen: 'left',
                render: (chain) => (
                  <div>
                    <Link className="font-medium text-slate-950 hover:text-blue-700" to={`/users/${chain.inviterId}`}>
                      {chain.inviterNickname}
                    </Link>
                    <div className="text-xs text-slate-500">UID {chain.inviterId}</div>
                  </div>
                ),
              },
              {
                key: 'suspicious',
                title: '可疑/被邀请',
                render: (chain) => (
                  <span className={chain.suspiciousFriends > 0 ? 'text-rose-700' : 'text-slate-500'}>
                    {chain.suspiciousFriends} / {chain.totalFriends}
                  </span>
                ),
              },
              {
                key: 'evidence',
                title: '关联证据',
                render: (chain) => (
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap gap-1">
                      {chain.sameDeviceCount > 0 && <StatusBadge tone="red">同设备 {chain.sameDeviceCount}</StatusBadge>}
                      {chain.sameIpCount > 0 && <StatusBadge tone="yellow">同 IP {chain.sameIpCount}</StatusBadge>}
                      {chain.duplicatedIdCount > 0 && <StatusBadge tone="violet">证件重复 {chain.duplicatedIdCount}</StatusBadge>}
                    </div>
                    <span className="text-xs text-slate-500">{chain.evidence}</span>
                  </div>
                ),
              },
              {
                key: 'riskLevel',
                title: '风险等级',
                render: (chain) => <StatusBadge tone={chain.riskLevel === 'high' ? 'red' : 'yellow'}>{chain.riskLevel === 'high' ? '高风险' : '中风险'}</StatusBadge>,
              },
              {
                key: 'status',
                title: '处置状态',
                render: (chain) =>
                  frozenIds.includes(chain.inviterId) ? (
                    <div className="space-y-1">
                      <StatusBadge tone="red">已冻结返佣</StatusBadge>
                      <div className="text-xs text-slate-500">审核页禁止通过/发放</div>
                    </div>
                  ) : (
                    <StatusBadge tone="slate">监控中</StatusBadge>
                  ),
              },
              { key: 'detectedTime', title: '发现时间', render: (chain) => <span className="font-mono text-xs text-slate-500">{chain.detectedTime}</span> },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (chain) => (
                  <Button
                    variant={frozenIds.includes(chain.inviterId) ? 'success' : 'danger'}
                    className="h-8 px-2 text-xs"
                    onClick={() => setFreezeTarget({ chain, freeze: !frozenIds.includes(chain.inviterId) })}
                  >
                    {frozenIds.includes(chain.inviterId) ? '解除冻结' : '冻结返佣'}
                  </Button>
                ),
              },
            ]}
          />
          <p className="text-xs text-slate-500">
            风控口径：沿用平台 KYC 实名去重 + 设备指纹 + IP 关联图谱识别自邀/关联账号（证件号重复、同设备、同 IP 段）。
            冻结为运营人工处置：冻结期间「审核管理-交易返佣审核」中该邀请人的单据禁止审核通过与确认发放；解冻后恢复审核。
          </p>
        </div>
      )}

      {section === 'config' && campaign && (
        <div className="space-y-3">
          {/* 档位奖励配置（活动规则可配置项） */}
          <DataTable
            rows={[1, 2, 3]}
            rowKey={(row) => row}
            columns={[
              {
                key: 'level',
                title: '档位',
                frozen: 'left',
                render: (level) => <StatusBadge tone={levelTone(level)}>L{level}</StatusBadge>,
              },
              { key: 'condition', title: '达成条件', render: (level) => levelConditions[level] },
              { key: 'reward', title: '奖励金额（USD）', render: (level) => <span className="font-medium text-emerald-700">${(levelRewardMap[level] ?? 0).toFixed(2)}</span> },
              {
                key: 'rule',
                title: '发放规则',
                render: (level) => (
                  <span className="text-xs text-slate-600">
                    {level === 3 ? '直接达成 L3 一生只领取最高档，不逐档补发' : '从 L1 逐步升级达成可叠加拿取；更高档达成后未领取的低档奖励作废'}
                  </span>
                ),
              },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (level) => (
                  <Button className="h-8 px-2 text-xs" onClick={() => { setEditLevel(level); setRewardInput(String(levelRewardMap[level] ?? 0)); setError(''); }}>
                    编辑奖励
                  </Button>
                ),
              },
            ]}
          />

          <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-500">
            <p className="font-medium text-slate-950">其他规则参数（对接后端配置项）</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>好友归因有效期：首次点击邀请链接起 10 年内注册归因有效</li>
              <li>奖励领取有效期：自达成日起 1 年（非自然年），超期未领自动作废</li>
              <li>发放方式：不自动发放，须邀请人手动领取，每日结算到账</li>
              <li>奖励形式：USD 现金直发真实账户余额（可交易、可提现），不入赠金台账；新手启航/打卡/交易进阶挑战等活动奖励仍为待解锁赠金</li>
              <li>有效交易口径：计入平局、赠金出资、混合出资；单笔入金仅可满足一个新手门槛，累计入金可满足多个</li>
              <li>好友交易返佣比例（15%）与结算周期属「返佣管理」模块配置，此处不重复维护</li>
            </ul>
          </div>

          {/* 活动配置（名称/规则/停用启用）并入生命周期卡展示 */}
          <CampaignRuntimeSection
            campaignKey="invite"
            campaignName="邀请好友奖励"
            campaign={campaign}
            onToggle={() => setToggleTarget(campaign)}
          />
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
              {/* 裂变规模 + 成本效率指标卡 */}
              <div className="grid gap-3 md:grid-cols-5">
                <StatCard label="发起邀请用户" value={analytics.summary.inviters.toLocaleString()} tone="blue" />
                <StatCard label="被邀注册好友" value={analytics.summary.invited_total.toLocaleString()} tone="cyan" />
                <StatCard
                  label={<>K 因子 <InfoTip text="K 因子（K-factor）= 被邀注册好友数 ÷ 发起邀请用户数，即平均每位邀请人带来的新注册用户数。K 因子是衡量活动自增长裂变能力的核心指标：K ≥ 1 表示每个参与者平均能再带来 1 个以上新用户、活动可自传播滚雪球；K < 1 表示裂变衰减，需加大邀请激励或扩大分享触达。" /></>}
                  value={analytics.summary.k_factor === null ? '—' : `${analytics.summary.k_factor}`}
                  tone="violet"
                />
                <StatCard label="归因有效好友" value={analytics.summary.valid_total.toLocaleString()} tone="green" />
                <StatCard label="有效邀请率" value={analytics.summary.valid_rate === null ? '—' : `${analytics.summary.valid_rate}%`} tone="slate" />
              </div>
              <div className="grid gap-3 md:grid-cols-5">
                <StatCard label="奖励已发放" value={fmtUsd(analytics.summary.claimed_amount)} tone="green" />
                <StatCard label="达成待领取" value={fmtUsd(analytics.summary.claimable_amount)} tone="yellow" />
                <StatCard label="被邀好友净入金" value={fmtUsd(analytics.summary.friends_net_deposit_total)} tone="blue" />
                <StatCard label="被邀好友入金率" value={analytics.summary.deposit_rate === null ? '—' : `${analytics.summary.deposit_rate}%`} tone="slate" />
                <StatCard label="活动 ROI" value={analytics.summary.roi === null ? '—' : `${analytics.summary.roi}x`} tone={analytics.summary.roi !== null && analytics.summary.roi >= 1 ? 'green' : 'red'} />
              </div>
              <p className="text-xs text-slate-500">
                口径：发起邀请用户 = 有被邀关系的邀请人去重；K 因子 = 被邀注册数 / 发起邀请用户数（人均邀请数，衡量裂变能力）；
                归因有效 = 绑定邀请关系起 10 年内有效；ROI = 被邀好友净入金（真实账户累计入金 − 累计出金，换算 USD）÷ 已发放档位奖励，&gt;1 表示邀请带来的净入金超过奖励成本；
                达成待领取为动态合成（好友已达档位且邀请人未领取），超期 1 年作废。
              </p>

              {/* 被邀用户转化漏斗 + 档位统计 */}
              <div className="grid gap-4 xl:grid-cols-3">
                <div className="rounded-md border border-slate-200 bg-white p-4 xl:col-span-2">
                  <div className="mb-3 text-sm font-semibold text-slate-800">被邀用户转化漏斗（活动对 KYC/入金/交易的带动）</div>
                  <InviteFunnelBars
                    rows={[
                      { label: '被邀注册', users: analytics.funnel.invited, rate: null },
                      { label: 'KYC 通过', users: analytics.funnel.kyc_passed, rate: analytics.funnel.kyc_rate },
                      { label: '有入金行为', users: analytics.funnel.deposited, rate: analytics.funnel.deposit_rate },
                      { label: '有真实交易', users: analytics.funnel.real_traded, rate: analytics.funnel.real_trade_rate },
                    ]}
                  />
                  <div className="mt-2 text-xs text-slate-400">口径：user_lifecycle_ds 生命周期快照（首达时间制），相对上一阶段转化率</div>
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-4">
                  <div className="mb-3 text-sm font-semibold text-slate-800">档位达成与领取</div>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                        <th className="py-1.5 font-medium">档位</th>
                        <th className="py-1.5 text-right font-medium">奖励</th>
                        <th className="py-1.5 text-right font-medium">达成</th>
                        <th className="py-1.5 text-right font-medium">已领取</th>
                        <th className="py-1.5 text-right font-medium">待领取</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.level_stats.map((item) => (
                        <tr key={item.level} className="border-b border-slate-50 last:border-0">
                          <td className="py-1.5"><StatusBadge tone={levelTone(item.level)}>{item.name}</StatusBadge></td>
                          <td className="py-1.5 text-right text-slate-700">{fmtUsd(item.reward)}</td>
                          <td className="py-1.5 text-right font-medium text-slate-900">
                            {item.achieved}
                            <span className="ml-1 text-xs text-slate-400">{item.achieved_rate === null ? '' : `(${item.achieved_rate}%)`}</span>
                          </td>
                          <td className="py-1.5 text-right font-medium text-emerald-700">{item.claimed}</td>
                          <td className="py-1.5 text-right text-amber-600">{item.claimable}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="mt-2 text-xs text-slate-400">
                    达成率 = 达成好友数 / 被邀好友总数，占比过低说明档位门槛过高（可对照下方达成条件调优）
                  </div>
                </div>
              </div>

              {/* 日趋势：被邀注册 + 奖励领取金额 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-2 flex items-center gap-4 text-xs text-slate-500">
                  <span className="text-sm font-semibold text-slate-800">邀请与领取日趋势</span>
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded bg-blue-300" />被邀注册（柱）</span>
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-violet-500" />奖励领取金额（线）</span>
                </div>
                <InviteDailyChart series={analytics.daily} />
              </div>

              {/* TOP 邀请人排行 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 text-sm font-semibold text-slate-800">TOP 邀请人排行（按被邀人数，最多 10）</div>
                <DataTable
                  loading={loading}
                  rows={analytics.top_inviters}
                  rowKey={(row) => row.userId}
                  emptyText="暂无邀请数据"
                  columns={[
                    { key: 'rank', title: '#', frozen: 'left', render: (row) => <span className="text-xs font-semibold text-slate-400">{analytics.top_inviters.indexOf(row) + 1}</span> },
                    {
                      key: 'user',
                      title: '邀请人',
                      frozen: 'left',
                      render: (row) => (
                        <div>
                          <Link to={`/users/${row.userId}`} className="font-medium text-slate-950 hover:text-blue-700">{row.nickname}</Link>
                          <div className="text-xs text-slate-500">UID {row.userId}{row.inviteCode ? ` · ${row.inviteCode}` : ''}</div>
                        </div>
                      ),
                    },
                    { key: 'invited', title: '被邀好友', render: (row) => <span className="font-medium text-slate-950">{row.invitedCount} 人</span> },
                    { key: 'valid', title: '归因有效', render: (row) => `${row.validCount} 人` },
                    { key: 'deposit', title: '好友累计入金', render: (row) => fmtUsd(row.friendsDeposit) },
                    { key: 'claimed', title: '已领取奖励', render: (row) => <span className="font-medium text-emerald-700">{fmtUsd(row.claimedReward)}</span> },
                    { key: 'claimable', title: '待领取', render: (row) => <span className="text-amber-600">{fmtUsd(row.claimableReward)}</span> },
                  ]}
                />
              </div>
            </>
          )}
        </div>
      )}

      {toggleTarget && (
        <ConfirmDialog
          title={toggleTarget.enabled ? '停用活动' : '启用活动'}
          message={`确认${toggleTarget.enabled ? '停用' : '启用'}「邀请好友奖励」？停用后新用户不再可参与，已达成的权益不受影响。`}
          danger={toggleTarget.enabled}
          confirmText="确认"
          onCancel={() => setToggleTarget(null)}
          onConfirm={toggleCampaign}
        />
      )}

      {freezeTarget && (
        <ConfirmDialog
          title={freezeTarget.freeze ? '冻结返佣' : '解除冻结'}
          message={
            freezeTarget.freeze
              ? `确认冻结邀请人「${freezeTarget.chain.inviterNickname}（UID ${freezeTarget.chain.inviterId}）」的返佣发放？冻结期间审核页中其返佣单禁止审核通过与确认发放，不影响邀请奖励。`
              : `确认解除邀请人「${freezeTarget.chain.inviterNickname}（UID ${freezeTarget.chain.inviterId}）」的冻结？解冻后其返佣单恢复正常审核。`
          }
          danger={freezeTarget.freeze}
          confirmText="确认"
          onCancel={() => setFreezeTarget(null)}
          onConfirm={toggleFreeze}
        />
      )}

      {editLevel && (
        <Modal
          title={`编辑档位奖励 · L${editLevel}`}
          onClose={() => setEditLevel(null)}
          widthClass="max-w-sm"
          footer={
            <>
              <Button onClick={() => setEditLevel(null)}>取消</Button>
              <Button variant="primary" onClick={submitEditLevel}>保存</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-500">达成条件：{levelConditions[editLevel]}</div>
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
        <Modal title={`邀请参与明细 · ${participantDetail.nickname}`} onClose={() => setParticipantDetail(null)} widthClass="max-w-md">
          <div className="divide-y divide-slate-100">
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-500">用户</span>
              <Link to={`/users/${participantDetail.userId}`} className="font-medium text-blue-600 hover:text-blue-700">
                {participantDetail.nickname}（UID {participantDetail.userId}）
              </Link>
            </div>
            {[
              ['参与时间', participantDetail.joinedTime],
              ['邀请码', participantDetail.inviteCode || '-'],
              ['邀请好友数', `${participantDetail.invitedCount} 人（归因有效 ${participantDetail.validCount} 人）`],
              ['入金用户（邀请）', `${participantDetail.depositFriends} 人`],
              ['最高达成档位', participantDetail.maxLevel > 0 ? `L${participantDetail.maxLevel}（$${levelRewardMap[participantDetail.maxLevel] ?? 0}）` : '未达成'],
              ['已领取奖励', fmtUsd(participantDetail.claimedReward)],
              ['待领取奖励', participantDetail.claimableReward > 0 ? `${fmtUsd(participantDetail.claimableReward)}（领取有效期 1 年，超期作废）` : '-'],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-500">{label}</span>
                <span className="font-medium text-slate-950">{value}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            好友级明细可在用户详情「邀请好友」标签查看；好友贡献返佣已在「返佣管理」模块统计。
          </p>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
