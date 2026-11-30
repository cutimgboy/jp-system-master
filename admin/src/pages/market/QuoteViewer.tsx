import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Download, RefreshCw, Search, Timer } from 'lucide-react';
import { Button, StatusBadge } from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { InfoField } from '../user-management/shared';
import { apiClient, extractData, isSuccessResponse } from '../../utils/api';
import type { QuoteSnapshot, QuoteTick, QuoteTrade } from '../../mock/platformData';

/** 当天日期（YYYY-MM-DD，本地时区） */
const todayStr = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** 订单报价追溯（GET /admin/market/quote-trace/:orderId 回包）：查不到 tick 时报价/报价源为 null，前端展示 '-' */
interface QuoteOrderTrace {
  orderNo: string;
  symbol: string;
  direction: 'bull' | 'bear';
  openTime: string;
  openBid: number | null;
  openAsk: number | null;
  openSource: string | null;
  settleTime: string;
  settleBid: number | null;
  settleAsk: number | null;
  settleSource: string | null;
  latencyNote: string;
}

const formatInterval = (ms: number) => {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} 秒`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return seconds > 0 ? `${minutes} 分 ${seconds} 秒` : `${minutes} 分钟`;
};

/** 买卖盘情绪（GET /api/quote/sentiment/:code，APP 交易页看涨/看跌比例同源） */
interface QuoteSentiment {
  buyVolume: number;
  sellVolume: number;
  buyRatio: number;
  sellRatio: number;
  latestPrice: number;
  latestTime: string;
  hasData: boolean;
}

export function QuoteViewer() {
  const { symbol = '' } = useParams();
  const [quote, setQuote] = useState<QuoteSnapshot | null>(null);
  const [ticks, setTicks] = useState<QuoteTick[]>([]);
  // 逐笔成交记录（ticker），随查看日期联动加载
  const [trades, setTrades] = useState<QuoteTrade[]>([]);
  // 买卖盘情绪（今日累计委托量占比，与 APP 交易页看涨/看跌比例同口径）
  const [sentiment, setSentiment] = useState<QuoteSentiment | null>(null);
  const [loading, setLoading] = useState(true);
  // 当前查看日期（默认真实「今天」，支持近 7 日切换）
  const [viewDate, setViewDate] = useState(todayStr);
  // 订单报价追溯
  const [traceInput, setTraceInput] = useState('');
  const [trace, setTrace] = useState<QuoteOrderTrace | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // 近 7 日日期选项（以真实「今天」为起点向前推 6 天）
  const dateOptions = useMemo(() => {
    const base = new Date(`${todayStr()}T00:00:00`);
    const pad = (n: number) => String(n).padStart(2, '0');
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(d.getDate() - i);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    });
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      // 接口：GET /admin/market/quotes（后端无按品种单查端点，拉取快照列表后按 symbol 匹配）
      const response = await apiClient.get('/admin/market/quotes');
      const list = extractData<QuoteSnapshot[]>(response);
      const found = Array.isArray(list) ? list.find((item) => item.symbol === symbol) ?? null : null;
      setQuote(found);
    } catch {
      // 接口失败 → 空态（「未找到该品种的行情数据」），不回退 mock 报价
      setQuote(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    document.title = `${symbol} 实时行情 - 行情查看器`;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

  // 按所选日期加载报价明细（接口失败或无数据 → 空态，不回退 mock 生成）
  useEffect(() => {
    if (!quote) return;
    // 目标接口：GET /admin/market/quotes/:symbol/ticks?date=YYYY-MM-DD（含买一/卖一档累计委托量）
    apiClient
      .get(`/admin/market/quotes/${symbol}/ticks`, { params: { date: viewDate } })
      .then((response) => {
        const payload = extractData<QuoteTick[]>(response);
        setTicks(Array.isArray(payload) ? payload : []);
      })
      .catch(() => setTicks([]));
    // 目标接口：GET /admin/market/quotes/:symbol/trades?date=YYYY-MM-DD（逐笔成交）
    apiClient
      .get(`/admin/market/quotes/${symbol}/trades`, { params: { date: viewDate } })
      .then((response) => {
        const payload = extractData<QuoteTrade[]>(response);
        setTrades(Array.isArray(payload) ? payload : []);
      })
      .catch(() => setTrades([]));
  }, [quote, symbol, viewDate]);

  // 买卖盘情绪：仅今日有效（后端按今日 stock_ticks 聚合），5s 轮询与 APP 同步（页面隐藏时暂停）
  useEffect(() => {
    if (!quote || viewDate !== todayStr()) {
      setSentiment(null);
      return;
    }
    const loadSentiment = async () => {
      try {
        // 目标接口：GET /api/quote/sentiment/:code（与 APP 交易页看涨/看跌比例同源）
        const response = await apiClient.get(`/api/quote/sentiment/${symbol}`);
        setSentiment(isSuccessResponse(response) ? extractData<QuoteSentiment>(response) : null);
      } catch {
        setSentiment(null);
      }
    };
    void loadSentiment();
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadSentiment();
    }, 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote, symbol, viewDate]);

  /** 导出当前明细 rows 为 CSV（含表头），通过 Blob + a[download] 下载 */
  const exportCsv = () => {
    if (!quote) return;
    const header = ['报价时间', '买价 Bid', '卖价 Ask', '买一档委托量', '卖一档委托量', '与上一笔间隔(ms)', '报价源'];
    const lines = ticks.map((t) => [t.time, t.bid, t.ask, t.bidVolume1 ?? '', t.askVolume1 ?? '', t.gapMs, quote.source].join(','));
    // 追加 BOM，便于 Excel 识别中文表头
    const csv = `\uFEFF${[header.join(','), ...lines].join('\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `quotes-${symbol}-${viewDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setToast({ message: `已导出 ${ticks.length} 笔报价明细（${viewDate}）`, type: 'success' });
  };

  /** 按订单号追溯开仓 / 结算时刻的报价快照（接口失败 → 空态，不回退 mock） */
  const runTrace = async () => {
    const orderId = traceInput.trim();
    if (!orderId) {
      setToast({ message: '请输入订单号', type: 'warning' });
      return;
    }
    setTraceLoading(true);
    try {
      // 接口：GET /admin/market/quote-trace/:orderId（快照取自 stock_ticks 最近一笔 tick，无快照时报价为 null）
      const response = await apiClient.get(`/admin/market/quote-trace/${encodeURIComponent(orderId)}`);
      const payload = extractData<QuoteOrderTrace | null>(response);
      setTrace(payload);
      if (!payload) setToast({ message: '未找到该订单的报价快照', type: 'warning' });
    } catch {
      setTrace(null);
      setToast({ message: '未找到该订单的报价快照', type: 'warning' });
    } finally {
      setTraceLoading(false);
    }
  };

  const stats = useMemo(() => {
    const gaps = ticks.map((t) => t.gapMs).filter((g) => g > 0);
    if (gaps.length === 0) return null;
    const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    return {
      latest: gaps[gaps.length - 1] ?? 0,
      avg,
      max: Math.max(...gaps),
      count: ticks.length,
    };
  }, [ticks]);

  if (loading) {
    return <p className="py-20 text-center text-sm text-slate-500">加载中...</p>;
  }
  if (!quote) {
    return (
      <div className="py-20 text-center">
        <p className="text-sm text-slate-500">未找到该品种的行情数据</p>
        <button className="mt-4 text-sm text-blue-600" onClick={() => window.close()}>
          关闭窗口
        </button>
      </div>
    );
  }

  const reversedTicks = [...ticks].reverse();
  // 成交记录倒序展示 + 买卖盘统计（普通计算，置于条件返回之后，避免条件调用 Hook）
  const reversedTrades = [...trades].reverse();
  const tradeStats = {
    buyCount: trades.filter((t) => t.side === 'buy').length,
    sellCount: trades.filter((t) => t.side === 'sell').length,
  };
  const tracePriceDecimals = trace?.symbol === 'EURUSD' ? 4 : 2;
  /** 追溯快照报价格式化：无报价快照（null）时展示 '-' */
  const fmtTracePrice = (value: number | null | undefined) =>
    value == null ? '-' : Number(value).toFixed(tracePriceDecimals);

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      {/* 头部 */}
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white p-4">
        <button
          type="button"
          className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"
          onClick={() => window.close()}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          关闭
        </button>
        <span className="font-mono text-xl font-semibold text-slate-950">{quote.symbol}</span>
        <span className="text-sm text-slate-600">{quote.name}</span>
        <StatusBadge tone={quote.tradeStatus === 'trading' ? 'green' : 'slate'}>
          {quote.tradeStatus === 'trading' ? '交易中' : '休市'}
        </StatusBadge>
        <StatusBadge tone={quote.status === 'live' ? 'green' : 'yellow'}>
          {quote.status === 'live' ? '实时报价' : '报价失效'}
        </StatusBadge>
        <span className="text-xs text-slate-400">报价源：{quote.source}</span>
        {/* 日期切换：近 7 日，默认今天 */}
        <label className="flex items-center gap-1.5 text-xs text-slate-500">
          查看日期
          <select
            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 outline-none transition focus:border-blue-500"
            value={viewDate}
            onChange={(event) => setViewDate(event.target.value)}
          >
            {dateOptions.map((date) => (
              <option key={date} value={date}>
                {date}
                {date === todayStr() ? '（今天）' : ''}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="ml-auto inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700"
          onClick={() => void load()}
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          刷新报价
        </button>
      </div>

      {quote.status === 'stale' && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-700">
          该品种报价自 {quote.updatedTime} 起中断，超出失效阈值；前端已展示断联提示，到期订单按最后更新价结算。
        </div>
      )}

      {/* 最新报价 + 报价间隔（重点展示） */}
      <div className="grid gap-3 md:grid-cols-5">
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">买价 Bid / 卖价 Ask</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-950">{quote.bid}</p>
          <p className="font-mono text-sm text-slate-500">{quote.ask}</p>
          <p className={`mt-1 text-xs font-medium ${quote.dayChangePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
            日涨跌 {quote.dayChangePct >= 0 ? '+' : ''}
            {quote.dayChangePct.toFixed(2)}%
          </p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-4">
          {/* 买卖盘占比：与 APP 交易页看涨/看跌比例条同源（今日成交方向委托量聚合） */}
          <p className="text-xs text-slate-500">买一占比 / 卖一占比（今日）</p>
          {sentiment?.hasData ? (
            <>
              <p className="mt-1 font-mono text-xl font-semibold">
                <span className="text-emerald-600">{sentiment.buyRatio.toFixed(2)}%</span>
                <span className="mx-1 text-slate-300">/</span>
                <span className="text-rose-600">{sentiment.sellRatio.toFixed(2)}%</span>
              </p>
              <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="bg-emerald-500" style={{ width: `${sentiment.buyRatio}%` }} />
                <div className="bg-rose-500" style={{ width: `${sentiment.sellRatio}%` }} />
              </div>
              <p className="mt-1 text-xs text-slate-400">
                买 {sentiment.buyVolume.toLocaleString()} / 卖 {sentiment.sellVolume.toLocaleString()}（委托量合计）
              </p>
            </>
          ) : (
            <p className="mt-2 text-xs text-slate-400">今日暂无成交方向数据</p>
          )}
        </div>
        <div className="rounded-md border-2 border-blue-300 bg-blue-50/60 p-4">
          <p className="flex items-center gap-1 text-xs font-medium text-blue-700">
            <Timer className="h-3.5 w-3.5" />
            最新两笔报价间隔
          </p>
          <p className="mt-1 text-3xl font-bold text-blue-700">{formatInterval(quote.intervalMs)}</p>
          <p className="mt-1 text-xs text-slate-500">
            {quote.prevUpdatedTime} → {quote.updatedTime}
          </p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">平均报价间隔（当日）</p>
          <p className="mt-1 text-2xl font-semibold text-slate-950">{stats ? formatInterval(stats.avg) : '—'}</p>
          <p className="mt-1 text-xs text-slate-400">当日共 {stats ? stats.count : 0} 笔报价</p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">最大报价间隔（当日）</p>
          <p className="mt-1 text-2xl font-semibold text-slate-950">{stats ? formatInterval(stats.max) : '—'}</p>
          <p className="mt-1 text-xs text-slate-400">间隔异常放大常意味着流动性下降</p>
        </div>
      </div>

      {/* 当日报价明细 */}
      <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-950">
            {viewDate === todayStr() ? '今日实时报价' : `${viewDate} 报价明细`}
          </h2>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400">按时间倒序 · 共 {reversedTicks.length} 笔</span>
            <Button className="h-8 px-2 text-xs" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" />
              导出 CSV
            </Button>
          </div>
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="sticky top-0 bg-slate-50">
              <tr>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">报价时间</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">买价 Bid</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">卖价 Ask</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">买一档委托量</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">卖一档委托量</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">与上一笔间隔</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reversedTicks.map((tick, index) => (
                <tr key={`${tick.time}-${index}`} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-700">{tick.time}</td>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-950">{tick.bid}</td>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-950">{tick.ask}</td>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-emerald-700">{tick.bidVolume1?.toLocaleString() ?? '—'}</td>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-rose-700">{tick.askVolume1?.toLocaleString() ?? '—'}</td>
                  <td className="whitespace-nowrap px-4 py-2">
                    {tick.gapMs === 0 ? (
                      <span className="text-xs text-slate-300">—</span>
                    ) : (
                      <span className={`font-mono text-xs ${tick.gapMs > 3000 ? 'font-medium text-amber-600' : 'text-slate-600'}`}>
                        {formatInterval(tick.gapMs)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {reversedTicks.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-400">当日暂无报价明细</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 当日逐笔成交记录（ticker） */}
      <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-950">
            {viewDate === todayStr() ? '今日成交记录' : `${viewDate} 成交记录`}
          </h2>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400">
              买盘 {tradeStats.buyCount} 笔 / 卖盘 {tradeStats.sellCount} 笔 · 合计 {reversedTrades.length} 笔
            </span>
            <span className="text-xs text-slate-400">按时间倒序</span>
          </div>
        </div>
        <div className="max-h-[360px] overflow-y-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="sticky top-0 bg-slate-50">
              <tr>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">成交时间</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">成交价</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">成交量（手）</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">方向</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reversedTrades.map((trade) => (
                <tr key={trade.id} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-700">{trade.time}</td>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-950">{trade.price}</td>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-600">{trade.lots}</td>
                  <td className="whitespace-nowrap px-4 py-2">
                    <StatusBadge tone={trade.side === 'buy' ? 'green' : 'red'}>
                      {trade.side === 'buy' ? '买盘 B' : '卖盘 S'}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
              {reversedTrades.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-400">当日暂无成交记录</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 订单报价追溯 */}
      <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-950">订单报价追溯</h2>
          <span className="text-xs text-slate-400">查询订单开仓 / 结算时刻的报价快照与链路延迟说明</span>
        </div>
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap gap-2">
            <input
              className="h-9 w-64 rounded-md border border-slate-300 px-3 font-mono text-sm outline-none transition focus:border-blue-500"
              placeholder="输入订单号，如 T7012"
              value={traceInput}
              onChange={(event) => setTraceInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void runTrace();
              }}
            />
            <Button variant="primary" onClick={() => void runTrace()} disabled={traceLoading}>
              <Search className="h-4 w-4" />
              {traceLoading ? '追溯中...' : '追溯'}
            </Button>
          </div>
          {trace && (
            <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold text-slate-950">{trace.orderNo}</span>
                <span className="font-mono text-xs text-slate-500">{trace.symbol}</span>
                <StatusBadge tone={trace.direction === 'bull' ? 'green' : 'red'}>
                  {trace.direction === 'bull' ? '看涨 Bull' : '看跌 Bear'}
                </StatusBadge>
              </div>
              <div className="grid gap-x-10 gap-y-2 md:grid-cols-2">
                <div>
                  <p className="mb-1 text-xs font-semibold text-slate-500">开仓时刻</p>
                  <InfoField label="时间" value={trace.openTime || '-'} />
                  <InfoField label="买价 Bid" value={fmtTracePrice(trace.openBid)} />
                  <InfoField label="卖价 Ask" value={fmtTracePrice(trace.openAsk)} />
                  <InfoField label="报价源" value={trace.openSource || '-'} />
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold text-slate-500">结算时刻</p>
                  <InfoField label="时间" value={trace.settleTime || '-'} />
                  <InfoField label="买价 Bid" value={fmtTracePrice(trace.settleBid)} />
                  <InfoField label="卖价 Ask" value={fmtTracePrice(trace.settleAsk)} />
                  <InfoField label="报价源" value={trace.settleSource || '-'} />
                </div>
              </div>
              <InfoField label="延迟说明" value={trace.latencyNote} />
            </div>
          )}
        </div>
      </div>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
