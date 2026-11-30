import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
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
import {
  formatDurationSeconds,
  instrumentCategoryText,
  type InstrumentInfo,
  type InstrumentTradingConfig,
  type PayoutTier,
} from '../../mock/platformData';

/** 赔率分档摘要：$10-$500 85% / $500+ 78%（上限 null 表示上不封顶） */
const formatTier = (tier: PayoutTier): string =>
  `${tier.maxAmount === null ? `$${tier.minAmount.toLocaleString()}+` : `$${tier.minAmount.toLocaleString()}-$${tier.maxAmount.toLocaleString()}`} ${Math.round(tier.payoutRate * 100)}%`;

export function TradingConfigManagement() {
  const navigate = useNavigate();
  const [configs, setConfigs] = useState<InstrumentTradingConfig[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toggleTarget, setToggleTarget] = useState<InstrumentTradingConfig | null>(null);
  const [keyword, setKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | InstrumentInfo['category']>('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  useEffect(() => {
    void fetchConfigs();
  }, []);

  const fetchConfigs = async () => {
    setLoading(true);
    try {
      // 接口：GET /admin/market/trading-configs（products + trading_settings 联表）
      const response = await apiClient.get('/admin/market/trading-configs');
      const payload = extractData<InstrumentTradingConfig[]>(response);
      setConfigs(Array.isArray(payload) ? payload : []);
      setLoadFailed(false);
    } catch {
      // 接口失败 → 空态，不回退 mock
      setConfigs([]);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const enabledCount = configs.filter((item) => item.enabled).length;

  // 筛选条件变化时回到第一页
  useEffect(() => {
    setPage(1);
  }, [keyword, categoryFilter]);

  const toggleConfig = async () => {
    if (!toggleTarget) return;
    // 接口：PUT /admin/market/trading-configs/:symbol { enabled }（联动品种信息管理交易状态）
    // 先调用真实端点，成功后才更新列表；失败时保持原状态并报错，不本地假装切换
    const { symbol, enabled } = toggleTarget;
    try {
      const response = await apiClient.put(`/admin/market/trading-configs/${symbol}`, { enabled: !enabled });
      const saved = extractData<InstrumentTradingConfig>(response);
      setConfigs((prev) =>
        prev.map((item) => (item.symbol === symbol && saved ? saved : item.symbol === symbol ? { ...item, enabled: !enabled } : item)),
      );
      setToast({
        message: `${symbol} 已${enabled ? '下架交易' : '开放交易'}（前端市场页与下单页同步生效）`,
        type: 'success',
      });
    } catch {
      setToast({ message: `操作失败：${symbol} 交易状态未变更，请确认后端服务可用`, type: 'error' });
    } finally {
      setToggleTarget(null);
    }
  };

  const filtered = configs.filter((item) => {
    if (categoryFilter !== 'all' && (item.category ?? 'stock') !== categoryFilter) return false;
    if (!keyword.trim()) return true;
    const text = keyword.trim().toLowerCase();
    return (
      item.symbol.toLowerCase().includes(text) ||
      (item.name ?? '').toLowerCase().includes(text)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filtered.slice((safePage - 1) * limit, safePage * limit);

  return (
    <div className="space-y-4">
      {loadFailed && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          <span>⚠️ 交易配置接口不可用或登录已失效，暂无配置数据。请以管理员账号重新登录后刷新本页。</span>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        <StatCard label="品种总数" value={configs.length.toLocaleString()} tone="blue" />
        <StatCard label="可交易中" value={enabledCount.toLocaleString()} tone="green" />
        <StatCard label="已下架" value={(configs.length - enabledCount).toLocaleString()} tone="slate" />
      </div>

      <DataTable
        loading={loading}
        rows={pagedRows}
        rowKey={(row) => row.symbol}
        emptyText="暂无交易配置"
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
              onChange={(event) => setCategoryFilter(event.target.value as typeof categoryFilter)}
            >
              <option value="all">全部类型</option>
              {(Object.keys(instrumentCategoryText) as Array<InstrumentInfo['category']>).map((key) => (
                <option key={key} value={key}>
                  {instrumentCategoryText[key]}
                </option>
              ))}
            </select>
            {filtered.length !== configs.length && (
              <span className="text-xs text-slate-400">
                筛选出 {filtered.length}/{configs.length} 个品种
              </span>
            )}
          </>
        }
        actions={
          <Button onClick={() => void fetchConfigs()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        }
        columns={[
          { key: 'symbol', title: '品种代码', frozen: 'left', render: (item) => <span className="font-mono font-medium text-slate-950">{item.symbol}</span> },
          { key: 'name', title: '名称', frozen: 'left', render: (item) => <span className="text-slate-950">{item.name ?? '—'}</span> },
          {
            key: 'enabled',
            title: '交易状态',
            render: (item) => (
              <StatusBadge tone={item.enabled ? 'green' : 'slate'}>{item.enabled ? '可交易' : '已下架'}</StatusBadge>
            ),
          },
          { key: 'payoutRate', title: '基础赔率（未命中分档时使用）', render: (item) => `${(item.payoutRate * 100).toFixed(0)}%` },
          {
            key: 'payoutTiers',
            title: '赔率分档',
            render: (item) => (
              <div className="text-xs">
                <span className="font-medium text-slate-950">{item.payoutTiers.length} 档</span>
                <div className="mt-0.5 text-slate-500">
                  {item.payoutTiers.slice(0, 2).map(formatTier).join(' / ')}
                </div>
              </div>
            ),
          },
          {
            key: 'expiry',
            title: '到期时长',
            render: (item) => (
              <span className="text-xs text-slate-600">
                {item.durationOptions.map((s) => formatDurationSeconds(s)).join(' / ')}
              </span>
            ),
          },
          { key: 'range', title: '单笔金额（USD）', render: (item) => `${item.minInvestment} ~ ${item.maxInvestment.toLocaleString()}` },
          {
            key: 'riskLimit',
            title: '风控限额',
            render: (item) => (
              <span className="font-mono text-xs text-slate-600">
                ${item.riskParams.userExposureLimit.toLocaleString()} USD
              </span>
            ),
          },
          { key: 'duration', title: '默认倒计时', render: (item) => formatDurationSeconds(item.defaultDurationSeconds) },
          { key: 'decimals', title: '行情小数位', render: (item) => <span className="font-mono text-xs">{item.priceDecimals}</span> },
          { key: 'source', title: '报价源', render: (item) => item.quoteSource },
          {
            key: 'staleAlert',
            title: '失效告警',
            render: (item) => (
              <StatusBadge tone={item.staleAlert ? 'yellow' : 'slate'}>{item.staleAlert ? '开启' : '关闭'}</StatusBadge>
            ),
          },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (item) => (
              <div className="flex gap-1">
                <Button className="h-8 px-2 text-xs" onClick={() => navigate(`/market/trading-configs/${item.symbol}`)}>
                  编辑
                </Button>
                <Button
                  variant={item.enabled ? 'danger' : 'success'}
                  className="h-8 px-2 text-xs"
                  onClick={() => setToggleTarget(item)}
                >
                  {item.enabled ? '下架' : '开放'}
                </Button>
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

      <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        口径提醒：报价失效时前端展示断联提示；订单到期缺少合格报价时以最后更新价位为基准结算，不延期不回退；平仓后仍正常计入盈利任务、返佣和周榜。
        配置变更立即生效；已开仓订单按开仓时配置快照锁定结算，不受后续变更影响。
      </div>

      {toggleTarget && (
        <ConfirmDialog
          title={toggleTarget.enabled ? '下架品种交易' : '开放品种交易'}
          message={`确认${toggleTarget.enabled ? '下架' : '开放'} ${toggleTarget.symbol}？`}
          confirmText="确认"
          danger={toggleTarget.enabled}
          onCancel={() => setToggleTarget(null)}
          onConfirm={toggleConfig}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
