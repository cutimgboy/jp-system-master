import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { apiClient, extractData } from '../../utils/api';
import { exportCsvTable } from '../../utils/exportCsv';
import { Button, DataTable, InfoTip, Pagination, StatusBadge } from '../../components/AdminUI';
import {
  formatLocalApprox,
  formatUsdPrimary,
  mapApiOrder,
  type MockOrder,
  type MockUser,
} from '../../mock/userManagement';
import { isInUserTradingDay } from '../../utils/tradingDay';

/** 金额单元格：USD 主行 + 用户本币换算参考行（平台账户统一 USD 单币种记账） */
function AssetCell({ vnd, user, strong }: { vnd: number; user: MockUser; strong?: boolean }) {
  const local = formatLocalApprox(vnd, user.profile.nationality);
  return (
    <div>
      <div className={strong ? 'font-semibold text-slate-950' : 'text-slate-800'}>{formatUsdPrimary(vnd)}</div>
      {local && <div className="text-xs text-slate-500">{local}</div>}
    </div>
  );
}

function OverviewCard({ label, usd, sub, info }: { label: string; usd: number; sub?: string; info?: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3">
      <div className="mb-1.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
        {label}
        {info && <InfoTip text={info} />}
      </div>
      <div className="text-base font-semibold text-slate-950">{formatUsdPrimary(usd)}</div>
      <div className="mt-0.5 text-xs text-slate-500">{sub ?? '客户真实账户口径，USD 单币种记账'}</div>
    </div>
  );
}

export function AssetOverview() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<MockUser[]>([]);
  const [orders, setOrders] = useState<MockOrder[]>([]);
  // 累计返佣额度：后端结算单口径（已发放合计），接口不可用时回退订单计算
  const [rebatePaidTotal, setRebatePaidTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [nationalityFilter, setNationalityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | '1' | '0'>('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const loadData = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const [usersRes, ordersRes, rebateSummaryRes] = await Promise.all([
        apiClient.get('/admin/users', { params: { page: 1, limit: 100 } }),
        apiClient.get('/admin/orders', { params: { limit: 100 } }),
        apiClient.get('/admin/rebates/summary').catch(() => null),
      ]);
      if (rebateSummaryRes) {
        const summary = extractData<{ paidTotal?: number }>(rebateSummaryRes);
        setRebatePaidTotal(typeof summary?.paidTotal === 'number' ? summary.paidTotal : null);
      } else {
        setRebatePaidTotal(null);
      }
      const usersPayload = extractData<{ records?: MockUser[] }>(usersRes);
      const records = Array.isArray(usersPayload?.records)
        ? usersPayload.records
        : Array.isArray(usersPayload)
          ? usersPayload
          : [];
      const ordersPayload = extractData<{ orders?: MockOrder[] }>(ordersRes);
      const orderList = Array.isArray(ordersPayload?.orders) ? ordersPayload.orders : [];
      setUsers(records);
      setOrders(orderList.map((item: Record<string, any>) => mapApiOrder(item)));
    } catch {
      // 接口失败：展示空态（不回退本地演示数据），可手动刷新重试
      setUsers([]);
      setOrders([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // 实时跟随结算：订单结算调整资产后 10s 内自动同步（页面隐藏时暂停）
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadData(true);
    }, 10000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totals = useMemo(() => {
    // 仅统计客户真实账户数据；平台账户统一 USD 单币种记账，直接按 USD 汇总
    const sumUsd = (pick: (u: MockUser) => number) =>
      users.reduce((acc, u) => acc + Math.max(pick(u), 0), 0);

    // 「今日」口径：按各订单所属用户国家时区的交易日（本地 00:00–24:00）归日，
    // 跨过该用户本地 24:00 归入下一交易日重新计算（与用户详情页今日盈亏同口径）
    const todayRealOrders = orders.filter(
      (o) =>
        o.accountType === 'real' &&
        o.status !== 'cancelled' &&
        isInUserTradingDay(o.createdAt, o.userCountry),
    );
    // 今日盈亏/客损按平仓时间（closeTime）归日：昨日下单、今日平仓的订单计入今日
    const todayClosed = orders.filter(
      (o) =>
        o.accountType === 'real' &&
        o.status === 'closed' &&
        isInUserTradingDay(o.closeTime, o.userCountry),
    );

    return {
      net: sumUsd((u) => Number(u.realAccount.balance) + Number(u.realAccount.bonusUnlocked)),
      withdrawable: sumUsd((u) => Number(u.realAccount.balance) - Number(u.realAccount.frozenBalance)),
      available: sumUsd((u) => Number(u.realAccount.balance)),
      totalDeposit: sumUsd((u) => Number(u.realAccount.totalDeposit)),
      totalWithdrawal: sumUsd((u) => Number(u.realAccount.totalWithdrawal)),
      bonusUnlocked: sumUsd((u) => Number(u.realAccount.bonusUnlocked)),
      bonusGranted: sumUsd((u) => Number(u.realAccount.bonusUnlocked) + Number(u.realAccount.bonusFrozen) + Number(u.realAccount.bonusDeducted)),
      // 累计返佣额度：优先取返佣周结算单已发放合计；无结算数据时回退订单客损额度计算
      rebate:
        rebatePaidTotal != null
          ? rebatePaidTotal
          : orders
              .filter((o) => o.accountType === 'real' && o.status === 'closed')
              .reduce((acc, o) => acc + o.rebateAmount, 0),
      todayVolume: todayRealOrders.reduce((acc, o) => acc + o.investmentAmount, 0),
      todayPnl: todayClosed.reduce((acc, o) => acc + o.profitLoss, 0),
      // 今日客损（净口径）：亏损单真实资金扣减 − 盈利单盈利，与账户余额变动勾稽（真实资金净变化取反）
      todayCustomerLoss:
        todayClosed.filter((o) => o.result === 'loss').reduce((acc, o) => acc + o.realCashPortion, 0) -
        todayClosed.filter((o) => o.result === 'win').reduce((acc, o) => acc + o.profitLoss, 0),
      todayOrderCount: todayRealOrders.length,
    };
  }, [users, orders, rebatePaidTotal]);

  const rows = useMemo(
    () =>
      [...users]
        .sort(
          (a, b) =>
            Number(b.realAccount.balance) + Number(b.realAccount.bonusUnlocked) -
            (Number(a.realAccount.balance) + Number(a.realAccount.bonusUnlocked)),
        )
        .filter((u) => {
          if (nationalityFilter !== 'all' && (u.profile.nationality || '—') !== nationalityFilter) return false;
          if (statusFilter !== 'all' && String(u.status) !== statusFilter) return false;
          if (!keyword.trim()) return true;
          const text = keyword.trim().toLowerCase();
          return u.id.toString().includes(text) || u.nickname.toLowerCase().includes(text) || u.phone.includes(text);
        }),
    [users, nationalityFilter, statusFilter, keyword],
  );

  // 筛选变化后回到第一页
  useEffect(() => {
    setPage(1);
  }, [nationalityFilter, statusFilter, keyword, limit]);

  const totalPages = Math.max(Math.ceil(rows.length / limit), 1);
  const pagedRows = useMemo(
    () => rows.slice((page - 1) * limit, page * limit),
    [rows, page, limit],
  );

  const nationalityOptions = useMemo(
    () => Array.from(new Set(users.map((u) => u.profile.nationality || '—'))),
    [users],
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <OverviewCard
          label="总净值"
          usd={totals.net}
          sub="真实余额 + 已解锁赠金"
          info="各客户真实账户（余额 + 已解锁赠金）求和（USD，单账户负值按 0 计）。含冻结资金与已解锁赠金，赠金计入净值但不可出金。"
        />
        <OverviewCard
          label="总可取金额"
          usd={totals.withdrawable}
          sub="真实余额 - 冻结资金"
          info="各客户真实账户（余额 − 冻结资金）求和（USD），即满足出金条件的资金；同时是赠金解锁的抵押基数（可取金额 × 4 = 赠金解锁上限）。"
        />
        <OverviewCard
          label="总可用余额"
          usd={totals.available}
          sub="真实账户可用余额"
          info="各客户真实账户余额（balance）直接求和（USD），未扣除冻结资金，不含赠金与模拟账户。"
        />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <OverviewCard
          label="累计入金"
          usd={totals.totalDeposit}
          sub="入金审核通过入账合计"
          info="各客户真实账户累计入金合计（USD）：入金审核通过入账与后台入金补录均计入，入金取消/冲正时同步扣减。"
        />
        <OverviewCard
          label="累计出金"
          usd={totals.totalWithdrawal}
          sub="出金审核通过打款合计"
          info="各客户真实账户累计出金合计（USD）：出金审核通过打款时计入，拒绝/撤回的申请不计入。"
        />
        <OverviewCard
          label="累计净入金"
          usd={totals.totalDeposit - totals.totalWithdrawal}
          sub="累计入金 - 累计出金"
          info="累计入金 − 累计出金（USD），不含赠金与交易盈亏对余额的影响。"
        />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <OverviewCard
          label="已解锁赠金"
          usd={totals.bonusUnlocked}
          sub="计入净值，不可出金"
          info="各客户真实账户已解锁赠金合计（USD）。可参与交易（单笔最多出本金 80%），计入净值但不可出金。"
        />
        <OverviewCard
          label="累计发放赠金"
          usd={totals.bonusGranted}
          sub="已解锁 + 冻结 + 已扣除"
          info="已解锁 + 冻结中 + 累计已扣赠金之和（USD）；尚未达标的待解锁赠金不计入。"
        />
        <OverviewCard
          label="累计返佣额度"
          usd={totals.rebate}
          sub="已发放返佣合计（周结算单口径，USD）"
          info="优先取返佣周结算单「已发放」单据的返佣金额合计（USD）；无结算数据时回退按真实账户已平仓订单的客损额度计算。"
        />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <OverviewCard
          label="今日交易额度"
          usd={totals.todayVolume}
          sub={`今日 ${totals.todayOrderCount} 笔真实订单下单本金`}
          info="今日真实账户订单的下单本金合计（USD，含赠金出资），已取消订单不计入；「今日」按各订单所属用户国家时区的交易日（本地 00:00–24:00）归日。"
        />
        <OverviewCard
          label="今日交易盈亏"
          usd={totals.todayPnl}
          sub={totals.todayPnl < 0 ? '今日已平仓订单净亏损' : '今日已平仓订单净盈利'}
          info="今日已平仓真实订单的用户盈亏合计（USD，按平仓时间归日，跨日平仓计入平仓日）；正数为用户净盈利，负数为用户净亏损。"
        />
        <OverviewCard
          label="今日客损"
          usd={totals.todayCustomerLoss}
          sub="亏损单真实扣减 − 盈利单盈利（净口径）"
          info="今日已平仓真实订单的真实客损净口径（USD）：亏损单真实资金扣减合计 − 盈利单盈利合计（去除赠金出资），与用户账户「累计入金 − 累计出金 − 可取金额」的余额变动勾稽一致。正值 = 平台真实客损（用户真实资金净减少），负值 = 用户真实资金净增长（平台让利）。"
        />
      </div>

      <DataTable
        loading={loading}
        rows={pagedRows}
        rowKey={(row) => row.id}
        emptyText="暂无用户资产"
        toolbar={
          <>
            <input
              className="h-9 w-64 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500"
              placeholder="搜索 UID / 昵称 / 手机号"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
              value={nationalityFilter}
              onChange={(event) => setNationalityFilter(event.target.value)}
            >
              <option value="all">全部国籍</option>
              {nationalityOptions.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
            >
              <option value="all">全部状态</option>
              <option value="1">正常</option>
              <option value="0">已禁用</option>
            </select>
            {rows.length !== users.length && (
              <span className="text-xs text-slate-400">筛选出 {rows.length}/{users.length} 人</span>
            )}
            <Button onClick={() => void loadData()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
            {/* 报表导出：按当前筛选导出用户资产明细（四项资产+赠金台账，供财务对账） */}
            <Button
              onClick={() =>
                exportCsvTable(
                  `资产总览_${new Date().toISOString().slice(0, 10)}.csv`,
                  rows.map((user) => ({
                    UID: user.id,
                    用户: user.nickname,
                    手机号: user.phone,
                    国家地区: user.profile.nationality ?? '未知',
                    状态: user.status === 1 ? '正常' : '已禁用',
                    实际余额: user.realAccount.balance,
                    冻结金额: user.realAccount.frozenBalance,
                    赠金余额: user.realAccount.bonusUnlocked,
                    累计入金: user.realAccount.totalDeposit,
                    累计出金: user.realAccount.totalWithdrawal,
                    累计客损去除赠金:
                      user.realAccount.totalDeposit -
                      user.realAccount.totalWithdrawal -
                      (user.realAccount.balance - user.realAccount.frozenBalance),
                    累计盈亏: user.realAccount.totalProfit,
                    累计亏损: user.realAccount.totalLoss,
                    冻结赠金: user.realAccount.bonusFrozen,
                    待解锁赠金: user.realAccount.bonusPending,
                    已扣赠金: user.realAccount.bonusDeducted,
                    模拟余额: user.demoAccount.balance,
                  })),
                )
              }
            >
              导出 CSV
            </Button>
          </>
        }
        columns={[
          { key: 'id', title: 'UID', frozen: 'left', render: (u) => <span className="font-mono">{u.id}</span> },
          {
            key: 'user',
            title: '用户',
            frozen: 'left',
            render: (u) => (
              <button type="button" className="text-left" onClick={() => navigate(`/users/${u.id}`)}>
                <div className="font-medium text-slate-950 hover:text-blue-700">{u.nickname}</div>
                <div className="text-xs text-slate-500">{u.phone}</div>
              </button>
            ),
          },
          { key: 'nationality', title: '国籍', render: (u) => u.profile.nationality || '—' },
          { key: 'net', title: '净值', render: (u) => <AssetCell vnd={Number(u.realAccount.balance) + Number(u.realAccount.bonusUnlocked)} user={u} strong /> },
          { key: 'withdrawable', title: '可取金额', render: (u) => <AssetCell vnd={Number(u.realAccount.balance) - Number(u.realAccount.frozenBalance)} user={u} /> },
          { key: 'balance', title: '可用余额', render: (u) => <AssetCell vnd={Number(u.realAccount.balance)} user={u} /> },
          { key: 'frozen', title: '冻结资金', render: (u) => <AssetCell vnd={Number(u.realAccount.frozenBalance)} user={u} /> },
          { key: 'bonusUnlocked', title: '已解锁赠金', render: (u) => <AssetCell vnd={Number(u.realAccount.bonusUnlocked)} user={u} /> },
          { key: 'bonusFrozen', title: '冻结赠金', render: (u) => <AssetCell vnd={Number(u.realAccount.bonusFrozen)} user={u} /> },
          { key: 'deposit', title: '累计入金', render: (u) => <AssetCell vnd={Number(u.realAccount.totalDeposit)} user={u} /> },
          { key: 'withdraw', title: '累计出金', render: (u) => <AssetCell vnd={Number(u.realAccount.totalWithdrawal)} user={u} /> },
          {
            key: 'customerLoss',
            title: '累计客损（去除赠金）',
            render: (u) => {
              const loss =
                Number(u.realAccount.totalDeposit) -
                Number(u.realAccount.totalWithdrawal) -
                (Number(u.realAccount.balance) - Number(u.realAccount.frozenBalance));
              const local = formatLocalApprox(loss, u.profile.nationality);
              return (
                <div>
                  <div className={`font-medium ${loss > 0 ? 'text-rose-700' : loss < 0 ? 'text-emerald-700' : 'text-slate-800'}`}>
                    {formatUsdPrimary(loss)}
                  </div>
                  {local && <div className="text-xs text-slate-500">{local}</div>}
                </div>
              );
            },
          },
          { key: 'demo', title: '模拟余额（USD）', render: (u) => <span className="text-slate-800">{formatUsdPrimary(Number(u.demoAccount.balance))}</span> },
          {
            key: 'status',
            title: '账号状态',
            render: (u) => <StatusBadge tone={u.status === 1 ? 'green' : 'red'}>{u.status === 1 ? '正常' : '已禁用'}</StatusBadge>,
          },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (u) => (
              <button type="button" className="text-xs font-medium text-blue-700 hover:underline" onClick={() => navigate(`/users/${u.id}`)}>
                资产详情
              </button>
            ),
          },
        ]}
      />

      <Pagination
        page={page}
        totalPages={totalPages}
        total={rows.length}
        limit={limit}
        onPageChange={setPage}
        onLimitChange={setLimit}
      />

      <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        口径说明：顶部卡片仅统计客户真实账户数据（平台账户统一 USD 单币种记账）；净值 = 可用余额 + 冻结资金 + 已解锁赠金；可取金额 = 可用余额 - 冻结资金；赠金计入净值但不可出金；模拟账户以 USD 独立统计，不与真实资金汇总；「今日」按各订单所属用户国家时区的交易日归日（本地 00:00–24:00）。表格中本币行仅为按用户国籍汇率换算的参考展示。
      </div>
    </div>
  );
}
