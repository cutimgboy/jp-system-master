import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, extractData } from '../utils/api';
import { exportCsvTable } from '../utils/exportCsv';
import { useUserDirectory } from '../utils/userDirectory';
import { Button, DataTable, InfoTip, Modal, Pagination, StatCard, StatusBadge } from '../components/AdminUI';
import { InfoField, SectionCard } from './user-management/shared';
import {
  formatApiTime,
  formatOrderLocalApprox,
  formatUsdAmount,
  fundBizTypeText,
  mapApiOrder,
  orderCancelReasonText,
  orderResultText,
  orderStatusText,
  orderPlatformText,
  orderTriggerText,
  orderTypeText,
  settlementCycleOf,
  type FundBizType,
  type MockFundFlow,
  type MockOrder,
} from '../mock/userManagement';

const fmtUsd = (value: number) =>
  `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** 关联流水业务类型文案：兼容接口原始 flowType（trade_win/trade_loss）与分组值（profit/loss） */
const relatedFlowBizText = (bizType: string): string =>
  bizType === 'trade_win'
    ? '交易盈利'
    : bizType === 'trade_loss'
      ? '交易亏损'
      : fundBizTypeText[bizType as FundBizType] ?? bizType;

/** 统一 USD 口径：平台账户统一 USD 单币种记账，订单金额即为 USD */
const usdOfOrder = (order: MockOrder) => order.investmentAmount;
const usdPlOfOrder = (order: MockOrder) => Number(order.profitLoss || 0);

type TimeRange = 'all' | 'today' | '7d' | '30d';

const timeRangeOptions: Array<{ label: string; value: TimeRange }> = [
  { label: '全部时间', value: 'all' },
  { label: '今日', value: 'today' },
  { label: '近 7 天', value: '7d' },
  { label: '近 30 天', value: '30d' },
];

/** 时间筛选：按真实当前时间过滤（今日 = 本地日历日；7d/30d = 截至此刻往前推 N 天） */
const localDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const withinOrderTimeRange = (time: string, range: TimeRange): boolean => {
  if (range === 'all') return true;
  const t = new Date(time.replace(' ', 'T')).getTime();
  if (range === 'today') return time.startsWith(localDateKey(new Date()));
  const days = range === '7d' ? 7 : 30;
  return Date.now() - t <= days * 86400000;
};

const statusTone: Record<MockOrder['status'], 'yellow' | 'slate' | 'red'> = {
  pending: 'yellow',
  trigger_pending: 'yellow',
  open: 'yellow',
  closed: 'slate',
  cancelled: 'red',
  expired: 'slate',
  failed: 'red',
};
const resultTone: Record<MockOrder['result'], 'yellow' | 'green' | 'red' | 'slate'> = {
  pending: 'yellow',
  win: 'green',
  loss: 'red',
  draw: 'slate',
};

type AccountTab = 'real' | 'demo';

/**
 * 订单管理：历史交易订单查询（真实 / 模拟）。
 * 进行中订单的结算监控已拆分至「交易监控」模块（/trade-monitor）。
 */
export function OrderManagement() {
  const navigate = useNavigate();
  // 用户昵称映射：懒加载 GET /admin/users（接口失败空 Map，未命中显示 UID 兜底，不回退 mock）
  const userById = useUserDirectory();
  const [orders, setOrders] = useState<MockOrder[]>([]);
  const [loading, setLoading] = useState(true);
  // 顶部主 Tab：真实交易订单 / 日报统计（真实订单对账视角，独立 Tab）/ 模拟交易订单
  const [mainTab, setMainTab] = useState<'real' | 'daily' | 'demo'>('real');
  const accountTab: AccountTab = mainTab === 'demo' ? 'demo' : 'real';

  // 历史订单筛选（返佣按周期维度汇总计算，不体现在单笔订单上，故无返佣筛选）
  const [keyword, setKeyword] = useState('');
  const [symbolFilter, setSymbolFilter] = useState<string>('all');
  const [tradeTypeFilter, setTradeTypeFilter] = useState<'all' | 'bull' | 'bear'>('all');
  const [resultFilter, setResultFilter] = useState<'all' | MockOrder['result']>('all');
  const [fundFilter, setFundFilter] = useState<'all' | MockOrder['fundSource']>('all');
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [cycleFilter, setCycleFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'market' | 'limit' | 'time'>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'trigger_pending' | 'closed' | 'cancelled' | 'expired' | 'failed'
  >('all');
  // 视图切换：订单明细（默认）/ 用户汇总（订单分析按用户聚合）
  const [viewMode, setViewMode] = useState<'orders' | 'users'>('orders');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [detail, setDetail] = useState<MockOrder | null>(null);
  // 订单详情关联流水：GET /admin/fund-flows 按订单号（relatedNo）前端过滤
  const [relatedFlows, setRelatedFlows] = useState<MockFundFlow[]>([]);

  const loadOrders = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      // 历史订单（含已平仓/已撤销）+ 待触发条件单分两次拉取：
      // 历史列表按时间倒序最多 100 条，订单量大时待触发条件单可能被挤出，导致「待触发」看不到
      const [historyRes, pendingRes] = await Promise.all([
        apiClient.get('/admin/orders', { params: { limit: 100 } }),
        apiClient.get('/admin/orders', { params: { status: 'trigger_pending', limit: 100 } }),
      ]);
      const history = extractData<{ orders?: MockOrder[] }>(historyRes);
      const pending = extractData<{ orders?: MockOrder[] }>(pendingRes);
      const merged = new Map<number, MockOrder>();
      (Array.isArray(history?.orders) ? history.orders : []).forEach((item) => merged.set(Number(item.id), item));
      (Array.isArray(pending?.orders) ? pending.orders : []).forEach((item) => merged.set(Number(item.id), item));
      setOrders(Array.from(merged.values()).map((item: Record<string, any>) => mapApiOrder(item)));
    } catch {
      // 接口失败：展示空态（不回退本地演示数据），等待下次轮询自动重试
      setOrders([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
    // 实时跟随结算：订单结算后 10s 内自动同步（页面隐藏时暂停）
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadOrders(true);
    }, 10000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 关联结算流水：打开详情弹窗时拉取该用户资金流水，按订单号（relatedNo）与账户类型过滤
  useEffect(() => {
    if (!detail) return;
    let mounted = true;
    setRelatedFlows([]);
    (async () => {
      try {
        const response = await apiClient.get('/admin/fund-flows', {
          params: { userId: detail.userId, limit: 100 },
        });
        const payload = extractData<{ records?: MockFundFlow[] }>(response);
        const records = Array.isArray(payload?.records) ? payload.records : [];
        const orderNo = detail.orderNo ?? `T${detail.id}`;
        if (mounted) {
          setRelatedFlows(
            records.filter((flow) => flow.relatedNo === orderNo && flow.accountType === detail.accountType),
          );
        }
      } catch {
        // 接口失败：展示空态（不回退本地演示数据），提示人工核查
        if (mounted) setRelatedFlows([]);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [detail]);

  // 已结束订单（已平仓 / 已取消）；进行中订单在「交易监控」模块展示与结算
  const tabOrders = useMemo(
    () =>
      orders.filter(
        (order) =>
          order.accountType === accountTab &&
          (order.status === 'trigger_pending' ||
            order.status === 'closed' ||
            order.status === 'cancelled' ||
            order.status === 'expired' ||
            order.status === 'failed'),
      ),
    [orders, accountTab],
  );

  const symbolOptions = useMemo(() => Array.from(new Set(tabOrders.map((o) => o.stockCode))), [tabOrders]);

  // 返佣结算周期选项（真实订单）：与返佣管理的周期维度对账勾稽
  const cycleOptions = useMemo(() => {
    if (accountTab !== 'real') return [];
    return Array.from(new Set(tabOrders.map((o) => settlementCycleOf(o.openTime || o.createdAt)))).sort();
  }, [tabOrders, accountTab]);

  const filtered = useMemo(
    () =>
      tabOrders.filter((order) => {
        if (symbolFilter !== 'all' && order.stockCode !== symbolFilter) return false;
        if (tradeTypeFilter !== 'all' && order.tradeType !== tradeTypeFilter) return false;
        if (typeFilter !== 'all' && (order.orderType ?? 'market') !== typeFilter) return false;
        if (statusFilter !== 'all' && order.status !== statusFilter) return false;
        if (resultFilter !== 'all' && order.result !== resultFilter) return false;
        if (accountTab === 'real') {
          if (fundFilter !== 'all' && order.fundSource !== fundFilter) return false;
          if (cycleFilter !== 'all' && settlementCycleOf(order.openTime || order.createdAt) !== cycleFilter) return false;
        }
        if (!withinOrderTimeRange(order.openTime || order.createdAt, timeRange)) return false;
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        const user = userById.get(order.userId);
        return (
          (order.orderNo ?? `T${order.id}`).toLowerCase().includes(text) ||
          String(order.userId).includes(text) ||
          (user?.nickname ?? '').toLowerCase().includes(text) ||
          order.stockCode.toLowerCase().includes(text)
        );
      }),
    [tabOrders, symbolFilter, tradeTypeFilter, typeFilter, statusFilter, resultFilter, fundFilter, cycleFilter, timeRange, keyword, accountTab, userById],
  );

  useEffect(() => {
    setPage(1);
  }, [symbolFilter, tradeTypeFilter, typeFilter, statusFilter, resultFilter, fundFilter, cycleFilter, timeRange, keyword, limit, accountTab, viewMode]);

  const totalPages = Math.max(Math.ceil(filtered.length / limit), 1);
  const pagedOrders = useMemo(
    () => filtered.slice((page - 1) * limit, page * limit),
    [filtered, page, limit],
  );

  const stats = useMemo(() => {
    const settled = tabOrders.filter((order) => order.status === 'closed');
    const wins = settled.filter((order) => order.result === 'win');
    const losses = settled.filter((order) => order.result === 'loss');
    // 待触发条件单（限价/定时）资金已占用但尚未开仓，单独统计，不计入累计订单数
    const pendingCount = tabOrders.filter((order) => order.status === 'trigger_pending').length;
    return {
      total: tabOrders.length - pendingCount,
      pendingCount,
      winCount: wins.length,
      lossCount: losses.length,
      winRate: wins.length + losses.length > 0 ? wins.length / (wins.length + losses.length) : 0,
      // 总投注金额：全部下单本金
      investedUsd: tabOrders.reduce((sum, order) => sum + usdOfOrder(order), 0),
      // 总投注真实本金：去除赠金出资部分
      realPrincipalUsd: tabOrders.reduce((sum, order) => sum + Number(order.realCashPortion || 0), 0),
      // 用户总盈亏
      netUsd: tabOrders.reduce((sum, order) => sum + usdPlOfOrder(order), 0),
      // 真实客损（净口径）：亏损单真实资金扣减合计 − 盈利单盈利合计（去除赠金出资），与账户级「累计入金 − 累计出金 − 可取金额」勾稽一致
      customerLossUsd:
        losses.reduce((sum, order) => sum + Number(order.realCashPortion || 0), 0) -
        wins.reduce((sum, order) => sum + usdPlOfOrder(order), 0),
    };
  }, [tabOrders, accountTab]);

  // 对账小计：当前筛选范围（含分页前全量）的财务勾稽口径，供财务对账核对
  const recon = useMemo(() => {
    const settled = filtered.filter((order) => order.status === 'closed');
    return {
      count: filtered.length,
      settledCount: settled.length,
      invest: filtered.reduce((sum, order) => sum + usdOfOrder(order), 0),
      principal: filtered.reduce((sum, order) => sum + Number(order.realCashPortion || 0), 0),
      payout: settled.filter((order) => order.result === 'win').reduce((sum, order) => sum + usdPlOfOrder(order), 0),
      // 真实客损（净口径）：亏损单真实资金扣减 − 盈利单盈利（去除赠金出资），与账户余额变动勾稽
      customerLoss:
        settled
          .filter((order) => order.result === 'loss')
          .reduce((sum, order) => sum + Number(order.realCashPortion || 0), 0) -
        settled
          .filter((order) => order.result === 'win')
          .reduce((sum, order) => sum + usdPlOfOrder(order), 0),
    };
  }, [filtered, accountTab]);

  // 日报统计：真实订单按结算日聚合（对账口径，独立 Tab 展示；模拟交易订单无需对账）
  const realOrders = useMemo(() => orders.filter((order) => order.accountType === 'real'), [orders]);
  const dailyReport = useMemo(() => {
    const map = new Map<string, MockOrder[]>();
    realOrders.forEach((order) => {
      if (order.status !== 'closed' || !order.closeTime) return;
      const day = order.closeTime.slice(0, 10);
      map.set(day, [...(map.get(day) ?? []), order]);
    });
    return Array.from(map.entries())
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([day, list]) => {
        const wins = list.filter((order) => order.result === 'win');
        const losses = list.filter((order) => order.result === 'loss');
        return {
          day,
          count: list.length,
          // 下单金额：全部下单本金（含赠金出资）
          invest: list.reduce((sum, order) => sum + usdOfOrder(order), 0),
          // 真正下单金额：去除赠金出资部分，仅真实资金本金
          realInvest: list.reduce((sum, order) => sum + Number(order.realCashPortion || 0), 0),
          // 交易盈亏：当日已结算订单的用户净盈亏（派彩 − 下单金额）
          net: list.reduce((sum, order) => sum + usdPlOfOrder(order), 0),
          // 真实客损（净口径）：亏损单真实资金扣减 − 盈利单盈利
          customerLoss:
            losses.reduce((sum, order) => sum + Number(order.realCashPortion || 0), 0) -
            wins.reduce((sum, order) => sum + usdPlOfOrder(order), 0),
          winRate: wins.length + losses.length > 0 ? wins.length / (wins.length + losses.length) : 0,
        };
      });
  }, [realOrders]);

  // 用户汇总：当前筛选范围按用户聚合（订单分析：贡献排行 / 异常盈亏用户）
  const userSummary = useMemo(() => {
    const map = new Map<number, MockOrder[]>();
    filtered.forEach((order) => map.set(order.userId, [...(map.get(order.userId) ?? []), order]));
    return Array.from(map.entries())
      .map(([userId, list]) => {
        const settled = list.filter((order) => order.status === 'closed');
        const wins = settled.filter((order) => order.result === 'win').length;
        const losses = settled.filter((order) => order.result === 'loss').length;
        return {
          userId,
          list,
          count: list.length,
          invest: list.reduce((sum, order) => sum + usdOfOrder(order), 0),
          net: list.reduce((sum, order) => sum + usdPlOfOrder(order), 0),
          winRate: wins + losses > 0 ? wins / (wins + losses) : 0,
        };
      })
      .sort((a, b) => b.invest - a.invest);
  }, [filtered, accountTab]);

  const userCell = (order: MockOrder) => {
    const user = userById.get(order.userId);
    return (
      <button type="button" className="text-left" onClick={() => navigate(`/users/${order.userId}`)}>
        <div className="font-medium text-slate-950 hover:text-blue-700">{user?.nickname ?? `UID ${order.userId}`}</div>
        <div className="text-xs text-slate-500">UID {order.userId}</div>
      </button>
    );
  };

  const plCell = (order: MockOrder) => {
    const pl = Number(order.profitLoss || 0);
    const text = `${pl > 0 ? '+' : ''}${fmtUsd(pl)}`;
    const approx = formatOrderLocalApprox(pl, order);
    return (
      <div className="text-xs">
        <span className={pl > 0 ? 'font-medium text-emerald-700' : pl < 0 ? 'font-medium text-rose-700' : 'text-slate-500'}>{text}</span>
        {approx && <div className="mt-0.5 text-slate-500">{approx}</div>}
      </div>
    );
  };

  /** 本金单元格：USD 主展示 + 用户国家币种换算参考行（后端下发汇率，无信息时不显示） */
  const amountCell = (order: MockOrder) => {
    const approx = formatOrderLocalApprox(order.investmentAmount, order);
    return (
      <div className="text-xs">
        <div>{fmtUsd(order.investmentAmount)}</div>
        {approx && <div className="mt-0.5 text-slate-500">{approx}</div>}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* 顶部主 Tab：账户类型 + 日报统计；右侧为视图切换（订单明细 / 用户汇总），独立成行避免拥挤 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-2 py-1.5">
        <div className="flex gap-1">
          {(
            [
              { key: 'real', label: '真实交易订单' },
              { key: 'daily', label: '日报统计' },
              { key: 'demo', label: '模拟交易订单' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setMainTab(tab.key)}
              className={`rounded px-4 py-1.5 text-sm font-medium transition ${
                mainTab === tab.key ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {mainTab !== 'daily' && (
          <div className="mr-1 flex gap-1 rounded-md bg-slate-100 p-0.5">
            {(
              [
                { key: 'orders', label: '订单明细' },
                { key: 'users', label: '用户汇总' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                onClick={() => setViewMode(item.key)}
                className={`rounded px-3 py-1 text-xs font-medium transition ${
                  viewMode === item.key ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 统计卡：统一 USD 口径，按当前账户 Tab 展示（日报统计 Tab 无需重复展示） */}
      {mainTab !== 'daily' && (
      <div className={accountTab === 'real' ? 'grid gap-3 md:grid-cols-3 xl:grid-cols-6' : 'grid gap-3 md:grid-cols-4'}>
        <StatCard
          label="累计订单数"
          value={
            <>
              {stats.total.toLocaleString()}
              <span className="ml-1.5 text-xs font-normal text-slate-500">
                待触发 {stats.pendingCount}
              </span>
            </>
          }
          tone="blue"
          info="当前账户 Tab（真实/模拟）下已结束订单（已平仓/已撤销/已失效）总数，不含进行中订单与待触发条件单；待触发条件单（限价/定时）资金已冻结但未开仓，数量见副标。「总投注金额」含待触发委托本金。"
        />
        <StatCard
          label="总投注金额（USD）"
          value={fmtUsd(stats.investedUsd)}
          tone="green"
          info="上述订单的下单本金合计（USD，含赠金出资部分）；不随筛选条件变化。"
        />
        {accountTab === 'real' && (
          <StatCard
            label="总投注真实本金（USD·去除赠金）"
            value={fmtUsd(stats.realPrincipalUsd)}
            tone="green"
            info="上述订单中由用户真实余额出资的本金合计（USD，去除赠金出资）；下单时赠金最多出本金 80%，缺口由真实资金补足。仅真实账户 Tab 展示。"
          />
        )}
        <StatCard
          label={accountTab === 'real' ? '总盈亏（USD）' : '用户总盈亏（USD）'}
          value={fmtUsd(stats.netUsd)}
          tone={stats.netUsd >= 0 ? 'green' : 'red'}
          info="上述已平仓订单的用户盈亏合计（USD，已取消订单不产生盈亏）：正数 = 用户净盈利，负数 = 用户净亏损（平台盈亏方向相反）。"
        />
        {accountTab === 'real' && (
          <StatCard
            label="真实客损（USD·去除赠金）"
            value={fmtUsd(stats.customerLossUsd)}
            tone={stats.customerLossUsd >= 0 ? 'red' : 'green'}
            info="净口径：真实客损 = 亏损单真实资金扣减合计 − 盈利单盈利合计（USD，去除赠金出资），与账户级「累计入金 − 累计出金 − 可取金额」完全勾稽。正值 = 平台真实客损（用户真实资金净减少），负值 = 用户真实资金净增长（平台让利）。仅真实账户 Tab 展示。"
          />
        )}
        <StatCard
          label="胜率"
          value={
            <>
              {(stats.winRate * 100).toFixed(1)}%
              <span className="ml-1.5 text-xs font-normal text-slate-500">
                盈利 {stats.winCount} · 亏损 {stats.lossCount}
              </span>
            </>
          }
          tone="blue"
          info="胜率 = 盈利单数 ÷（盈利单数 + 亏损单数），平局单不计入分母；统计范围为当前账户 Tab 已平仓订单，不随筛选条件变化。"
        />
      </div>
      )}

      {/* 日报统计 Tab：真实订单按结算日聚合（报表对账基础数据）；模拟交易订单无需对账 */}
      {mainTab === 'daily' && (
      <SectionCard
        title="日报统计（按结算日）"
        extra={<span className="text-xs text-slate-400">对账口径：仅真实账户已平仓订单，按结算日切分，与筛选条件无关</span>}
      >
        <DataTable
          rows={dailyReport}
          rowKey={(row) => row.day}
          emptyText="暂无已结算订单"
          columns={[
            { key: 'day', title: '结算日', frozen: 'left', render: (row) => <span className="font-mono">{row.day}</span> },
            { key: 'count', title: '结算笔数', render: (row) => <span className="font-medium text-slate-950">{row.count.toLocaleString()} 笔</span> },
            { key: 'invest', title: '下单金额（USD）', render: (row) => fmtUsd(row.invest) },
            { key: 'realInvest', title: '真正下单金额（USD·去除赠金）', render: (row) => fmtUsd(row.realInvest) },
            {
              key: 'net',
              title: '交易盈亏（USD）',
              render: (row) => <span className={row.net > 0 ? 'text-emerald-700' : row.net < 0 ? 'text-rose-700' : 'text-slate-500'}>{fmtUsd(row.net)}</span>,
            },
            { key: 'customerLoss', title: '真实客损（USD·净口径）', render: (row) => <span className={row.customerLoss > 0 ? 'text-rose-700' : row.customerLoss < 0 ? 'text-emerald-700' : 'text-slate-500'}>{fmtUsd(row.customerLoss)}</span> },
            { key: 'winRate', title: '胜率', render: (row) => `${(row.winRate * 100).toFixed(1)}%` },
          ]}
        />
      </SectionCard>
      )}

      {mainTab !== 'daily' && (
      <SectionCard title={viewMode === 'orders' ? '历史交易订单' : '用户汇总'}>
        {/* 筛选工具行：独立一行，避免与视图切换挤在一起 */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
              value={timeRange}
              onChange={(event) => setTimeRange(event.target.value as TimeRange)}
            >
              {timeRangeOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            {accountTab === 'real' && (
              <select
                className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
                value={cycleFilter}
                onChange={(event) => setCycleFilter(event.target.value)}
              >
                <option value="all">全部周期</option>
                {cycleOptions.map((cycle) => (
                  <option key={cycle} value={cycle}>{cycle}</option>
                ))}
              </select>
            )}
            <input
              className="h-9 w-56 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500"
              placeholder="搜索订单号 / 用户 / 品种"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
              value={symbolFilter}
              onChange={(event) => setSymbolFilter(event.target.value)}
            >
              <option value="all">全部品种</option>
              {symbolOptions.map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
              value={tradeTypeFilter}
              onChange={(event) => setTradeTypeFilter(event.target.value as typeof tradeTypeFilter)}
            >
              <option value="all">全部方向</option>
              <option value="bull">看涨</option>
              <option value="bear">看跌</option>
            </select>
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
            >
              <option value="all">全部状态</option>
              <option value="trigger_pending">待触发</option>
              <option value="closed">已平仓</option>
              <option value="cancelled">已撤单</option>
              <option value="expired">已过期</option>
              <option value="failed">触发失败</option>
            </select>
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as typeof typeFilter)}
            >
              <option value="all">全部类型</option>
              <option value="market">市价</option>
              <option value="limit">限价</option>
              <option value="time">时间</option>
            </select>
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
              value={resultFilter}
              onChange={(event) => setResultFilter(event.target.value as typeof resultFilter)}
            >
              <option value="all">全部结果</option>
              <option value="win">盈利</option>
              <option value="loss">亏损</option>
              <option value="draw">平局</option>
            </select>
            {accountTab === 'real' && (
              <select
                className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
                value={fundFilter}
                onChange={(event) => setFundFilter(event.target.value as typeof fundFilter)}
              >
                <option value="all">全部出资</option>
                <option value="real_cash">纯真实资金</option>
                <option value="mixed">真实 + 赠金</option>
              </select>
            )}
            {filtered.length !== tabOrders.length && (
              <span className="text-xs text-slate-400">筛选出 {filtered.length}/{tabOrders.length} 条</span>
            )}
            {/* 报表导出：按当前筛选条件导出订单明细（与页面字段同源，供财务对账留档） */}
            <Button
              variant="ghost"
              onClick={() =>
                exportCsvTable(
                  `交易订单_${new Date().toISOString().slice(0, 10)}.csv`,
                  filtered.map((order) => ({
                    订单号: order.orderNo ?? `T${order.id}`,
                    用户ID: order.userId,
                    品种: order.stockCode,
                    方向: order.tradeType === 'bull' ? '看涨' : '看跌',
                    账户: order.accountType === 'real' ? '真实' : '模拟',
                    出资来源: order.fundSource,
                    真实本金: order.realCashPortion,
                    交易金额: order.investmentAmount,
                    盈亏: order.profitLoss,
                    结果: orderResultText[order.result],
                    状态: orderStatusText[order.status],
                    下单时间: order.createdAt,
                    结算时间: order.closeTime ?? '',
                  })),
                )
              }
            >
              导出 CSV
            </Button>
        </div>

        {/* 对账小计：当前筛选范围（分页前全量）的财务勾稽口径 */}
        <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <span className="font-medium text-slate-700">对账小计（当前筛选）</span>
          <span>订单 {recon.count.toLocaleString()} 笔（已结算 {recon.settledCount.toLocaleString()}）</span>
          <span>交易金额 <span className="font-medium text-slate-900">{fmtUsd(recon.invest)}</span></span>
          {accountTab === 'real' && (
            <span>真实本金 <span className="font-medium text-slate-900">{fmtUsd(recon.principal)}</span></span>
          )}
          <span>交易盈亏 <span className="font-medium text-emerald-700">{fmtUsd(recon.payout)}</span></span>
          <span>
            真实客损（去除赠金·净口径）{' '}
            <span className={recon.customerLoss > 0 ? 'font-medium text-rose-700' : 'font-medium'}>
              {fmtUsd(recon.customerLoss)}
            </span>
          </span>
        </div>
        {viewMode === 'orders' ? (
          <>
        <DataTable
          loading={loading}
          rows={pagedOrders}
          rowKey={(row) => row.id}
          emptyText="暂无历史订单"
          columns={
            accountTab === 'real'
              ? [
                  // 真实交易订单：字段对齐用户详情-交易订单，并补充返佣、资金拆分等信息
                  { key: 'id', title: '订单号', frozen: 'left', render: (order) => <span className="font-mono">{order.orderNo ?? `T${order.id}`}</span> },
                  { key: 'user', title: '用户', frozen: 'left', render: userCell },
                  {
                    key: 'platform',
                    title: '交易平台',
                    render: (order) => (
                      <StatusBadge tone={order.platform === 'web' ? 'blue' : order.platform === 'app' ? 'cyan' : 'slate'}>
                        {orderPlatformText(order)}
                      </StatusBadge>
                    ),
                  },
                  {
                    key: 'stock',
                    title: '标的',
                    render: (order) => (
                      <div>
                        <div className="font-medium text-slate-950">{order.stockCode}</div>
                        <div className="text-xs text-slate-500">{order.stockName}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'tradeType',
                    title: '方向',
                    render: (order) => (
                      <StatusBadge tone={order.tradeType === 'bull' ? 'red' : 'cyan'}>{order.tradeType === 'bull' ? '看涨' : '看跌'}</StatusBadge>
                    ),
                  },
                  {
                    key: 'orderType',
                    title: '类型 / 触发条件',
                    render: (order) => (
                      <div className="text-xs">
                        <div className="font-medium text-slate-800">{orderTypeText[order.orderType ?? 'market']}</div>
                        <div className="text-slate-500">{orderTriggerText(order)}</div>
                        {order.cancelReason ? (
                          <div className="text-[11px] text-rose-600">{orderCancelReasonText(order)}</div>
                        ) : null}
                      </div>
                    ),
                  },
                  { key: 'amount', title: '本金（USD）', render: amountCell },
                  {
                    key: 'profitRate',
                    title: '赔率',
                    render: (order) => (
                      <span className="font-mono text-xs text-slate-700">{Number(order.profitRate ?? 0).toFixed(0)}%</span>
                    ),
                  },
                  {
                    key: 'fundSplit',
                    title: '出资拆分',
                    render: (order) => (
                      <div className="text-xs">
                        <div className="text-blue-700">真实 {order.realCashPortion.toLocaleString()}</div>
                        <div className={order.bonusPortion > 0 ? 'text-violet-700' : 'text-slate-400'}>
                          {order.bonusPortion > 0 ? `赠金 ${order.bonusPortion.toLocaleString()}` : '无赠金出资'}
                        </div>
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
                    key: 'openClose',
                    title: '开仓/平仓价',
                    render: (order) => (
                      <div className="font-mono text-xs">
                        <div>开: {Number(order.openPrice).toFixed(4)}</div>
                        <div className="text-slate-500">平: {order.closePrice ? Number(order.closePrice).toFixed(4) : '-'}</div>
                      </div>
                    ),
                  },
                  { key: 'profitLoss', title: '盈亏', render: plCell },
                  {
                    key: 'realCashDeducted',
                    title: (
                      <>真实资金扣减 <InfoTip text="亏损订单中由用户真实资金（余额出资部分）承担的扣减金额。盈利单与无真实出资的订单不扣减；此口径是客损/返佣结算的基础（客损 = 亏损单真实资金扣减合计）。" /></>
                    ),
                    render: (order) =>
                      order.result === 'loss' && order.realCashPortion > 0 ? (
                        <span className="text-rose-700">-{formatUsdAmount(order.realCashPortion)}</span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      ),
                  },
                  {
                    key: 'bonusDeducted',
                    title: (
                      <>赠金扣减 <InfoTip text="亏损订单中由赠金出资部分承担的扣减金额，仅影响赠金余额、不涉及真实资金。赠金扣减不计入客损，归平台营销成本。" /></>
                    ),
                    render: (order) => (order.bonusDeducted > 0 ? <span className="text-rose-700">-{formatUsdAmount(order.bonusDeducted)}</span> : '-'),
                  },
                  {
                    key: 'flags',
                    title: '标记',
                    render: (order) => (
                      <div className="flex flex-col gap-1">
                        {order.priceStale && <StatusBadge tone="yellow">报价失效</StatusBadge>}
                        {order.manualSettled && <StatusBadge tone="violet">人工结算</StatusBadge>}
                        {!order.priceStale && !order.manualSettled && '-'}
                      </div>
                    ),
                  },
                  {
                    // 结算备注：人工结算时记录的真实情况（行情断链原因、核定说明）
                    key: 'remark',
                    title: '备注',
                    render: (order) => <span className="text-xs text-slate-600">{order.remark || '—'}</span>,
                  },
                  {
                    key: 'status',
                    title: '状态/结果',
                    render: (order) => (
                      <div className="flex flex-col gap-1">
                        <StatusBadge tone={statusTone[order.status]}>{orderStatusText[order.status]}</StatusBadge>
                        {order.status === 'closed' && <StatusBadge tone={resultTone[order.result]}>{orderResultText[order.result]}</StatusBadge>}
                      </div>
                    ),
                  },
                  {
                    key: 'time',
                    title: '开仓 / 平仓时间',
                    render: (order) => (
                      <div className="text-xs">
                        <div>{order.openTime || order.createdAt}</div>
                        <div className="text-slate-500">{order.closeTime ?? '-'}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'action',
                    title: '操作',
                    frozen: 'right',
                    render: (order) => (
                      <Button className="h-8 px-2 text-xs" onClick={() => setDetail(order)}>
                        详情
                      </Button>
                    ),
                  },
                ]
              : [
                  // 模拟交易订单：统一 USD 口径，不含资金来源 / 返佣等真实资金字段
                  { key: 'id', title: '订单号', frozen: 'left', render: (order) => <span className="font-mono">{order.orderNo ?? `T${order.id}`}</span> },
                  { key: 'user', title: '用户', frozen: 'left', render: userCell },
                  {
                    key: 'platform',
                    title: '交易平台',
                    render: (order) => (
                      <StatusBadge tone={order.platform === 'web' ? 'blue' : order.platform === 'app' ? 'cyan' : 'slate'}>
                        {orderPlatformText(order)}
                      </StatusBadge>
                    ),
                  },
                  {
                    key: 'stock',
                    title: '标的',
                    render: (order) => (
                      <div>
                        <div className="font-medium text-slate-950">{order.stockCode}</div>
                        <div className="text-xs text-slate-500">{order.stockName}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'tradeType',
                    title: '方向',
                    render: (order) => (
                      <StatusBadge tone={order.tradeType === 'bull' ? 'red' : 'cyan'}>{order.tradeType === 'bull' ? '看涨' : '看跌'}</StatusBadge>
                    ),
                  },
                  {
                    key: 'orderType',
                    title: '类型 / 触发条件',
                    render: (order) => (
                      <div className="text-xs">
                        <div className="font-medium text-slate-800">{orderTypeText[order.orderType ?? 'market']}</div>
                        <div className="text-slate-500">{orderTriggerText(order)}</div>
                        {order.cancelReason ? (
                          <div className="text-[11px] text-rose-600">{orderCancelReasonText(order)}</div>
                        ) : null}
                      </div>
                    ),
                  },
                  { key: 'amount', title: '本金（USD）', render: amountCell },
                  {
                    key: 'profitRate',
                    title: '赔率',
                    render: (order) => (
                      <span className="font-mono text-xs text-slate-700">{Number(order.profitRate ?? 0).toFixed(0)}%</span>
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
                    key: 'openClose',
                    title: '开仓/平仓价',
                    render: (order) => (
                      <div className="font-mono text-xs">
                        <div>开: {Number(order.openPrice).toFixed(4)}</div>
                        <div className="text-slate-500">平: {order.closePrice ? Number(order.closePrice).toFixed(4) : '-'}</div>
                      </div>
                    ),
                  },
                  { key: 'profitLoss', title: '盈亏（USD）', render: plCell },
                  {
                    key: 'status',
                    title: '状态/结果',
                    render: (order) => (
                      <div className="flex flex-col gap-1">
                        <StatusBadge tone={statusTone[order.status]}>{orderStatusText[order.status]}</StatusBadge>
                        {order.status === 'closed' && <StatusBadge tone={resultTone[order.result]}>{orderResultText[order.result]}</StatusBadge>}
                      </div>
                    ),
                  },
                  {
                    key: 'time',
                    title: '开仓 / 平仓时间',
                    render: (order) => (
                      <div className="text-xs">
                        <div>{order.openTime || order.createdAt}</div>
                        <div className="text-slate-500">{order.closeTime ?? '-'}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'remark',
                    title: '备注',
                    render: (order) => (
                      <div className="text-xs">
                        {order.manualSettled && <div><StatusBadge tone="violet">人工结算</StatusBadge></div>}
                        <span className={order.remark ? 'text-slate-600' : 'text-slate-400'}>{order.remark || '—'}</span>
                      </div>
                    ),
                  },
                  {
                    key: 'action',
                    title: '操作',
                    frozen: 'right',
                    render: (order) => (
                      <Button className="h-8 px-2 text-xs" onClick={() => setDetail(order)}>
                        详情
                      </Button>
                    ),
                  },
                ]
          }
        />
        <Pagination
          page={page}
          totalPages={totalPages}
          total={filtered.length}
          limit={limit}
          onPageChange={setPage}
          onLimitChange={setLimit}
        />
          </>
        ) : (
          /* 用户汇总：当前筛选范围按用户聚合（贡献排行 / 异常盈亏用户） */
          <DataTable
            rows={userSummary}
            rowKey={(row) => row.userId}
            emptyText="暂无数据"
            columns={[
              {
                key: 'user',
                title: '用户',
                frozen: 'left',
                render: (row) => (
                  <button type="button" className="text-left" onClick={() => navigate(`/users/${row.userId}`)}>
                    <div className="font-medium text-slate-950 hover:text-blue-700">{userById.get(row.userId)?.nickname ?? `UID ${row.userId}`}</div>
                    <div className="text-xs text-slate-500">UID {row.userId}</div>
                  </button>
                ),
              },
              { key: 'count', title: '订单数', render: (row) => <span className="font-medium text-slate-950">{row.count.toLocaleString()} 笔</span> },
              { key: 'invest', title: '总投注（USD）', render: (row) => fmtUsd(row.invest) },
              {
                key: 'net',
                title: '用户净盈亏（USD）',
                render: (row) => (
                  <span className={row.net > 0 ? 'font-medium text-emerald-700' : row.net < 0 ? 'font-medium text-rose-700' : 'text-slate-500'}>
                    {fmtUsd(row.net)}
                  </span>
                ),
              },
              { key: 'winRate', title: '胜率', render: (row) => `${(row.winRate * 100).toFixed(1)}%` },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (row) => (
                  <Button className="h-8 px-2 text-xs" onClick={() => navigate(`/users/${row.userId}`)}>
                    用户详情
                  </Button>
                ),
              },
            ]}
          />
        )}
      </SectionCard>
      )}

      <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        口径说明：本页为历史交易订单查询（已平仓 / 已取消）；进行中订单的实时结算监控已拆分至「交易监控」模块；
        顶部统计与金额统一以 USD 结算展示（平台账户统一 USD 单币种记账）；总投注真实本金去除赠金出资部分；真实客损为净口径 = 亏损单真实资金扣减合计 − 盈利单盈利合计，与账户级「累计入金 − 累计出金 − 可取金额」勾稽一致，正值 = 平台真实客损、负值 = 用户真实资金净增长（赠金扣减不涉及真实资金、不参与勾稽）；
        时间筛选按订单开仓时间；日报统计为独立 Tab，仅统计真实账户已平仓订单并按结算日切分（模拟交易订单无需对账）；
        真实订单携带返佣结算周期号（R2026Wxx），与「返佣管理」按周期汇总的客损返佣对账勾稽；
        订单详情提供关联结算流水核对入口；对账数据导出由服务端报表接口承担，页面不做本地导出。
      </div>

      {detail && (
        <Modal title={`订单详情 ${detail.orderNo ?? `T${detail.id}`}`} onClose={() => setDetail(null)} widthClass="max-w-lg">
          <div className="divide-y divide-slate-100">
            <InfoField label="用户" value={`${userById.get(detail.userId)?.nickname ?? ''}（UID ${detail.userId}）`} />
            <InfoField label="账户类型" value={detail.accountType === 'real' ? '真实账户' : '模拟账户（USD 计价）'} />
            <InfoField label="交易平台" value={orderPlatformText(detail)} />
            <InfoField label="标的" value={`${detail.stockCode} · ${detail.stockName}`} />
            <InfoField label="方向 / 盈利率" value={`${detail.tradeType === 'bull' ? '看涨' : '看跌'} · ${detail.profitRate}%`} />
            <InfoField label="订单类型" value={orderTypeText[detail.orderType ?? 'market']} />
            <InfoField label="触发条件" value={orderTriggerText(detail)} />
            <InfoField label="触发时间" value={detail.triggeredAt ? formatApiTime(detail.triggeredAt) : '—'} />
            {detail.cancelledAt ? (
              <InfoField
                label="撤单/过期"
                value={`${formatApiTime(detail.cancelledAt)} · ${orderCancelReasonText(detail)}`}
              />
            ) : null}
            {detail.failReason ? <InfoField label="失败原因" value={detail.failReason} /> : null}
            {detail.accountType === 'real' ? (
              <>
                <InfoField label="本金（USD）" value={formatUsdAmount(detail.investmentAmount)} />
                <InfoField label="出资拆分" value={`真实 ${detail.realCashPortion.toLocaleString()} + 赠金 ${detail.bonusPortion.toLocaleString()}`} />
                <InfoField label="真实资金扣减" value={detail.result === 'loss' && detail.realCashPortion > 0 ? `-${formatUsdAmount(detail.realCashPortion)}` : '无'} />
                <InfoField label="赠金扣减" value={detail.bonusDeducted > 0 ? `-${formatUsdAmount(detail.bonusDeducted)}` : '无'} />
              </>
            ) : (
              <InfoField label="本金" value={fmtUsd(detail.investmentAmount)} />
            )}
            <InfoField label={`本金（${detail.displayCurrency || '本币'}参考）`} value={formatOrderLocalApprox(detail.investmentAmount, detail) || '-'} />
            <InfoField label="开仓价" value={Number(detail.openPrice).toFixed(6)} />
            <InfoField label="平仓价" value={detail.closePrice ? Number(detail.closePrice).toFixed(6) : '-'} />
            <InfoField
              label="盈亏"
              value={`${detail.profitLoss > 0 ? '+' : ''}${fmtUsd(detail.profitLoss)}`}
              tone={detail.profitLoss > 0 ? 'success' : detail.profitLoss < 0 ? 'danger' : undefined}
            />
            <InfoField
              label={`盈亏（${detail.displayCurrency || '本币'}参考）`}
              value={formatOrderLocalApprox(detail.profitLoss, detail) || '-'}
              tone={detail.profitLoss > 0 ? 'success' : detail.profitLoss < 0 ? 'danger' : undefined}
            />
            <InfoField label="时长" value={`${detail.durationSeconds >= 60 ? `${Math.round(detail.durationSeconds / 60)} 分钟` : `${detail.durationSeconds} 秒`}`} />
            <InfoField label="开仓 / 平仓时间" value={`${detail.openTime || '-'} / ${detail.closeTime || '-'}`} />
            <InfoField label="报价状态" value={detail.priceStale ? '报价失效（以最后有效价位结算，不延期不回退）' : '正常'} />
            <InfoField
              label="结算方式"
              value={detail.manualSettled ? `人工结算${detail.remark ? `（${detail.remark}）` : ''}` : '行情自动结算'}
              tone={detail.manualSettled ? 'warning' : undefined}
            />
            {detail.accountType === 'real' && (
              <InfoField label="返佣结算周期" value={settlementCycleOf(detail.openTime || detail.createdAt)} />
            )}
            {/* 关联结算流水：财务对账核心动作——核对订单盈亏与资金流水一致性（GET /admin/fund-flows） */}
            <div className="px-3 py-2.5">
              <div className="mb-1.5 text-xs font-medium text-slate-600">关联结算流水（财务对账）</div>
              {relatedFlows.length === 0 ? (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                  未查询到该订单的盈亏结算流水，对账时请人工核查。
                </div>
              ) : (
                <div className="space-y-1.5">
                  {relatedFlows.map((flow) => (
                    <div key={flow.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-1.5 text-xs">
                      <span className="font-mono text-slate-700">{flow.flowNo ?? `F${flow.id}`}</span>
                      <span className="text-slate-600">{relatedFlowBizText(flow.bizType)}</span>
                      <span className={flow.direction === 'in' ? 'text-emerald-700' : 'text-rose-700'}>
                        {flow.direction === 'in' ? '+' : '-'}
                        {formatUsdAmount(flow.amount)}
                      </span>
                      <span className={flow.status === 1 ? 'text-slate-500' : 'text-amber-600'}>
                        {flow.status === 1 ? '已入账' : flow.status === 0 ? '处理中' : '失败'}
                      </span>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="text-xs font-medium text-blue-700 hover:underline"
                    onClick={() => navigate(`/assets/fund-flows?ref=${encodeURIComponent(detail.orderNo ?? `T${detail.id}`)}`)}
                  >
                    前往资金明细核对 →
                  </button>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
