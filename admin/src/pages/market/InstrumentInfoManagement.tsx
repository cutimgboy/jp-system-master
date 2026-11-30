import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, RefreshCw } from 'lucide-react';
import {
  Button,
  DataTable,
  fieldClass,
  Modal,
  Pagination,
  StatCard,
  StatusBadge,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage, API_BASE_URL } from '../../utils/api';
import {
  instrumentCategoryText,
  instrumentLanguages,
  tradingHoursSummary,
  type InstrumentInfo,
} from '../../mock/platformData';

/** 新增品种表单：品种代码/分类/中英文名称为必填，其余可选（后端补默认值） */
type NewInstrumentForm = {
  symbol: string;
  category: InstrumentInfo['category'] | '';
  nameZh: string;
  nameEn: string;
  nameVi: string;
  basePrice: string;
  decimalPlaces: string;
  sortOrder: string;
};

const emptyNewInstrument: NewInstrumentForm = {
  symbol: '',
  category: '',
  nameZh: '',
  nameEn: '',
  nameVi: '',
  basePrice: '',
  decimalPlaces: '2',
  sortOrder: '0',
};

export function InstrumentInfoManagement() {
  const navigate = useNavigate();
  const [instruments, setInstruments] = useState<InstrumentInfo[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | InstrumentInfo['category']>('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  // 新增品种弹窗
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<NewInstrumentForm>(emptyNewInstrument);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  useEffect(() => {
    void fetchInstruments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchInstruments = async () => {
    setLoading(true);
    try {
      // 接口：GET /admin/market/instruments（products + trading_settings 联表）
      const response = await apiClient.get('/admin/market/instruments');
      const payload = extractData<InstrumentInfo[]>(response);
      setInstruments(Array.isArray(payload) ? payload : []);
      setLoadFailed(false);
    } catch {
      // 接口失败 → 空态，不回退 mock
      setInstruments([]);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const categoryCount = (key: InstrumentInfo['category']) =>
    instruments.filter((item) => item.category === key).length;

  /** 多语言名称完成度：非空且不等于回退文案的语言数（旧数据可能缺语言键，需防御性访问） */
  const langCoverage = (item: InstrumentInfo) =>
    instrumentLanguages.filter((lang) => (item.names?.[lang] ?? '').trim().length > 0).length;
  const tdkCoverage = (item: InstrumentInfo) =>
    instrumentLanguages.filter((lang) => (item.tdk?.[lang]?.title ?? '').trim().length > 0).length;

  const filtered = instruments.filter((item) => {
    if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
    if (!keyword.trim()) return true;
    const text = keyword.trim().toLowerCase();
    return (
      item.symbol.toLowerCase().includes(text) ||
      item.names['zh-CN'].toLowerCase().includes(text) ||
      item.names.en.toLowerCase().includes(text)
    );
  });

  // 筛选条件变化时回到第一页
  useEffect(() => {
    setPage(1);
  }, [keyword, categoryFilter]);

  /** 新增品种：POST /admin/market/instruments（后端事务内同步创建交易配置 + 行情数据记录），成功后刷新列表 */
  const submitCreate = async () => {
    if (
      !createForm.symbol.trim() ||
      !createForm.category ||
      !createForm.nameZh.trim() ||
      !createForm.nameEn.trim()
    ) {
      setCreateError('请填写必填项：品种代码、分类、中文名称、英文名称');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      await apiClient.post('/admin/market/instruments', {
        symbol: createForm.symbol.trim(),
        category: createForm.category,
        nameZh: createForm.nameZh.trim(),
        nameEn: createForm.nameEn.trim(),
        nameVi: createForm.nameVi.trim(),
        basePrice: createForm.basePrice.trim(),
        decimalPlaces: createForm.decimalPlaces.trim(),
        sortOrder: createForm.sortOrder.trim(),
      });
      setShowCreate(false);
      setCreateForm(emptyNewInstrument);
      setToast({ message: '新品种已创建，已自动同步到品种交易配置与品种行情数据', type: 'success' });
      await fetchInstruments();
    } catch (error) {
      setCreateError(extractMessage(error, '新增失败，请确认后端服务已启动'));
    } finally {
      setCreating(false);
    }
  };

  const updateCreateForm = (patch: Partial<NewInstrumentForm>) =>
    setCreateForm((prev) => ({ ...prev, ...patch }));

  const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filtered.slice((safePage - 1) * limit, safePage * limit);

  return (
    <div className="space-y-4">
      {loadFailed && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          <span>⚠️ 品种接口不可用或登录已失效，暂无品种数据。请以管理员账号重新登录后刷新本页。</span>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-5">
        <StatCard label="品种总数" value={instruments.length.toLocaleString()} tone="blue" />
        <StatCard label="商品" value={categoryCount('commodity').toLocaleString()} tone="yellow" />
        <StatCard label="外汇" value={categoryCount('forex').toLocaleString()} tone="cyan" />
        <StatCard label="加密货币" value={categoryCount('crypto').toLocaleString()} tone="violet" />
        <StatCard
          label="指数/股票"
          value={(categoryCount('index') + categoryCount('stock')).toLocaleString()}
          tone="green"
        />
      </div>

      <DataTable
        loading={loading}
        rows={pagedRows}
        rowKey={(row) => row.id}
        emptyText="暂无品种"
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
            {filtered.length !== instruments.length && (
              <span className="text-xs text-slate-400">
                筛选出 {filtered.length}/{instruments.length} 个品种
              </span>
            )}
          </>
        }
        actions={
          <>
            <Button variant="primary" onClick={() => { setCreateForm(emptyNewInstrument); setCreateError(''); setShowCreate(true); }}>
              <Plus className="h-4 w-4" />
              添加新品种
            </Button>
            <Button onClick={() => void fetchInstruments()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
          </>
        }
        columns={[
          { key: 'symbol', title: '代码', frozen: 'left', render: (item) => <span className="font-mono font-medium text-slate-950">{item.symbol}</span> },
          {
            key: 'name',
            title: '名称',
            frozen: 'left',
            render: (item) => (
              <div className="flex items-center gap-2">
                {item.logo ? (
                  <img
                    src={item.logo.startsWith('blob:') ? item.logo : `${API_BASE_URL}${item.logo}`}
                    alt={item.symbol}
                    className="h-7 w-7 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white">
                    {item.symbol.slice(0, 2)}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-950">{item.names['zh-CN']}</div>
                  <div className="truncate text-xs text-slate-400">{item.names.en}</div>
                </div>
              </div>
            ),
          },
          {
            key: 'category',
            title: '分类',
            render: (item) => <StatusBadge tone="blue">{instrumentCategoryText[item.category]}</StatusBadge>,
          },
          {
            key: 'sortOrder',
            title: '排序',
            render: (item) => <span className="font-mono text-xs text-slate-600">{item.sortOrder}</span>,
          },
          {
            key: 'tradingStatus',
            title: '交易状态',
            render: (item) => (
              <div className="flex flex-wrap items-center gap-1">
                {/* 交易状态聚合自品种交易配置；休市状态聚合自交易日历 */}
                <StatusBadge tone={item.tradingEnabled ? 'green' : 'slate'}>
                  {item.tradingEnabled ? '可交易' : '已下架'}
                </StatusBadge>
                {item.holidayStatus === 'ongoing' && <StatusBadge tone="red">休市中</StatusBadge>}
                {item.holidayStatus === 'upcoming' && <StatusBadge tone="yellow">即将休市</StatusBadge>}
              </div>
            ),
          },
          {
            key: 'nameCoverage',
            title: '名称语言',
            render: (item) => (
              <span className="text-xs text-slate-600">
                {langCoverage(item)}/{instrumentLanguages.length}
              </span>
            ),
          },
          {
            key: 'tdkCoverage',
            title: 'TDK 语言',
            render: (item) => (
              <span className="text-xs text-slate-600">
                {tdkCoverage(item)}/{instrumentLanguages.length}
              </span>
            ),
          },
          {
            key: 'info',
            title: '品种简介（中文）',
            render: (item) => (
              <span className="block max-w-[220px] truncate text-xs text-slate-600" title={item.info['zh-CN']}>
                {item.info['zh-CN'] || '—'}
              </span>
            ),
          },
          {
            key: 'faqCount',
            title: 'FAQ',
            render: (item) => <span className="text-xs text-slate-600">{item.faqs.length} 条</span>,
          },
          {
            key: 'tradingHours',
            title: '交易时间',
            render: (item) => (
              <span
                className="block max-w-[300px] truncate text-xs text-slate-600"
                title={tradingHoursSummary(item.tradingHours)}
              >
                {tradingHoursSummary(item.tradingHours)}
              </span>
            ),
          },
          { key: 'updatedAt', title: '更新时间', render: (item) => <span className="text-xs text-slate-500">{item.updatedAt}</span> },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (item) => (
              <Button className="h-8 px-2 text-xs" onClick={() => navigate(`/market/instruments/${item.id}`)}>
                详情
              </Button>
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

      {showCreate && (
        <Modal
          title="添加新品种"
          onClose={() => setShowCreate(false)}
          footer={
            <>
              <Button onClick={() => setShowCreate(false)} disabled={creating}>
                取消
              </Button>
              <Button variant="primary" onClick={() => void submitCreate()} disabled={creating}>
                {creating ? '创建中...' : '确认新增'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {createError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{createError}</div>
            )}
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">品种代码（必填，如 XAUUSD / TSLA）</label>
                <input
                  className={`${fieldClass} font-mono uppercase`}
                  placeholder="品种交易代码，保存后自动转大写"
                  value={createForm.symbol}
                  onChange={(event) => updateCreateForm({ symbol: event.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">分类（必填）</label>
                <select
                  className={fieldClass}
                  value={createForm.category}
                  onChange={(event) => updateCreateForm({ category: event.target.value as NewInstrumentForm['category'] })}
                >
                  <option value="">请选择分类</option>
                  {(Object.keys(instrumentCategoryText) as Array<InstrumentInfo['category']>).map((key) => (
                    <option key={key} value={key}>
                      {instrumentCategoryText[key]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">中文名称（必填）</label>
                <input
                  className={fieldClass}
                  value={createForm.nameZh}
                  onChange={(event) => updateCreateForm({ nameZh: event.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">英文名称（必填）</label>
                <input
                  className={fieldClass}
                  value={createForm.nameEn}
                  onChange={(event) => updateCreateForm({ nameEn: event.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">越南语名称（选填）</label>
                <input
                  className={fieldClass}
                  value={createForm.nameVi}
                  onChange={(event) => updateCreateForm({ nameVi: event.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">基准价（选填，模拟行情初始化用）</label>
                <input
                  className={fieldClass}
                  type="number"
                  step="any"
                  min="0"
                  placeholder="如 2389.20，留空则不设基准价"
                  value={createForm.basePrice}
                  onChange={(event) => updateCreateForm({ basePrice: event.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">品种小数位（0 ~ 8，默认 2）</label>
                <input
                  className={fieldClass}
                  type="number"
                  min="0"
                  max="8"
                  value={createForm.decimalPlaces}
                  onChange={(event) => updateCreateForm({ decimalPlaces: event.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">展示排序（分类内，越小越靠前）</label>
                <input
                  className={fieldClass}
                  type="number"
                  min="0"
                  value={createForm.sortOrder}
                  onChange={(event) => updateCreateForm({ sortOrder: event.target.value })}
                />
              </div>
            </div>
            <p className="text-xs text-slate-400">
              新增后系统自动在「品种交易配置」创建默认配置行（赔率 92%、单笔 1~5000 USD、行情源「模拟行情源」），并在「品种行情数据」同步出现该品种，无需重复填写。
            </p>
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
