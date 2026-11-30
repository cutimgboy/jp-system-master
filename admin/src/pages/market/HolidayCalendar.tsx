import { useEffect, useState } from 'react';
import { Ban, CalendarDays, Pencil, Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Modal,
  StatCard,
  StatusBadge,
  fieldClass,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage } from '../../utils/api';
import {
  holidayDays,
  holidayStatus,
  holidayStatusText,
  instrumentCategoryText,
  type InstrumentInfo,
  type MarketHoliday,
} from '../../mock/platformData';

/** 当天日期（YYYY-MM-DD，本地时区）：状态推导、临时休市生效日与恢复日均取真实今天 */
const todayStr = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** quotes 接口的品种类型（中文）→ 前端分类 key；未识别类型回退 stock */
const quoteTypeCategory: Record<string, InstrumentInfo['category']> = {
  商品: 'commodity',
  外汇: 'forex',
  Crypto: 'crypto',
  指数: 'index',
  股票: 'stock',
};

/** 品种选择候选（来自 GET /admin/market/quotes 的真实品种列表） */
interface SymbolOption {
  symbol: string;
  name: string;
  category: InstrumentInfo['category'];
}

interface HolidayForm {
  name: string;
  scope: 'all' | 'symbol';
  symbols: string[];
  dateStart: string;
  dateEnd: string;
  remark: string;
}

const emptyForm = (): HolidayForm => ({
  name: '',
  scope: 'all',
  symbols: [],
  dateStart: todayStr(),
  dateEnd: todayStr(),
  remark: '',
});

const statusTone: Record<ReturnType<typeof holidayStatus>, 'blue' | 'green' | 'slate'> = {
  upcoming: 'blue',
  ongoing: 'green',
  ended: 'slate',
};

/** 行状态展示：ended → 已结束；临时休市 active → 进行中（立即生效）；常规假期按日期推导（未开始 / 进行中） */
const rowStatus = (item: MarketHoliday, today: string): { text: string; tone: 'blue' | 'green' | 'slate' } => {
  if (item.status === 'ended') return { text: '已结束', tone: 'slate' };
  if (item.type === 'emergency') return { text: '进行中', tone: 'green' };
  const status = holidayStatus(item, today);
  return { text: holidayStatusText[status], tone: statusTone[status] };
};

const scopeLabel = (item: MarketHoliday) => {
  if (item.scope === 'all') return '全部品种';
  if (item.symbols.length === 0) return '—';
  if (item.symbols.length === 1) return item.symbols[0];
  return `${item.symbols[0]} 等 ${item.symbols.length} 个品种`;
};

export function HolidayCalendar() {
  const [holidays, setHolidays] = useState<MarketHoliday[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'all-symbols' | 'symbol'>('all');
  const [formTarget, setFormTarget] = useState<MarketHoliday | 'new' | null>(null);
  const [form, setForm] = useState<HolidayForm>(emptyForm());
  const [formError, setFormError] = useState('');
  const [pickerCategory, setPickerCategory] = useState<'all' | InstrumentInfo['category']>('all');
  const [pickerKeyword, setPickerKeyword] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<MarketHoliday | null>(null);
  /** 临时休市弹窗 */
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [emScope, setEmScope] = useState<'all' | 'symbol'>('all');
  const [emSymbols, setEmSymbols] = useState<string[]>([]);
  const [emReason, setEmReason] = useState('');
  const [emError, setEmError] = useState('');
  /** 待恢复交易的临时休市记录 */
  const [recoverTarget, setRecoverTarget] = useState<MarketHoliday | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  /** 弹窗内品种候选列表（真实品种，来自 quotes 接口；失败 → 空，不回退 mock） */
  const [symbolOptions, setSymbolOptions] = useState<SymbolOption[]>([]);
  /** 当天日期（真实今天，非演示基准） */
  const today = todayStr();

  useEffect(() => {
    void fetchHolidays();
    void fetchSymbolOptions();
    // 8s 静默轮询刷新（不打断表格 loading 状态）
    const timer = window.setInterval(() => {
      void fetchHolidays(true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, []);

  const fetchSymbolOptions = async () => {
    try {
      // 接口：GET /admin/market/quotes（在市品种快照，作为休市范围品种候选）
      const response = await apiClient.get('/admin/market/quotes');
      const payload = extractData<Array<{ symbol?: string; name?: string; type?: string }>>(response);
      if (Array.isArray(payload)) {
        setSymbolOptions(
          payload
            .filter((item) => typeof item.symbol === 'string' && item.symbol.length > 0)
            .map((item) => ({
              symbol: item.symbol as string,
              name: typeof item.name === 'string' ? item.name : '',
              category: quoteTypeCategory[item.type ?? ''] ?? 'stock',
            })),
        );
      } else {
        setSymbolOptions([]);
      }
    } catch {
      setSymbolOptions([]);
    }
  };

  const fetchHolidays = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      // 接口：GET /admin/market/holidays（接口失败或为空时展示空态，不回退演示数据）
      const response = await apiClient.get('/admin/market/holidays');
      const payload = extractData<MarketHoliday[]>(response);
      setHolidays(Array.isArray(payload) ? payload : []);
    } catch {
      setHolidays([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const upcoming = holidays.filter((item) => holidayStatus(item, today) !== 'ended');
  const ongoing = holidays.filter((item) => holidayStatus(item, today) === 'ongoing');
  const globalCount = holidays.filter((item) => item.scope === 'all').length;

  const filtered = holidays.filter((item) => {
    if (scopeFilter === 'all-symbols' && item.scope !== 'all') return false;
    if (scopeFilter === 'symbol' && item.scope !== 'symbol') return false;
    if (!keyword.trim()) return true;
    const text = keyword.trim().toLowerCase();
    return (
      item.name.toLowerCase().includes(text) ||
      scopeLabel(item).toLowerCase().includes(text) ||
      item.remark.toLowerCase().includes(text)
    );
  });

  /** 打开新增 / 编辑弹窗 */
  const openForm = (target: MarketHoliday | 'new') => {
    setFormError('');
    setPickerCategory('all');
    setPickerKeyword('');
    if (target === 'new') {
      setForm(emptyForm());
    } else {
      setForm({
        name: target.name,
        scope: target.scope,
        symbols: [...target.symbols],
        dateStart: target.dateStart,
        // 临时休市未恢复（dateEnd 为 null）时回退为开始日期，保证日期输入框可控
        dateEnd: target.dateEnd ?? target.dateStart,
        remark: target.remark,
      });
    }
    setFormTarget(target);
  };

  /** 保存（新增 → POST /admin/market/holidays；编辑 → PUT /admin/market/holidays/:id），成功后刷新列表 */
  const saveForm = async () => {
    if (!form.name.trim()) {
      setFormError('请填写假期名称');
      return;
    }
    if (form.scope === 'symbol' && form.symbols.length === 0) {
      setFormError('请至少选择一个生效品种');
      return;
    }
    if (!form.dateStart || !form.dateEnd || form.dateEnd < form.dateStart) {
      setFormError('休市结束日期不能早于开始日期');
      return;
    }
    const isEdit = formTarget !== 'new' && formTarget !== null;
    const payload = {
      name: form.name.trim(),
      scope: form.scope,
      symbols: form.scope === 'symbol' ? [...form.symbols].sort() : [],
      dateStart: form.dateStart,
      dateEnd: form.dateEnd,
      remark: form.remark.trim(),
    };
    try {
      await apiClient.request({
        method: isEdit ? 'put' : 'post',
        url: isEdit ? `/admin/market/holidays/${(formTarget as MarketHoliday).id}` : '/admin/market/holidays',
        data: payload,
      });
      setToast({
        message: `假期「${payload.name}」已${isEdit ? '更新' : '新增'}，生效范围内品种将按配置休市`,
        type: 'success',
      });
      setFormTarget(null);
      await fetchHolidays(true);
    } catch (error) {
      setToast({ message: extractMessage(error, isEdit ? '更新失败' : '新增失败'), type: 'error' });
    }
  };

  /** 删除（DELETE /admin/market/holidays/:id），成功后刷新列表 */
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    try {
      await apiClient.delete(`/admin/market/holidays/${target.id}`);
      setToast({ message: `假期「${target.name}」已删除`, type: 'success' });
      setDeleteTarget(null);
      await fetchHolidays(true);
    } catch (error) {
      setToast({ message: extractMessage(error, '删除失败'), type: 'error' });
    }
  };

  /** 打开临时休市弹窗 */
  const openEmergency = () => {
    setEmScope('all');
    setEmSymbols([]);
    setEmReason('');
    setEmError('');
    setPickerCategory('all');
    setPickerKeyword('');
    setEmergencyOpen(true);
  };

  /** 提交临时休市（POST /admin/market/holidays，type=emergency，提交后立即生效） */
  const submitEmergency = async () => {
    if (emScope === 'symbol' && emSymbols.length === 0) {
      setEmError('请至少选择一个生效品种');
      return;
    }
    if (!emReason.trim()) {
      setEmError('请填写休市原因');
      return;
    }
    const name = emScope === 'all' ? '临时休市（全部品种）' : `临时休市（${[...emSymbols].sort().join('、')}）`;
    try {
      await apiClient.post('/admin/market/holidays', {
        name,
        scope: emScope,
        symbols: emScope === 'symbol' ? [...emSymbols].sort() : [],
        dateStart: todayStr(), // 立即生效日取真实今天
        dateEnd: null, // 恢复交易前无结束日期
        type: 'emergency',
        status: 'active',
        remark: emReason.trim(),
      });
      setEmergencyOpen(false);
      setToast({ message: `临时休市已生效：${name}，生效范围内品种即时禁开仓`, type: 'success' });
      await fetchHolidays(true);
    } catch (error) {
      setToast({ message: extractMessage(error, '临时休市提交失败'), type: 'error' });
    }
  };

  /** 恢复交易：临时休市记录标记为已结束并回填恢复日期（PUT /admin/market/holidays/:id，status=ended） */
  const confirmRecover = async () => {
    if (!recoverTarget) return;
    const target = recoverTarget;
    try {
      await apiClient.put(`/admin/market/holidays/${target.id}`, { status: 'ended', dateEnd: todayStr() });
      setToast({ message: `已恢复 ${target.name} 交易`, type: 'success' });
      setRecoverTarget(null);
      await fetchHolidays(true);
    } catch (error) {
      setToast({ message: extractMessage(error, '恢复交易失败'), type: 'error' });
    }
  };

  /** 临时休市弹窗内的品种勾选 */
  const toggleEmSymbol = (symbol: string) => {
    setEmSymbols((prev) =>
      prev.includes(symbol) ? prev.filter((item) => item !== symbol) : [...prev, symbol],
    );
  };

  const toggleSymbol = (symbol: string) => {
    setForm((prev) => ({
      ...prev,
      symbols: prev.symbols.includes(symbol)
        ? prev.symbols.filter((item) => item !== symbol)
        : [...prev.symbols, symbol],
    }));
  };

  /** 弹窗内的品种候选列表：按类型与关键字过滤 */
  const pickerCandidates = symbolOptions.filter((item) => {
    if (pickerCategory !== 'all' && item.category !== pickerCategory) return false;
    if (!pickerKeyword.trim()) return true;
    const text = pickerKeyword.trim().toLowerCase();
    return (
      item.symbol.toLowerCase().includes(text) ||
      (item.name ?? '').toLowerCase().includes(text)
    );
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="假期配置总数" value={holidays.length.toLocaleString()} tone="blue" />
        <StatCard label="未生效 / 进行中" value={upcoming.length.toLocaleString()} tone="green" />
        <StatCard label="当前进行中" value={ongoing.length.toLocaleString()} tone="yellow" />
        <StatCard label="全局休市配置" value={globalCount.toLocaleString()} tone="violet" />
      </div>

      {ongoing.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
          提醒：当前有 {ongoing.length} 个假期正在休市（{ongoing.map((item) => scopeLabel(item)).join('、')}），
          前端 APP 保留对应品种的交易入口并展示休假状态，用户点击开仓时弹窗提示；进行中的订单照常结算。
        </div>
      )}

      <DataTable
        loading={loading}
        rows={filtered}
        rowKey={(row) => row.id}
        emptyText="暂无假期配置"
        toolbar={
          <>
            <input
              className="h-9 w-64 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500"
              placeholder="搜索假期名称 / 品种 / 备注"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
              value={scopeFilter}
              onChange={(event) => setScopeFilter(event.target.value as typeof scopeFilter)}
            >
              <option value="all">全部范围</option>
              <option value="all-symbols">全局休市（全部品种）</option>
              <option value="symbol">指定品种</option>
            </select>
            {filtered.length !== holidays.length && (
              <span className="text-xs text-slate-400">
                筛选出 {filtered.length}/{holidays.length} 条配置
              </span>
            )}
          </>
        }
        actions={
          <>
            <Button onClick={() => void fetchHolidays()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
            <Button variant="danger" onClick={openEmergency}>
              <Ban className="h-4 w-4" />
              临时休市
            </Button>
            <Button variant="primary" onClick={() => openForm('new')}>
              <Plus className="h-4 w-4" />
              新增假期
            </Button>
          </>
        }
        columns={[
          {
            key: 'name',
            title: '假期名称',
            frozen: 'left',
            render: (item) => (
              <span className="flex items-center gap-2 font-medium text-slate-950">
                <CalendarDays className="h-4 w-4 text-slate-400" />
                {item.name}
              </span>
            ),
          },
          {
            key: 'type',
            title: '类型',
            render: (item) =>
              item.type === 'emergency' ? (
                <StatusBadge tone="red">临时休市</StatusBadge>
              ) : (
                <StatusBadge tone="blue">常规假期</StatusBadge>
              ),
          },
          {
            key: 'scope',
            title: '生效范围',
            render: (item) =>
              item.scope === 'all' ? (
                <StatusBadge tone="violet">全部品种</StatusBadge>
              ) : (
                <span className="font-mono text-xs font-medium text-slate-950">{scopeLabel(item)}</span>
              ),
          },
          {
            key: 'range',
            title: '休市日期',
            render: (item) => (
              <span className="font-mono text-xs text-slate-600">
                {item.dateStart}
                {item.dateEnd === null
                  ? ' 起 · 恢复前'
                  : item.dateEnd !== item.dateStart
                    ? ` ~ ${item.dateEnd}`
                    : ''}
              </span>
            ),
          },
          {
            key: 'days',
            title: '天数',
            render: (item) => (item.dateEnd === null ? '—' : `${holidayDays(item)} 天`),
          },
          {
            key: 'status',
            title: '状态',
            render: (item) => {
              const status = rowStatus(item, today);
              return <StatusBadge tone={status.tone}>{status.text}</StatusBadge>;
            },
          },
          { key: 'remark', title: '备注', render: (item) => <span className="text-xs text-slate-500">{item.remark || '—'}</span> },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (item) => (
              <div className="flex gap-1">
                {item.type === 'emergency' && item.status === 'active' && (
                  <Button className="h-8 px-2 text-xs" onClick={() => setRecoverTarget(item)}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    恢复交易
                  </Button>
                )}
                <Button className="h-8 px-2 text-xs" onClick={() => openForm(item)}>
                  <Pencil className="h-3.5 w-3.5" />
                  编辑
                </Button>
                <Button variant="danger" className="h-8 px-2 text-xs" onClick={() => setDeleteTarget(item)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  删除
                </Button>
              </div>
            ),
          },
        ]}
      />

      <div className="space-y-1 rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        <p>
          口径提醒：假期休市期间前端 APP 保留对应品种的交易入口，并在市场页 / 品种详情展示休假状态标识；
          用户点击开仓时弹窗提示当前处于休市期，不可新建订单；进行中订单照常结算；休市日不计入胜率任务与周榜的交易额分母；
          指定品种休市不影响其他品种正常交易。
        </p>
        <p>临时休市立即生效，生效范围内品种即时禁开仓、进行中订单照常结算，恢复后记录留痕可查。</p>
      </div>

      {formTarget && (
        <Modal
          title={formTarget === 'new' ? '新增假期休市' : '编辑假期休市'}
          onClose={() => setFormTarget(null)}
          footer={
            <>
              <Button onClick={() => setFormTarget(null)}>取消</Button>
              <Button variant="primary" onClick={() => void saveForm()}>
                保存
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs text-slate-500">假期名称</label>
              <input
                className={fieldClass}
                placeholder="如：圣诞节休市"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">生效范围</label>
              <select
                className={fieldClass}
                value={form.scope}
                onChange={(event) => setForm({ ...form, scope: event.target.value as HolidayForm['scope'] })}
              >
                <option value="all">全部品种（全局休市）</option>
                <option value="symbol">指定品种（可多选）</option>
              </select>
            </div>
            {form.scope === 'symbol' && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs text-slate-500">生效品种（支持按类型筛选、搜索与批量导入）</label>
                  <span className="text-xs text-slate-400">已选 {form.symbols.length} 个</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
                    value={pickerCategory}
                    onChange={(event) => setPickerCategory(event.target.value as typeof pickerCategory)}
                  >
                    <option value="all">全部类型</option>
                    {(Object.keys(instrumentCategoryText) as Array<InstrumentInfo['category']>).map((key) => (
                      <option key={key} value={key}>
                        {instrumentCategoryText[key]}
                      </option>
                    ))}
                  </select>
                  <input
                    className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500"
                    placeholder="搜索品种代码 / 名称"
                    value={pickerKeyword}
                    onChange={(event) => setPickerKeyword(event.target.value)}
                  />
                  <Button className="h-9 px-2 text-xs" onClick={() => setForm({ ...form, symbols: pickerCandidates.map((item) => item.symbol) })}>
                    导入筛选结果
                  </Button>
                  <Button className="h-9 px-2 text-xs" onClick={() => setForm({ ...form, symbols: [] })}>
                    清空已选
                  </Button>
                </div>
                <div className="mt-2 grid max-h-44 grid-cols-2 gap-x-3 gap-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 md:grid-cols-3">
                  {pickerCandidates.map((item) => (
                    <label key={item.symbol} className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={form.symbols.includes(item.symbol)}
                        onChange={() => toggleSymbol(item.symbol)}
                      />
                      <span className="font-mono font-medium">{item.symbol}</span>
                      <span className="truncate text-slate-400">{item.name}</span>
                    </label>
                  ))}
                  {pickerCandidates.length === 0 && (
                    <p className="col-span-full py-2 text-center text-xs text-slate-400">无匹配品种</p>
                  )}
                </div>
                {form.symbols.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {form.symbols.map((symbol) => (
                      <span
                        key={symbol}
                        className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-xs text-blue-700"
                      >
                        {symbol}
                        <button type="button" className="text-blue-400 hover:text-blue-600" onClick={() => toggleSymbol(symbol)}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">休市开始日期（含当天，北京时间）</label>
                <input
                  className={fieldClass}
                  type="date"
                  value={form.dateStart}
                  onChange={(event) => setForm({ ...form, dateStart: event.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">休市结束日期（含当天，北京时间）</label>
                <input
                  className={fieldClass}
                  type="date"
                  value={form.dateEnd}
                  onChange={(event) => setForm({ ...form, dateEnd: event.target.value })}
                />
              </div>
            </div>
            <p className="text-xs text-slate-400">日期按北京时间（GMT+8）自然日配置，休市区间为当日北京时间 00:00–24:00；APP 端会按用户本地时区自动换算判定与展示。</p>
            <div>
              <label className="mb-1 block text-xs text-slate-500">备注</label>
              <textarea
                className={`${fieldClass} h-20 resize-none`}
                placeholder="收市安排、开市顺延说明等"
                value={form.remark}
                onChange={(event) => setForm({ ...form, remark: event.target.value })}
              />
            </div>
            {formError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">{formError}</div>
            )}
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="删除假期配置"
          message={`确认删除假期「${deleteTarget.name}」？删除后生效范围内品种在对应日期恢复交易。`}
          confirmText="确认删除"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
        />
      )}

      {emergencyOpen && (
        <Modal
          title="临时休市"
          onClose={() => setEmergencyOpen(false)}
          footer={
            <>
              <Button onClick={() => setEmergencyOpen(false)}>取消</Button>
              <Button variant="danger" onClick={() => void submitEmergency()}>
                确认休市
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">
              临时休市提交后立即生效：生效范围内品种即时禁开仓，进行中订单照常结算；恢复交易后记录留痕可查。
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">生效范围</label>
              <select
                className={fieldClass}
                value={emScope}
                onChange={(event) => setEmScope(event.target.value as 'all' | 'symbol')}
              >
                <option value="all">全部品种（全局休市）</option>
                <option value="symbol">指定品种（可多选）</option>
              </select>
            </div>
            {emScope === 'symbol' && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs text-slate-500">生效品种（支持按类型筛选与搜索）</label>
                  <span className="text-xs text-slate-400">已选 {emSymbols.length} 个</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
                    value={pickerCategory}
                    onChange={(event) => setPickerCategory(event.target.value as typeof pickerCategory)}
                  >
                    <option value="all">全部类型</option>
                    {(Object.keys(instrumentCategoryText) as Array<InstrumentInfo['category']>).map((key) => (
                      <option key={key} value={key}>
                        {instrumentCategoryText[key]}
                      </option>
                    ))}
                  </select>
                  <input
                    className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500"
                    placeholder="搜索品种代码 / 名称"
                    value={pickerKeyword}
                    onChange={(event) => setPickerKeyword(event.target.value)}
                  />
                  <Button className="h-9 px-2 text-xs" onClick={() => setEmSymbols(pickerCandidates.map((item) => item.symbol))}>
                    导入筛选结果
                  </Button>
                  <Button className="h-9 px-2 text-xs" onClick={() => setEmSymbols([])}>
                    清空已选
                  </Button>
                </div>
                <div className="mt-2 grid max-h-44 grid-cols-2 gap-x-3 gap-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 md:grid-cols-3">
                  {pickerCandidates.map((item) => (
                    <label key={item.symbol} className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={emSymbols.includes(item.symbol)}
                        onChange={() => toggleEmSymbol(item.symbol)}
                      />
                      <span className="font-mono font-medium">{item.symbol}</span>
                      <span className="truncate text-slate-400">{item.name}</span>
                    </label>
                  ))}
                  {pickerCandidates.length === 0 && (
                    <p className="col-span-full py-2 text-center text-xs text-slate-400">无匹配品种</p>
                  )}
                </div>
                {emSymbols.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {emSymbols.map((symbol) => (
                      <span
                        key={symbol}
                        className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-xs text-rose-700"
                      >
                        {symbol}
                        <button type="button" className="text-rose-400 hover:text-rose-600" onClick={() => toggleEmSymbol(symbol)}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs text-slate-500">休市原因（必填）</label>
              <textarea
                className={`${fieldClass} h-20 resize-none`}
                placeholder="如：BTCUSD 行情源突发故障，报价中断，临时休市直至恢复"
                value={emReason}
                onChange={(event) => setEmReason(event.target.value)}
              />
            </div>
            {emError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">{emError}</div>
            )}
          </div>
        </Modal>
      )}

      {recoverTarget && (
        <ConfirmDialog
          title="恢复交易"
          message={`确认恢复「${recoverTarget.name}」？生效范围内品种立即恢复开仓，本次临时休市将标记为已结束并回填恢复日期。`}
          confirmText="确认恢复"
          onCancel={() => setRecoverTarget(null)}
          onConfirm={confirmRecover}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
