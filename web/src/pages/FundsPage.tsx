import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowUpRight,
  Gift,
  Search,
  Wallet,
} from 'lucide-react';
import { VisaFlowDialog } from '../components/funds/VisaFlowDialog';
import { Card, CardHeader, EmptyState, Skeleton, Tag } from '../components/ui/Card';
import { FieldInfo } from '../components/ui/InfoTip';
import { ProductLogo } from '../components/ui/ProductLogo';
import { useQuotes } from '../hooks/useQuotes';
import { apiClient, extractData } from '../lib/api';
import { formatDateTime, formatNumber } from '../lib/format';
import { calcFloatingPnl } from '../lib/market';
import { useAccount } from '../store/account';
import { useCurrency } from '../store/currency';
import { useI18n } from '../store/language';
import { productDisplayName } from '../i18n/localize';
import type {
  AssetDetail,
  BonusRecord,
  ClosedOrder,
  DepositRecord,
  FundFlow,
  OpenOrder,
  TradeStats,
  WithdrawalRecord,
} from '../lib/types';

const FLOW_TYPE_LABEL: Record<string, string> = {
  deposit: '入金入账',
  deposit_makeup: '入金补账',
  deposit_refund: '入金退款',
  withdrawal_apply: '出金申请',
  withdrawal_approved: '出金到账',
  withdrawal_rejected: '出金驳回',
  trade_win: '交易盈利',
  trade_loss: '交易亏损',
  invite_reward: '邀请奖励',
  rebate: '交易返佣',
  adjust: '人工调整',
};

const DEPOSIT_STATUS: Record<number, { label: string; tone: 'up' | 'down' | 'warn' }> = {
  0: { label: '待审核', tone: 'warn' },
  1: { label: '已通过', tone: 'up' },
  2: { label: '已拒绝', tone: 'down' },
};

/** 出金状态：0-待审核，1-已打款，2-已驳回，3-一审通过待二审 */
const WITHDRAW_STATUS: Record<number, { label: string; tone: 'up' | 'down' | 'warn' }> = {
  0: { label: '待审核', tone: 'warn' },
  1: { label: '已打款', tone: 'up' },
  2: { label: '已驳回', tone: 'down' },
  3: { label: '二审中', tone: 'warn' },
};

/** 赠金来源代码 → 展示名称（后端 source 枚举为英文代码） */
const BONUS_SOURCE_LABEL: Record<string, string> = {
  activity: '活动发放',
  task: '任务奖励',
  invite: '邀请奖励',
  manual: '人工发放',
  trade_deduct: '交易扣除',
  manual_deduct: '人工扣除',
};

/** 交易品种类型分析配色（后端 type 为 股票/指数/商品/Crypto/外汇） */
const TYPE_COLORS: Record<string, string> = {
  股票: '#6c48f5',
  指数: '#3b82f6',
  商品: '#f59e0b',
  Crypto: '#22c55e',
  外汇: '#ec4899',
  其他: '#94a3b8',
};
const TYPE_FALLBACK_COLORS = ['#6c48f5', '#3b82f6', '#f59e0b', '#22c55e', '#ec4899', '#94a3b8'];

function typeColor(type: string, index: number) {
  return TYPE_COLORS[type] ?? TYPE_FALLBACK_COLORS[index % TYPE_FALLBACK_COLORS.length];
}

/** 按订单数生成环形图 conic-gradient */
function typeConicGradient(items: Array<{ type: string; orders: number }>): string {
  const total = items.reduce((sum, item) => sum + item.orders, 0);
  if (total <= 0) return 'var(--bg-panel-2)';
  let acc = 0;
  const stops = items.map((item, index) => {
    const from = acc;
    acc += (item.orders / total) * 100;
    return `${typeColor(item.type, index)} ${from.toFixed(2)}% ${acc.toFixed(2)}%`;
  });
  return `conic-gradient(${stops.join(', ')})`;
}

type RangeKey = '1w' | '1m' | '3m' | '6m';
const RANGE_OPTIONS: Array<{ key: RangeKey; label: string; days: number }> = [
  { key: '1w', label: '近1周', days: 7 },
  { key: '1m', label: '近1个月', days: 30 },
  { key: '3m', label: '近3个月', days: 90 },
  { key: '6m', label: '近半年', days: 180 },
];

interface FundsState {
  assetDetail: AssetDetail | null;
  /** 真实账户资产详情：赠金汇总固定取真实账户口径 */
  realAssetDetail: AssetDetail | null;
  stats: TradeStats | null;
  openOrders: OpenOrder[];
  deposits: DepositRecord[];
  withdrawals: WithdrawalRecord[];
  bonusRecords: BonusRecord[];
  flows: FundFlow[];
}

const EMPTY_STATE: FundsState = {
  assetDetail: null,
  realAssetDetail: null,
  stats: null,
  openOrders: [],
  deposits: [],
  withdrawals: [],
  bonusRecords: [],
  flows: [],
};

function Stat({
  label,
  value,
  color,
  field,
}: {
  label: string;
  value: string;
  color?: string;
  field?: string;
}) {
  return (
    <div>
      <p className="flex items-center gap-1 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
        {label}
        {field ? <FieldInfo field={field} size={10} /> : null}
      </p>
      <p className="tabular mt-0.5 text-[16px] font-semibold" style={{ color: color ?? 'var(--text-primary)' }}>
        {value}
      </p>
    </div>
  );
}

/** 历史订单筛选：分段按钮组 */
function FilterGroup<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ key: T; label: string }>;
}) {
  return (
    <div className="flex rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
      {options.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={() => onChange(item.key)}
          className="rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors"
          style={{
            background: value === item.key ? 'var(--bg-panel)' : 'transparent',
            color: value === item.key ? 'var(--text-primary)' : 'var(--text-tertiary)',
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export default function FundsPage() {
  const navigate = useNavigate();
  const { accountType, setAccountType } = useAccount();
  const { format } = useCurrency();
  const { t, language } = useI18n();
  const quoteState = useQuotes();
  const [state, setState] = useState<FundsState>(EMPTY_STATE);
  const [loading, setLoading] = useState(true);
  const isDemo = accountType === 'demo';
  // Visa 出入金弹窗：支持从首页/顶栏带 ?action=deposit|withdraw 直接打开
  const [searchParams, setSearchParams] = useSearchParams();
  const [flow, setFlow] = useState<'deposit' | 'withdraw' | null>(null);

  useEffect(() => {
    const action = searchParams.get('action');
    if (action !== 'deposit' && action !== 'withdraw') return;
    setFlow(action);
    const next = new URLSearchParams(searchParams);
    next.delete('action');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // 历史订单筛选：品种搜索、时间范围（默认近 1 个月）、方向、盈亏
  const [symbolInput, setSymbolInput] = useState('');
  const [symbolQuery, setSymbolQuery] = useState('');
  const [range, setRange] = useState<RangeKey>('1m');
  const [direction, setDirection] = useState<'all' | 'bull' | 'bear'>('all');
  const [pnlFilter, setPnlFilter] = useState<'all' | 'win' | 'loss'>('all');
  const [closedOrders, setClosedOrders] = useState<ClosedOrder[]>([]);
  const [closedLoading, setClosedLoading] = useState(true);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      const results = await Promise.allSettled([
        apiClient.get('/account/asset-detail', { params: { accountType } }),
        apiClient.get('/trade/stats', { params: { accountType } }),
        apiClient.get('/trade/orders/open', { params: { accountType } }),
        // 入金、出金、赠金、资金明细固定取真实账户数据，模拟账户不展示
        apiClient.get('/deposit/list'),
        apiClient.get('/withdraw/list'),
        apiClient.get('/account/bonus-records', { params: { accountType: 'real' } }),
        apiClient.get('/account/fund-flows', {
          params: {
            accountType: 'real',
            types: 'deposit,deposit_makeup,deposit_refund,withdrawal_apply,withdrawal_approved,withdrawal_rejected,trade_win,trade_loss,invite_reward,rebate,adjust',
            limit: 30,
          },
        }),
        // 赠金汇总（已解锁/总赠金/待解锁）固定按真实账户取数
        apiClient.get('/account/asset-detail', { params: { accountType: 'real' } }),
      ]);
      const [assetRes, statsRes, openRes, depositRes, withdrawRes, bonusRes, flowRes, realAssetRes] = results;
      const next: FundsState = { ...EMPTY_STATE };
      if (assetRes.status === 'fulfilled') next.assetDetail = extractData<AssetDetail>(assetRes.value);
      if (realAssetRes.status === 'fulfilled') next.realAssetDetail = extractData<AssetDetail>(realAssetRes.value);
      if (statsRes.status === 'fulfilled') next.stats = extractData<TradeStats>(statsRes.value);
      if (openRes.status === 'fulfilled') {
        const list = extractData<OpenOrder[]>(openRes.value);
        next.openOrders = Array.isArray(list) ? list : [];
      }
      if (depositRes.status === 'fulfilled') {
        const list = extractData<DepositRecord[]>(depositRes.value);
        next.deposits = Array.isArray(list) ? list : [];
      }
      if (withdrawRes.status === 'fulfilled') {
        const list = extractData<WithdrawalRecord[]>(withdrawRes.value);
        // 出入金记录与入金同口径，仅展示真实账户
        next.withdrawals = Array.isArray(list) ? list.filter((item) => item.accountType !== 'demo') : [];
      }
      if (bonusRes.status === 'fulfilled') {
        const list = extractData<BonusRecord[]>(bonusRes.value);
        next.bonusRecords = Array.isArray(list) ? list : [];
      }
      if (flowRes.status === 'fulfilled') {
        const list = extractData<FundFlow[]>(flowRes.value);
        next.flows = Array.isArray(list) ? list : [];
      }
      setState(next);
      setLoading(false);
    },
    [accountType],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // 获取赠金：新手启航进行中直达新手启航，已结束则落到交易进阶挑战
  const goBonusCampaign = async () => {
    try {
      const res = await apiClient.get('/user/newbie/tasks');
      const runtime = extractData<{ enabled?: boolean; daysLeft?: number }>(res);
      const ended = !runtime?.enabled || (runtime?.daysLeft ?? 0) <= 0;
      navigate(ended ? '/campaigns?tab=challenge' : '/campaigns?tab=newbie');
    } catch {
      navigate('/campaigns?tab=newbie');
    }
  };

  // 搜索输入防抖，避免每次按键都请求
  useEffect(() => {
    const timer = window.setTimeout(() => setSymbolQuery(symbolInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [symbolInput]);

  // 历史订单：按筛选条件从后台分页接口获取当前用户的已平仓订单
  useEffect(() => {
    let cancelled = false;
    setClosedLoading(true);
    const days = RANGE_OPTIONS.find((item) => item.key === range)?.days ?? 30;
    const startTime = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    apiClient
      .get('/trade/orders/page', {
        params: {
          accountType,
          page: 1,
          limit: 50,
          status: 'closed',
          symbol: symbolQuery || undefined,
          startTime,
          endTime: new Date().toISOString(),
          tradeType: direction === 'all' ? undefined : direction,
          pnl: pnlFilter === 'all' ? undefined : pnlFilter,
        },
      })
      .then((response) => {
        if (cancelled) return;
        const page = extractData<{ items?: ClosedOrder[]; list?: ClosedOrder[]; total?: number }>(response);
        setClosedOrders(page?.items ?? page?.list ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setClosedOrders([]);
      })
      .finally(() => {
        if (!cancelled) setClosedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountType, symbolQuery, range, direction, pnlFilter]);

  const detail = state.assetDetail;
  const balance = Number(detail?.balance ?? 0);
  // 与 APP 持仓页一致：真实账户赠金仅在入金后计入净值
  const activeBonus = balance > 0 ? Number(detail?.unlockedBonus ?? 0) : 0;
  const netValue = isDemo ? balance : balance + activeBonus;
  const withdrawable = Math.max(0, balance - Math.min(Number(detail?.frozenBalance ?? 0), balance));
  const todayPnl = Number(state.stats?.todayProfitLoss ?? 0);
  const floating = useMemo(() => {
    let total = 0;
    state.openOrders.forEach((order) => {
      const quote = quoteState.byCode.get(order.stockCode);
      const pnl = quote ? calcFloatingPnl(order, Number(quote.price)) : null;
      if (pnl !== null) total += pnl;
    });
    return total;
  }, [state.openOrders, quoteState.byCode]);

  const winRate = Number(state.stats?.winRate ?? 0);
  const typeBreakdown = state.stats?.typeBreakdown ?? [];
  const typeOrderTotal = typeBreakdown.reduce((sum, item) => sum + item.orders, 0);

  // 出入金记录：入金与出金合并后按时间倒序
  const cashRecords = useMemo(() => {
    const items = [
      ...state.deposits.map((item) => ({
        key: `deposit-${item.id}`,
        direction: 'in' as const,
        amount: Number(item.amount),
        orderNo: item.orderNo,
        createTime: item.createTime,
        status: DEPOSIT_STATUS[item.status] ?? { label: '处理中', tone: 'warn' as const },
      })),
      ...state.withdrawals.map((item) => ({
        key: `withdraw-${item.id}`,
        direction: 'out' as const,
        amount: Number(item.amount),
        orderNo: item.orderNo,
        createTime: item.createTime,
        status: WITHDRAW_STATUS[item.status] ?? { label: '处理中', tone: 'warn' as const },
      })),
    ];
    return items.sort(
      (a, b) => new Date(b.createTime).getTime() - new Date(a.createTime).getTime(),
    );
  }, [state.deposits, state.withdrawals]);

  // 赠金汇总（与 APP 增金奖励说明页一致）：固定真实账户口径
  const bonusDetail = state.realAssetDetail;
  const bonusUnlocked = Math.max(0, Number(bonusDetail?.unlockedBonus ?? 0));
  const bonusFrozen = Math.max(0, Number(bonusDetail?.frozenBonus ?? 0));
  const bonusPending = Math.max(0, Number(bonusDetail?.pendingBonus ?? 0));
  const bonusTotal = bonusUnlocked + bonusFrozen + bonusPending;
  const bonusProgress = bonusTotal > 0 ? Math.min(100, (bonusUnlocked / bonusTotal) * 100) : 0;
  // 解锁全部赠金还差的入金：按 1 USD 真实资金解锁 4 USD 赠金的抵押规则推导
  const bonusWithdrawable = Math.max(
    0,
    Number(bonusDetail?.balance ?? 0) - Math.max(0, Number(bonusDetail?.frozenBalance ?? 0)),
  );
  const bonusNeedDeposit = Math.max(0, Math.ceil(bonusTotal / 4 - bonusWithdrawable));

  return (
    <div className="mx-auto w-full max-w-[1560px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">{t('资金')}</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFlow('deposit')}
            className="btn-primary flex h-8 items-center gap-1.5 px-3 text-[12px]"
          >
            <ArrowDownToLine size={13} />
            {t('入金')}
          </button>
          <button
            type="button"
            onClick={() => setFlow('withdraw')}
            className="btn-ghost flex h-8 items-center gap-1.5 px-3 text-[12px]"
          >
            <ArrowUpFromLine size={13} />
            {t('出金')}
          </button>
          <div className="flex rounded-xl p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
            {(['real', 'demo'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setAccountType(type)}
                className="rounded-lg px-3 py-1 text-[11.5px] font-medium transition-colors"
                style={{
                  background: accountType === type ? 'var(--bg-panel)' : 'transparent',
                  color: accountType === type ? 'var(--text-primary)' : 'var(--text-tertiary)',
                }}
              >
                {type === 'real' ? t('真实') : t('模拟')}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <Card className="flex h-full flex-col p-5">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Wallet size={16} style={{ color: 'var(--brand-to)' }} />
                  {isDemo ? t('模拟账户资产') : t('真实账户资产')}
                </span>
              }
            />
            {loading ? (
              <div className="mt-4 space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : (
              <>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      {isDemo ? t('可用余额') : t('净值')}
                      <FieldInfo field={isDemo ? '可用余额' : '净值'} />
                    </p>
                    <p className="tabular mt-1 truncate text-[28px] font-semibold leading-9">{format(netValue)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 pb-1">
                    <span className="flex items-center gap-1 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t('今日盈亏')}
                      <FieldInfo field="今日盈亏" size={10} />
                    </span>
                    <Tag tone={todayPnl > 0 ? 'up' : todayPnl < 0 ? 'down' : 'default'}>
                      {todayPnl >= 0 ? '+' : ''}
                      {format(todayPnl)}
                    </Tag>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <Stat label={t('可用余额')} field="可用余额" value={format(detail?.availableBalance ?? 0)} />
                  <Stat
                    label={t('浮动盈亏')}
                    field="浮动盈亏"
                    value={`${floating >= 0 ? '+' : ''}${format(floating)}`}
                    color={floating >= 0 ? 'var(--up)' : 'var(--down)'}
                  />
                  <Stat
                    label={isDemo ? t('今日交易笔数') : t('可取余额')}
                    field={isDemo ? undefined : '可取余额'}
                    value={isDemo ? t('{n} 笔持仓中', { n: state.openOrders.length }) : format(withdrawable)}
                  />
                  <Stat
                    label={isDemo ? t('已平仓订单') : t('已解锁赠金')}
                    field={isDemo ? undefined : '已解锁赠金'}
                    value={isDemo ? t('{n} 笔', { n: state.stats?.closedOrders ?? 0 }) : format(activeBonus)}
                  />
                </div>
              </>
            )}
          </Card>
        </div>

        <div className="xl:col-span-7">
          <Card className="flex h-full flex-col p-5">
            <CardHeader title={t('交易统计')} />
            {loading ? (
              <div className="mt-3 grid flex-1 gap-3 sm:grid-cols-2">
                <Skeleton className="h-[126px] w-full" />
                <Skeleton className="h-[126px] w-full" />
              </div>
            ) : (
              <>
                <div className="mt-3 grid flex-1 gap-3 sm:grid-cols-2">
                  <div
                    className="flex flex-col justify-center rounded-xl p-3"
                    style={{ background: 'var(--bg-panel-2)' }}
                  >
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                      <Stat label={t('累计订单')} value={`${state.stats?.totalOrders ?? 0}`} />
                      <Stat label={t('胜率')} value={`${winRate.toFixed(1)}%`} />
                      <Stat label={t('盈利单')} value={`${state.stats?.winOrders ?? 0}`} color="var(--up)" />
                      <Stat label={t('亏损单')} value={`${state.stats?.lossOrders ?? 0}`} color="var(--down)" />
                    </div>
                  </div>

                  <div className="flex flex-col rounded-xl p-3" style={{ background: 'var(--bg-panel-2)' }}>
                    {typeBreakdown.length === 0 || typeOrderTotal === 0 ? (
                      <div
                        className="mt-1.5 flex flex-1 items-center justify-center rounded-lg text-[10.5px]"
                        style={{ background: 'var(--bg-panel)', color: 'var(--text-tertiary)' }}
                      >
                        {t('暂无交易数据')}
                      </div>
                    ) : (
                      <div className="mt-1.5 flex flex-1 items-center gap-3">
                        <div
                          className="relative h-[88px] w-[88px] shrink-0 rounded-full"
                          style={{ background: typeConicGradient(typeBreakdown) }}
                          role="img"
                          aria-label={t('交易品种类型分析')}
                        >
                          <div
                            className="absolute inset-[12px] flex flex-col items-center justify-center rounded-full"
                            style={{ background: 'var(--bg-panel-2)' }}
                          >
                            <span className="tabular text-[14.5px] font-semibold leading-4">{typeOrderTotal}</span>
                            <span className="text-[8.5px]" style={{ color: 'var(--text-tertiary)' }}>
                              {t('累计订单')}
                            </span>
                          </div>
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          {typeBreakdown.map((item, index) => {
                            const percent = (item.orders / typeOrderTotal) * 100;
                            return (
                              <div key={item.type} className="flex items-center gap-1.5 text-[10.5px]">
                                <span
                                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                                  style={{ background: typeColor(item.type, index) }}
                                />
                                <span className="min-w-0 flex-1 truncate">
                                  {t(item.type === 'Crypto' ? '数字货币' : item.type)}
                                </span>
                                <span className="tabular" style={{ color: 'var(--text-secondary)' }}>
                                  {item.orders}
                                </span>
                                <span className="tabular w-9 text-end" style={{ color: 'var(--text-tertiary)' }}>
                                  {percent.toFixed(1)}%
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <Card className="flex h-[330px] flex-col p-5">
            <CardHeader
              title={t('持仓中')}
              action={
                <button type="button" className="text-[11.5px]" style={{ color: 'var(--brand-to)' }} onClick={() => navigate('/trade')}>
                  {t('去交易')}
                </button>
              }
            />
            <div className="mt-2 flex-1 overflow-y-auto pe-0.5">
              {loading ? (
                <div className="space-y-2 pt-2">
                  <Skeleton className="h-11 w-full" />
                  <Skeleton className="h-11 w-full" />
                </div>
              ) : state.openOrders.length === 0 ? (
                <EmptyState title={t('暂无持仓')} hint={t('交易后这里会显示实时持仓与浮动盈亏')} />
              ) : (
                state.openOrders.map((order) => {
                  const quote = quoteState.byCode.get(order.stockCode);
                  const pnl = quote ? calcFloatingPnl(order, Number(quote.price)) : null;
                  const displayName = productDisplayName(
                    quote ?? { code: order.stockCode, nameCn: order.stockName },
                    language,
                  );
                  return (
                    <div
                      key={order.id}
                      className="flex items-center gap-2.5 rounded-lg px-1 py-2 transition-colors hover:bg-[var(--bg-hover)]"
                    >
                      <span className="h-7 w-7 shrink-0 overflow-hidden rounded-lg" style={{ background: 'var(--bg-panel-2)' }}>
                        <ProductLogo code={order.stockCode} name={displayName} letterClassName="text-[10px]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-medium">{displayName}</p>
                        <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                          {order.stockCode} · {formatDateTime(order.openTime)}
                        </p>
                      </div>
                      <Tag tone={order.tradeType === 'bull' ? 'up' : 'down'}>{order.tradeType === 'bull' ? t('看涨') : t('看跌')}</Tag>
                      <p className="tabular w-[76px] shrink-0 text-end text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                        {t('投入 {amount}', { amount: format(order.investmentAmount) })}
                      </p>
                      <p
                        className="tabular w-[84px] shrink-0 text-end text-[12px] font-medium"
                        style={{ color: pnl === null ? 'var(--text-tertiary)' : pnl >= 0 ? 'var(--up)' : 'var(--down)' }}
                      >
                        {pnl === null ? '--' : `${pnl >= 0 ? '+' : ''}${format(pnl)}`}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>

        <div className="xl:col-span-5">
          <Card className="flex h-[330px] flex-col p-5">
            <CardHeader title={t('出入金记录')} />
            <div className="mt-2 flex-1 overflow-y-auto pe-0.5">
              {loading ? (
                <Skeleton className="mt-2 h-11 w-full" />
              ) : cashRecords.length === 0 ? (
                <EmptyState
                  title={t('暂无出入金记录')}
                  hint={t('提交入金或出金申请后，可在这里查看审核进度')}
                />
              ) : (
                cashRecords.map((item) => {
                  const inbound = item.direction === 'in';
                  const tone = inbound ? 'var(--up)' : 'var(--down)';
                  return (
                    <div
                      key={item.key}
                      className="flex items-center gap-2.5 border-b px-1 py-2.5 last:border-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                        style={{
                          background: `color-mix(in srgb, ${tone} 12%, transparent)`,
                          color: tone,
                        }}
                      >
                        {inbound ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-[11px] font-medium" style={{ color: tone }}>
                            {inbound ? t('入金') : t('出金')}
                          </span>
                          <span className="tabular text-[13px] font-medium" style={{ color: tone }}>
                            {inbound ? '+' : '-'}${formatNumber(item.amount)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                          {item.orderNo ?? '--'} · {formatDateTime(item.createTime)}
                        </p>
                      </div>
                      <Tag tone={item.status.tone}>{t(item.status.label)}</Tag>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <Card className="flex h-[420px] flex-col p-5">
            <CardHeader title={t('资金明细')} />
            <div
              className="mt-3 flex items-center gap-3 border-b px-1 pb-1.5 text-[10px]"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-tertiary)' }}
            >
              <span className="w-[92px] shrink-0">{t('类型')}</span>
              <span className="min-w-0 flex-1">{t('说明')}</span>
              <span className="w-[110px] shrink-0 text-end">{t('余额')}</span>
              <span className="w-[100px] shrink-0 text-end">{t('金额')}</span>
              <span className="w-[92px] shrink-0 text-end">{t('时间')}</span>
            </div>
            <div className="mt-1 flex-1 overflow-y-auto pe-0.5">
              {loading ? (
                <Skeleton className="h-11 w-full" />
              ) : state.flows.length === 0 ? (
                <EmptyState title={t('暂无资金变动')} hint={t('账户余额发生变化时会生成资金流水')} />
              ) : (
                state.flows.map((flow) => {
                  const out = flow.direction === 'out';
                  return (
                    <div
                      key={flow.id}
                      className="flex items-center gap-3 border-b px-1 py-2.5 text-[12px] last:border-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span className="w-[92px] shrink-0">
                        <Tag tone={out ? 'down' : 'up'}>{FLOW_TYPE_LABEL[flow.flowType] ? t(FLOW_TYPE_LABEL[flow.flowType]) : flow.flowType}</Tag>
                      </span>
                      <span className="min-w-0 flex-1 truncate" style={{ color: 'var(--text-secondary)' }}>
                        {flow.remark || flow.flowNo}
                      </span>
                      <span className="tabular w-[110px] shrink-0 text-end" style={{ color: 'var(--text-tertiary)' }}>
                        {format(flow.balanceAfter)}
                      </span>
                      <span className="tabular w-[100px] shrink-0 text-end font-medium" style={{ color: out ? 'var(--down)' : 'var(--up)' }}>
                        {out ? '-' : '+'}
                        {format(flow.amount)}
                      </span>
                      <span className="tabular w-[92px] shrink-0 text-end" style={{ color: 'var(--text-tertiary)' }}>
                        {formatDateTime(flow.createTime)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>

        <div className="xl:col-span-5">
          <Card className="flex h-[420px] flex-col p-5">
            <CardHeader
              title={t('赠金记录')}
              action={
                <button
                  type="button"
                  onClick={() => void goBonusCampaign()}
                  className="btn-primary flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px]"
                >
                  <Gift size={12} />
                  {t('获取赠金')}
                </button>
              }
            />
            <div className="mt-3 rounded-xl p-3" style={{ background: 'var(--bg-panel-2)' }}>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('已解锁赠金')}
                  <FieldInfo field="已解锁赠金" size={10} />
                </span>
                <span className="tabular text-[18px] font-semibold leading-6">{format(bonusUnlocked)}</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div className="rounded-lg px-2.5 py-1.5" style={{ background: 'var(--bg-panel)' }}>
                  <p className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('当前总赠金')}
                    <FieldInfo field="当前总赠金" size={9} />
                  </p>
                  <p className="tabular mt-0.5 text-[13px] font-semibold">{format(bonusTotal)}</p>
                </div>
                <div className="rounded-lg px-2.5 py-1.5" style={{ background: 'var(--bg-panel)' }}>
                  <p className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('待解锁赠金')}
                    <FieldInfo field="待解锁赠金" size={9} />
                  </p>
                  <p className="tabular mt-0.5 text-[13px] font-semibold" style={{ color: '#f59e0b' }}>
                    {format(bonusPending)}
                  </p>
                </div>
              </div>
              {bonusPending > 0 ? (
                <>
                  <div className="mt-3 h-2 overflow-hidden rounded-full" style={{ background: 'var(--bg-panel)' }}>
                    <div
                      className="h-full rounded-full transition-[width] duration-500"
                      style={{
                        width: `${bonusProgress}%`,
                        background: 'linear-gradient(90deg, var(--brand-from), var(--brand-to))',
                      }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px]">
                    <span style={{ color: 'var(--brand-to)' }}>
                      {t('已解锁 {percent}%', { percent: bonusProgress.toFixed(1) })}
                    </span>
                    <span className="tabular" style={{ color: 'var(--text-tertiary)' }}>
                      {format(bonusUnlocked)} / {format(bonusTotal)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span style={{ color: 'var(--text-tertiary)' }}>{t('距离拿满赠金，入金金额还差')}</span>
                    <span className="tabular font-medium" style={{ color: '#f59e0b' }}>
                      {format(bonusNeedDeposit)}
                    </span>
                  </div>
                </>
              ) : null}
            </div>
            <div className="mt-2 flex-1 overflow-y-auto pe-0.5">
              {loading ? (
                <Skeleton className="mt-2 h-11 w-full" />
              ) : state.bonusRecords.length === 0 ? (
                <EmptyState title={t('暂无赠金记录')} hint={t('完成任务或活动奖励后可在此查看')} />
              ) : (
                state.bonusRecords.map((item) => {
                  const deduct = item.entryType === 'deduct';
                  return (
                    <div key={item.id} className="flex items-center gap-3 border-b px-1 py-2.5 last:border-0" style={{ borderColor: 'var(--border-subtle)' }}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                          {item.source
                            ? t(BONUS_SOURCE_LABEL[item.source] ?? item.source)
                            : deduct
                              ? t('赠金扣除')
                              : t('赠金发放')}
                        </p>
                        <p className="mt-0.5 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                          {formatDateTime(item.createTime)}
                        </p>
                      </div>
                      <p className="tabular shrink-0 text-[12.5px] font-medium" style={{ color: deduct ? 'var(--down)' : 'var(--up)' }}>
                        {deduct ? '-' : '+'}
                        {format(item.amount)}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      </div>

      <Card className="flex h-[420px] flex-col p-5">
        <CardHeader title={t('历史订单')} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label
            className="flex h-8 min-w-[180px] flex-1 items-center gap-1.5 rounded-lg border px-2.5 sm:max-w-[260px]"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
          >
            <Search size={13} style={{ color: 'var(--text-tertiary)' }} />
            <input
              value={symbolInput}
              onChange={(event) => setSymbolInput(event.target.value)}
              placeholder={t('搜索品种名称或代码')}
              className="w-full bg-transparent text-[11.5px] outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </label>
          <FilterGroup
            value={range}
            onChange={setRange}
            options={RANGE_OPTIONS.map((item) => ({ key: item.key, label: t(item.label) }))}
          />
          <FilterGroup
            value={direction}
            onChange={setDirection}
            options={[
              { key: 'all', label: t('全部') },
              { key: 'bull', label: t('看涨') },
              { key: 'bear', label: t('看跌') },
            ]}
          />
          <FilterGroup
            value={pnlFilter}
            onChange={setPnlFilter}
            options={[
              { key: 'all', label: t('全部') },
              { key: 'win', label: t('盈利') },
              { key: 'loss', label: t('亏损') },
            ]}
          />
        </div>
        {/* 窄屏下整表横向滚动：表头与数据行同层滚动，列宽基准一致 */}
        <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-x-auto pe-0.5">
          {/* 内层预留 900px：886px 网格 + 单元格内边距 + 竖向滚动条宽度 */}
          <div className="flex min-h-0 flex-1 flex-col" style={{ minWidth: 900 }}>
        <div className="mt-1 flex-1 overflow-y-auto overflow-x-hidden pe-0.5">
          {/* 表头吸顶：与数据行同一容器，列宽与右边缘完全对齐 */}
          <div
            className="sticky top-0 z-[1] grid grid-cols-[minmax(160px,1.6fr)_64px_110px_100px_100px_110px_120px_66px] items-center gap-2 px-1 pb-1.5 pt-1 text-[10px]"
            style={{ color: 'var(--text-tertiary)', background: 'var(--bg-panel)' }}
          >
            {['品种', '方向', '金额', '开仓价', '平仓价', '盈亏', '结算', '结果'].map((label, index) => (
              <span key={label} className={index > 1 ? 'text-end' : ''}>
                {t(label)}
              </span>
            ))}
          </div>
          {closedLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          ) : closedOrders.length === 0 ? (
            <EmptyState title={t('暂无历史订单')} hint={t('当前筛选条件下暂无订单')} />
          ) : (
            closedOrders.map((order) => {
              const displayName = productDisplayName(
                quoteState.byCode.get(order.stockCode) ?? { code: order.stockCode, nameCn: order.stockName },
                language,
              );
              const pnl = Number(order.profitLoss);
              return (
                <div
                  key={order.id}
                  className="grid grid-cols-[minmax(160px,1.6fr)_64px_110px_100px_100px_110px_120px_66px] items-center gap-2 border-t px-1 py-2 text-[11.5px] transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="h-6 w-6 shrink-0 overflow-hidden rounded-lg" style={{ background: 'var(--bg-panel-2)' }}>
                      <ProductLogo code={order.stockCode} name={displayName} letterClassName="text-[9px]" />
                    </span>
                    <span className="truncate font-medium">{displayName}</span>
                  </span>
                  <span>
                    <Tag tone={order.tradeType === 'bull' ? 'up' : 'down'}>{order.tradeType === 'bull' ? t('看涨') : t('看跌')}</Tag>
                  </span>
                  <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                    {format(order.investmentAmount)}
                  </span>
                  <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                    {order.openPrice ? Number(order.openPrice).toFixed(4) : '--'}
                  </span>
                  <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                    {order.closePrice ? Number(order.closePrice).toFixed(4) : '--'}
                  </span>
                  <span className="tabular text-end font-medium" style={{ color: pnl >= 0 ? 'var(--up)' : 'var(--down)' }}>
                    {pnl >= 0 ? '+' : ''}
                    {format(pnl)}
                  </span>
                  <span className="tabular text-end" style={{ color: 'var(--text-tertiary)' }}>
                    {formatDateTime(order.closeTime)}
                  </span>
                  <span className="text-end">
                    <Tag tone={order.result === 'win' ? 'up' : order.result === 'loss' ? 'down' : 'default'}>
                      {order.result === 'win' ? t('盈利') : order.result === 'loss' ? t('亏损') : t('持平')}
                    </Tag>
                  </span>
                </div>
              );
            })
          )}
        </div>
          </div>
        </div>
      </Card>

      {flow ? (
        <VisaFlowDialog
          mode={flow}
          onClose={() => setFlow(null)}
          onSuccess={() => void load(true)}
        />
      ) : null}
    </div>
  );
}
