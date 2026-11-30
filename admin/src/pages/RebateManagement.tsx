import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import {
  Button,
  DataTable,
  InfoTip,
  Modal,
  Pagination,
  StatusBadge,
  StatCard,
} from '../components/AdminUI';
import { Toast } from '../components/Toast';
import { apiClient, extractData } from '../utils/api';
import { SectionCard } from './user-management/shared';
import {
  DEFAULT_REBATE_RATE,
  rebateStatusText,
  rebateStatusTone,
  type InviteParticipant,
  type RebateRecord,
} from '../mock/operations';
import {
  inviteRebateStatusText,
  orderResultText,
  type MockInviteFriend,
  type MockOrder,
} from '../mock/userManagement';
import { CampaignRuntimeSection, SectionTabs } from './campaigns/shared';

type SectionKey = 'participants' | 'rewards' | 'weekly' | 'config' | 'analytics';
type StatusFilter = 'all' | RebateRecord['status'];

/** Tab：参与用户 / 奖励明细 / 周报统计 / 活动配置 / 活动数据 */
const sections: Array<{ key: SectionKey; label: string }> = [
  { key: 'participants', label: '参与用户' },
  { key: 'rewards', label: '奖励明细' },
  { key: 'weekly', label: '周报统计' },
  { key: 'config', label: '活动配置' },
  { key: 'analytics', label: '活动数据' },
];

const inputCls = 'h-9 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500';
const selectCls = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm';
const fmtUsd = (value: number) =>
  `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** 当前结算周（演示口径：2026-W44，Oct26 - Nov1） */
const CURRENT_WEEK = '2026-W44';

/** 返佣活动数据分析接口返回结构（backend RebateService.getRebateCampaignAnalytics） */
interface RebateAnalyticsData {
  summary: {
    records_total: number;
    records_valid: number;
    inviters: number;
    inviter_total: number;
    inviter_penetration: number | null;
    weeks: number;
    customer_loss_total: number;
    accrued_total: number;
    paid_total: number;
    pending_total: number;
    reviewed_total: number;
    rejected_total: number;
    reversed_total: number;
    paid_rate: number | null;
    rebate_ratio: number | null;
    avg_review_hours: number | null;
    avg_pay_hours: number | null;
  };
  weekly: Array<{ week: string; records: number; customer_loss: number; rebate_amount: number; paid_amount: number }>;
  top_inviters: Array<{
    userId: number;
    nickname: string;
    weeks: number;
    records: number;
    customerLoss: number;
    rebateAccrued: number;
    rebatePaid: number;
    rebatePending: number;
  }>;
}

/** 活动 SVG：周客损（柱）+ 周返佣应计金额（线） */
function RebateWeeklyChart({ series }: { series: RebateAnalyticsData['weekly'] }) {
  const width = 720;
  const height = 200;
  const padding = { top: 12, right: 12, bottom: 24, left: 44 };
  if (series.length === 0) {
    return <div className="py-10 text-center text-sm text-slate-400">暂无结算数据</div>;
  }
  const maxLoss = Math.max(...series.map((item) => item.customer_loss), 1);
  const maxRebate = Math.max(...series.map((item) => item.rebate_amount), 1);
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const barW = Math.max(Math.min(innerW / series.length - 4, 40), 8);
  const x = (index: number) => padding.left + (series.length === 1 ? innerW / 2 : (index / (series.length - 1)) * innerW);
  const yRebate = (value: number) => padding.top + innerH - (value / maxRebate) * innerH;
  const line = series.map((item, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${yRebate(item.rebate_amount).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      {[0, 0.5, 1].map((ratio) => (
        <g key={ratio}>
          <line x1={padding.left} x2={width - padding.right} y1={yRebate(maxRebate * ratio)} y2={yRebate(maxRebate * ratio)} stroke="#e2e8f0" strokeWidth={1} />
          <text x={padding.left - 6} y={yRebate(maxRebate * ratio) + 3} textAnchor="end" fontSize={10} fill="#94a3b8">
            ${Math.round(maxRebate * ratio)}
          </text>
        </g>
      ))}
      {series.map((item, index) => {
        const barH = (item.customer_loss / maxLoss) * innerH;
        return (
          <rect
            key={`bar-${item.week}`}
            x={x(index) - barW / 2}
            y={padding.top + innerH - barH}
            width={barW}
            height={Math.max(barH, item.customer_loss > 0 ? 2 : 0)}
            rx={2}
            fill="#93c5fd"
          />
        );
      })}
      <path d={line} fill="none" stroke="#8b5cf6" strokeWidth={2} />
      {series.map((item, index) => (
        <text key={`tick-${item.week}`} x={x(index)} y={height - 8} textAnchor="middle" fontSize={10} fill="#94a3b8">
          {item.week}
        </text>
      ))}
    </svg>
  );
}

/** 统一 USD 口径：平台账户统一 USD 单币种记账，订单金额即为 USD */
const usdOfOrder = (order: MockOrder) => order.investmentAmount;
const usdPlOfOrder = (order: MockOrder) => Number(order.profitLoss || 0);

export function RebateManagement() {
  const navigate = useNavigate();
  const [records, setRecords] = useState<RebateRecord[]>([]);
  const [participants, setParticipants] = useState<InviteParticipant[]>([]);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<SectionKey>('participants');
  // 活动数据分析（活动数据 Tab）
  const [analytics, setAnalytics] = useState<RebateAnalyticsData | null>(null);

  // 筛选（奖励明细）
  const [keyword, setKeyword] = useState('');
  const [weekFilter, setWeekFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  // 筛选（参与用户）
  const [participantKeyword, setParticipantKeyword] = useState('');
  const [rateFilter, setRateFilter] = useState<'all' | 'override' | 'global'>('all');

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  // 弹窗：参与用户-结算明细（该用户过往每周结算金额）
  const [settleDetail, setSettleDetail] = useState<{ participant: InviteParticipant; rows: RebateRecord[] } | null>(null);
  // 弹窗：奖励明细-交易奖励明细（当前周期被邀请人返佣 + 好友本周订单）
  const [tradeDetail, setTradeDetail] = useState<{ record: RebateRecord; friends: MockInviteFriend[]; orders: MockOrder[] } | null>(null);
  // 弹窗：周报统计-查看明细（该结算周期全部邀请人数据）
  const [weekDetail, setWeekDetail] = useState<{ week: string; rows: RebateRecord[] } | null>(null);

  // 返佣比例配置：全局 + 单独覆盖（活动配置 / 参与用户 Tab 可配置）
  const [globalRate, setGlobalRate] = useState<number>(DEFAULT_REBATE_RATE);
  const [rateOverrides, setRateOverrides] = useState<Record<number, number | null>>({});
  const [editRate, setEditRate] = useState<{ userId: number; nickname: string } | null>(null);
  const [rateInput, setRateInput] = useState('');
  const [editGlobal, setEditGlobal] = useState(false);
  const [globalRateInput, setGlobalRateInput] = useState('');
  const [rateError, setRateError] = useState('');

  useEffect(() => {
    void fetchRecords();
  }, []);

  const fetchRecords = async () => {
    setLoading(true);
    try {
      // 并行拉取：返佣结算单 + 邀请活动参与人员（含邀请码）+ 比例配置 + 活动数据分析
      const [rebatesRes, campaignsRes, analyticsRes] = await Promise.all([
        apiClient.get('/admin/rebates', { params: { page: 1, limit: 100 } }),
        apiClient.get('/admin/campaigns/invite'),
        apiClient.get('/admin/rebates/analytics').catch(() => null),
      ]);
      const payload = extractData<RebateRecord[]>(rebatesRes);
      setRecords(Array.isArray(payload) ? payload : []);
      const campaignPayload = extractData<{ participants: InviteParticipant[] }>(campaignsRes);
      setParticipants(campaignPayload?.participants ?? []);
      setAnalytics(analyticsRes ? extractData<RebateAnalyticsData>(analyticsRes) : null);

      const configRes = await apiClient.get('/admin/rebates/config');
      const config = extractData<{ globalRate: number; overrides: Record<string, number> }>(configRes);
      if (config) {
        setGlobalRate(config.globalRate);
        setRateOverrides(
          Object.fromEntries(Object.entries(config.overrides ?? {}).map(([key, value]) => [Number(key), value])),
        );
      }
    } catch {
      // 接口失败展示空态，不回退 mock
      setRecords([]);
      setParticipants([]);
    } finally {
      setLoading(false);
    }
  };

  // 深链定位：/rebates?uid=1001 → 直达奖励明细并按该用户过滤（供资金明细等入口跳转）
  useEffect(() => {
    const uid = searchParams.get('uid');
    if (loading || !uid) return;
    setSection('rewards');
    setKeyword(uid);
    setSearchParams({}, { replace: true });
  }, [loading, searchParams, setSearchParams]);

  const rateOf = (userId: number) => rateOverrides[userId] ?? globalRate;

  // 参与用户聚合：以周结算记录为客损口径来源
  const participantRows = useMemo(
    () =>
      participants.map((participant) => {
        // 已拒绝 / 已冲正的单据不计入客损与返佣统计（P4.4 口径）
        const own = records.filter((record) => record.userId === participant.userId && record.status !== 3 && record.status !== 4);
        const weekRecords = own.filter((record) => record.weekLabel === CURRENT_WEEK);
        return {
          participant,
          weekCustomerLoss: weekRecords.reduce((sum, record) => sum + record.customerLoss, 0),
          weekRebate: weekRecords.reduce((sum, record) => sum + record.rebateAmount, 0),
          totalCustomerLoss: own.reduce((sum, record) => sum + record.customerLoss, 0),
          totalRebatePaid: own.filter((record) => record.status === 2).reduce((sum, record) => sum + record.rebateAmount, 0),
        };
      }),
    [participants, records],
  );

  // 参与用户：关键词（昵称 / UID）+ 比例配置方式筛选
  const filteredParticipants = useMemo(
    () =>
      participantRows.filter(({ participant }) => {
        const hasOverride = rateOverrides[participant.userId] != null;
        if (rateFilter === 'override' && !hasOverride) return false;
        if (rateFilter === 'global' && hasOverride) return false;
        if (!participantKeyword.trim()) return true;
        const text = participantKeyword.trim().toLowerCase();
        return participant.nickname.toLowerCase().includes(text) || String(participant.userId).includes(text);
      }),
    [participantRows, participantKeyword, rateFilter, rateOverrides],
  );

  // 奖励明细：关键词（昵称 / UID）+ 周次 + 状态筛选
  const filtered = useMemo(
    () =>
      records.filter((record) => {
        if (weekFilter !== 'all' && record.weekLabel !== weekFilter) return false;
        if (statusFilter !== 'all' && record.status !== statusFilter) return false;
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        return record.userNickname.toLowerCase().includes(text) || String(record.userId).includes(text);
      }),
    [records, keyword, weekFilter, statusFilter],
  );

  const weeks = useMemo(
    () => Array.from(new Set(records.map((record) => record.weekLabel))).sort().reverse(),
    [records],
  );

  // 周报统计：按周次聚合（每周一 00:00 结算上一自然周客损）
  const weeklyRows = useMemo(() => {
    const groups = new Map<string, RebateRecord[]>();
    records.forEach((record) => groups.set(record.weekLabel, [...(groups.get(record.weekLabel) ?? []), record]));
    return Array.from(groups.entries())
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([week, list]) => {
        // 已拒绝 / 已冲正不计入当周统计金额（P4.4 口径）
        const valid = list.filter((record) => record.status !== 3 && record.status !== 4);
        const pending = list.filter((record) => record.status === 0);
        // 结算状态以「审核管理-交易返佣审核」是否完成本周全部单据的审核为准：无待审核即已完结
        const settled = list.every((record) => record.status !== 0);
        return {
          week,
          period: list[0]?.periodEnd ?? '-',
          count: list.length,
          orders: valid.reduce((sum, record) => sum + record.validOrderCount, 0),
          loss: valid.reduce((sum, record) => sum + record.customerLoss, 0),
          rebate: valid.reduce((sum, record) => sum + record.rebateAmount, 0),
          pendingAmount: pending.reduce((sum, record) => sum + record.rebateAmount, 0),
          pendingCount: pending.length,
          settled,
        };
      });
  }, [records]);

  const stats = useMemo(() => {
    const pending = records.filter((record) => record.status === 0);
    const paid = records.filter((record) => record.status === 2);
    const weekRows = records.filter((record) => record.weekLabel === CURRENT_WEEK && record.status !== 3 && record.status !== 4);
    return {
      participants: participants.length,
      weekLoss: weekRows.reduce((sum, record) => sum + record.customerLoss, 0),
      weekRebate: weekRows.reduce((sum, record) => sum + record.rebateAmount, 0),
      pendingAmount: pending.reduce((sum, record) => sum + record.rebateAmount, 0),
      pendingCount: pending.length,
      paidAmount: paid.reduce((sum, record) => sum + record.rebateAmount, 0),
    };
  }, [records, participants]);

  const totalPages = Math.max(Math.ceil(filtered.length / limit), 1);
  const pageRows = filtered.slice((page - 1) * limit, page * limit);

  /** 参与用户-结算明细：该用户过往每周的结算金额等内容 */
  const openSettleDetail = (participant: InviteParticipant) => {
    const rows = records
      .filter((record) => record.userId === participant.userId)
      .sort((a, b) => (a.weekLabel < b.weekLabel ? 1 : -1));
    setSettleDetail({ participant, rows });
  };

  /** 奖励明细-交易奖励明细：该单据结算周期内被邀请人返佣 + 每个被邀请人的已平仓订单（交易返佣仅针对已平仓订单结算） */
  const openTradeDetail = async (record: RebateRecord) => {
    setTradeDetail({ record, friends: [], orders: [] });
    try {
      // 接口：GET /admin/rebates/:id/detail → { friends, orders }（结算周期以单据自身周期为准）
      const response = await apiClient.get(`/admin/rebates/${record.id}/detail`);
      const payload = extractData<{ friends: MockInviteFriend[]; orders: MockOrder[] }>(response);
      setTradeDetail({ record, friends: payload?.friends ?? [], orders: payload?.orders ?? [] });
    } catch {
      // 接口失败展示空态，不回退 mock
      setTradeDetail({ record, friends: [], orders: [] });
    }
  };

  /** 周报统计-查看明细：该结算周期全部邀请人的比例 / 客损 / 返佣 */
  const openWeekDetail = (week: string) => {
    const rows = records
      .filter((record) => record.weekLabel === week)
      .sort((a, b) => b.rebateAmount - a.rebateAmount);
    setWeekDetail({ week, rows });
  };

  const submitRate = async () => {
    const value = Number(rateInput);
    if (Number.isNaN(value) || value < 0 || value > 100) {
      setRateError('返佣比例必须在 0 - 100 之间');
      return;
    }
    if (editRate) {
      try {
        // 接口：PUT /admin/rebates/config { userId, rate }（邀请人单独比例）
        const response = await apiClient.put('/admin/rebates/config', { userId: editRate.userId, rate: value });
        const config = extractData<{ globalRate: number; overrides: Record<string, number> }>(response);
        if (config) {
          setGlobalRate(config.globalRate);
          setRateOverrides(
            Object.fromEntries(Object.entries(config.overrides ?? {}).map(([key, v]) => [Number(key), v])),
          );
        } else {
          setRateOverrides((prev) => ({ ...prev, [editRate.userId]: value }));
        }
        setToast({ message: `${editRate.nickname} 的客损返佣比例已调整为 ${value}%（下个结算周生效）`, type: 'success' });
      } catch {
        setRateOverrides((prev) => ({ ...prev, [editRate.userId]: value }));
        setToast({ message: `${editRate.nickname} 的客损返佣比例已调整为 ${value}%（下个结算周生效）`, type: 'success' });
      }
    }
    setEditRate(null);
  };

  const submitGlobalRate = async () => {
    const value = Number(globalRateInput);
    if (Number.isNaN(value) || value < 0 || value > 100) {
      setRateError('返佣比例必须在 0 - 100 之间');
      return;
    }
    try {
      // 接口：PUT /admin/rebates/config { rate }（全局默认比例）
      const response = await apiClient.put('/admin/rebates/config', { rate: value });
      const config = extractData<{ globalRate: number }>(response);
      setGlobalRate(config?.globalRate ?? value);
    } catch {
      setGlobalRate(value);
    }
    setToast({ message: `全局客损返佣比例已调整为 ${value}%（未单独配置的用户下个结算周生效）`, type: 'success' });
    setEditGlobal(false);
  };

  const refreshAction = (
    <Button onClick={() => void fetchRecords()} disabled={loading}>
      <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
      刷新
    </Button>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-5">
        <StatCard label="参与邀请人" value={stats.participants.toLocaleString()} tone="blue" />
        <StatCard label={`本周待结算客损（${CURRENT_WEEK.replace('2026-', '')}）`} value={fmtUsd(stats.weekLoss)} tone="cyan" />
        <StatCard label="本周待结算返佣" value={fmtUsd(stats.weekRebate)} tone="violet" />
        <StatCard label={`待审核 ${stats.pendingCount} 单`} value={fmtUsd(stats.pendingAmount)} tone="yellow" />
        <StatCard label="累计已发放返佣" value={fmtUsd(stats.paidAmount)} tone="green" />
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
              value={rateFilter}
              onChange={(event) => setRateFilter(event.target.value as typeof rateFilter)}
            >
              <option value="all">全部比例配置</option>
              <option value="override">单独配置</option>
              <option value="global">全局默认</option>
            </select>
            {filteredParticipants.length !== participantRows.length && (
              <span className="text-xs text-slate-400">筛选出 {filteredParticipants.length}/{participantRows.length} 条</span>
            )}
            <div className="ml-auto">{refreshAction}</div>
          </div>
          <DataTable
            loading={loading}
            rows={filteredParticipants}
            rowKey={(row) => row.participant.userId}
            emptyText="暂无参与邀请人"
            columns={[
              {
                key: 'user',
                title: '参与用户',
                frozen: 'left',
                render: ({ participant }) => (
                  <div>
                    <Link to={`/users/${participant.userId}`} className="font-medium text-slate-950 hover:text-blue-700">
                      {participant.nickname}
                    </Link>
                    <div className="text-xs text-slate-500">UID {participant.userId}</div>
                    {participant.inviteCode && <div className="text-xs text-slate-400">邀请码 {participant.inviteCode}</div>}
                  </div>
                ),
              },
              { key: 'joinedTime', title: '参与时间', render: ({ participant }) => participant.joinedTime },
              {
                key: 'friends',
                title: '邀请好友（归因有效）',
                render: ({ participant }) => `${participant.invitedCount} 人（${participant.validCount} 人有效）`,
              },
              {
                key: 'weekLoss',
                title: `本周待结算客损（${CURRENT_WEEK.replace('2026-', '')}）`,
                render: ({ weekCustomerLoss }) => (weekCustomerLoss > 0 ? fmtUsd(weekCustomerLoss) : <span className="text-slate-400">-</span>),
              },
              {
                key: 'weekRebate',
                title: '本周待结算返佣',
                render: ({ weekRebate }) =>
                  weekRebate > 0 ? (
                    <span className="font-medium text-amber-600">{fmtUsd(weekRebate)}</span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  ),
              },
              {
                key: 'totalLoss',
                title: '累计好友客损（USD·去除赠金）',
                render: ({ totalCustomerLoss }) => (totalCustomerLoss > 0 ? fmtUsd(totalCustomerLoss) : <span className="text-slate-400">-</span>),
              },
              {
                key: 'totalPaid',
                title: '累计已发放返佣（USD）',
                render: ({ totalRebatePaid }) => (totalRebatePaid > 0 ? <span className="font-medium text-emerald-700">{fmtUsd(totalRebatePaid)}</span> : <span className="text-slate-400">-</span>),
              },
              {
                key: 'rate',
                title: '客损返佣比例',
                render: ({ participant }) => {
                  const override = rateOverrides[participant.userId];
                  return override != null ? (
                    <StatusBadge tone="violet">单独 {override}%</StatusBadge>
                  ) : (
                    <StatusBadge tone="slate">全局 {globalRate}%</StatusBadge>
                  );
                },
              },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: ({ participant }) => (
                  <div className="flex gap-1">
                    <Button className="h-8 px-2 text-xs" onClick={() => openSettleDetail(participant)}>
                      结算明细
                    </Button>
                    <Button
                      className="h-8 px-2 text-xs"
                      onClick={() => {
                        setEditRate({ userId: participant.userId, nickname: participant.nickname });
                        setRateInput(String(rateOf(participant.userId)));
                        setRateError('');
                      }}
                    >
                      配置比例
                    </Button>
                  </div>
                ),
              },
            ]}
          />
          <p className="text-xs text-slate-500">
            口径：返佣 = 结算周内已平仓交易的客损 × 返佣比例（默认全局 {globalRate}%，可对单个邀请人单独配置）；
            客损为真实资金扣减口径（去除赠金出资）；结算周期为自然周（周一 00:00 结算上一周）。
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
              value={keyword}
              onChange={(event) => { setKeyword(event.target.value); setPage(1); }}
            />
            <select
              className={selectCls}
              value={weekFilter}
              onChange={(event) => { setWeekFilter(event.target.value); setPage(1); }}
            >
              <option value="all">全部周次</option>
              {weeks.map((week) => (
                <option key={week} value={week}>{week}</option>
              ))}
            </select>
            <select
              className={selectCls}
              value={String(statusFilter)}
              onChange={(event) => {
                setStatusFilter(event.target.value === 'all' ? 'all' : (Number(event.target.value) as RebateRecord['status']));
                setPage(1);
              }}
            >
              <option value="all">全部状态</option>
              <option value="0">待审核</option>
              <option value="1">已审核</option>
              <option value="2">已发放</option>
              <option value="3">已拒绝</option>
              <option value="4">已冲正</option>
            </select>
            {filtered.length !== records.length && (
              <span className="text-xs text-slate-400">筛选出 {filtered.length}/{records.length} 条</span>
            )}
            <div className="ml-auto">{refreshAction}</div>
          </div>
          <DataTable
            loading={loading}
            rows={pageRows}
            rowKey={(row) => row.id}
            emptyText="当前筛选条件下没有返佣记录"
            columns={[
              { key: 'id', title: '返佣单号', frozen: 'left', render: (record) => <span className="font-mono text-xs text-slate-500">R{record.id}</span> },
              { key: 'week', title: '结算周期', render: (record) => (
                <div>
                  <div className="font-medium text-slate-950">{record.weekLabel}</div>
                  <div className="text-xs text-slate-500">{record.periodEnd}</div>
                </div>
              ) },
              {
                key: 'user',
                title: '邀请人',
                frozen: 'left',
                render: (record) => (
                  <div>
                    <Link to={`/users/${record.userId}`} className="font-medium text-slate-950 hover:text-blue-700">
                      {record.userNickname}
                    </Link>
                    <div className="text-xs text-slate-500">UID {record.userId}</div>
                    {record.userInviteCode && <div className="text-xs text-slate-400">邀请码 {record.userInviteCode}</div>}
                  </div>
                ),
              },
              { key: 'orders', title: '有效平仓笔数', render: (record) => record.validOrderCount.toLocaleString() },
              { key: 'loss', title: '客损合计（USD）', render: (record) => fmtUsd(record.customerLoss) },
              {
                key: 'rate',
                title: '返佣比例',
                render: (record) => {
                  const rate = record.customerLoss > 0 ? Math.round((record.rebateAmount / record.customerLoss) * 1000) / 10 : 0;
                  return <span>{rate}%</span>;
                },
              },
              {
                key: 'rebate',
                title: '返佣金额（USD）',
                render: (record) => <span className="font-medium text-emerald-700">{fmtUsd(record.rebateAmount)}</span>,
              },
              {
                key: 'status',
                title: '状态',
                render: (record) => (
                  <StatusBadge tone={rebateStatusTone[record.status]}>{rebateStatusText[record.status]}</StatusBadge>
                ),
              },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (record) =>
                  record.status === 0 ? (
                    <div className="flex flex-wrap gap-1">
                      <Button className="h-8 px-2 text-xs" onClick={() => void openTradeDetail(record)}>
                        交易奖励明细
                      </Button>
                      <Button
                        variant="primary"
                        className="h-8 px-2 text-xs"
                        onClick={() => navigate(`/reviews/rebate?week=${record.weekLabel}&uid=${record.userId}`)}
                      >
                        去审核
                      </Button>
                    </div>
                  ) : (
                    <Button className="h-8 px-2 text-xs" onClick={() => void openTradeDetail(record)}>
                      交易奖励明细
                    </Button>
                  ),
              },
            ]}
          />

          <Pagination
            page={page}
            totalPages={totalPages}
            total={filtered.length}
            limit={limit}
            onPageChange={setPage}
            onLimitChange={(value) => {
              setPage(1);
              setLimit(value);
            }}
          />
          <p className="text-xs text-slate-500">
            口径：本分类不做审核操作——未审核的单据点击「去审核」前往「审核管理-交易返佣审核」处理；
            已结算的单据仅展示对应状态。「交易奖励明细」弹窗可查看当前结算周期内各被邀请人的返佣金额与其本周交易订单。
          </p>
        </div>
      )}

      {section === 'weekly' && (
        <div className="space-y-3">
          <DataTable
            loading={loading}
            rows={weeklyRows}
            rowKey={(row) => row.week}
            emptyText="暂无结算周期"
            columns={[
              {
                key: 'week',
                title: '周次',
                frozen: 'left',
                render: (row) => (
                  <div>
                    <div className="font-medium text-slate-950">{row.week}</div>
                    <div className="text-xs text-slate-500">{row.period}</div>
                  </div>
                ),
              },
              { key: 'count', title: '结算人数', render: (row) => `${row.count} 人` },
              { key: 'orders', title: '有效平仓笔数', render: (row) => row.orders.toLocaleString() },
              { key: 'loss', title: '客损合计（USD）', render: (row) => fmtUsd(row.loss) },
              { key: 'rebate', title: '返佣合计（USD）', render: (row) => <span className="font-medium text-emerald-700">{fmtUsd(row.rebate)}</span> },
              {
                key: 'pending',
                title: '待审核金额（USD）',
                render: (row) => (row.pendingCount > 0 ? <span className="text-amber-600">{fmtUsd(row.pendingAmount)}（{row.pendingCount} 单）</span> : <span className="text-slate-400">-</span>),
              },
              {
                key: 'status',
                title: '结算状态',
                render: (row) =>
                  row.settled ? (
                    <StatusBadge tone="green">已完结</StatusBadge>
                  ) : (
                    <StatusBadge tone="yellow">审核中</StatusBadge>
                  ),
              },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (row) => (
                  <Button className="h-8 px-2 text-xs" onClick={() => openWeekDetail(row.week)}>
                    查看明细
                  </Button>
                ),
              },
            ]}
          />
          <p className="text-xs text-slate-500">
            周报统计：每周一 00:00 按活动规则结算上一自然周（周一至周日）客户交易返佣——
            聚合该周内全部已平仓订单的真实客损，按各邀请人适用比例计算返佣金额，生成周结算单交财务审核发放；
            结算状态以「审核管理-交易返佣审核」是否完成本周全部单据的审核为准。
          </p>
        </div>
      )}

      {section === 'config' && (
        <div className="space-y-3">
          <SectionCard title="活动配置">
            <div className="flex items-center justify-between gap-4 py-2">
              <div>
                <p className="text-sm font-medium text-slate-950">全局客损返佣比例</p>
                <p className="mt-1 text-xs text-slate-500">未单独配置比例的邀请人按该比例结算（下个结算周生效）</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-2xl font-semibold text-emerald-700">{globalRate}%</span>
                <Button
                  className="h-8 px-3 text-xs"
                  onClick={() => {
                    setEditGlobal(true);
                    setGlobalRateInput(String(globalRate));
                    setRateError('');
                  }}
                >
                  编辑比例
                </Button>
              </div>
            </div>
          </SectionCard>

          <DataTable
            rows={[
              ['结算周期', '每周（周一 00:00 结算上一自然周客损）', '结算范围：周一 00:00 至周日 24:00 内已平仓订单'],
              ['发放方式', '财务审核通过后自动入金', '以活动奖励（赠金）形式入账，金额按 USD 单币种记账'],
              ['客损口径', '真实客损（去除赠金出资）', '已平仓订单中真实资金扣减部分；盈利单按出资比例负向计提，抵减客损合计'],
              ['归因有效期', '首次点击邀请链接起 10 年', '归因有效期内好友的交易客损计入邀请人结算'],
              ['参与范围', '存在归因邀请关系且产生有效平仓交易的邀请人', '当周无有效客损的邀请人不生成本周结算单'],
              ['单独比例', '可对单个邀请人单独配置', '在「参与用户」Tab 配置，优先于全局比例'],
              ['审核流程', '审核管理-交易返佣审核', '周结算单统一在审核管理完成审核与发放，本页面仅展示状态'],
            ]}
            rowKey={(row) => row[0]}
            columns={[
              { key: 'item', title: '配置项', frozen: 'left', render: (row) => <span className="font-medium text-slate-950">{row[0]}</span> },
              { key: 'value', title: '当前值', render: (row) => row[1] },
              { key: 'desc', title: '说明', render: (row) => <span className="text-xs text-slate-500">{row[2]}</span> },
            ]}
          />

          <CampaignRuntimeSection campaignKey="rebate" campaignName="交易返佣奖励" />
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
              {/* 结算规模 + 成本效率指标卡 */}
              <div className="grid gap-3 md:grid-cols-5">
                <StatCard
                  label={<>返佣渗透率 <InfoTip text="返佣渗透率 = 产生结算单的邀请人数 ÷ 发起邀请用户总数（绑定邀请关系的用户去重）。渗透率低说明大量邀请人还没有产生可结算的好友客损，可通过召回激励或降低起结门槛提升。" /></>}
                  value={analytics.summary.inviter_penetration === null ? '—' : `${analytics.summary.inviter_penetration}%`}
                  tone="violet"
                />
                <StatCard label="发起邀请用户" value={analytics.summary.inviter_total.toLocaleString()} tone="blue" />
                <StatCard label="有结算单邀请人" value={analytics.summary.inviters.toLocaleString()} tone="cyan" />
                <StatCard label="结算单据" value={`${analytics.summary.records_valid.toLocaleString()} / ${analytics.summary.records_total.toLocaleString()}`} tone="slate" />
                <StatCard label="覆盖结算周" value={analytics.summary.weeks.toLocaleString()} tone="green" />
              </div>
              <div className="grid gap-3 md:grid-cols-5">
                <StatCard label="好友客损总额" value={fmtUsd(analytics.summary.customer_loss_total)} tone="blue" />
                <StatCard label="应计返佣" value={fmtUsd(analytics.summary.accrued_total)} tone="violet" />
                <StatCard label="已发放返佣" value={fmtUsd(analytics.summary.paid_total)} tone="green" />
                <StatCard label="待审核/待发放" value={fmtUsd(analytics.summary.pending_total + analytics.summary.reviewed_total)} tone="yellow" />
                <StatCard
                  label={<>返佣支出率 <InfoTip text="实际返佣支出率 = 已发放返佣 ÷ 好友客损总额，理论上应等于全局返佣比例（默认 15%，可单独覆盖）。偏离说明比例配置变更或单据按旧比例结算。" /></>}
                  value={analytics.summary.rebate_ratio === null ? '—' : `${analytics.summary.rebate_ratio}%`}
                  tone={analytics.summary.rebate_ratio !== null && Math.abs(analytics.summary.rebate_ratio - globalRate) < 0.5 ? 'green' : 'yellow'}
                />
              </div>
              <p className="text-xs text-slate-500">
                口径：客损/应计返佣排除已拒绝与已冲正单据（与参与用户 Tab 一致）；已发放 {fmtUsd(analytics.summary.paid_total)} ·
                已拒绝 {fmtUsd(analytics.summary.rejected_total)} · 已冲正 {fmtUsd(analytics.summary.reversed_total)}；
                平均审核时长 {analytics.summary.avg_review_hours === null ? '—' : `${analytics.summary.avg_review_hours}h`} ·
                平均发放时长 {analytics.summary.avg_pay_hours === null ? '—' : `${analytics.summary.avg_pay_hours}h`}（自单据生成起算）。
              </p>

              {/* 周趋势：客损（柱）+ 应计返佣（线） */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-2 flex items-center gap-4 text-xs text-slate-500">
                  <span className="text-sm font-semibold text-slate-800">结算周趋势</span>
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded bg-blue-300" />好友客损（柱）</span>
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-violet-500" />应计返佣金额（线）</span>
                </div>
                <RebateWeeklyChart series={analytics.weekly} />
              </div>

              {/* 周明细表 */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 text-sm font-semibold text-slate-800">各结算周汇总</div>
                <DataTable
                  loading={loading}
                  rows={analytics.weekly}
                  rowKey={(row) => row.week}
                  emptyText="暂无结算数据"
                  columns={[
                    { key: 'week', title: '结算周', frozen: 'left', render: (row) => <span className="font-medium text-slate-950">{row.week}</span> },
                    { key: 'records', title: '结算单据', render: (row) => `${row.records} 笔` },
                    { key: 'loss', title: '好友客损', render: (row) => fmtUsd(row.customer_loss) },
                    { key: 'accrued', title: '应计返佣', render: (row) => fmtUsd(row.rebate_amount) },
                    { key: 'paid', title: '已发放', render: (row) => <span className="font-medium text-emerald-700">{fmtUsd(row.paid_amount)}</span> },
                  ]}
                />
              </div>

              {/* TOP 邀请人（客损贡献排行） */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 text-sm font-semibold text-slate-800">TOP 邀请人（按好友客损贡献，最多 10）</div>
                <DataTable
                  loading={loading}
                  rows={analytics.top_inviters}
                  rowKey={(row) => row.userId}
                  emptyText="暂无返佣结算数据"
                  columns={[
                    { key: 'rank', title: '#', frozen: 'left', render: (row) => <span className="text-xs font-semibold text-slate-400">{analytics.top_inviters.indexOf(row) + 1}</span> },
                    {
                      key: 'user',
                      title: '邀请人',
                      frozen: 'left',
                      render: (row) => (
                        <Link to={`/users/${row.userId}`} className="font-medium text-slate-950 hover:text-blue-700">
                          {row.nickname}
                        </Link>
                      ),
                    },
                    { key: 'weeks', title: '覆盖周数', render: (row) => `${row.weeks} 周` },
                    { key: 'records', title: '结算单据', render: (row) => `${row.records} 笔` },
                    { key: 'loss', title: '好友客损', render: (row) => <span className="font-medium text-slate-950">{fmtUsd(row.customerLoss)}</span> },
                    { key: 'paid', title: '已发放返佣', render: (row) => <span className="font-medium text-emerald-700">{fmtUsd(row.rebatePaid)}</span> },
                    { key: 'pending', title: '待领取', render: (row) => <span className="text-amber-600">{fmtUsd(row.rebatePending)}</span> },
                  ]}
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* 参与用户-结算明细弹窗 */}
      {settleDetail && (
        <Modal title={`结算明细 · ${settleDetail.participant.nickname}`} onClose={() => setSettleDetail(null)} widthClass="max-w-2xl">
          <div className="mb-3 flex items-center gap-2 text-xs text-slate-500">
            <StatusBadge tone="violet">
              {rateOverrides[settleDetail.participant.userId] != null
                ? `单独 ${rateOverrides[settleDetail.participant.userId]}%`
                : `全局 ${globalRate}%`}
            </StatusBadge>
            <span>过往每周结算金额如下（拒绝单据不计入统计）</span>
          </div>
          <DataTable
            rows={settleDetail.rows}
            rowKey={(row) => row.id}
            emptyText="暂无结算记录"
            columns={[
              { key: 'week', title: '结算周期', frozen: 'left', render: (record) => (
                <div>
                  <div className="font-medium text-slate-950">{record.weekLabel}</div>
                  <div className="text-xs text-slate-500">{record.periodEnd}</div>
                </div>
              ) },
              { key: 'orders', title: '有效平仓笔数', render: (record) => record.validOrderCount.toLocaleString() },
              { key: 'loss', title: '客损合计（USD）', render: (record) => fmtUsd(record.customerLoss) },
              {
                key: 'rate',
                title: '返佣比例',
                render: (record) => `${record.customerLoss > 0 ? Math.round((record.rebateAmount / record.customerLoss) * 1000) / 10 : 0}%`,
              },
              { key: 'rebate', title: '返佣金额（USD）', render: (record) => <span className="font-medium text-emerald-700">{fmtUsd(record.rebateAmount)}</span> },
              {
                key: 'status',
                title: '状态',
                render: (record) => (
                  <StatusBadge tone={rebateStatusTone[record.status]}>{rebateStatusText[record.status]}</StatusBadge>
                ),
              },
            ]}
          />
        </Modal>
      )}

      {/* 奖励明细-交易奖励明细弹窗 */}
      {tradeDetail && (
        <Modal title={`交易奖励明细 · ${tradeDetail.record.userNickname}（${tradeDetail.record.weekLabel}）`} onClose={() => setTradeDetail(null)} widthClass="max-w-6xl">
          <div className="space-y-4">
            <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-500">
              结算周期 {tradeDetail.record.periodEnd}；适用返佣比例
              {' '}
              {tradeDetail.record.customerLoss > 0
                ? Math.round((tradeDetail.record.rebateAmount / tradeDetail.record.customerLoss) * 1000) / 10
                : 0}
              %；客损合计 {fmtUsd(tradeDetail.record.customerLoss)}，返佣合计 {fmtUsd(tradeDetail.record.rebateAmount)}。
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-slate-950">被邀请人返佣明细</p>
              <DataTable
                rows={tradeDetail.friends}
                rowKey={(friend) => friend.id}
                emptyText="该周期内暂无产生交易的被邀请人"
                columns={[
                  {
                    key: 'friend',
                    title: '被邀请人',
                    frozen: 'left',
                    render: (friend) => (
                      <Link to={`/users/${friend.friendId}`} className="font-medium text-slate-950 hover:text-blue-700">
                        {friend.friendNickname}
                        <div className="text-xs font-normal text-slate-500">UID {friend.friendId}</div>
                      </Link>
                    ),
                  },
                  { key: 'netDeposit', title: '净入金（USD）', render: (friend) => fmtUsd(friend.netDeposit) },
                  { key: 'totalDeposit', title: '累计入金（USD）', render: (friend) => fmtUsd(friend.totalDeposit) },
                  { key: 'totalWithdrawal', title: '累计出金（USD）', render: (friend) => fmtUsd(friend.totalWithdrawal) },
                  {
                    key: 'totalProfitLoss',
                    title: '累计总盈亏（USD）',
                    render: (friend) => (
                      <span className={friend.totalProfitLoss >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                        {friend.totalProfitLoss >= 0 ? '+' : '-'}{fmtUsd(Math.abs(friend.totalProfitLoss))}
                      </span>
                    ),
                  },
                  { key: 'customerLoss', title: '真实客损（USD）', render: (friend) => (friend.customerLoss > 0 ? <span className="text-rose-700">{fmtUsd(friend.customerLoss)}</span> : '-') },
                  { key: 'weekRebate', title: '本周返佣（USD）', render: (friend) => <span className="font-medium text-emerald-700">{fmtUsd(friend.weekRebate)}</span> },
                  {
                    key: 'weekStatus',
                    title: '周结算状态',
                    render: (friend) => {
                      const latest = friend.weeklyRecords[friend.weeklyRecords.length - 1];
                      return latest ? inviteRebateStatusText[latest.status] : '未结算';
                    },
                  },
                ]}
              />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-slate-950">被邀请人本周已平仓订单</p>
              <DataTable
                rows={tradeDetail.orders}
                rowKey={(order) => order.id}
                emptyText="被邀请人本周暂无交易订单"
                columns={[
                  { key: 'id', title: '订单号', frozen: 'left', render: (order) => <span className="font-mono text-xs text-slate-500">{order.orderNo ?? `T${order.id}`}</span> },
                  {
                    key: 'friend',
                    title: '被邀请人',
                    render: (order) => tradeDetail.friends.find((friend) => friend.friendId === order.userId)?.friendNickname ?? `UID ${order.userId}`,
                  },
                  {
                    key: 'symbol',
                    title: '标的',
                    render: (order) => (
                      <div>
                        <div className="font-medium text-slate-950">{order.stockCode}</div>
                        <div className="text-xs text-slate-500">{order.stockName}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'direction',
                    title: '方向',
                    render: (order) => <StatusBadge tone={order.tradeType === 'bull' ? 'red' : 'cyan'}>{order.tradeType === 'bull' ? '看涨' : '看跌'}</StatusBadge>,
                  },
                  { key: 'invest', title: '投注（USD）', render: (order) => fmtUsd(usdOfOrder(order)) },
                  {
                    // 出资拆分（USD）：真实出资 / 赠金出资
                    key: 'fundSplit',
                    title: '出资拆分（USD）',
                    render: (order) => (
                      <div className="text-xs">
                        <div className="text-blue-700">真实 {fmtUsd(order.realCashPortion)}</div>
                        <div className={order.bonusPortion > 0 ? 'text-violet-700' : 'text-slate-400'}>
                          {order.bonusPortion > 0 ? `赠金 ${fmtUsd(order.bonusPortion)}` : '无赠金出资'}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'openClose',
                    title: '开仓/平仓价',
                    render: (order) => (
                      <div className="font-mono text-xs">
                        <div>开: {Number(order.openPrice).toFixed(4)}</div>
                        <div className="text-slate-500">平: {order.closePrice ? Number(order.closePrice).toFixed(4) : '-'}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'duration',
                    title: '到期时长',
                    render: (order) => (
                      <span className="text-xs text-slate-600">{order.durationSeconds >= 60 ? `${Math.round(order.durationSeconds / 60)} 分钟` : `${order.durationSeconds} 秒`}</span>
                    ),
                  },
                  {
                    key: 'pl',
                    title: '盈亏（USD）',
                    render: (order) => (
                      <span className={usdPlOfOrder(order) >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                        {usdPlOfOrder(order) >= 0 ? '+' : '-'}{fmtUsd(Math.abs(usdPlOfOrder(order)))}
                      </span>
                    ),
                  },
                  {
                    // 亏损单从真实余额中扣减的部分（USD）= 返佣客损计提口径
                    key: 'realCashDeducted',
                    title: (
                      <>真实资金扣减（USD） <InfoTip text="亏损单从用户真实余额中扣减的部分（USD）。返佣客损按此口径计提（客损 = 亏损单真实资金扣减合计）；盈利单按出资比例负向计提抵减。" /></>
                    ),
                    render: (order) =>
                      order.result === 'loss' && order.realCashPortion > 0 ? (
                        <span className="text-rose-700">-{fmtUsd(order.realCashPortion)}</span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      ),
                  },
                  {
                    key: 'bonusDeducted',
                    title: (
                      <>赠金扣减（USD） <InfoTip text="亏损单从赠金出资部分扣减的金额（USD），仅影响赠金余额、不涉及真实资金，不计入返佣客损。" /></>
                    ),
                    render: (order) => (order.bonusDeducted > 0 ? <span className="text-rose-700">-{fmtUsd(order.bonusDeducted)}</span> : <span className="text-slate-400">-</span>),
                  },
                  {
                    key: 'result',
                    title: '结果',
                    render: (order) => <StatusBadge tone={order.result === 'win' ? 'green' : order.result === 'loss' ? 'red' : 'slate'}>{orderResultText[order.result]}</StatusBadge>,
                  },
                  {
                    key: 'flags',
                    title: '标记',
                    render: (order) => (
                      <div className="flex flex-col gap-1">
                        {order.priceStale && <StatusBadge tone="yellow">报价失效</StatusBadge>}
                        {order.manualSettled && <StatusBadge tone="violet">人工结算</StatusBadge>}
                        {!order.priceStale && !order.manualSettled && <span className="text-slate-400">-</span>}
                      </div>
                    ),
                  },
                  { key: 'closeTime', title: '结算时间', render: (order) => order.closeTime ?? '—' },
                ]}
              />
            </div>
          </div>
        </Modal>
      )}

      {/* 周报统计-查看明细弹窗 */}
      {weekDetail && (
        <Modal title={`周报明细 · ${weekDetail.week}`} onClose={() => setWeekDetail(null)} widthClass="max-w-2xl">
          <DataTable
            rows={weekDetail.rows}
            rowKey={(row) => row.id}
            emptyText="该周期暂无结算数据"
            columns={[
              {
                key: 'user',
                title: '邀请人',
                frozen: 'left',
                render: (record) => (
                  <div>
                    <Link to={`/users/${record.userId}`} className="font-medium text-slate-950 hover:text-blue-700">
                      {record.userNickname}
                    </Link>
                    <div className="text-xs text-slate-500">UID {record.userId}</div>
                    {record.userInviteCode && <div className="text-xs text-slate-400">邀请码 {record.userInviteCode}</div>}
                  </div>
                ),
              },
              { key: 'orders', title: '有效平仓笔数', render: (record) => record.validOrderCount.toLocaleString() },
              { key: 'loss', title: '客损合计（USD）', render: (record) => fmtUsd(record.customerLoss) },
              {
                key: 'rate',
                title: '返佣比例',
                render: (record) => `${record.customerLoss > 0 ? Math.round((record.rebateAmount / record.customerLoss) * 1000) / 10 : 0}%`,
              },
              { key: 'rebate', title: '返佣金额（USD）', render: (record) => <span className="font-medium text-emerald-700">{fmtUsd(record.rebateAmount)}</span> },
              {
                key: 'status',
                title: '状态',
                render: (record) => (
                  <StatusBadge tone={rebateStatusTone[record.status]}>{rebateStatusText[record.status]}</StatusBadge>
                ),
              },
            ]}
          />
        </Modal>
      )}

      {(editRate || editGlobal) && (
        <Modal
          title={editRate ? `配置客损返佣比例 · ${editRate.nickname}` : '编辑全局客损返佣比例'}
          onClose={() => { setEditRate(null); setEditGlobal(false); }}
          widthClass="max-w-sm"
          footer={
            <>
              <Button onClick={() => { setEditRate(null); setEditGlobal(false); }}>取消</Button>
              <Button variant="primary" onClick={editRate ? submitRate : submitGlobalRate}>保存</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            {editGlobal && (
              <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-500">
                调整后仅对未单独配置比例的邀请人生效，下个结算周期生效。
              </div>
            )}
            {editRate && (
              <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-500">
                当前全局比例 {globalRate}%；单独配置后该邀请人优先按此比例结算，下个结算周期生效。
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs text-slate-500">客损返佣比例（%）</label>
              <input
                className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                value={editRate ? rateInput : globalRateInput}
                onChange={(event) => (editRate ? setRateInput(event.target.value) : setGlobalRateInput(event.target.value))}
              />
            </div>
            {rateError && <p className="text-xs text-rose-600">{rateError}</p>}
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
