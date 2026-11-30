import { useEffect, useState } from 'react';
import { LineChart, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Pagination,
  StatCard,
  StatusBadge,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData } from '../../utils/api';
import { instrumentCategoryText, type QuoteSnapshot } from '../../mock/platformData';
import { PushStrategyPanel } from './PushStrategyPanel';

/** GET /admin/market/quotes 行项：QuoteSnapshot 字段 + 品种类型（products.type 原值，用于分类筛选） */
type QuoteRow = QuoteSnapshot & { type?: string };

/** 品种类型 → 分类（对齐后端 admin-market.controller 的 CATEGORY_MAP） */
const quoteTypeCategory: Record<string, string> = {
  商品: 'commodity',
  外汇: 'forex',
  Crypto: 'crypto',
  指数: 'index',
  股票: 'stock',
};

/** 两笔报价间隔展示：毫秒 → 秒 */
export const formatInterval = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`;

export function QuoteDataManagement() {
  /** 页内 Tab：实时行情 / 行情推送策略 */
  const [activeTab, setActiveTab] = useState<'quotes' | 'push'>('quotes');
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | string>('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  /** session 内已执行「下架并告警」的品种（本地标记，不真实调用交易配置接口） */
  const [delistedSymbols, setDelistedSymbols] = useState<Set<string>>(new Set());
  const [alertTarget, setAlertTarget] = useState<QuoteRow | null>(null);

  useEffect(() => {
    // 筛选条件变化时回到第一页
    setPage(1);
  }, [keyword, categoryFilter]);

  useEffect(() => {
    void fetchQuotes();
  }, []);

  const fetchQuotes = async () => {
    setLoading(true);
    try {
      // 接口：GET /admin/market/quotes（实时报价快照，来自 Redis 最新 tick）
      const response = await apiClient.get('/admin/market/quotes');
      const payload = extractData<QuoteRow[]>(response);
      setQuotes(Array.isArray(payload) ? payload : []);
      setLoadFailed(false);
    } catch {
      // 接口失败 → 空态，不回退 mock 报价
      setQuotes([]);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const liveCount = quotes.filter((item) => item.status === 'live').length;
  const staleCount = quotes.length - liveCount;
  const tradingCount = quotes.filter((item) => item.tradeStatus === 'trading').length;
  /** 延迟告警数：链路状态为延迟或断链的品种 */
  const delayAlertCount = quotes.filter((item) => item.delayStatus !== 'normal').length;

  const refreshSource = async () => {
    // 接口：重新拉取 GET /admin/market/quotes，失效状态以最新报价为准（后端无独立刷新端点，不伪造恢复）
    await fetchQuotes();
    setToast({ message: '已刷新行情数据，各品种状态以最新报价为准', type: 'success' });
  };

  /** 确认「下架并告警」：调用后端 POST /admin/market/trading-configs/:symbol/delist-alert（下架品种 + 写审计日志） */
  const confirmDelistAlert = async () => {
    if (!alertTarget) return;
    const target = alertTarget;
    try {
      await apiClient.post(`/admin/market/trading-configs/${encodeURIComponent(target.symbol)}/delist-alert`);
      setDelistedSymbols((prev) => new Set(prev).add(target.symbol));
      setToast({ message: `已下架 ${target.symbol} 交易并记录告警`, type: 'success' });
    } catch {
      setToast({ message: `下架 ${target.symbol} 失败，请确认登录状态后重试`, type: 'error' });
    } finally {
      setAlertTarget(null);
    }
  };

  const openViewer = (symbol: string) => {
    window.open(`/market/quote-viewer/${symbol}`, '_blank', 'width=1080,height=820');
  };

  const filtered = quotes.filter((item) => {
    if (categoryFilter !== 'all' && quoteTypeCategory[item.type ?? ''] !== categoryFilter) return false;
    if (!keyword.trim()) return true;
    const text = keyword.trim().toLowerCase();
    return item.symbol.toLowerCase().includes(text) || item.name.toLowerCase().includes(text);
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filtered.slice((safePage - 1) * limit, safePage * limit);

  return (
    <div className="space-y-4">
      {/* 页内 Tab：实时行情 / 行情推送策略 */}
      <div className="flex w-fit gap-1 rounded-md border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setActiveTab('quotes')}
          className={`rounded px-3 py-1.5 text-sm font-medium transition ${activeTab === 'quotes' ? 'bg-blue-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          实时行情
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('push')}
          className={`rounded px-3 py-1.5 text-sm font-medium transition ${activeTab === 'push' ? 'bg-blue-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          行情推送策略
        </button>
      </div>

      {activeTab === 'push' ? (
        <PushStrategyPanel notify={(message, type) => setToast({ message, type })} />
      ) : (
        <>
      {loadFailed && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          <span>⚠️ 行情接口不可用或登录已失效，暂无行情数据。请以管理员账号重新登录后刷新本页。</span>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-5">
        <StatCard label="品种数量" value={quotes.length.toLocaleString()} tone="blue" />
        <StatCard label="今日可交易品种" value={tradingCount.toLocaleString()} tone="green" />
        <StatCard label="实时报价中" value={liveCount.toLocaleString()} tone="cyan" />
        <StatCard label="报价失效" value={staleCount.toLocaleString()} tone="slate" />
        <StatCard label="延迟告警" value={delayAlertCount.toLocaleString()} tone="yellow" />
      </div>

      {delayAlertCount > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
          提醒：{delayAlertCount} 个品种报价链路异常（延迟或断链），前端对应品种展示断联提示；可对相关品种执行「下架并告警」暂停交易。
        </div>
      )}

      <DataTable
        loading={loading}
        rows={pagedRows}
        rowKey={(row) => row.symbol}
        emptyText="暂无行情数据"
        toolbar={
          <>
            <input
              className="h-9 w-64 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500"
              placeholder="搜索品种代码 / 名称"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
            >
              <option value="all">全部类型</option>
              {(Object.keys(instrumentCategoryText) as Array<keyof typeof instrumentCategoryText>).map((key) => (
                <option key={key} value={key}>
                  {instrumentCategoryText[key]}
                </option>
              ))}
            </select>
            {filtered.length !== quotes.length && (
              <span className="text-xs text-slate-400">
                筛选出 {filtered.length}/{quotes.length} 个品种
              </span>
            )}
          </>
        }
        actions={
          <>
            <Button onClick={() => void fetchQuotes()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
            {staleCount > 0 && (
              <Button variant="primary" onClick={() => void refreshSource()}>
                触发行情源刷新
              </Button>
            )}
          </>
        }
        columns={[
          { key: 'symbol', title: '品种代码', frozen: 'left', render: (item) => <span className="font-mono font-medium text-slate-950">{item.symbol}</span> },
          { key: 'name', title: '名称', frozen: 'left', render: (item) => <span className="text-slate-950">{item.name}</span> },
          {
            key: 'tradeStatus',
            title: '交易状态',
            render: (item) => (
              <StatusBadge tone={item.tradeStatus === 'trading' ? 'green' : 'slate'}>
                {item.tradeStatus === 'trading' ? '交易中' : '休市'}
              </StatusBadge>
            ),
          },
          {
            key: 'status',
            title: '行情状态',
            render: (item) => (
              <StatusBadge tone={item.status === 'live' ? 'green' : 'yellow'}>
                {item.status === 'live' ? '实时' : '失效'}
              </StatusBadge>
            ),
          },
          {
            key: 'delayStatus',
            title: '链路状态',
            render: (item) => (
              <StatusBadge tone={item.delayStatus === 'normal' ? 'green' : item.delayStatus === 'delayed' ? 'yellow' : 'red'}>
                {item.delayStatus === 'normal' ? '正常' : item.delayStatus === 'delayed' ? '延迟' : '断链'}
              </StatusBadge>
            ),
          },
          { key: 'bid', title: '买价 Bid', render: (item) => <span className="font-mono">{item.bid}</span> },
          { key: 'ask', title: '卖价 Ask', render: (item) => <span className="font-mono">{item.ask}</span> },
          {
            key: 'change',
            title: '日涨跌',
            render: (item) => (
              <span className={item.dayChangePct >= 0 ? 'font-medium text-emerald-600' : 'font-medium text-rose-600'}>
                {item.dayChangePct >= 0 ? '+' : ''}
                {item.dayChangePct.toFixed(2)}%
              </span>
            ),
          },
          { key: 'source', title: '报价源', render: (item) => item.source },
          { key: 'updatedTime', title: '最新报价时间', render: (item) => item.updatedTime },
          {
            key: 'interval',
            title: '最新报价时间差',
            render: (item) => (
              <span className={`font-mono text-xs ${item.intervalMs > 3000 ? 'font-medium text-amber-600' : 'text-slate-600'}`}>
                {formatInterval(item.intervalMs)}
              </span>
            ),
          },
          {
            key: 'latency',
            title: '延迟',
            render: (item) => (
              <span className={`font-mono text-xs ${item.latencyMs > 1000 ? 'font-medium text-amber-600' : 'text-slate-600'}`}>
                {item.latencyMs > 0 ? `${item.latencyMs}ms` : '—'}
              </span>
            ),
          },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (item) => (
              <div className="flex gap-1">
                <Button className="h-8 px-2 text-xs" onClick={() => openViewer(item.symbol)}>
                  <LineChart className="h-3.5 w-3.5" />
                  查看行情
                </Button>
                {(item.delayStatus === 'delayed' || item.delayStatus === 'broken') && (
                  delistedSymbols.has(item.symbol) ? (
                    <StatusBadge tone="slate">已下架</StatusBadge>
                  ) : (
                    <Button variant="danger" className="h-8 px-2 text-xs" onClick={() => setAlertTarget(item)}>
                      <ShieldAlert className="h-3.5 w-3.5" />
                      下架并告警
                    </Button>
                  )
                )}
              </div>
            ),
          },
        ]}
      />

      <Pagination
        page={safePage}
        totalPages={totalPages}
        total={filtered.length}
        limit={limit}
        onPageChange={setPage}
        onLimitChange={(value) => {
          setLimit(value);
          setPage(1);
        }}
      />

      {alertTarget && (
        <ConfirmDialog
          title="下架并告警"
          message={`确认对 ${alertTarget.symbol}（${alertTarget.name}）执行下架并告警？将下架该品种交易并向值班渠道发送告警通知（联动品种交易配置 enabled=false，写审计日志）。`}
          confirmText="确认下架并告警"
          danger
          onCancel={() => setAlertTarget(null)}
          onConfirm={() => void confirmDelistAlert()}
        />
      )}
        </>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
