import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
import { REBATE_REJECT_REASONS } from '../../constants/fundsRejectReasons';
import { InfoField } from '../user-management/shared';
import {
  rebateStatusText,
  rebateStatusTone,
  reviewRebate,
  type RebateRecord,
} from '../../mock/operations';
import {
  orderResultText,
  type MockInviteFriend,
  type MockOrder,
} from '../../mock/userManagement';

type StatusFilter = 'all' | RebateRecord['status'];

const fmtUsd = (value: number) => `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * 审核管理-交易返佣审核：
 * 交易返佣每周的周结算单统一在此完成审核与发放；
 * 「活动管理-交易返佣奖励-奖励明细」的未结算单据通过「去审核」跳转至本页处理。
 */
export function RebateReview() {
  const [records, setRecords] = useState<RebateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [weekFilter, setWeekFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [detail, setDetail] = useState<RebateRecord | null>(null);
  // 明细数据：该结算周被邀请人返佣额度 + 已平仓订单（点击「明细」时计算）
  const [detailData, setDetailData] = useState<{ friends: MockInviteFriend[]; orders: MockOrder[] } | null>(null);
  const [approveTarget, setApproveTarget] = useState<RebateRecord | null>(null);
  const [paidTarget, setPaidTarget] = useState<RebateRecord | null>(null);
  const [rejectTarget, setRejectTarget] = useState<RebateRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [reverseTarget, setReverseTarget] = useState<RebateRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseError, setReverseError] = useState('');
  const [frozenIds, setFrozenIds] = useState<number[]>([]);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    void fetchRecords();
    // 风控冻结邀请人列表（邀请好友奖励-邀请风控 Tab 处置）；接口失败按空态处理，不回退 mock
    apiClient
      .get('/admin/rebates/frozen')
      .then((response) => {
        const payload = extractData<{ ids: number[] }>(response);
        if (Array.isArray(payload?.ids)) setFrozenIds(payload.ids.map(Number));
        else setFrozenIds([]);
      })
      .catch(() => setFrozenIds([]));
  }, []);

  const fetchRecords = async () => {
    setLoading(true);
    try {
      // 目标接口：GET /admin/reviews/rebates（week/status/分页）
      const response = await apiClient.get('/admin/reviews/rebates', { params: { page: 1, limit: 100 } });
      const payload = extractData<RebateRecord[]>(response);
      setRecords(Array.isArray(payload) ? payload : []);
    } catch {
      // 接口失败展示空态，不回退 mock
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  // 深链定位：/reviews/rebate?week=2026-W44&uid=1001（来自交易返佣奖励页「去审核」）
  useEffect(() => {
    const week = searchParams.get('week');
    const uid = searchParams.get('uid');
    if (loading || (!week && !uid)) return;
    if (week) setWeekFilter(week);
    if (uid) setKeyword(uid);
    setSearchParams({}, { replace: true });
  }, [loading, searchParams, setSearchParams]);

  const weeks = useMemo(
    () => Array.from(new Set(records.map((record) => record.weekLabel))).sort().reverse(),
    [records],
  );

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

  const stats = useMemo(() => {
    const pending = records.filter((record) => record.status === 0);
    const approved = records.filter((record) => record.status === 1);
    const paid = records.filter((record) => record.status === 2);
    const rejected = records.filter((record) => record.status === 3);
    const reversed = records.filter((record) => record.status === 4);
    const amount = (list: RebateRecord[]) => list.reduce((sum, record) => sum + record.rebateAmount, 0);
    return {
      pendingCount: pending.length,
      pendingAmount: amount(pending),
      approvedAmount: amount(approved),
      paidAmount: amount(paid),
      rejectedCount: rejected.length,
      reversedCount: reversed.length,
      reversedAmount: amount(reversed),
    };
  }, [records]);

  /** 该邀请人是否被风控冻结（邀请好友奖励-邀请风控 Tab 处置） */
  const isFrozen = (record: RebateRecord) => frozenIds.includes(record.userId);

  /** 审核流转（与交易返佣奖励页同口径）：approve/reject/paid/reverse，后端落库并拦截风控冻结 */
  const transition = async (record: RebateRecord, action: 'approve' | 'reject' | 'paid' | 'reverse', reason?: string) => {
    // 风控冻结拦截：冻结期间禁止通过审核与发放（拒绝与冲正不受限）
    if ((action === 'approve' || action === 'paid') && isFrozen(record)) {
      setToast({ message: `邀请人 ${record.userNickname}（UID ${record.userId}）已被风控冻结，禁止审核通过与发放；请先在「邀请好友奖励-邀请风控」解除冻结`, type: 'error' });
      return;
    }
    const successText =
      action === 'approve'
        ? `R${record.id} 已通过审核，待财务发放`
        : action === 'paid'
          ? `R${record.id} 已确认发放（活动奖励入金形式）`
          : action === 'reverse'
            ? `R${record.id} 已冲正，冲正金额不计入发放统计（已同步活动发放台账）`
            : `R${record.id} 已拒绝，金额不计入返佣统计`;
    try {
      // 接口：POST /admin/reviews/rebates/:id/approve | /reject | /paid | /reverse { reason }
      const response = await apiClient.post(`/admin/reviews/rebates/${record.id}/${action}`, { reason });
      const updated = extractData<RebateRecord>(response);
      if (updated && typeof updated.id === 'number') {
        setRecords((prev) => prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
      } else {
        void fetchRecords();
      }
      setToast({ message: successText, type: action === 'reject' || action === 'reverse' ? 'warning' : 'success' });
    } catch (error) {
      // 后端业务拦截（如风控冻结）优先展示后端信息；网络不可用时回退演示流转
      const message = error instanceof Error && error.message ? error.message : '';
      if (message && !message.includes('Network') && !message.includes('Failed to fetch')) {
        setToast({ message, type: 'error' });
        return;
      }
      const updated = reviewRebate(record.id, action, reason);
      if (updated) {
        setRecords((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setToast({ message: successText, type: action === 'reject' || action === 'reverse' ? 'warning' : 'success' });
      }
    }
  };

  const submitReverse = () => {
    if (!reverseTarget) return;
    if (!reverseReason.trim()) {
      setReverseError('冲正原因必填');
      return;
    }
    transition(reverseTarget, 'reverse', reverseReason);
    setReverseTarget(null);
  };

  const submitReject = () => {
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      setRejectError('拒绝备注必填');
      return;
    }
    transition(rejectTarget, 'reject', rejectReason);
    setRejectTarget(null);
  };

  /** 明细：该结算周内该邀请人下所有被邀请人的返佣额度 + 已平仓订单（与交易返佣奖励页同一口径） */
  const openDetail = async (record: RebateRecord) => {
    setDetail(record);
    setDetailData(null);
    try {
      // 接口：GET /admin/rebates/:id/detail → { friends, orders }
      const response = await apiClient.get(`/admin/rebates/${record.id}/detail`);
      const payload = extractData<{ friends: MockInviteFriend[]; orders: MockOrder[] }>(response);
      setDetailData({
        friends: payload?.friends ?? [],
        orders: payload?.orders ?? [],
      });
    } catch {
      // 接口失败展示空态，不回退 mock
      setDetailData({ friends: [], orders: [] });
    }
  };

  /** 被邀请人本周客损（USD）：亏损单真实资金扣减，逐单取整到分再汇总（与结算入账口径一致） */
  const friendLossOfWeek = (friendId: number, orders: MockOrder[]) => {
    const p2 = (n: number) => String(n).padStart(2, '0');
    const weekStart = detail!.periodStart.slice(0, 10);
    const end = new Date(`${weekStart}T00:00:00`);
    end.setDate(end.getDate() + 7);
    const weekEnd = `${end.getFullYear()}-${p2(end.getMonth() + 1)}-${p2(end.getDate())}`;
    return Math.round(
      orders
        .filter((order) => order.userId === friendId && order.status === 'closed' && (order.closeTime ?? '') >= weekStart && (order.closeTime ?? '') < weekEnd)
        .reduce((sum, order) => sum + (order.result === 'loss' ? Math.round(order.realCashPortion * 100) / 100 : 0), 0) * 100,
    ) / 100;
  };

  /** 导出被邀请人已平仓订单 CSV（带 BOM，Excel 直接打开）用于对账 */
  const exportOrdersCsv = () => {
    if (!detail || !detailData) return;
    const header = [
      '订单号', '被邀请人UID', '被邀请人昵称', '账户类型', '标的代码', '标的名', '方向',
      '投注金额(USD)', '真实出资(USD)', '赠金出资(USD)',
      '开仓价', '平仓价', '盈亏(USD)', '真实资金扣减(USD)', '赠金扣减(USD)',
      '结果', '结算时间', '订单备注',
    ];
    const friendName = new Map(detailData.friends.map((friend) => [friend.friendId, friend.friendNickname]));
    const rows = detailData.orders.map((order) => [
      order.id,
      order.userId,
      friendName.get(order.userId) ?? '',
      order.accountType === 'real' ? '真实' : '模拟',
      order.stockCode,
      order.stockName,
      order.tradeType === 'bull' ? '看涨' : '看跌',
      Math.round(order.investmentAmount * 100) / 100,
      order.realCashPortion,
      order.bonusPortion,
      order.openPrice,
      order.closePrice ?? '',
      Math.round(order.profitLoss * 100) / 100,
      order.result === 'loss' ? Math.round(order.realCashPortion * 100) / 100 : 0,
      order.accountType === 'real' ? order.bonusDeducted : 0,
      orderResultText[order.result],
      order.closeTime ?? '',
      order.remark ?? '',
    ]);
    const csv =
      '\uFEFF' +
      [header, ...rows]
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `返佣单R${detail.id}_${detail.weekLabel}_被邀请人已平仓订单.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setToast({ message: `R${detail.id} 订单对账文件已导出（${detailData.orders.length} 笔）`, type: 'success' });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label={`待审核 ${stats.pendingCount} 单`} value={`$${stats.pendingAmount.toLocaleString()}`} tone="yellow" />
        <StatCard label="已审核待发放" value={`$${stats.approvedAmount.toLocaleString()}`} tone="blue" />
        <StatCard label="累计已发放" value={`$${stats.paidAmount.toLocaleString()}`} tone="green" />
        <StatCard label="已拒绝单数" value={stats.rejectedCount.toLocaleString()} tone="red" />
        <StatCard label={`已冲正 ${stats.reversedCount} 单`} value={`$${stats.reversedAmount.toLocaleString()}`} tone="slate" />
      </div>

      {/* 顶部搜索与筛选 */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="h-9 w-56 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500"
          placeholder="搜索昵称 / UID"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <select
          className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
          value={weekFilter}
          onChange={(event) => setWeekFilter(event.target.value)}
        >
          <option value="all">全部周次</option>
          {weeks.map((week) => (
            <option key={week} value={week}>{week}</option>
          ))}
        </select>
        <select
          className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
          value={String(statusFilter)}
          onChange={(event) => setStatusFilter(event.target.value === 'all' ? 'all' : (Number(event.target.value) as RebateRecord['status']))}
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
        <div className="ml-auto">
          <Button onClick={() => void fetchRecords()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>
      </div>

      <DataTable
        loading={loading}
        rows={filtered}
        rowKey={(row) => row.id}
        emptyText="当前筛选条件下没有待处理的返佣结算单"
        columns={[
          { key: 'id', title: '返佣单号', frozen: 'left', render: (record) => <span className="font-mono text-xs text-slate-500">R{record.id}</span> },
          { key: 'week', title: '结算周期', frozen: 'left', render: (record) => (
            <div>
              <div className="font-medium text-slate-950">{record.weekLabel}</div>
              <div className="text-xs text-slate-500">{record.periodEnd}</div>
            </div>
          ) },
          {
            key: 'user',
            title: '邀请人',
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
          { key: 'loss', title: '客损合计（USD）', render: (record) => `$${record.customerLoss.toLocaleString()}` },
          {
            key: 'rate',
            title: '返佣比例',
            render: (record) => `${record.customerLoss > 0 ? Math.round((record.rebateAmount / record.customerLoss) * 1000) / 10 : 0}%`,
          },
          {
            key: 'rebate',
            title: '返佣金额（USD）',
            render: (record) => <span className="font-medium text-emerald-700">${record.rebateAmount.toLocaleString()}</span>,
          },
          {
            key: 'status',
            title: '状态',
            render: (record) => (
              <div className="space-y-1">
                <StatusBadge tone={rebateStatusTone[record.status]}>{rebateStatusText[record.status]}</StatusBadge>
                {isFrozen(record) && <StatusBadge tone="red">风控冻结</StatusBadge>}
              </div>
            ),
          },
          { key: 'reviewTime', title: '审核时间', render: (record) => record.reviewTime || '-' },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (record) => (
              <div className="flex flex-wrap gap-1">
                <Button className="h-8 px-2 text-xs" onClick={() => void openDetail(record)}>
                  明细
                </Button>
                {record.status === 0 && (
                  <>
                    <Button variant="success" className="h-8 px-2 text-xs" onClick={() => setApproveTarget(record)}>
                      通过审核
                    </Button>
                    <Button variant="danger" className="h-8 px-2 text-xs" onClick={() => { setRejectTarget(record); setRejectReason(''); setRejectError(''); }}>
                      拒绝
                    </Button>
                  </>
                )}
                {record.status === 1 && (
                  <Button variant="primary" className="h-8 px-2 text-xs" onClick={() => setPaidTarget(record)}>
                    确认发放
                  </Button>
                )}
                {record.status === 2 && (
                  <Button variant="danger" className="h-8 px-2 text-xs" onClick={() => { setReverseTarget(record); setReverseReason(''); setReverseError(''); }}>
                    冲正
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      <p className="text-xs text-slate-500">
        审核口径：返佣 = 结算周内已平仓交易客损 × 返佣比例（全局或单独配置）；每周一 00:00 生成本周结算单，
        审核通过后由财务确认发放（活动奖励入金形式，USD 单币种记账）；
        全部单据处理完毕后，对应周期在「交易返佣奖励-周报统计」中显示「已完结」。
      </p>

      {detail && (
        <Modal title={`返佣结算单 R${detail.id} · 明细`} onClose={() => { setDetail(null); setDetailData(null); }} widthClass="max-w-6xl">
          <div className="space-y-4">
            {/* 单据信息 */}
            <div className="grid gap-x-6 rounded-lg border border-slate-200 p-4 md:grid-cols-3">
              <InfoField label="结算周期" value={`${detail.weekLabel}（${detail.periodEnd}）`} />
              <InfoField label="邀请人" value={`${detail.userNickname}（UID ${detail.userId}）`} />
              <InfoField label="状态" value={rebateStatusText[detail.status]} />
              <InfoField label="有效平仓笔数" value={detail.validOrderCount.toLocaleString()} />
              <InfoField label="客损合计" value={fmtUsd(detail.customerLoss)} />
              <InfoField label="返佣比例" value={`${detail.customerLoss > 0 ? Math.round((detail.rebateAmount / detail.customerLoss) * 1000) / 10 : 0}%`} />
              <InfoField label="返佣金额" value={fmtUsd(detail.rebateAmount)} tone="success" />
              <InfoField label="审核/发放" value={`${detail.reviewTime || '-'} / ${detail.paidTime || '-'}`} />
              {detail.status === 3 && (
                <InfoField label="拒绝备注" value={detail.rejectReason || '-'} tone="danger" />
              )}
              {detail.status === 4 && (
                <>
                  <InfoField label="冲正时间" value={detail.reverseTime || '-'} />
                  <InfoField label="冲正原因" value={detail.reverseReason || '-'} tone="danger" />
                </>
              )}
            </div>

            {/* 被邀请人本周返佣额度 */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium text-slate-900">
                  被邀请人本周返佣额度<span className="ml-2 text-xs font-normal text-slate-400">本周 = 该单据结算周期（{detail.weekLabel}）</span>
                </p>
              </div>
              <DataTable
                loading={!detailData}
                rows={detailData?.friends ?? []}
                rowKey={(friend) => friend.friendId}
                emptyText="该邀请人名下暂无有真实交易的被邀请人"
                columns={[
                  {
                    key: 'friend',
                    title: '被邀请人',
                    frozen: 'left',
                    render: (friend) => (
                      <div>
                        <Link to={`/users/${friend.friendId}`} className="font-medium text-slate-950 hover:text-blue-700">
                          {friend.friendNickname}
                        </Link>
                        <div className="text-xs text-slate-500">UID {friend.friendId}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'orders',
                    title: '本周已平仓笔数',
                    render: (friend) => {
                      const count = detailData?.orders.filter((order) => order.userId === friend.friendId).length ?? 0;
                      return count.toLocaleString();
                    },
                  },
                  {
                    key: 'loss',
                    title: '本周客损（USD）',
                    render: (friend) => fmtUsd(friendLossOfWeek(friend.friendId, detailData?.orders ?? [])),
                  },
                  {
                    key: 'rebate',
                    title: '本周返佣额度（USD）',
                    render: (friend) => {
                      const rate = detail.customerLoss > 0 ? detail.rebateAmount / detail.customerLoss : 0;
                      const rebate = Math.round(friendLossOfWeek(friend.friendId, detailData?.orders ?? []) * rate * 100) / 100;
                      return <span className="font-medium text-emerald-700">{fmtUsd(rebate)}</span>;
                    },
                  },
                  { key: 'customerLoss', title: '累计客损（USD）', render: (friend) => fmtUsd(friend.customerLoss) },
                  { key: 'weekRebate', title: '累计周返佣（USD）', render: (friend) => fmtUsd(friend.weekRebate) },
                  { key: 'netDeposit', title: '净入金（USD）', render: (friend) => fmtUsd(friend.netDeposit) },
                ]}
              />
            </div>

            {/* 被邀请人本周已平仓订单（可导出对账） */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium text-slate-900">
                  被邀请人本周已平仓订单
                  <span className="ml-2 text-xs font-normal text-slate-400">
                    共 {detailData?.orders.length ?? 0} 笔 · 客损口径 = 亏损单真实资金扣减（去除赠金，USD 单币种记账）
                  </span>
                </p>
                <Button onClick={exportOrdersCsv} disabled={!detailData || detailData.orders.length === 0}>
                  导出订单对账
                </Button>
              </div>
              <DataTable
                loading={!detailData}
                rows={detailData?.orders ?? []}
                rowKey={(order) => order.id}
                emptyText="该结算周期内被邀请人没有已平仓订单"
                columns={[
                  { key: 'id', title: '订单号', frozen: 'left', render: (order) => <span className="font-mono text-xs text-slate-500">{order.orderNo ?? `T${order.id}`}</span> },
                  {
                    key: 'friend',
                    title: '被邀请人',
                    frozen: 'left',
                    render: (order) => (
                      <div>
                        <div className="font-medium text-slate-950">{detailData?.friends.find((friend) => friend.friendId === order.userId)?.friendNickname ?? '-'}</div>
                        <div className="text-xs text-slate-500">UID {order.userId}</div>
                      </div>
                    ),
                  },
                  { key: 'symbol', title: '标的', render: (order) => (
                    <div>
                      <div className="font-medium text-slate-950">{order.stockCode}</div>
                      <div className="text-xs text-slate-500">{order.stockName}</div>
                    </div>
                  ) },
                  {
                    key: 'direction',
                    title: '方向',
                    render: (order) => (
                      <StatusBadge tone={order.tradeType === 'bull' ? 'green' : 'red'}>
                        {order.tradeType === 'bull' ? '看涨' : '看跌'}
                      </StatusBadge>
                    ),
                  },
                  { key: 'invest', title: '投注（USD）', render: (order) => fmtUsd(Math.round(order.investmentAmount * 100) / 100) },
                  {
                    key: 'fund',
                    title: '出资拆分',
                    render: (order) => (
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge tone="blue">真实 {fmtUsd(order.realCashPortion)}</StatusBadge>
                        {order.bonusPortion > 0 && <StatusBadge tone="violet">赠金 {fmtUsd(order.bonusPortion)}</StatusBadge>}
                      </div>
                    ),
                  },
                  {
                    key: 'price',
                    title: '开/平仓价',
                    render: (order) => (
                      <span className="font-mono text-xs">
                        {order.openPrice} → {order.closePrice ?? '-'}
                      </span>
                    ),
                  },
                  {
                    key: 'pl',
                    title: '盈亏（USD）',
                    render: (order) => {
                      const value = Math.round(order.profitLoss * 100) / 100;
                      return <span className={value >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{value >= 0 ? '+' : ''}{fmtUsd(value)}</span>;
                    },
                  },
                  {
                    key: 'realLoss',
                    title: (
                      <>真实资金扣减（USD） <InfoTip text="亏损单从用户真实余额中扣减的部分（USD），逐单取整到分再汇总，与结算入账口径一致；是返佣客损的计提基础。" /></>
                    ),
                    render: (order) => {
                      const value = order.result === 'loss' ? Math.round(order.realCashPortion * 100) / 100 : 0;
                      return value > 0 ? <span className="text-rose-700">-{fmtUsd(value)}</span> : <span className="text-slate-400">—</span>;
                    },
                  },
                  {
                    key: 'bonusDeduct',
                    title: (
                      <>赠金扣减（USD） <InfoTip text="亏损单从赠金出资部分扣减的金额（USD），仅影响赠金余额、不涉及真实资金，不计入返佣客损。" /></>
                    ),
                    render: (order) => {
                      const value = order.accountType === 'real' ? order.bonusDeducted : 0;
                      return value > 0 ? <span className="text-violet-700">-{fmtUsd(value)}</span> : <span className="text-slate-400">—</span>;
                    },
                  },
                  {
                    key: 'result',
                    title: '结果',
                    render: (order) => (
                      <StatusBadge tone={order.result === 'win' ? 'green' : order.result === 'loss' ? 'red' : 'slate'}>
                        {orderResultText[order.result]}
                      </StatusBadge>
                    ),
                  },
                  { key: 'closeTime', title: '结算时间', render: (order) => <span className="font-mono text-xs text-slate-500">{order.closeTime ?? '-'}</span> },
                ]}
              />
              <p className="mt-2 text-xs text-slate-500">
                对账口径：各被邀请人「本周客损」之和 = 单据客损合计；导出的 CSV 含逐笔订单的真实/赠金出资、盈亏与真实资金扣减，可直接用 Excel 复核。
              </p>
            </div>
          </div>
        </Modal>
      )}

      {/* 通过审核：二次确认，避免误触 */}
      {approveTarget && (
        <ConfirmDialog
          title="确认通过审核"
          confirmText="确认通过"
          message={
            <div className="space-y-1 text-sm text-slate-600">
              <p>
                确认通过 <span className="font-medium text-slate-950">R{approveTarget.id}</span>（{approveTarget.userNickname}，{approveTarget.weekLabel}）的返佣审核？
              </p>
              <p className="text-xs text-slate-400">
                客损合计 {fmtUsd(approveTarget.customerLoss)} · 返佣金额 <span className="font-medium text-emerald-700">{fmtUsd(approveTarget.rebateAmount)}</span>
                {isFrozen(approveTarget) && <span className="ml-2 font-medium text-rose-600">该邀请人已被风控冻结，通过将被拦截</span>}
              </p>
              <p className="text-xs text-amber-600">通过后该单进入待发放状态，由财务确认发放，请确认明细数据已核对。</p>
            </div>
          }
          onCancel={() => setApproveTarget(null)}
          onConfirm={() => {
            transition(approveTarget, 'approve');
            setApproveTarget(null);
          }}
        />
      )}

      {/* 确认发放：二次确认，避免误触 */}
      {paidTarget && (
        <ConfirmDialog
          title="确认发放返佣"
          confirmText="确认发放"
          message={
            <div className="space-y-1 text-sm text-slate-600">
              <p>
                确认发放 <span className="font-medium text-slate-950">R{paidTarget.id}</span>（{paidTarget.userNickname}，{paidTarget.weekLabel}）的返佣
                <span className="font-medium text-emerald-700"> {fmtUsd(paidTarget.rebateAmount)}</span>？
              </p>
              <p className="text-xs text-slate-400">
                发放形式：活动奖励入金（赠金账户），金额按 USD 单币种记账。
                {isFrozen(paidTarget) && <span className="ml-2 font-medium text-rose-600">该邀请人已被风控冻结，发放将被拦截</span>}
              </p>
              <p className="text-xs text-amber-600">发放后金额计入「累计已发放」统计并同步活动发放台账，如需回收请走「冲正」流程。</p>
            </div>
          }
          onCancel={() => setPaidTarget(null)}
          onConfirm={() => {
            transition(paidTarget, 'paid');
            setPaidTarget(null);
          }}
        />
      )}

      {/* 拒绝：需填写备注原因（必填，留痕并通知用户） */}
      {rejectTarget && (
        <Modal
          title={`拒绝返佣结算单 R${rejectTarget.id}`}
          onClose={() => setRejectTarget(null)}
          widthClass="max-w-sm"
          footer={
            <>
              <Button onClick={() => setRejectTarget(null)}>取消</Button>
              <Button variant="danger" onClick={submitReject}>确认拒绝</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <p>
              将拒绝 {rejectTarget.userNickname}（{rejectTarget.weekLabel}）的返佣结算单
              <span className="font-medium text-rose-700"> {fmtUsd(rejectTarget.rebateAmount)}</span>
              ，拒绝后该周客损不参与返佣发放。
            </p>
            <div>
              <label className="mb-1 block text-xs text-slate-500">拒绝原因（必填，将按用户语言多语言展示）</label>
              <select
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value)}
              >
                <option value="">请选择拒绝原因</option>
                {REBATE_REJECT_REASONS.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
              {rejectError && <p className="mt-1 text-xs text-rose-600">{rejectError}</p>}
            </div>
          </div>
        </Modal>
      )}

      {reverseTarget && (
        <Modal
          title={`冲正返佣结算单 R${reverseTarget.id}`}
          onClose={() => setReverseTarget(null)}
          widthClass="max-w-sm"
          footer={
            <>
              <Button onClick={() => setReverseTarget(null)}>取消</Button>
              <Button variant="danger" onClick={submitReverse}>确认冲正</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <p>
              将回收 R{reverseTarget.id}（{reverseTarget.userNickname}，{reverseTarget.weekLabel}）已发放的返佣
              <span className="font-medium text-rose-700"> ${reverseTarget.rebateAmount.toLocaleString()}</span>
              ，适用于对敲/风控判定或结算差错。冲正金额不计入发放统计，并同步至「活动发放台账」。
            </p>
            <div>
              <label className="mb-1 block text-xs text-slate-500">冲正原因（必填，将通知用户并留痕）</label>
              <textarea
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                rows={3}
                value={reverseReason}
                onChange={(event) => setReverseReason(event.target.value)}
                placeholder="例如：该周返佣涉及同设备关联账号对敲交易，经风控判定回收"
              />
              {reverseError && <p className="mt-1 text-xs text-rose-600">{reverseError}</p>}
            </div>
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
