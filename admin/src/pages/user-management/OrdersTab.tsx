import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, DataTable, InfoTip, Modal, StatCard, StatusBadge } from '../../components/AdminUI';
import { InfoField, SectionCard } from './shared';
import { apiClient, extractData } from '../../utils/api';
import {
  formatApiTime,
  formatOrderLocalApprox,
  formatUsdAmount,
  mapApiOrder,
  orderCancelReasonText,
  orderResultText,
  orderStatusText,
  orderPlatformText,
  orderTriggerText,
  orderTypeText,
  type MockOrder,
  type MockUser,
} from '../../mock/userManagement';

const resultTone: Record<MockOrder['result'], 'yellow' | 'green' | 'red' | 'slate'> = {
  pending: 'yellow',
  win: 'green',
  loss: 'red',
  draw: 'slate',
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

export function OrdersTab({ user }: { user: MockUser }) {
  const [orders, setOrders] = useState<MockOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [accountTab, setAccountTab] = useState<'real' | 'demo'>('real');
  const [resultFilter, setResultFilter] = useState<'all' | MockOrder['result']>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'market' | 'limit' | 'time'>('all');
  const [detail, setDetail] = useState<MockOrder | null>(null);
  // 首次加载后若当前账户 Tab 无订单、另一账户有订单，自动切到有数据的一侧（避免误以为无订单）
  const autoSwitchRef = useRef(true);

  useEffect(() => {
    void fetchOrders();
    // 实时跟随结算：订单结算后 8s 内自动同步（页面隐藏时暂停）
    const timer = window.setInterval(() => {
      if (!document.hidden) void fetchOrders(true);
    }, 8000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const fetchOrders = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      // 历史订单 + 待触发条件单分两次拉取：单次最多 100 条，用户订单量大时待触发单会被挤出
      const [historyRes, pendingRes] = await Promise.all([
        apiClient.get('/admin/orders', { params: { userId: user.id, limit: 100 } }),
        apiClient.get('/admin/orders', { params: { userId: user.id, status: 'trigger_pending', limit: 100 } }),
      ]);
      const history = extractData<{ orders?: MockOrder[] }>(historyRes);
      const pending = extractData<{ orders?: MockOrder[] }>(pendingRes);
      const merged = new Map<number, MockOrder>();
      (Array.isArray(history?.orders) ? history.orders : Array.isArray(history) ? history : []).forEach((item) =>
        merged.set(Number(item.id), item),
      );
      (Array.isArray(pending?.orders) ? pending.orders : []).forEach((item) => merged.set(Number(item.id), item));
      const list = Array.from(merged.values());
      // 有真实数据时映射展示；接口可用但无订单时不回退演示数据（避免误展示他人订单）
      const mapped = list.length ? list.map((item: Record<string, any>) => mapApiOrder(item)) : [];
      setOrders(mapped);
      if (autoSwitchRef.current && mapped.length > 0) {
        autoSwitchRef.current = false;
        const hasReal = mapped.some((item) => item.accountType === 'real');
        const hasDemo = mapped.some((item) => item.accountType === 'demo');
        if (!hasReal && hasDemo) setAccountTab('demo');
        else if (!hasDemo && hasReal) setAccountTab('real');
      }
    } catch {
      // 接口异常时展示空态，绝不回退静态演示数据（避免误展示他人订单）
      if (!silent) setOrders([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const [cancellingId, setCancellingId] = useState<number | null>(null);
  /** 后台撤销待触发条件单（仅 trigger_pending，写 cancel_reason='admin'） */
  const handleAdminCancel = async (order: MockOrder) => {
    if (!window.confirm('确认撤销该待触发条件单吗？撤销后将全额解冻冻结资金。')) return;
    setCancellingId(order.id);
    try {
      await apiClient.post(`/admin/orders/${order.id}/cancel`);
      setDetail(null);
      await fetchOrders(true);
    } catch {
      window.alert('撤单失败，请稍后重试');
    } finally {
      setCancellingId(null);
    }
  };

  /** 各账户 Tab 的订单数量（条件单也会计入，便于发现模拟账户下的待触发单） */
  const accountCounts = useMemo(() => {
    return orders.reduce(
      (acc, order) => {
        if (order.accountType === 'real') acc.real += 1;
        else acc.demo += 1;
        return acc;
      },
      { real: 0, demo: 0 },
    );
  }, [orders]);

  const tabOrders = useMemo(
    () => orders.filter((order) => order.accountType === accountTab),
    [orders, accountTab],
  );

  const filtered = useMemo(
    () =>
      tabOrders.filter((order) => {
        if (resultFilter !== 'all' && order.result !== resultFilter) return false;
        if (typeFilter !== 'all' && (order.orderType ?? 'market') !== typeFilter) return false;
        return true;
      }),
    [tabOrders, resultFilter, typeFilter],
  );

  // 按当前账户 Tab 统计：盈利/亏损额度按结算结果汇总
  const stats = useMemo(() => {
    const closed = tabOrders.filter((order) => order.status === 'closed');
    const wins = closed.filter((order) => order.result === 'win');
    const losses = closed.filter((order) => order.result === 'loss');
    const profit = wins.reduce((sum, order) => sum + Number(order.profitLoss || 0), 0);
    const loss = losses.reduce((sum, order) => sum + Math.abs(Number(order.profitLoss || 0)), 0);
    return {
      total: tabOrders.length,
      winCount: wins.length,
      lossCount: losses.length,
      net: closed.reduce((sum, order) => sum + Number(order.profitLoss || 0), 0),
      profit,
      loss,
    };
  }, [tabOrders]);

  // 累计客损（账户级勾稽口径）：累计入金 − 累计出金 − 当前可取金额，
  // 等价于「亏损单真实资金扣减合计 − 盈利单盈利合计」，与账户余额变动完全勾稽（真实客损 = 可取与入金差值的反向）
  const accountCustomerLoss =
    Number(user.realAccount.totalDeposit) -
    Number(user.realAccount.totalWithdrawal) -
    (Number(user.realAccount.balance) - Number(user.realAccount.frozenBalance));

  const fmtDuration = (seconds: number) => (seconds >= 60 ? `${Math.round(seconds / 60)} 分钟` : `${seconds} 秒`);

  /** 本金单元格：USD 主展示 + 用户国家币种换算参考行（后端下发汇率，无信息时不显示） */
  const amountCell = (order: MockOrder) => {
    const approx = formatOrderLocalApprox(order.investmentAmount, order);
    return (
      <div className="text-xs">
        <div>{formatUsdAmount(order.investmentAmount)}</div>
        {approx && <div className="mt-0.5 text-slate-500">{approx}</div>}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-md border border-slate-200 bg-white p-1">
        {(
          [
            { key: 'real', label: '真实账户' },
            { key: 'demo', label: '模拟账户' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => setAccountTab(tab.key)}
            className={`rounded px-4 py-1.5 text-sm font-medium transition ${
              accountTab === tab.key ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
            <span className="ml-1 text-xs opacity-80">({tab.key === 'real' ? accountCounts.real : accountCounts.demo})</span>
          </button>
        ))}
      </div>

      {accountTab === 'real' ? (
        <div className="grid gap-3 md:grid-cols-4 xl:grid-cols-7">
          <StatCard label="总交易笔数" info="当前筛选范围内该账户已结算的交易订单总笔数（不含已取消订单）。" value={stats.total.toLocaleString()} tone="blue" />
          <StatCard label="盈利笔数" info="结算结果为盈利的订单笔数。" value={stats.winCount.toLocaleString()} tone="green" />
          <StatCard label="亏损笔数" info="结算结果为亏损的订单笔数。" value={stats.lossCount.toLocaleString()} tone="red" />
          <StatCard label="总盈亏" info="盈利额度 − 亏损额度的净额，正值绿色、负值红色展示。" value={formatUsdAmount(stats.net)} tone={stats.net >= 0 ? 'green' : 'red'} />
          <StatCard label="盈利额度" info="所有盈利订单的盈利金额合计。" value={formatUsdAmount(stats.profit)} tone="green" />
          <StatCard label="亏损额度" info="所有亏损订单的亏损金额合计（绝对值）。" value={formatUsdAmount(stats.loss)} tone="red" />
          <StatCard
            label="累计客损（去除赠金）"
            info="账户级勾稽口径：累计客损 = 累计入金 − 累计出金 − 当前可取金额，等价于「亏损单真实资金扣减合计 − 盈利单盈利合计」，与账户余额变动完全勾稽。正值 = 平台真实客损（用户真实资金净减少），负值 = 用户真实资金净增长（平台让利）；含后台调账影响。"
            value={formatUsdAmount(accountCustomerLoss)}
            tone={accountCustomerLoss >= 0 ? 'red' : 'green'}
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
          <StatCard label="总交易笔数" info="当前筛选范围内该账户已结算的交易订单总笔数（不含已取消订单）。" value={stats.total.toLocaleString()} tone="blue" />
          <StatCard label="盈利笔数" info="结算结果为盈利的订单笔数。" value={stats.winCount.toLocaleString()} tone="green" />
          <StatCard label="亏损笔数" info="结算结果为亏损的订单笔数。" value={stats.lossCount.toLocaleString()} tone="red" />
          <StatCard label="总盈亏" info="盈利额度 − 亏损额度的净额，正值绿色、负值红色展示。" value={formatUsdAmount(stats.net)} tone={stats.net >= 0 ? 'green' : 'red'} />
          <StatCard label="盈利额度" info="所有盈利订单的盈利金额合计。" value={formatUsdAmount(stats.profit)} tone="green" />
          <StatCard label="亏损额度" info="所有亏损订单的亏损金额合计（绝对值）。" value={formatUsdAmount(stats.loss)} tone="red" />
        </div>
      )}

      <SectionCard
        title="交易订单"
        extra={
          <div className="flex flex-wrap items-center gap-2">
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
              onChange={(event) => setResultFilter(event.target.value as 'all' | MockOrder['result'])}
            >
              <option value="all">全部结果</option>
              <option value="win">盈利</option>
              <option value="loss">亏损</option>
              <option value="draw">平局</option>
              <option value="pending">待结算</option>
            </select>
          </div>
        }
      >
        <DataTable
          loading={loading}
          rows={filtered}
          rowKey={(row) => row.id}
          emptyText="暂无交易订单"
          columns={[
            { key: 'id', title: '订单号', frozen: 'left', render: (order) => <span className="font-mono">{order.orderNo ?? `T${order.id}`}</span> },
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
                <StatusBadge tone={order.tradeType === 'bull' ? 'red' : 'cyan'}>
                  {order.tradeType === 'bull' ? '看涨' : '看跌'}
                </StatusBadge>
              ),
            },
            {
              key: 'orderType',
              title: '类型 / 触发条件',
              render: (order) => (
                <div className="text-xs">
                  <div className="font-medium text-slate-800">{orderTypeText[order.orderType ?? 'market']}</div>
                  <div className="text-slate-500">{orderTriggerText(order)}</div>
                </div>
              ),
            },
            { key: 'amount', title: '本金（USD）', render: amountCell },
            { key: 'profitRate', title: '赔率', render: (order) => (<span className="font-mono text-xs text-slate-700">{Number(order.profitRate ?? 0).toFixed(0)}%</span>) },
            ...(accountTab === 'real'
              ? [
                  {
                    key: 'fundSplit',
                    title: '出资拆分（真实 + 赠金）',
                    render: (order: MockOrder) =>
                      order.bonusPortion > 0 ? (
                        <div className="text-xs">
                          <div className="text-blue-700">真实 {order.realCashPortion.toLocaleString()}</div>
                          <div className="text-violet-700">赠金 {order.bonusPortion.toLocaleString()}</div>
                        </div>
                      ) : (
                        <div className="text-xs">
                          <div className="text-blue-700">真实 {order.realCashPortion.toLocaleString()}</div>
                          <div className="text-slate-400">无赠金出资</div>
                        </div>
                      ),
                  },
                ]
              : []),
            {
              key: 'duration',
              title: '到期时长',
              render: (order) => <span className="text-xs text-slate-600">{fmtDuration(order.durationSeconds)}</span>,
            },
            {
              key: 'openClose',
              title: '开仓/平仓价',
              render: (order) => (
                <div className="font-mono text-xs">
                  <div>开: {Number(order.openPrice).toFixed(4)}</div>
                  <div className="text-slate-500">
                    平: {order.closePrice ? Number(order.closePrice).toFixed(4) : '-'}
                  </div>
                </div>
              ),
            },
            {
              key: 'profitLoss',
              title: '盈亏（USD）',
              render: (order) => {
                const pl = Number(order.profitLoss || 0);
                const approx = formatOrderLocalApprox(pl, order);
                return (
                  <div className="text-xs">
                    <span className={pl > 0 ? 'text-emerald-700' : pl < 0 ? 'text-rose-700' : 'text-slate-500'}>
                      {pl < 0 ? '-' : pl > 0 ? '+' : ''}
                      {formatUsdAmount(Math.abs(pl))}
                    </span>
                    {approx && <div className="mt-0.5 text-slate-500">{approx}</div>}
                  </div>
                );
              },
            },
            ...(accountTab === 'real'
              ? [
                  {
                    key: 'realCashDeducted',
                    title: (
                      <span className="inline-flex items-center gap-1">
                        真实资金扣减
                        <InfoTip text="亏损订单中由用户真实资金（余额出资部分）承担的扣减金额。盈利单与该订单无真实出资时不扣减。累计客损（净口径）= 亏损单真实资金扣减合计 − 盈利单盈利合计，与账户「累计入金 − 累计出金 − 可取金额」勾稽一致。" />
                      </span>
                    ),
                    render: (order: MockOrder) =>
                      order.result === 'loss' && order.realCashPortion > 0 ? (
                        <span className="text-rose-700">-{formatUsdAmount(order.realCashPortion)}</span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      ),
                  },
                ]
              : []),
            ...(accountTab === 'real'
              ? [
                  {
                    key: 'bonusDeducted',
                    title: (
                      <span className="inline-flex items-center gap-1">
                        赠金扣减
                        <InfoTip text="亏损订单中由赠金出资部分承担的扣减金额，仅影响赠金余额、不涉及真实资金。赠金扣减不计入客损，归平台营销成本。" />
                      </span>
                    ),
                    render: (order: MockOrder) => (order.bonusDeducted > 0 ? <span className="text-rose-700">-{formatUsdAmount(order.bonusDeducted)}</span> : '-'),
                  },
                  {
                    key: 'flags',
                    title: '标记',
                    render: (order: MockOrder) => (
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
                    render: (order: MockOrder) => <span className="text-xs text-slate-600">{order.remark || '—'}</span>,
                  },
                ]
              : []),
            {
              key: 'status',
              title: '状态/结果',
              render: (order) => (
                <div className="flex flex-col gap-1">
                  <StatusBadge tone={statusTone[order.status]}>{orderStatusText[order.status]}</StatusBadge>
                  {order.status === 'closed' && (
                    <StatusBadge tone={resultTone[order.result]}>{orderResultText[order.result]}</StatusBadge>
                  )}
                </div>
              ),
            },
            { key: 'createdAt', title: '创建时间', render: (order) => order.createdAt },
            {
              key: 'action',
              title: '操作',
              frozen: 'right',
              render: (order) => (
                <div className="flex items-center gap-1.5">
                  <Button className="h-8 px-2 text-xs" onClick={() => setDetail(order)}>
                    详情
                  </Button>
                  {order.status === 'trigger_pending' ? (
                    <Button
                      className="h-8 px-2 text-xs"
                      disabled={cancellingId === order.id}
                      onClick={() => void handleAdminCancel(order)}
                    >
                      {cancellingId === order.id ? '撤销中…' : '撤单'}
                    </Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </SectionCard>

      {detail && (
        <Modal title={`订单详情 ${detail.orderNo ?? `T${detail.id}`}`} onClose={() => setDetail(null)} widthClass="max-w-lg">
          <div className="divide-y divide-slate-100">
            <InfoField label="标的" value={`${detail.stockCode} · ${detail.stockName}`} />
            <InfoField label="方向 / 盈利率" value={`${detail.tradeType === 'bull' ? '看涨' : '看跌'} · ${detail.profitRate}%`} />
            <InfoField label="订单类型" value={orderTypeText[detail.orderType ?? 'market']} />
            <InfoField label="交易平台" value={orderPlatformText(detail)} />
            <InfoField label="触发条件" value={orderTriggerText(detail)} />
            <InfoField label="触发时间" value={detail.triggeredAt ? formatApiTime(detail.triggeredAt) : '—'} />
            {detail.cancelledAt ? (
              <InfoField
                label="撤单/过期"
                value={`${formatApiTime(detail.cancelledAt)} · ${orderCancelReasonText(detail)}`}
              />
            ) : null}
            {detail.failReason ? <InfoField label="失败原因" value={detail.failReason} /> : null}
            <InfoField label="本金（USD）" value={formatUsdAmount(detail.investmentAmount)} />
            <InfoField label={`本金（${detail.displayCurrency || '本币'}参考）`} value={formatOrderLocalApprox(detail.investmentAmount, detail) || '-'} />
            <InfoField label="出资拆分" value={`真实 ${detail.realCashPortion.toLocaleString()} + 赠金 ${detail.bonusPortion.toLocaleString()}`} />
            <InfoField label="开仓价" value={Number(detail.openPrice).toFixed(6)} />
            <InfoField label="平仓价" value={detail.closePrice ? Number(detail.closePrice).toFixed(6) : '未平仓'} />
            <InfoField
              label="盈亏（USD）"
              value={`${detail.profitLoss > 0 ? '+' : ''}${formatUsdAmount(detail.profitLoss)}`}
              tone={detail.profitLoss > 0 ? 'success' : detail.profitLoss < 0 ? 'danger' : undefined}
            />
            <InfoField
              label={`盈亏（${detail.displayCurrency || '本币'}参考）`}
              value={formatOrderLocalApprox(detail.profitLoss, detail) || '-'}
              tone={detail.profitLoss > 0 ? 'success' : detail.profitLoss < 0 ? 'danger' : undefined}
            />
            <InfoField
              label="真实资金扣减"
              value={detail.result === 'loss' && detail.realCashPortion > 0 ? `-${formatUsdAmount(detail.realCashPortion)}` : '无'}
              tone={detail.result === 'loss' && detail.realCashPortion > 0 ? 'danger' : undefined}
            />
            <InfoField label="赠金扣减" value={detail.bonusDeducted > 0 ? `-${formatUsdAmount(detail.bonusDeducted)}` : '无'} tone={detail.bonusDeducted > 0 ? 'danger' : undefined} />
            <InfoField label="时长" value={`${detail.durationSeconds} 秒`} />
            <InfoField label="开仓 / 平仓时间" value={`${detail.openTime || '-'} / ${detail.closeTime || '-'}`} />
            <InfoField label="报价状态" value={detail.priceStale ? '报价失效（以最后更新价位结算，不延期不回退）' : '正常'} />
            <InfoField
              label="结算方式"
              value={detail.manualSettled ? `人工结算${detail.remark ? `（${detail.remark}）` : ''}` : '行情自动结算'}
              tone={detail.manualSettled ? 'warning' : undefined}
            />
          </div>
          {detail.status === 'trigger_pending' ? (
            <div className="mt-4 flex justify-end">
              <Button disabled={cancellingId === detail.id} onClick={() => void handleAdminCancel(detail)}>
                {cancellingId === detail.id ? '撤销中…' : '撤销该条件单'}
              </Button>
            </div>
          ) : null}
        </Modal>
      )}
    </div>
  );
}
