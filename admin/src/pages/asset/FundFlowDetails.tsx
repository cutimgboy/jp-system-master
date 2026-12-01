import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { Button, DataTable, Modal, Pagination, StatusBadge } from '../../components/AdminUI';
import { InfoField } from '../user-management/shared';
import { SectionTabs } from '../campaigns/shared';
import { apiClient, extractData, isSuccessResponse } from '../../utils/api';
import {
  formatLocalApprox,
  formatUsdPrimary,
  fundBizTypeText,
  fundBizTypeTone,
  type FundBizType,
  type MockFundFlow,
  type MockUser,
} from '../../mock/userManagement';

/** 本地时区当日（YYYY-MM-DD） */
const TODAY = (() => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
})();

const bizTypeFilters: Array<{ label: string; value: FundBizType | 'all' }> = [
  { label: '全部类型', value: 'all' },
  { label: '入金', value: 'deposit' },
  { label: '出金', value: 'withdraw' },
  { label: '交易盈亏', value: 'profit' },
  { label: '返佣', value: 'rebate' },
  { label: '活动奖励', value: 'activity_reward' },
  { label: '人工调账', value: 'adjust' },
  { label: '条件单冻结', value: 'conditional_freeze' },
];

const bizTypeGroups: Partial<Record<FundBizType, FundBizType | 'all'>> = {
  deposit: 'deposit',
  deposit_makeup: 'deposit',
  deposit_refund: 'deposit',
  deposit_chargeback: 'deposit',
  withdraw: 'withdraw',
  withdrawal_apply: 'withdraw',
  profit: 'profit',
  loss: 'profit',
  trade_win: 'profit',
  trade_loss: 'profit',
  rebate: 'rebate',
  activity_reward: 'activity_reward',
  bonus: 'activity_reward',
  invite_reward: 'activity_reward',
  adjust: 'adjust',
  conditional_freeze: 'conditional_freeze',
};

/**
 * 需要人工介入的流水 → 审核管理页（带 uid 深链定位）。
 * 入金为收单回调自动入账、无人工审核：仅关联入金单状态为 1（入账异常待补账）或 5（拒付处理中）时显示「去处理」；
 * 出金仅在待审核（status 0）时显示「去审核」；返佣仅在待审核（status 0）时跳返佣管理。
 */
const reviewPathOf = (flow: MockFundFlow): string | null => {
  if (flow.bizType === 'withdrawal_apply' && flow.status === 0) return `/reviews/withdraw?uid=${flow.userId}`;
  if (flow.bizType === 'rebate' && flow.status === 0) return `/rebates?uid=${flow.userId}`;
  return null;
};

const statusMeta: Record<number, { text: string; tone: 'yellow' | 'green' | 'red' }> = {
  0: { text: '处理中', tone: 'yellow' },
  1: { text: '成功', tone: 'green' },
  2: { text: '失败', tone: 'red' },
};

type TimeRange = 'all' | 'today' | '7d' | '30d';

const timeRangeOptions: Array<{ label: string; value: TimeRange }> = [
  { label: '全部时间', value: 'all' },
  { label: '今日', value: 'today' },
  { label: '近 7 天', value: '7d' },
  { label: '近 30 天', value: '30d' },
];

/** 演示口径：以 TODAY 为基准日；接口就绪后由服务端按时间范围查询 */
const withinTimeRange = (time: string, range: TimeRange): boolean => {
  if (range === 'all') return true;
  if (range === 'today') return time.startsWith(TODAY);
  const days = range === '7d' ? 7 : 30;
  const t = new Date(time.replace(' ', 'T')).getTime();
  const base = new Date(`${TODAY}T23:59:59`).getTime();
  return base - t <= days * 86400000;
};

/** 非现金流水：条件单冻结只是资金占用（余额不变），不参与余额勾稽与流入/流出合计 */
const isNonCashFlow = (flow: MockFundFlow): boolean => flow.bizType === 'conditional_freeze';

/** 余额一致性校验：变动前余额 ± 金额 是否等于变动后余额 */
const balanceConsistent = (flow: MockFundFlow): boolean =>
  Number((flow.balanceBefore + (flow.direction === 'in' ? flow.amount : -flow.amount)).toFixed(6)) ===
  Number(flow.balanceAfter.toFixed(6));

function AmountCell({ flow, nationality }: { flow: MockFundFlow; nationality?: string | null }) {
  const local = formatLocalApprox(flow.amount, nationality);
  return (
    <div>
      <div className={flow.direction === 'in' ? 'font-medium text-emerald-700' : 'font-medium text-rose-700'}>
        {flow.direction === 'in' ? '+' : '-'}
        {formatUsdPrimary(flow.amount)}
      </div>
      {local && <div className="text-xs text-slate-500">≈ {local.replace(/^≈ /, '')}</div>}
    </div>
  );
}

function SummaryCard({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3">
      <div className="mb-1.5 inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
        {label}
      </div>
      <div className="text-base font-semibold text-slate-950">
        {value}
        {unit && <span className="ml-1 text-xs font-normal text-slate-500">{unit}</span>}
      </div>
    </div>
  );
}

export function FundFlowDetails() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [keyword, setKeyword] = useState('');
  const [typeFilter, setTypeFilter] = useState<FundBizType | 'all'>('all');
  const [accountTab, setAccountTab] = useState<'real' | 'demo'>('real');
  const [operatorFilter, setOperatorFilter] = useState<'all' | 'system' | 'admin'>('all');
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [detail, setDetail] = useState<MockFundFlow | null>(null);
  const [flows, setFlows] = useState<MockFundFlow[]>([]);
  const [userSource, setUserSource] = useState<MockUser[]>([]);

  const userById = useMemo(() => new Map(userSource.map((u) => [u.id, u])), [userSource]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        // 目标接口：GET /admin/fund-flows（资金流水，含汇总）；用户列表用于昵称/手机号展示
        const [flowRes, userRes] = await Promise.all([
          apiClient.get('/admin/fund-flows', { params: { page: 1, limit: 500 } }),
          apiClient.get('/admin/users', { params: { page: 1, limit: 100 } }),
        ]);
        if (!isSuccessResponse(flowRes)) throw new Error('接口返回失败');
        if (!mounted) return;
        const flowPayload = extractData<{ records?: MockFundFlow[] }>(flowRes);
        const records = Array.isArray(flowPayload?.records) ? flowPayload.records : [];
        setFlows(records);
        const userPayload = extractData<{ records?: MockUser[] }>(userRes);
        if (Array.isArray(userPayload?.records) && userPayload.records.length) {
          setUserSource(userPayload.records);
        }
      } catch {
        // 接口失败：展示空态（不回退本地演示数据），可手动刷新重试
        if (!mounted) return;
        setFlows([]);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // 深链定位：订单管理「前往资金明细核对」带 ref=order-{id}，其他入口可带 uid={userId}，进入后转为关键词过滤
  useEffect(() => {
    const ref = searchParams.get('ref');
    const uid = searchParams.get('uid');
    if (ref || uid) {
      setKeyword(ref ?? uid ?? '');
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const summary = useMemo(() => {
    // 汇总随顶部账户 TAB 切换：只统计当前账户类型的流水
    const tabFlows = flows.filter((flow) => flow.accountType === accountTab);
    const ok = tabFlows.filter((flow) => flow.status === 1);
    // 平台账户统一 USD 单币种记账，直接按 USD 汇总
    return {
      count: tabFlows.length,
      inAmount: ok.filter((flow) => flow.direction === 'in' && !isNonCashFlow(flow)).reduce((s, flow) => s + flow.amount, 0),
      outAmount: ok.filter((flow) => flow.direction === 'out' && !isNonCashFlow(flow)).reduce((s, flow) => s + flow.amount, 0),
      pending: tabFlows.filter((flow) => flow.status === 0).length,
    };
  }, [flows, accountTab]);

  const filtered = useMemo(
    () =>
      flows.filter((flow) => {
        if (flow.accountType !== accountTab) return false;
        if (typeFilter !== 'all' && bizTypeGroups[flow.bizType] !== typeFilter) return false;
        if (operatorFilter === 'system' && flow.operatorId !== null) return false;
        if (operatorFilter === 'admin' && flow.operatorId === null) return false;
        if (!withinTimeRange(flow.createTime, timeRange)) return false;
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        const user = userById.get(flow.userId);
        return (
          `F${flow.id}`.toLowerCase().includes(text) ||
          (user?.nickname ?? '').toLowerCase().includes(text) ||
          String(flow.userId).includes(text) ||
          `${flow.refType}-${flow.refId}`.toLowerCase().includes(text) ||
          (flow.relatedNo ?? '').toLowerCase().includes(text)
        );
      }),
    [flows, typeFilter, accountTab, operatorFilter, timeRange, keyword],
  );

  // 筛选或账户 TAB 切换后回到第一页
  useEffect(() => {
    setPage(1);
  }, [typeFilter, accountTab, operatorFilter, timeRange, keyword, limit]);

  const totalPages = Math.max(Math.ceil(filtered.length / limit), 1);
  const paged = useMemo(
    () => filtered.slice((page - 1) * limit, page * limit),
    [filtered, page, limit],
  );

  // 筛选后汇总条：收入 / 支出 / 净额（仅成功流水，USD 口径）
  const filterSummary = useMemo(() => {
    const ok = filtered.filter((flow) => flow.status === 1);
    const cash = ok.filter((flow) => !isNonCashFlow(flow));
    const inAmount = cash.filter((flow) => flow.direction === 'in').reduce((s, flow) => s + flow.amount, 0);
    const outAmount = cash.filter((flow) => flow.direction === 'out').reduce((s, flow) => s + flow.amount, 0);
    return {
      inAmount,
      outAmount,
      net: inAmount - outAmount,
      inconsistent: filtered.filter((flow) => !isNonCashFlow(flow) && !balanceConsistent(flow)).length,
    };
  }, [filtered]);

  const hasFilter = typeFilter !== 'all' || operatorFilter !== 'all' || timeRange !== 'all' || keyword.trim() !== '';

  // 顶部账户 TAB：真实 / 模拟（带各账户流水数）
  const accountTabCount = (type: 'real' | 'demo') => flows.filter((flow) => flow.accountType === type).length;

  return (
    <div className="space-y-4">
      {/* 账户类型 TAB：真实账户 / 模拟账户 */}
      <SectionTabs
        tabs={[
          { key: 'real', label: `真实账户（${accountTabCount('real')}）` },
          { key: 'demo', label: `模拟账户（${accountTabCount('demo')}）` },
        ]}
        active={accountTab}
        onChange={(key) => setAccountTab(key)}
      />

      <div className="grid gap-3 md:grid-cols-4">
        <SummaryCard label="流水总笔数" value={String(summary.count)} unit="笔" />
        <SummaryCard label="流入合计（成功）" value={formatUsdPrimary(summary.inAmount)} />
        <SummaryCard label="流出合计（成功）" value={formatUsdPrimary(summary.outAmount)} />
        <SummaryCard label="处理中" value={String(summary.pending)} unit="笔" />
      </div>

      <DataTable
        rows={paged}
        rowKey={(row) => row.id}
        emptyText="暂无资金流水"
        toolbar={
          <>
            <input
              className="h-9 w-64 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500"
              placeholder="搜索流水号 / 用户 / 关联单号"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
              value={timeRange}
              onChange={(event) => setTimeRange(event.target.value as TimeRange)}
            >
              {timeRangeOptions.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as FundBizType | 'all')}
            >
              {bizTypeFilters.map((item) => (
                <option key={String(item.value)} value={item.value}>{item.label}</option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
              value={operatorFilter}
              onChange={(event) => setOperatorFilter(event.target.value as 'all' | 'system' | 'admin')}
            >
              <option value="all">全部操作人</option>
              <option value="system">系统</option>
              <option value="admin">管理员</option>
            </select>
            {filtered.length !== flows.length && (
              <span className="text-xs text-slate-400">筛选出 {filtered.length}/{flows.length} 条</span>
            )}
          </>
        }
        columns={[
          {
            key: 'id',
            title: '流水号',
            frozen: 'left',
            render: (flow) => (
              <span className="inline-flex items-center gap-1">
                <span className="font-mono">{flow.flowNo ?? `F${flow.id}`}</span>
                {!isNonCashFlow(flow) && !balanceConsistent(flow) && (
                  <span title="余额校验不一致：变动前余额 ± 金额 ≠ 变动后余额">
                    <TriangleAlert className="h-3.5 w-3.5 text-amber-500" />
                  </span>
                )}
              </span>
            ),
          },
          {
            key: 'user',
            title: '用户',
            frozen: 'left',
            render: (flow) => {
              const user = userById.get(flow.userId);
              return (
                <button type="button" className="text-left" onClick={() => navigate(`/users/${flow.userId}`)}>
                  <div className="font-medium text-slate-950 hover:text-blue-700">{user?.nickname ?? `UID ${flow.userId}`}</div>
                  <div className="text-xs text-slate-500">UID {flow.userId}</div>
                </button>
              );
            },
          },
          {
            key: 'bizType',
            title: '类型',
            render: (flow) => (
              <StatusBadge tone={fundBizTypeTone[flow.bizType]}>{fundBizTypeText[flow.bizType]}</StatusBadge>
            ),
          },
          {
            key: 'amount',
            title: '金额（USD）',
            render: (flow) => <AmountCell flow={flow} nationality={userById.get(flow.userId)?.profile.nationality} />,
          },
          {
            key: 'balanceBefore',
            title: '变动前余额',
            render: (flow) => formatUsdPrimary(flow.balanceBefore),
          },
          {
            key: 'balanceAfter',
            title: '变动后余额',
            render: (flow) => {
              const local = formatLocalApprox(flow.balanceAfter, userById.get(flow.userId)?.profile.nationality);
              return (
                <div>
                  <div className="text-slate-800">{formatUsdPrimary(flow.balanceAfter)}</div>
                  {local && <div className="text-xs text-slate-500">{local}</div>}
                </div>
              );
            },
          },
          {
            key: 'ref',
            title: '关联单号',
            render: (flow) => (
              <div>
                <div className="font-mono text-xs">{flow.relatedNo ?? `${flow.refType.toUpperCase()}-${flow.refId}`}</div>
                {flow.channelRef && (
                  <div className="mt-0.5 text-xs text-slate-400">
                    {flow.bizType === 'deposit' ? 'Visa 收单' : 'OCT 原路退回'} · {flow.channelRef}
                  </div>
                )}
              </div>
            ),
          },
          {
            key: 'operator',
            title: '操作人',
            render: (flow) => (flow.operatorId ? <span className="text-slate-700">管理员 {flow.operatorId}</span> : <span className="text-xs text-slate-400">系统</span>),
          },
          {
            key: 'status',
            title: '状态',
            render: (flow) => {
              // 条件单冻结：0=冻结中（资金占用），1=已解冻（撤单/过期/失败），备注区分是否已触发
              const meta =
                isNonCashFlow(flow)
                  ? flow.status === 0
                    ? { text: '冻结中', tone: 'yellow' as const }
                    : { text: '已解冻', tone: 'green' as const }
                  : statusMeta[flow.status];
              return <StatusBadge tone={meta.tone}>{meta.text}</StatusBadge>;
            },
          },
          { key: 'time', title: '时间', render: (flow) => flow.createTime },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (flow) => {
              const reviewPath = reviewPathOf(flow);
              return (
                <div className="flex flex-wrap items-center gap-1">
                  <Button className="h-8 px-2 text-xs" onClick={() => setDetail(flow)}>
                    明细
                  </Button>
                  {reviewPath && (
                    <Link
                      to={reviewPath}
                      className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100"
                    >
                      {/* 入金异常（待补账/拒付）为「去处理」，出金/返佣待审核为「去审核」 */}
                      {flow.bizType === 'deposit' ? '去处理' : '去审核'}
                    </Link>
                  )}
                </div>
              );
            },
          },
        ]}
      />

      {hasFilter && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-md border border-slate-200 bg-white px-4 py-3 text-sm">
          <span className="text-slate-500">筛选汇总（成功流水）：</span>
          <span className="text-emerald-700">收入 {formatUsdPrimary(filterSummary.inAmount)}</span>
          <span className="text-rose-700">支出 {formatUsdPrimary(filterSummary.outAmount)}</span>
          <span className={filterSummary.net >= 0 ? 'font-medium text-slate-900' : 'font-medium text-rose-700'}>
            净额 {formatUsdPrimary(filterSummary.net)}
          </span>
          {filterSummary.inconsistent > 0 && (
            <span className="inline-flex items-center gap-1 text-xs text-amber-600">
              <TriangleAlert className="h-3.5 w-3.5" />
              {filterSummary.inconsistent} 条余额校验异常
            </span>
          )}
        </div>
      )}

      <Pagination
        page={page}
        totalPages={totalPages}
        total={filtered.length}
        limit={limit}
        onPageChange={setPage}
        onLimitChange={setLimit}
      />

      {detail && (
        <Modal title={`流水明细 ${detail.flowNo ?? `F${detail.id}`}`} onClose={() => setDetail(null)} widthClass="max-w-md">
          <div className="divide-y divide-slate-100">
            <InfoField label="用户" value={`${userById.get(detail.userId)?.nickname ?? ''}（UID ${detail.userId}）`} />
            <InfoField label="账户类型" value={detail.accountType === 'real' ? '真实账户' : '模拟账户'} />
            <InfoField label="业务类型" value={fundBizTypeText[detail.bizType]} />
            <InfoField
              label="金额（USD）"
              value={`${detail.direction === 'in' ? '+' : '-'}${formatUsdPrimary(detail.amount)}`}
              tone={detail.direction === 'in' ? 'success' : 'danger'}
            />
            <InfoField label="变动前余额" value={formatUsdPrimary(detail.balanceBefore)} />
            <InfoField label="变动后余额" value={formatUsdPrimary(detail.balanceAfter)} />
            <InfoField
              label="余额校验"
              value={
                isNonCashFlow(detail)
                  ? '非现金流水（资金占用，余额不变）'
                  : balanceConsistent(detail)
                    ? '一致'
                    : '不一致（变动前 ± 金额 ≠ 变动后）'
              }
              tone={isNonCashFlow(detail) || balanceConsistent(detail) ? undefined : 'danger'}
            />
            <InfoField label="关联对象" value={`${detail.refType.toUpperCase()}-${detail.refId}`} />
            {/* 入金展示 Visa 收单网关流水，出金展示 OCT 原路退回流水 */}
            {detail.channelRef && (
              <InfoField
                label="渠道流水号"
                value={`${detail.bizType === 'deposit' ? 'Visa 收单' : 'OCT 原路退回'} · ${detail.channelRef}`}
              />
            )}
            <InfoField label="操作人" value={detail.operatorId ? `管理员 ${detail.operatorId}` : '系统'} />
            <InfoField label="备注" value={detail.remark || '-'} />
            <InfoField label="时间" value={detail.createTime} />
          </div>
        </Modal>
      )}
    </div>
  );
}
