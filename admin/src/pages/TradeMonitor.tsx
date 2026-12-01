import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { apiClient, extractData } from '../utils/api';
import { useUserDirectory } from '../utils/userDirectory';
import { Button, DataTable, Modal, StatCard, StatusBadge } from '../components/AdminUI';
import { InfoField, SectionCard } from './user-management/shared';
import {
  formatUsdAmount,
  mapApiOrder,
  orderPlatformText,
  orderTriggerText,
  orderTypeText,
  persistManualSettle,
  type MockOrder,
} from '../mock/userManagement';
import type { InstrumentTradingConfig, QuoteSnapshot } from '../mock/platformData';

/** 订单品种 → 行情快照品种映射 */
const quoteCodeOf = (code: string): string =>
  ({ BTC: 'BTCUSD', XAU: 'XAUUSD', ETH: 'ETHUSD', EUR: 'EURUSD', US30: 'US30', AAPL: 'AAPL' })[code] ?? code;

const pad2 = (n: number) => String(n).padStart(2, '0');
const fmtDateTime = (d: Date) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
const fmtCountdown = (ms: number) => {
  const total = Math.max(Math.ceil(ms / 1000), 0);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
};
const fmtUsd = (value: number) =>
  `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type AccountTab = 'real' | 'demo';
type ViewMode = 'orders' | 'symbols';

export function TradeMonitor() {
  const navigate = useNavigate();
  // 用户昵称映射：懒加载 GET /admin/users（接口失败空 Map，未命中显示 UID 兜底，不回退 mock）
  const userById = useUserDirectory();
  const [orders, setOrders] = useState<MockOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [accountTab, setAccountTab] = useState<AccountTab>('real');
  const [viewMode, setViewMode] = useState<ViewMode>('orders');

  // 结算监控时钟：now 每秒刷新，驱动倒计时与到期结算
  const [now, setNow] = useState(() => Date.now());
  // 行情快照：GET /admin/market/quotes 真实报价（随轮询刷新，接口失败保留上次数据）
  const [quotes, setQuotes] = useState<QuoteSnapshot[]>([]);
  // 行情供应商连接状态：GET /api/quote/status/connection（连接状态 + 订阅品种数，随轮询刷新）
  const [providerStatus, setProviderStatus] = useState<{ connectionStatus?: string; subscribedSymbols?: number } | null>(null);
  // 品种交易配置：GET /admin/market/trading-configs（行情失效阈值取自 quoteStaleSeconds）
  const [tradingConfigs, setTradingConfigs] = useState<InstrumentTradingConfig[]>([]);
  // 订单明细视图的品种过滤（可从品种汇总视图跳转带入）
  const [symbolFilter, setSymbolFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'market' | 'limit' | 'time'>('all');
  const [detail, setDetail] = useState<MockOrder | null>(null);
  // 订单数据来源：api=后端真实订单（结算由服务端定时任务完成）；mock=接口不可用时的演示数据
  const [dataSource, setDataSource] = useState<'api' | 'mock'>('mock');
  // 人工结算弹窗（断链超时订单的人工介入，真实链路：POST /admin/orders/:id/manual-settle）
  const [manualSettle, setManualSettle] = useState<{ order: MockOrder; price: string; remark: string } | null>(null);

  const loadOrders = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      // 进行中订单与待触发条件单需分开拉取：/admin/orders?status=open 不含 trigger_pending，
      // 只拉 open 会导致「待触发条件单」分组永远为空（限价/时间单不可见）
      const [openRes, pendingRes] = await Promise.all([
        apiClient.get('/admin/orders', { params: { status: 'open', limit: 100 } }),
        apiClient.get('/admin/orders', { params: { status: 'trigger_pending', limit: 100 } }),
      ]);
      const list = [...extractList(openRes), ...extractList(pendingRes)];
      // 有真实订单：使用服务端数据（结算由后端定时任务完成，前端仅展示与轮询）
      setOrders(list.map((item: Record<string, any>) => mapApiOrder(item)));
      setDataSource('api');
    } catch {
      // 接口失败：展示空态（不回退本地演示数据），等待下次轮询自动重试
      setOrders([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  /** 行情快照：GET /admin/market/quotes（真实报价，失败时保留上次快照/空态，不回退 mock） */
  const fetchQuotes = async () => {
    try {
      const response = await apiClient.get('/admin/market/quotes');
      const payload = extractData<QuoteSnapshot[]>(response);
      if (Array.isArray(payload)) setQuotes(payload);
    } catch {
      // 接口失败：保留当前快照（断链时效判定按报价时间兜底）
    }
  };

  /** 行情供应商连接状态：GET /api/quote/status/connection（失败时保留上次状态，置 null 由界面显示未知） */
  const fetchProviderStatus = async () => {
    try {
      const response = await apiClient.get('/api/quote/status/connection');
      const payload = extractData<{ connectionStatus?: string; subscribedSymbols?: number }>(response);
      setProviderStatus(payload ?? null);
    } catch {
      setProviderStatus(null);
    }
  };

  /** 品种交易配置：GET /admin/market/trading-configs（行情失效阈值等，失败时回退默认 30 秒） */
  const fetchTradingConfigs = async () => {
    try {
      const response = await apiClient.get('/admin/market/trading-configs');
      const payload = extractData<InstrumentTradingConfig[]>(response);
      if (Array.isArray(payload)) setTradingConfigs(payload);
    } catch {
      // 接口失败：阈值使用默认 30 秒
    }
  };

  /** 品种行情失效判定阈值（秒），取自品种交易配置 */
  const staleThresholdOf = (code: string): number =>
    tradingConfigs.find((cfg) => cfg.symbol === quoteCodeOf(code))?.quoteStaleSeconds ?? 30;

  useEffect(() => {
    void loadOrders();
    void fetchQuotes();
    void fetchTradingConfigs();
    void fetchProviderStatus();
    // 实时跟随服务端结算与行情：5s 轮询进行中订单与报价快照（页面隐藏时暂停）
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void loadOrders(true);
        void fetchQuotes();
        void fetchProviderStatus();
      }
    }, 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 结算监控时钟
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 行情时效判定：断链品种（status=stale）或报价时间超过品种失效阈值
  const quoteState = (code: string): { quote: QuoteSnapshot | null; stale: boolean } => {
    const quote = quotes.find((q) => q.symbol === quoteCodeOf(code)) ?? null;
    if (!quote) return { quote: null, stale: false };
    const age = (now - new Date(quote.updatedTime.replace(' ', 'T')).getTime()) / 1000;
    return { quote, stale: quote.status === 'stale' || age > staleThresholdOf(code) };
  };

  // 结算引擎（仅演示数据模式）：订单到期后按品种最新报价（bid/ask 中间价）确认盈亏并同步 APP；
  // api 模式下结算由服务端定时任务完成（事务内同步调整用户资产），前端仅轮询展示结算结果；
  // 行情断链的订单保持「进行中」，恢复报价后按恢复时价格结算（不延期不回退）；
  // 持续断链超过 5 分钟转人工结算。
  useEffect(() => {
    if (dataSource === 'api') return;
    setOrders((prev) =>
      prev.map((order) => {
        if (order.status !== 'open' || !order.closeTime) return order;
        const expireAt = new Date(order.closeTime.replace(' ', 'T')).getTime();
        if (Number.isNaN(expireAt) || expireAt > now) return order;
        const { quote, stale } = quoteState(order.stockCode);
        if (!quote || stale) return { ...order, priceStale: true };
        const pausedMs = now - expireAt;
        if (pausedMs > 5 * 60 * 1000) return { ...order, priceStale: true }; // 转人工结算兜底（演示中仅标记）
        const closePrice = Number(((quote.bid + quote.ask) / 2).toFixed(6));
        let result: MockOrder['result'];
        if (closePrice === order.openPrice) result = 'draw';
        else if (order.tradeType === 'bull') result = closePrice > order.openPrice ? 'win' : 'loss';
        else result = closePrice < order.openPrice ? 'win' : 'loss';
        const profitLoss =
          result === 'win' ? Math.round((order.investmentAmount * order.profitRate) / 100) : result === 'loss' ? -order.investmentAmount : 0;
        return {
          ...order,
          status: 'closed',
          result,
          closePrice,
          profitLoss,
          bonusDeducted: result === 'loss' ? order.bonusPortion : 0,
          closeTime: fmtDateTime(new Date()),
        };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, quotes]);

  // 全平台进行中订单（真实 + 模拟，用于顶部全局统计）
  const allLive = useMemo(
    () => orders.filter((order) => order.status === 'open' || order.status === 'pending'),
    [orders],
  );

  const tabLive = useMemo(
    () =>
      allLive
        .filter((order) => order.accountType === accountTab)
        .filter((order) => symbolFilter === 'all' || order.stockCode === symbolFilter)
        .filter((order) => typeFilter === 'all' || (order.orderType ?? 'market') === typeFilter)
        .sort((a, b) => {
          const ta = a.closeTime ? new Date(a.closeTime.replace(' ', 'T')).getTime() : Number.MAX_SAFE_INTEGER;
          const tb = b.closeTime ? new Date(b.closeTime.replace(' ', 'T')).getTime() : Number.MAX_SAFE_INTEGER;
          return ta - tb;
        }),
    [allLive, accountTab, symbolFilter, typeFilter],
  );

  /** 待触发条件单（只读分组）：按当前账户 Tab 过滤 */
  const pendingConditional = useMemo(
    () => orders.filter((order) => order.status === 'trigger_pending' && order.accountType === accountTab),
    [orders, accountTab],
  );

  // 品种维度汇总：该品种下进行中的看涨 / 看跌订单聚合
  const symbolRows = useMemo(() => {
    const groups = new Map<string, MockOrder[]>();
    allLive
      .filter((order) => order.accountType === accountTab)
      .forEach((order) => {
        const list = groups.get(order.stockCode) ?? [];
        list.push(order);
        groups.set(order.stockCode, list);
      });
    return Array.from(groups.entries())
      .map(([code, list]) => {
        // 平台账户统一 USD 单币种记账，订单金额即为 USD
        const usdOf = (order: MockOrder) => order.investmentAmount;
        const bull = list.filter((order) => order.tradeType === 'bull');
        const bear = list.filter((order) => order.tradeType === 'bear');
        const bullUsd = bull.reduce((s, order) => s + usdOf(order), 0);
        const bearUsd = bear.reduce((s, order) => s + usdOf(order), 0);
        const totalUsd = bullUsd + bearUsd;
        const profitRate = list.length ? list.reduce((s, order) => s + order.profitRate, 0) / list.length : 0;
        // 方向失衡：多头占比 >80% 或 <20% 视为单边敞口
        const bullShare = totalUsd > 0 ? bullUsd / totalUsd : 0.5;
        const imbalance =
          totalUsd === 0
            ? { tone: 'slate' as const, text: '无敞口' }
            : bullShare > 0.8
              ? { tone: 'red' as const, text: '单边偏多' }
              : bullShare < 0.2
                ? { tone: 'red' as const, text: '单边偏空' }
                : bullShare > 0.65
                  ? { tone: 'yellow' as const, text: '偏多' }
                  : bullShare < 0.35
                    ? { tone: 'yellow' as const, text: '偏空' }
                    : { tone: 'green' as const, text: '相对平衡' };
        // 潜在赔付敞口（USD）：赔付 = 本金返还 + 盈利（本金 × 赔率），减去对手方亏损本金
        const payoutIfBullWin = bull.reduce((s, order) => s + usdOf(order) * (1 + order.profitRate / 100), 0) - bearUsd;
        const payoutIfBearWin = bear.reduce((s, order) => s + usdOf(order) * (1 + order.profitRate / 100), 0) - bullUsd;
        const stale = quoteState(code).stale;
        return { code, list, bull, bear, bullUsd, bearUsd, totalUsd, profitRate, imbalance, payoutIfBullWin, payoutIfBearWin, stale, bullShare };
      })
      .sort((a, b) => Number(b.stale) - Number(a.stale) || b.totalUsd - a.totalUsd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allLive, accountTab, quotes, now]);

  const staleLiveCount = allLive.filter((order) => quoteState(order.stockCode).stale).length;

  /** 大额订单阈值（USD）：超过该值标记「大额」 */
  const BIG_ORDER_USD = 500;
  /** 单用户同向集中度告警阈值：同一用户同品种同方向进行中订单达到该笔数即标记 */
  const CONCENTRATION_ALERT = 3;
  const usdOfOrder = (order: MockOrder) => order.investmentAmount;

  // 单用户同向集中度：key = 账户|用户|品种|方向 → 进行中笔数（对敲/刷单风控点）
  const concentration = useMemo(() => {
    const map = new Map<string, number>();
    allLive.forEach((order) => {
      const key = `${order.accountType}|${order.userId}|${order.stockCode}|${order.tradeType}`;
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return map;
  }, [allLive]);

  // 断链开始时间记录：品种首次被观测到断链的时刻，用于断链时间轴（断链开始 / 已持续时长）
  const [staleSince, setStaleSince] = useState<Record<string, number>>({});
  useEffect(() => {
    const codes = Array.from(new Set(allLive.map((order) => order.stockCode)));
    setStaleSince((prev) => {
      const next: Record<string, number> = {};
      let changed = false;
      codes.forEach((code) => {
        if (quoteState(code).stale) {
          if (prev[code]) next[code] = prev[code];
          else {
            next[code] = Date.now();
            changed = true;
          }
        }
      });
      const sameKeys = Object.keys(prev).length === Object.keys(next).length && Object.keys(prev).every((c) => next[c]);
      return !changed && sameKeys ? prev : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotes, now, allLive]);

  /** 断链已持续秒数（未记录到断链开始返回 null） */
  const staleDurationSec = (code: string): number | null => {
    const since = staleSince[code];
    return since ? Math.floor((now - since) / 1000) : null;
  };

  /** 报价延迟（秒）：当前时间距最近一次报价时间的间隔 */
  const quoteAgeSec = (quote: QuoteSnapshot) =>
    Math.max(0, Math.floor((now - new Date(quote.updatedTime.replace(' ', 'T')).getTime()) / 1000));

  // 风控告警：单边失衡超阈值的品种（多头占比 ≥80% 或 ≤20%）
  const alertSymbols = useMemo(
    () => symbolRows.filter((row) => row.imbalance.tone === 'red').map((row) => row.code),
    [symbolRows],
  );

  /** 品种到期分布：未来 1 / 5 / 15 分钟内到期的进行中订单笔数 */
  const expiryBuckets = (list: MockOrder[]) => {
    const buckets = { m1: 0, m5: 0, m15: 0 };
    list.forEach((order) => {
      if (!order.closeTime) return;
      const remain = new Date(order.closeTime.replace(' ', 'T')).getTime() - now;
      if (remain <= 60_000) buckets.m1 += 1;
      else if (remain <= 300_000) buckets.m5 += 1;
      else if (remain <= 900_000) buckets.m15 += 1;
    });
    return buckets;
  };

  const globalStats = useMemo(() => {
    const liveReal = allLive.filter((order) => order.accountType === 'real');
    return {
      live: allLive.length,
      stale: staleLiveCount,
      symbols: new Set(allLive.map((order) => order.stockCode)).size,
      // 进行中本金合计（USD）：平台账户统一 USD 单币种记账
      amountUsd: liveReal.reduce((s, order) => s + order.investmentAmount, 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allLive, quotes, now]);

  const staleHandling = (order: MockOrder): { text: string; tone: 'yellow' | 'red' } => {
    if (!order.closeTime) return { text: '—', tone: 'yellow' };
    const expireAt = new Date(order.closeTime.replace(' ', 'T')).getTime();
    if (now - expireAt > 5 * 60 * 1000) return { text: '断链超时 → 转人工结算', tone: 'red' };
    return { text: '等待恢复后按恢复时价格结算（不延期不回退）', tone: 'yellow' };
  };

  const userCell = (order: MockOrder) => {
    const user = userById.get(order.userId);
    const sameDirection = concentration.get(`${order.accountType}|${order.userId}|${order.stockCode}|${order.tradeType}`) ?? 0;
    return (
      <button type="button" className="text-left" onClick={() => navigate(`/users/${order.userId}`)}>
        <div className="flex items-center gap-1">
          <span className="font-medium text-slate-950 hover:text-blue-700">{user?.nickname ?? `UID ${order.userId}`}</span>
          {sameDirection >= CONCENTRATION_ALERT && (
            <span className="rounded bg-rose-100 px-1 py-px text-[10px] font-medium text-rose-700">同向×{sameDirection}</span>
          )}
        </div>
        <div className="text-xs text-slate-500">UID {order.userId}</div>
      </button>
    );
  };

  /** 打开人工结算弹窗：结算价默认取当前报价中间价（断链时为最后一次报价），无行情回退开仓价 */
  const openManualSettle = (order: MockOrder) => {
    const { quote } = quoteState(order.stockCode);
    const mid = quote ? (quote.bid + quote.ask) / 2 : order.openPrice;
    setManualSettle({ order, price: String(mid), remark: '' });
  };

  /** 提交人工结算：api 模式调 POST /admin/orders/:id/manual-settle（服务端落库并事务内同步用户资产）；
   * 演示数据模式写入共享演示数据（订单管理 / 用户详情同源可见） */
  const submitManualSettle = async () => {
    if (!manualSettle) return;
    const closePrice = Number(manualSettle.price);
    if (!Number.isFinite(closePrice) || closePrice <= 0) return;
    const remark = manualSettle.remark || '人工结算';
    if (dataSource === 'api') {
      try {
        await apiClient.post(`/admin/orders/${manualSettle.order.id}/manual-settle`, {
          closePrice,
          remark,
        });
        setManualSettle(null);
        void loadOrders(true);
      } catch (error: any) {
        const message = error?.response?.data?.msg || error?.message || '人工结算失败';
        window.alert(`人工结算失败：${message}`);
      }
      return;
    }
    const updated = persistManualSettle({
      id: manualSettle.order.id,
      closePrice,
      remark,
      closeTime: fmtDateTime(new Date()),
    });
    if (updated) {
      setOrders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    }
    setManualSettle(null);
  };

  return (
    <div className="space-y-4">
      {/* 全局统计 */}
      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="进行中订单（全平台）" value={globalStats.live.toLocaleString()} tone="yellow" />
        <StatCard label="行情断链监控中" value={globalStats.stale.toLocaleString()} tone={globalStats.stale > 0 ? 'red' : 'green'} />
        <StatCard label="涉及品种数" value={globalStats.symbols.toLocaleString()} tone="blue" />
        <StatCard label="进行中本金合计（真实·USD）" value={fmtUsd(globalStats.amountUsd)} tone="green" />
      </div>

      {/* 行情供应商连接状态 */}
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white px-4 py-2.5 text-sm">
        <span className="text-xs font-medium text-slate-500">行情供应商连接</span>
        <StatusBadge
          tone={
            providerStatus?.connectionStatus === 'connected'
              ? 'green'
              : providerStatus?.connectionStatus === 'connecting'
                ? 'yellow'
                : providerStatus?.connectionStatus === 'disconnected'
                  ? 'red'
                  : 'slate'
          }
        >
          {providerStatus?.connectionStatus === 'connected'
            ? '已连接'
            : providerStatus?.connectionStatus === 'connecting'
              ? '连接中'
              : providerStatus?.connectionStatus === 'disconnected'
                ? '已断开'
                : '状态未知'}
        </StatusBadge>
        {typeof providerStatus?.subscribedSymbols === 'number' && (
          <span className="text-xs text-slate-500">订阅品种 {providerStatus.subscribedSymbols} 个</span>
        )}
        {globalStats.stale > 0 && (
          <span className="ml-auto text-xs text-rose-600">
            {globalStats.stale} 个品种行情断链，相关订单等待恢复结算或人工介入
          </span>
        )}
      </div>

      {/* 视图切换：账户 Tab + 展示维度 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white p-1">
        <div className="flex gap-1">
          {(
            [
              { key: 'real', label: '真实账户' },
              { key: 'demo', label: '模拟账户' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              onClick={() => {
                setAccountTab(tab.key);
                setSymbolFilter('all');
              }}
              className={`rounded px-4 py-1.5 text-sm font-medium transition ${
                accountTab === tab.key ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          {(
            [
              { key: 'orders', label: '订单维度' },
              { key: 'symbols', label: '品种汇总' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setViewMode(tab.key)}
              className={`rounded px-4 py-1.5 text-sm font-medium transition ${
                viewMode === tab.key ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 风控告警横幅：单边失衡超阈值的品种 */}
      {alertSymbols.length > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          <TriangleAlert className="h-4 w-4 shrink-0" />
          <span>
            风险告警：{alertSymbols.join('、')} 品种单边失衡超阈值（多头占比 ≥80% 或 ≤20%），请关注赔付敞口
          </span>
        </div>
      )}
      {viewMode === 'orders' ? (
        <>
        {/* 待触发条件单：只读分组，不参与结算操作（撤单在用户详情/订单管理中执行） */}
        <SectionCard
          title={`待触发条件单（${accountTab === 'real' ? '真实账户' : '模拟账户'}）`}
          extra={
            <span className="text-xs text-slate-500">
              限价/定时条件单，满足条件后由服务端自动开仓并进入右侧进行中列表；本分组只读
            </span>
          }
        >
          <DataTable
            loading={loading}
            rows={pendingConditional}
            rowKey={(row) => row.id}
            emptyText="暂无待触发条件单"
            columns={[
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
              { key: 'stock', title: '标的', render: (order) => order.stockCode },
              {
                key: 'orderType',
                title: '类型',
                render: (order) => (
                  <StatusBadge tone="violet">{orderTypeText[order.orderType ?? 'market']}</StatusBadge>
                ),
              },
              {
                key: 'trigger',
                title: '触发条件',
                render: (order) => <span className="font-mono text-xs">{orderTriggerText(order)}</span>,
              },
              {
                key: 'tradeType',
                title: '方向',
                render: (order) => (
                  <StatusBadge tone={order.tradeType === 'bull' ? 'red' : 'cyan'}>{order.tradeType === 'bull' ? '看涨' : '看跌'}</StatusBadge>
                ),
              },
              { key: 'amount', title: '本金（USD）', render: (order) => <span className="font-medium text-slate-950">{fmtUsd(order.investmentAmount)}</span> },
              {
                key: 'expire',
                title: '有效期至',
                render: (order) => <span className="text-xs text-slate-600">{order.expireAt || '—'}</span>,
              },
            ]}
          />
        </SectionCard>

        {/* ========== 订单维度：每一笔进行中订单的结算监控 ========== */}
        <SectionCard
          title={`进行中订单（${accountTab === 'real' ? '真实账户' : '模拟账户'}）`}
          extra={
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="inline-flex h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                行情实时联动 · 到期自动确认盈亏 · 断链订单等待恢复结算
              </div>
              <select
                className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
                value={symbolFilter}
                onChange={(event) => setSymbolFilter(event.target.value)}
              >
                <option value="all">全部品种</option>
                {Array.from(new Set(allLive.filter((order) => order.accountType === accountTab).map((order) => order.stockCode))).map((code) => (
                  <option key={code} value={code}>{code}</option>
                ))}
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
              <Button variant="secondary" onClick={() => void loadOrders()} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                刷新
              </Button>
            </div>
          }
        >
          <DataTable
            loading={loading}
            rows={tabLive}
            rowKey={(row) => row.id}
            emptyText="暂无进行中订单"
            columns={[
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
                title: '订单类型',
                render: (order) => (
                  <StatusBadge tone="violet">{orderTypeText[order.orderType ?? 'market']}</StatusBadge>
                ),
              },
              {
                key: 'amount',
                title: '本金（USD）',
                render: (order) =>
                  usdOfOrder(order) >= BIG_ORDER_USD ? (
                    <div>
                      <div className={accountTab === 'real' ? 'font-medium text-rose-700' : 'font-medium text-rose-700'}>{fmtUsd(usdOfOrder(order))}</div>
                      <span className="mt-0.5 inline-flex rounded bg-rose-100 px-1 py-px text-[10px] font-medium text-rose-700">大额</span>
                    </div>
                  ) : (
                    <span className="font-medium text-slate-950">{fmtUsd(order.investmentAmount)}</span>
                  ),
              },
              {
                key: 'profitRate',
                title: '赔率',
                render: (order) => <span className="font-mono text-xs text-slate-700">{Number(order.profitRate ?? 0).toFixed(0)}%</span>,
              },
              {
                key: 'openPrice',
                title: '开仓价',
                render: (order) => <span className="font-mono text-xs">{Number(order.openPrice).toFixed(4)}</span>,
              },
              {
                key: 'quote',
                title: '当前行情',
                render: (order) => {
                  const { quote, stale } = quoteState(order.stockCode);
                  if (!quote) return <span className="text-xs text-slate-400">无行情</span>;
                  const mid = (quote.bid + quote.ask) / 2;
                  return (
                    <div className="font-mono text-xs">
                      <div className={stale ? 'text-amber-600' : 'text-slate-800'}>{mid.toFixed(4)}</div>
                      <div className="text-slate-400">
                        {quote.updatedTime.split(' ')[1]} · {quoteAgeSec(quote)}s 前
                      </div>
                    </div>
                  );
                },
              },
              {
                key: 'quoteHealth',
                title: '行情时效',
                render: (order) => {
                  const { quote, stale } = quoteState(order.stockCode);
                  if (!quote) return <StatusBadge tone="slate">无行情源</StatusBadge>;
                  return stale ? (
                    <StatusBadge tone="yellow">
                      <span className="inline-flex items-center gap-1">
                        <TriangleAlert className="h-3 w-3" />
                        断链（{staleThresholdOf(order.stockCode)}s 阈值）
                      </span>
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="green">实时（{quote.source}）</StatusBadge>
                  );
                },
              },
              {
                key: 'preview',
                title: '当前走势预览',
                render: (order) => {
                  const { quote, stale } = quoteState(order.stockCode);
                  if (!quote || stale) return <span className="text-xs text-slate-400">待行情恢复</span>;
                  const mid = (quote.bid + quote.ask) / 2;
                  const rising = mid > order.openPrice;
                  const expectedWin = order.tradeType === 'bull' ? rising : !rising;
                  return <StatusBadge tone={expectedWin ? 'green' : 'red'}>{expectedWin ? '预计盈利' : '预计亏损'}</StatusBadge>;
                },
              },
              {
                key: 'countdown',
                title: '结算倒计时',
                render: (order) => {
                  if (!order.closeTime) return <span className="text-xs text-slate-400">—</span>;
                  const expireAt = new Date(order.closeTime.replace(' ', 'T')).getTime();
                  const remain = expireAt - now;
                  if (remain <= 0) {
                    const { stale } = quoteState(order.stockCode);
                    return stale ? <StatusBadge tone="yellow">已到期 · 待恢复结算</StatusBadge> : <StatusBadge tone="green">结算中…</StatusBadge>;
                  }
                  return <span className="font-mono text-sm font-medium text-slate-900">{fmtCountdown(remain)}</span>;
                },
              },
              {
                key: 'staleHandling',
                title: '断链处理',
                render: (order) => {
                  const { quote, stale } = quoteState(order.stockCode);
                  if (!quote) return <span className="text-xs text-slate-400">—</span>;
                  if (!stale) return <span className="text-xs text-slate-400">正常结算</span>;
                  // 断链时间轴：断链开始时刻 + 已持续时长（供运维定位行情源问题与事后审计）
                  const handling = staleHandling(order);
                  const duration = staleDurationSec(order.stockCode);
                  return (
                    <div className="space-y-0.5">
                      <StatusBadge tone={handling.tone}>{handling.text}</StatusBadge>
                      {duration !== null && (
                        <div className="text-[10px] text-slate-400">
                          断链开始 {new Date(staleSince[order.stockCode]).toLocaleTimeString('zh-CN', { hour12: false })} · 已持续 {duration}s
                        </div>
                      )}
                    </div>
                  );
                },
              },
              {
                key: 'time',
                title: '开仓 / 到期',
                render: (order) => (
                  <div className="text-xs">
                    <div>{order.openTime}</div>
                    <div className="text-slate-500">{order.closeTime ?? '-'}</div>
                  </div>
                ),
              },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (order) => {
                  // 已到期订单可人工结算：api 模式下到期即可介入（服务端断链期间不会自动结算）；演示模式要求行情断链
                  const expired = order.closeTime ? new Date(order.closeTime.replace(' ', 'T')).getTime() <= now : false;
                  const { stale } = quoteState(order.stockCode);
                  const canManual = expired && (dataSource === 'api' || stale);
                  return (
                    <div className="flex items-center gap-1">
                      <Button className="h-8 px-2 text-xs" onClick={() => setDetail(order)}>
                        详情
                      </Button>
                      {canManual && (
                        <Button variant="secondary" className="h-8 px-2 text-xs" onClick={() => openManualSettle(order)}>
                          人工结算
                        </Button>
                      )}
                    </div>
                  );
                },
              },
            ]}
          />
        </SectionCard>
        </>
      ) : (
        /* ========== 品种维度：品种下进行中看涨/看跌订单汇总，用于品种监控 ========== */
        <SectionCard
          title={`品种汇总（${accountTab === 'real' ? '真实账户' : '模拟账户'}）`}
          extra={
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              按品种聚合进行中的看涨 / 看跌订单，监控方向失衡与赔付敞口
            </div>
          }
        >
          <DataTable
            loading={loading}
            rows={symbolRows}
            rowKey={(row) => row.code}
            emptyText="暂无进行中订单"
            columns={[
              {
                key: 'code',
                title: '品种',
                frozen: 'left',
                render: (row) => {
                  const { quote } = quoteState(row.code);
                  return (
                    <div>
                      <div className="flex items-center gap-1">
                        <span className="font-medium text-slate-950">{row.code}</span>
                        {row.stale && <TriangleAlert className="h-3.5 w-3.5 text-amber-500" />}
                        {row.imbalance.tone === 'red' && (
                          <span className="rounded bg-red-100 px-1 py-px text-[10px] font-medium text-red-700">超阈值</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">{quote?.name ?? row.list[0]?.stockName}</div>
                    </div>
                  );
                },
              },
              {
                key: 'orders',
                title: '进行中订单',
                render: (row) => (
                  <span className="font-medium text-slate-950">{row.list.length.toLocaleString()} 笔</span>
                ),
              },
              {
                key: 'expiry',
                title: '到期分布',
                render: (row) => {
                  const buckets = expiryBuckets(row.list);
                  return (
                    <div className="text-xs text-slate-600">
                      <div>1分钟内 <span className={buckets.m1 > 0 ? 'font-medium text-amber-700' : ''}>{buckets.m1}</span> 笔</div>
                      <div>5分钟内 <span className={buckets.m5 > 0 ? 'font-medium text-slate-900' : ''}>{buckets.m5}</span> 笔</div>
                      <div>15分钟内 {buckets.m15} 笔</div>
                    </div>
                  );
                },
              },
              {
                key: 'bullBear',
                title: '看涨 / 看跌（笔数 · 本金 USD）',
                render: (row) => (
                  <div className="text-xs">
                    <div className="text-rose-700">看涨 {row.bull.length} 笔 · {fmtUsd(row.bullUsd)}</div>
                    <div className="text-cyan-700">看跌 {row.bear.length} 笔 · {fmtUsd(row.bearUsd)}</div>
                  </div>
                ),
              },
              {
                key: 'imbalance',
                title: '方向失衡',
                render: (row) => (
                  <div className="space-y-1">
                    <StatusBadge tone={row.imbalance.tone}>{row.imbalance.text}</StatusBadge>
                    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full ${row.bullShare > 0.5 ? 'bg-rose-400' : 'bg-cyan-400'}`}
                        style={{ width: `${Math.round(row.bullShare * 100)}%` }}
                      />
                    </div>
                    <div className="text-[10px] text-slate-400">多 {Math.round(row.bullShare * 100)}% / 空 {100 - Math.round(row.bullShare * 100)}%</div>
                  </div>
                ),
              },
              {
                key: 'totalUsd',
                title: '本金合计（USD）',
                render: (row) => <span className="font-medium text-slate-950">{fmtUsd(row.totalUsd)}</span>,
              },
              {
                key: 'exposure',
                title: '潜在赔付敞口（USD）',
                render: (row) => (
                  <div className="text-xs">
                    <div className={row.payoutIfBullWin > 0 ? 'text-rose-700' : 'text-slate-500'}>
                      多头全胜 {row.payoutIfBullWin > 0 ? '+' : ''}{fmtUsd(row.payoutIfBullWin)}
                    </div>
                    <div className={row.payoutIfBearWin > 0 ? 'text-cyan-700' : 'text-slate-500'}>
                      空头全胜 {row.payoutIfBearWin > 0 ? '+' : ''}{fmtUsd(row.payoutIfBearWin)}
                    </div>
                  </div>
                ),
              },
              {
                key: 'quote',
                title: '当前行情',
                render: (row) => {
                  const { quote, stale } = quoteState(row.code);
                  if (!quote) return <span className="text-xs text-slate-400">无行情</span>;
                  const mid = (quote.bid + quote.ask) / 2;
                  return (
                    <div className="font-mono text-xs">
                      <div className={stale ? 'text-amber-600' : 'text-slate-800'}>{mid.toFixed(4)}</div>
                      <div className="text-slate-400">
                        {quote.updatedTime.split(' ')[1]} · {quoteAgeSec(quote)}s 前 · 日涨跌 {quote.dayChangePct > 0 ? '+' : ''}{quote.dayChangePct}%
                      </div>
                    </div>
                  );
                },
              },
              {
                key: 'quoteHealth',
                title: '行情时效',
                render: (row) => {
                  const { quote, stale } = quoteState(row.code);
                  if (!quote) return <StatusBadge tone="slate">无行情源</StatusBadge>;
                  return stale ? (
                    <StatusBadge tone="yellow">
                      <span className="inline-flex items-center gap-1">
                        <TriangleAlert className="h-3 w-3" />
                        断链（{staleThresholdOf(row.code)}s 阈值）
                      </span>
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="green">实时（{quote.source}）</StatusBadge>
                  );
                },
              },
              {
                key: 'rate',
                title: '平均赔率',
                render: (row) => <span className="text-xs text-slate-600">{(row.profitRate / 100).toFixed(2)}x</span>,
              },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (row) => (
                  <Button
                    className="h-8 px-2 text-xs"
                    onClick={() => {
                      setSymbolFilter(row.code);
                      setViewMode('orders');
                    }}
                  >
                    查看明细
                  </Button>
                ),
              },
            ]}
          />
        </SectionCard>
      )}

      {manualSettle && (
        <Modal title={`人工结算 ${manualSettle.order.orderNo ?? `T${manualSettle.order.id}`}`} onClose={() => setManualSettle(null)} widthClass="max-w-md">
          <div className="space-y-3">
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              该订单已到期且行情断链，需人工录入结算价完成结算。真实链路：POST /admin/orders/{manualSettle.order.id}/manual-settle
              （需结算权限，操作人与备注写入操作日志）。
            </div>
            <InfoField
              label="用户 / 标的"
              value={`${userById.get(manualSettle.order.userId)?.nickname ?? `UID ${manualSettle.order.userId}`} · ${manualSettle.order.stockCode} · ${manualSettle.order.tradeType === 'bull' ? '看涨' : '看跌'}`}
            />
            <InfoField
              label="开仓价 / 到期时间"
              value={`${Number(manualSettle.order.openPrice).toFixed(4)} / ${manualSettle.order.closeTime ?? '-'}`}
            />
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">结算价（用于确认盈亏，默认取最后一次报价中间价）</label>
              <input
                className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono text-sm outline-none transition focus:border-blue-500"
                value={manualSettle.price}
                onChange={(event) => setManualSettle({ ...manualSettle, price: event.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">备注（操作原因）</label>
              <textarea
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-blue-500"
                rows={2}
                placeholder="如：US30 行情源断链超 5 分钟，按人工核定价格结算"
                value={manualSettle.remark}
                onChange={(event) => setManualSettle({ ...manualSettle, remark: event.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setManualSettle(null)}>
                取消
              </Button>
              <Button onClick={submitManualSettle}>确认结算</Button>
            </div>
          </div>
        </Modal>
      )}

      <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        交易监控承担结算中心职责：进行中订单的平仓价取自行情管理的品种实时报价（bid/ask 中间价），到期后按该价格确认盈亏并同步 APP；
        行情断链（超过品种失效阈值，默认 30 秒）时订单保持「进行中」，恢复报价后按恢复时价格结算（不延期不回退）；持续断链超过 5 分钟转人工结算，
        可通过「人工结算」录入结算价完成（需权限并写入操作日志）。风控标识：本金 ≥$500 标记「大额」，同一用户同品种同方向 ≥3 笔标记「同向」集中度，
        品种多空占比 ≥80% 或 ≤20% 触发页面顶部告警。行情快照来自行情管理实时报价接口（GET /admin/market/quotes，随订单每 5 秒轮询刷新），
        到期订单由服务端结算任务按结算时点报价完成结算。
      </div>

      {detail && (
        <Modal title={`订单详情 ${detail.orderNo ?? `T${detail.id}`}`} onClose={() => setDetail(null)} widthClass="max-w-lg">
          <div className="divide-y divide-slate-100">
            <InfoField label="用户" value={`${userById.get(detail.userId)?.nickname ?? ''}（UID ${detail.userId}）`} />
            <InfoField label="账户类型" value={detail.accountType === 'real' ? '真实账户' : '模拟账户（USD 计价）'} />
            <InfoField label="交易平台" value={orderPlatformText(detail)} />
            <InfoField label="标的" value={`${detail.stockCode} · ${detail.stockName}`} />
            <InfoField label="方向 / 盈利率" value={`${detail.tradeType === 'bull' ? '看涨' : '看跌'} · ${detail.profitRate}%`} />
            {detail.accountType === 'real' ? (
              <>
                <InfoField label="本金（USD）" value={formatUsdAmount(detail.investmentAmount)} />
                <InfoField label="出资拆分" value={`真实 ${detail.realCashPortion.toLocaleString()} + 赠金 ${detail.bonusPortion.toLocaleString()}`} />
              </>
            ) : (
              <InfoField label="本金" value={fmtUsd(detail.investmentAmount)} />
            )}
            <InfoField label="开仓价" value={Number(detail.openPrice).toFixed(6)} />
            <InfoField label="平仓价" value={detail.closePrice ? Number(detail.closePrice).toFixed(6) : '未平仓（以行情实时价结算）'} />
            <InfoField label="时长" value={`${detail.durationSeconds >= 60 ? `${Math.round(detail.durationSeconds / 60)} 分钟` : `${detail.durationSeconds} 秒`}`} />
            <InfoField label="开仓 / 到期时间" value={`${detail.openTime || '-'} / ${detail.closeTime || '-'}`} />
            <InfoField
              label="行情状态"
              value={(() => {
                const { quote, stale } = quoteState(detail.stockCode);
                if (!quote) return '无行情源';
                if (stale) {
                  const duration = staleDurationSec(detail.stockCode);
                  return `断链：等待恢复后按恢复时价格结算，超 5 分钟转人工结算${duration !== null ? `（断链开始 ${new Date(staleSince[detail.stockCode]).toLocaleTimeString('zh-CN', { hour12: false })}，已持续 ${duration}s）` : ''}`;
                }
                return `实时报价（${quote.source} · ${quote.updatedTime}，${quoteAgeSec(quote)}s 前）`;
              })()}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ============ API 辅助：接口优先、回退演示数据 ============ */

function extractList(response: unknown): MockOrder[] {
  const payload = extractData<{ orders?: MockOrder[] }>(response) as { orders?: MockOrder[] } | null;
  return Array.isArray(payload?.orders) ? payload.orders : [];
}
