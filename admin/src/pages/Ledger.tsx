import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, DataTable, StatCard, StatusBadge } from '../components/AdminUI';
import { Toast } from '../components/Toast';
import { apiClient, extractData } from '../utils/api';
import { SectionTabs } from './campaigns/shared';
import {
  rebateStatusText,
  rebateStatusTone,
  type RebateRecord,
} from '../mock/operations';
import { mapApiOrder, type MockOrder } from '../mock/userManagement';

const fmtUsd = (value: number) => `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** 台账活动来源：四类活动奖励（后端 /admin/rewards/ledger）+ 交易返佣（/admin/rebates） */
type LedgerSource = 'newbie' | 'challenge' | 'checkin' | 'invite' | 'reward' | 'rebate';
type SectionKey = 'ledger' | 'reconcile';

const ledgerSourceText: Record<LedgerSource, string> = {
  newbie: '新手启航计划',
  challenge: '交易进阶挑战',
  checkin: '本月交易打卡挑战',
  invite: '邀请好友奖励',
  reward: '开户奖励',
  rebate: '交易返佣奖励',
};

const ledgerSourceTone: Record<LedgerSource, 'violet' | 'blue' | 'cyan' | 'green' | 'slate'> = {
  newbie: 'violet',
  challenge: 'cyan',
  checkin: 'blue',
  invite: 'green',
  reward: 'slate',
  rebate: 'green',
};

/** 凭证号前缀：NW 新手 / CH 挑战 / CK 打卡 / IN 邀请 / RW 开户奖励 / RB 返佣 */
const ledgerVoucherPrefix: Record<LedgerSource, string> = {
  newbie: 'NW',
  challenge: 'CH',
  checkin: 'CK',
  invite: 'IN',
  reward: 'RW',
  rebate: 'RB',
};

const LEDGER_SOURCES = Object.keys(ledgerSourceText) as LedgerSource[];

/** GET /admin/rewards/ledger 返回条目（统一奖励台账，后端已合并五类发放记录） */
interface ApiLedgerItem {
  id: number;
  source: string;
  userId: number;
  nickname: string;
  taskName: string | null;
  taskCategory: string | null;
  friendId: number | null;
  friendNickname: string | null;
  month: string | null;
  amount: number;
  status: 'unclaimed' | 'claimed' | 'issued';
  time: string;
  note: string | null;
}

/** Tab：发放台账（四类活动合并）/ 返佣勾稽（单据与订单对账） */
const sections: Array<{ key: SectionKey; label: string }> = [
  { key: 'ledger', label: '发放台账' },
  { key: 'reconcile', label: '返佣勾稽' },
];

const inputCls = 'h-9 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500';
const selectCls = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm';

interface LedgerEntry {
  key: string;
  source: LedgerSource;
  sourceText: string;
  voucher: string; // 来源单据号
  uid: number;
  nickname: string;
  content: string; // 奖励内容 / 结算周期
  kind: string; // 发放形式
  amountUsd: number;
  status: 'issued' | 'unclaimed' | 'rejected' | 'reversed';
  statusText: string;
  time: string;
  /** 关联资金流水口径（后端就绪后改为流水号 refId） */
  flowNote: string;
}

const ledgerStatusTone: Record<LedgerEntry['status'], 'green' | 'yellow' | 'red' | 'slate'> = {
  issued: 'green',
  unclaimed: 'yellow',
  rejected: 'red',
  reversed: 'slate',
};

/** 后端台账条目 → 统一台账行（source/taskName/凭证号前缀对不上时回退默认值） */
const toLedgerEntry = (record: ApiLedgerItem): LedgerEntry | null => {
  const source = LEDGER_SOURCES.find((item) => item === record.source);
  if (!source) return null;
  return {
    key: `${source}-${record.id}`,
    source,
    sourceText: ledgerSourceText[source],
    voucher: `${ledgerVoucherPrefix[source]}-${record.id}`,
    uid: Number(record.userId),
    nickname: record.nickname || `用户${record.userId}`,
    content: record.taskName ?? ledgerSourceText[source],
    kind: '活动奖励（USD 赠金入账）',
    amountUsd: Number(record.amount) || 0,
    status: record.status === 'unclaimed' ? 'unclaimed' : 'issued',
    statusText: record.status === 'unclaimed' ? '待领取（未入账）' : '已发放',
    time: record.time || '-',
    flowNote: '资金明细-活动奖励（bizType=activity_reward）',
  };
};

/** 返佣勾稽：按单据核对「客损 = 结算周内被邀请人已平仓亏损单真实出资合计（USD）」 */
interface ReconcileRow {
  record: RebateRecord;
  expectedLoss: number;
  diff: number;
  matched: boolean;
  orderCount: number;
}

/** 邀请人 UID → 其名下有真实交易的被邀请人 UID 集合（GET /admin/users/:id/invite-friends） */
const buildFriendIdsOf = (list: Array<{ friendId: number; hasRealTrade?: boolean }>): Set<number> =>
  new Set(list.filter((friend) => friend.hasRealTrade).map((friend) => Number(friend.friendId)));

const buildReconcileRows = (
  rebates: RebateRecord[],
  orders: MockOrder[],
  friendsByInviter: Map<number, Set<number>>,
): ReconcileRow[] =>
  rebates.map((record) => {
    const friendIds = friendsByInviter.get(record.userId) ?? new Set<number>();
    const start = record.periodStart.slice(0, 10);
    const end = new Date(`${start}T00:00:00`);
    end.setDate(end.getDate() + 7);
    const p2 = (n: number) => String(n).padStart(2, '0');
    const endText = `${end.getFullYear()}-${p2(end.getMonth() + 1)}-${p2(end.getDate())}`;
    const weekOrders = orders.filter(
      (order) => friendIds.has(order.userId) && order.status === 'closed' && (order.closeTime ?? '') >= start && (order.closeTime ?? '') < endText,
    );
    // 客损口径：亏损单的真实资金扣减（去除赠金），USD 单币种记账，取整到分再汇总（与结算入账口径一致）
    const expectedLoss =
      Math.round(
        weekOrders.reduce((sum, order) => sum + (order.result === 'loss' ? Math.round(order.realCashPortion * 100) / 100 : 0), 0) * 100,
      ) / 100;
    const diff = Math.round(Math.abs(expectedLoss - record.customerLoss) * 100) / 100;
    return { record, expectedLoss, diff, matched: diff < 0.01, orderCount: weekOrders.length };
  });

export function Ledger() {
  const [section, setSection] = useState<SectionKey>('ledger');
  const [rebates, setRebates] = useState<RebateRecord[]>([]);
  const [orders, setOrders] = useState<MockOrder[]>([]);
  /** 发放台账：统一奖励台账（新手/挑战/打卡/邀请/开户奖励） */
  const [rewardItems, setRewardItems] = useState<ApiLedgerItem[]>([]);
  /** 勾稽用邀请关系映射：邀请人 UID → 有真实交易的被邀请人 UID 集合 */
  const [friendsByInviter, setFriendsByInviter] = useState<Map<number, Set<number>>>(new Map());
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // 筛选（发放台账）
  const [keyword, setKeyword] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | LedgerSource>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | LedgerEntry['status']>('all');

  // 筛选（返佣勾稽）
  const [reconcileKeyword, setReconcileKeyword] = useState('');
  const [reconcileWeek, setReconcileWeek] = useState('all');
  const [reconcileStatus, setReconcileStatus] = useState<'all' | RebateRecord['status']>('all');
  const [reconcileResult, setReconcileResult] = useState<'all' | 'matched' | 'diff'>('all');

  useEffect(() => {
    void fetchAll();
  }, []);

  const fetchAll = async () => {
    setLoading(true);
    try {
      // 真实接口：GET /admin/rebates（返佣结算单列表）+ GET /admin/orders（订单，用于返佣勾稽）+ GET /admin/rewards/ledger（统一奖励台账）
      const [rebatesRes, ordersRes, ledgerRes] = await Promise.all([
        apiClient.get('/admin/rebates', { params: { page: 1, limit: 200 } }),
        apiClient.get('/admin/orders', { params: { limit: 100 } }),
        apiClient.get('/admin/rewards/ledger', { params: { limit: 200 } }),
      ]);
      const rebatesPayload = extractData<RebateRecord[]>(rebatesRes);
      const rebateRecords = Array.isArray(rebatesPayload) ? rebatesPayload : [];
      const ordersPayload = extractData<{ orders?: MockOrder[] }>(ordersRes);
      const orderList = Array.isArray(ordersPayload?.orders) ? ordersPayload.orders : [];
      const ledgerPayload = extractData<ApiLedgerItem[]>(ledgerRes);
      setRebates(rebateRecords);
      setOrders(orderList.map((item: Record<string, any>) => mapApiOrder(item)));
      setRewardItems(Array.isArray(ledgerPayload) ? ledgerPayload.filter((item) => item && item.source) : []);
      // 勾稽需要邀请关系：逐个邀请人拉取邀请好友列表（仅 hasRealTrade 的被邀请人参与客损口径）
      const inviterIds = Array.from(new Set(rebateRecords.map((record) => Number(record.userId))));
      const friendPairs = await Promise.all(
        inviterIds.map(async (inviterId) => {
          try {
            const res = await apiClient.get(`/admin/users/${inviterId}/invite-friends`);
            const list = extractData<Array<{ friendId: number; hasRealTrade?: boolean }>>(res);
            return [inviterId, buildFriendIdsOf(Array.isArray(list) ? list : [])] as const;
          } catch {
            return [inviterId, new Set<number>()] as const;
          }
        }),
      );
      setFriendsByInviter(new Map(friendPairs));
    } catch {
      // 接口失败：展示空态（不回退本地演示数据），可手动刷新重试
      setRebates([]);
      setOrders([]);
      setRewardItems([]);
      setFriendsByInviter(new Map());
    } finally {
      setLoading(false);
    }
  };

  // 统一台账：活动奖励发放记录（后端台账接口）+ 返佣发放记录合并
  const entries = useMemo<LedgerEntry[]>(() => {
    const rewardEntries: LedgerEntry[] = rewardItems
      .map((record) => toLedgerEntry(record))
      .filter((entry): entry is LedgerEntry => entry !== null);
    const rebateEntries: LedgerEntry[] = rebates.map((record) => ({
      key: `rebate-${record.id}`,
      source: 'rebate',
      sourceText: ledgerSourceText.rebate,
      voucher: `RB-${record.id}`,
      uid: record.userId,
      nickname: record.userNickname,
      content: `${record.weekLabel} 客损返佣（客损 ${fmtUsd(record.customerLoss)}）`,
      kind: '客损返佣（USD 赠金入账）',
      amountUsd: record.rebateAmount,
      status: record.status === 2 ? 'issued' : record.status === 4 ? 'reversed' : record.status === 3 ? 'rejected' : 'unclaimed',
      statusText: rebateStatusText[record.status],
      time: record.paidTime ?? record.reviewTime ?? record.reverseTime ?? '-',
      flowNote: '资金明细-客损返佣（bizType=rebate）',
    }));
    return [...rewardEntries, ...rebateEntries].sort((a, b) => (a.time < b.time ? 1 : -1));
  }, [rebates, rewardItems]);

  const ledgerFiltered = useMemo(
    () =>
      entries.filter((entry) => {
        if (sourceFilter !== 'all' && entry.source !== sourceFilter) return false;
        if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        return entry.nickname.toLowerCase().includes(text) || String(entry.uid).includes(text) || entry.voucher.toLowerCase().includes(text);
      }),
    [entries, keyword, sourceFilter, statusFilter],
  );

  const reconcileRows = useMemo(
    () => buildReconcileRows(rebates, orders, friendsByInviter),
    [rebates, orders, friendsByInviter],
  );
  const reconcileWeeks = useMemo(
    () => Array.from(new Set(rebates.map((record) => record.weekLabel))).sort().reverse(),
    [rebates],
  );

  const reconcileFiltered = useMemo(
    () =>
      reconcileRows.filter((row) => {
        if (reconcileWeek !== 'all' && row.record.weekLabel !== reconcileWeek) return false;
        if (reconcileStatus !== 'all' && row.record.status !== reconcileStatus) return false;
        if (reconcileResult !== 'all' && (reconcileResult === 'matched') !== row.matched) return false;
        if (!reconcileKeyword.trim()) return true;
        const text = reconcileKeyword.trim().toLowerCase();
        return (
          row.record.userNickname.toLowerCase().includes(text) ||
          String(row.record.userId).includes(text) ||
          `rb-${row.record.id}`.includes(text)
        );
      }),
    [reconcileRows, reconcileKeyword, reconcileWeek, reconcileStatus, reconcileResult],
  );

  // 台账统计（发放台账 Tab）
  const stats = useMemo(() => {
    const issued = entries.filter((entry) => entry.status === 'issued');
    const unclaimed = entries.filter((entry) => entry.status === 'unclaimed');
    const reversed = entries.filter((entry) => entry.status === 'reversed');
    return {
      issuedCount: issued.length,
      issuedAmount: issued.reduce((sum, entry) => sum + entry.amountUsd, 0),
      unclaimedAmount: unclaimed.reduce((sum, entry) => sum + entry.amountUsd, 0),
      reversedAmount: reversed.reduce((sum, entry) => sum + entry.amountUsd, 0),
    };
  }, [entries]);

  // 勾稽统计（返佣勾稽 Tab）
  const reconcileStats = useMemo(() => {
    const matched = reconcileRows.filter((row) => row.matched);
    const diff = reconcileRows.filter((row) => !row.matched);
    return {
      total: reconcileRows.length,
      matchedCount: matched.length,
      diffCount: diff.length,
      diffAmount: diff.reduce((sum, row) => sum + row.diff, 0),
    };
  }, [reconcileRows]);

  return (
    <div className="space-y-4">
      {/* 顶部 Tab：发放台账 / 返佣勾稽 */}
      <SectionTabs tabs={sections} active={section} onChange={setSection} />

      {section === 'ledger' && (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="已发放笔数" value={stats.issuedCount.toLocaleString()} tone="green" />
            <StatCard label="累计发放金额（USD）" value={fmtUsd(stats.issuedAmount)} tone="blue" />
            <StatCard label="待领取金额（USD）" value={fmtUsd(stats.unclaimedAmount)} tone="yellow" />
            <StatCard label="已冲正金额（USD）" value={fmtUsd(stats.reversedAmount)} tone="slate" />
          </div>

          {/* 筛选区：与其他列表页一致，独立于表格上方 */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-44`}
              placeholder="搜索用户 / 单据号"
              value={keyword}
              onChange={(event) => {
                setKeyword(event.target.value);
              }}
            />
            <select
              className={selectCls}
              value={sourceFilter}
              onChange={(event) => setSourceFilter(event.target.value as 'all' | LedgerSource)}
            >
              <option value="all">全部活动</option>
              {LEDGER_SOURCES.map((key) => (
                <option key={key} value={key}>
                  {ledgerSourceText[key]}
                </option>
              ))}
            </select>
            <select
              className={selectCls}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as 'all' | LedgerEntry['status'])}
            >
              <option value="all">全部状态</option>
              <option value="issued">已发放</option>
              <option value="unclaimed">待领取</option>
              <option value="rejected">已拒绝</option>
              <option value="reversed">已冲正</option>
            </select>
            {ledgerFiltered.length !== entries.length && (
              <span className="text-xs text-slate-400">筛选出 {ledgerFiltered.length}/{entries.length} 条</span>
            )}
            <div className="ml-auto">
              <Button onClick={() => void fetchAll()} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                刷新
              </Button>
            </div>
          </div>

          {/* 统一发放台账：四类活动合并 */}
          <DataTable
            loading={loading}
            rows={ledgerFiltered}
            rowKey={(entry) => entry.key}
            emptyText="暂无发放记录"
            columns={[
              {
                key: 'voucher',
                title: '凭证号',
                frozen: 'left',
                render: (entry) => <span className="font-mono text-xs text-slate-500">{entry.voucher}</span>,
              },
              {
                key: 'source',
                title: '活动',
                render: (entry) => <StatusBadge tone={ledgerSourceTone[entry.source]}>{entry.sourceText}</StatusBadge>,
              },
              {
                key: 'user',
                title: '用户',
                render: (entry) => (
                  <div>
                    <div className="font-medium text-slate-950">{entry.nickname}</div>
                    <div className="text-xs text-slate-500">UID {entry.uid}</div>
                  </div>
                ),
              },
              { key: 'content', title: '奖励内容', render: (entry) => entry.content },
              { key: 'kind', title: '发放形式', render: (entry) => <span className="text-xs text-slate-500">{entry.kind}</span> },
              { key: 'amount', title: '金额（USD）', render: (entry) => <span className="font-medium text-emerald-700">{fmtUsd(entry.amountUsd)}</span> },
              {
                key: 'status',
                title: '状态',
                render: (entry) => {
                  const tone = entry.source === 'rebate' ? rebateStatusTone[(rebates.find((record) => `rebate-${record.id}` === entry.key))?.status ?? 2] : ledgerStatusTone[entry.status];
                  return <StatusBadge tone={tone}>{entry.statusText}</StatusBadge>;
                },
              },
              {
                key: 'flow',
                title: '关联资金流水',
                render: (entry) => <span className="text-xs text-slate-500">{entry.flowNote}</span>,
              },
              { key: 'time', title: '发放/状态时间', render: (entry) => <span className="font-mono text-xs text-slate-500">{entry.time}</span> },
            ]}
          />
          <p className="text-xs text-slate-500">
            台账口径：统一归集新手启航计划、交易进阶挑战、本月交易打卡挑战、邀请好友奖励、开户奖励的活动奖励与交易返佣奖励的发放记录，
            每笔发放对应唯一凭证号与资金流水类型（activity_reward / rebate）；已拒绝、已冲正金额不计入发放统计，但保留台账留痕。
            后端接口就绪后「关联资金流水」列将改为流水号（refId）直连资金明细。返佣单据对账请切换至「返佣勾稽」。
          </p>
        </>
      )}

      {section === 'reconcile' && (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="返佣单据总数" value={reconcileStats.total.toLocaleString()} tone="blue" />
            <StatCard label="勾稽一致" value={reconcileStats.matchedCount.toLocaleString()} tone="green" />
            <StatCard label="勾稽差异单数" value={reconcileStats.diffCount.toLocaleString()} tone={reconcileStats.diffCount > 0 ? 'red' : 'green'} />
            <StatCard label="差异金额合计（USD）" value={fmtUsd(reconcileStats.diffAmount)} tone={reconcileStats.diffAmount > 0 ? 'red' : 'slate'} />
          </div>

          {/* 筛选区：与其他列表页一致，独立于表格上方 */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-48`}
              placeholder="搜索单据号 / 邀请人 / UID"
              value={reconcileKeyword}
              onChange={(event) => setReconcileKeyword(event.target.value)}
            />
            <select
              className={selectCls}
              value={reconcileWeek}
              onChange={(event) => setReconcileWeek(event.target.value)}
            >
              <option value="all">全部结算周</option>
              {reconcileWeeks.map((week) => (
                <option key={week} value={week}>{week}</option>
              ))}
            </select>
            <select
              className={selectCls}
              value={String(reconcileStatus)}
              onChange={(event) => setReconcileStatus(event.target.value === 'all' ? 'all' : (Number(event.target.value) as RebateRecord['status']))}
            >
              <option value="all">全部单据状态</option>
              <option value="0">待审核</option>
              <option value="1">已审核</option>
              <option value="2">已发放</option>
              <option value="3">已拒绝</option>
              <option value="4">已冲正</option>
            </select>
            <select
              className={selectCls}
              value={reconcileResult}
              onChange={(event) => setReconcileResult(event.target.value as 'all' | 'matched' | 'diff')}
            >
              <option value="all">全部勾稽结论</option>
              <option value="matched">勾稽一致</option>
              <option value="diff">勾稽差异</option>
            </select>
            {reconcileFiltered.length !== reconcileRows.length && (
              <span className="text-xs text-slate-400">筛选出 {reconcileFiltered.length}/{reconcileRows.length} 条</span>
            )}
            <div className="ml-auto">
              <Button onClick={() => void fetchAll()} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                重新勾稽
              </Button>
            </div>
          </div>

          {/* 返佣自动勾稽：日终对账口径，差异单据需人工核查 */}
          <DataTable
            loading={loading}
            rows={reconcileFiltered}
            rowKey={(row) => row.record.id}
            emptyText="当前筛选条件下没有返佣单据"
            columns={[
              {
                key: 'record',
                title: '返佣单据',
                frozen: 'left',
                render: (row) => (
                  <div>
                    <div className="font-medium text-slate-950">RB-{row.record.id}</div>
                    <div className="text-xs text-slate-500">{row.record.weekLabel} · {row.record.periodEnd}</div>
                  </div>
                ),
              },
              {
                key: 'inviter',
                title: '邀请人',
                render: (row) => (
                  <div>
                    <div className="font-medium text-slate-950">{row.record.userNickname}</div>
                    <div className="text-xs text-slate-500">UID {row.record.userId}</div>
                  </div>
                ),
              },
              {
                key: 'status',
                title: '单据状态',
                render: (row) => <StatusBadge tone={rebateStatusTone[row.record.status]}>{rebateStatusText[row.record.status]}</StatusBadge>,
              },
              { key: 'orders', title: '有效平仓笔数', render: (row) => row.record.validOrderCount.toLocaleString() },
              { key: 'customerLoss', title: '单据客损（USD）', render: (row) => fmtUsd(row.record.customerLoss) },
              { key: 'rebate', title: '返佣金额（USD）', render: (row) => <span className="font-medium text-emerald-700">{fmtUsd(row.record.rebateAmount)}</span> },
              { key: 'expected', title: '订单勾稽客损（USD）', render: (row) => <span className="font-mono text-xs">{fmtUsd(row.expectedLoss)}（{row.orderCount} 笔已平仓亏损单）</span> },
              { key: 'diff', title: '差异', render: (row) => (row.matched ? <span className="text-slate-400">$0.00</span> : <span className="text-rose-700">{fmtUsd(row.diff)}</span>) },
              {
                key: 'result',
                title: '勾稽结论',
                frozen: 'right',
                render: (row) => (
                  <StatusBadge tone={row.matched ? 'green' : 'red'}>{row.matched ? '勾稽一致' : '勾稽差异'}</StatusBadge>
                ),
              },
            ]}
          />
          <p className="text-xs text-slate-500">
            勾稽口径：单据客损 = 该结算周内被邀请人已平仓亏损单的真实资金扣减合计（去除赠金，USD 单币种记账）。
            系统按日终自动对账，差异单据需人工核查订单流水与结算比例后冲正或补差（冲正在「审核管理-交易返佣审核」操作，结果同步发放台账）。
          </p>
        </>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
