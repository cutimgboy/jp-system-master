import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, RefreshCw } from 'lucide-react';
import {
  Button,
  DataTable,
  Modal,
  Pagination,
  StatusBadge,
  fieldClass,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage } from '../../utils/api';
import {
  depositFeedCurrencyOptions,
  depositFeedNationalityOptions,
  type DepositFeedItem,
} from '../../mock/platformData';

const fmtAmount = (value: number) =>
  (Number.isFinite(value) ? value : 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 按币种拼装金额文案：$5,000.00 USD / ₫120,000,000.00 VND */
const fmtMoney = (value: number, currency: string) => {
  const meta = depositFeedCurrencyOptions.find((option) => option.code === currency);
  return `${meta?.symbol ?? ''}${fmtAmount(value)} ${currency}`;
};

/** ISO 代码 → 中文国名（表格与搜索展示用；历史中文名数据原样回显） */
const nationalityLabel = (code: string) =>
  depositFeedNationalityOptions.find((option) => option.value === code)?.label ?? code;

/** 当前时间 HH:mm（新增动态默认展示时间） */
const nowHm = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

interface FeedForm {
  time: string;
  maskedName: string;
  nationality: string;
  currency: string;
  amount: string;
  rewardAmount: string;
  displayOrder: string;
  enabled: boolean;
}

/** 接口：GET/POST /admin/frontend-config/deposit-feed、PUT /admin/frontend-config/deposit-feed/:id */
const FEED_API = '/admin/frontend-config/deposit-feed';

/**
 * 前端数据配置-用户入金数据配置：
 * 前端 APP 资产页轮播文案「{时间} {匿名用户} 已入金 $X，已解锁 $Y 奖励」，
 * 按展示顺序循环轮播（每 3.5 秒切换），仅读取启用中的记录。
 * 读写均走真实接口：列表轮询加载 + 新增 / 编辑 / 排序 / 上下线。
 */
export function DepositFeedConfig() {
  const [items, setItems] = useState<DepositFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [formTarget, setFormTarget] = useState<DepositFeedItem | 'new' | null>(null);
  const [form, setForm] = useState<FeedForm>({
    time: nowHm(),
    maskedName: '',
    nationality: depositFeedNationalityOptions[0].value,
    currency: 'USD',
    amount: '',
    rewardAmount: '',
    displayOrder: '1',
    enabled: true,
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  useEffect(() => {
    void fetchItems();
    // 8s 静默轮询刷新（不打断表格 loading 状态）
    const timer = window.setInterval(() => {
      void fetchItems(true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, []);

  const fetchItems = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await apiClient.get(FEED_API);
      const payload = extractData<DepositFeedItem[]>(response);
      setItems(Array.isArray(payload) ? payload : []);
    } catch {
      setItems([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  /** 展示顺序按 displayOrder 排列（前端轮播顺序） */
  const sorted = useMemo(() => [...items].sort((a, b) => a.displayOrder - b.displayOrder), [items]);

  const filtered = useMemo(
    () =>
      sorted.filter((item) => {
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        const label = nationalityLabel(item.nationality);
        return (
          item.maskedName.toLowerCase().includes(text)
          || item.nationality.toLowerCase().includes(text)
          || label.includes(keyword.trim())
        );
      }),
    [sorted, keyword],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize],
  );

  /** 过滤结果变少（搜索/删除）后页码越界时回收 */
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  /** 打开新增 / 编辑弹窗 */
  const openForm = (target: DepositFeedItem | 'new') => {
    setFormError('');
    if (target === 'new') {
      setForm({
        time: nowHm(),
        maskedName: '',
        nationality: depositFeedNationalityOptions[0].value,
        currency: 'USD',
        amount: '',
        rewardAmount: '',
        displayOrder: String(Math.max(0, ...items.map((item) => item.displayOrder)) + 1),
        enabled: true,
      });
    } else {
      setForm({
        time: target.time,
        maskedName: target.maskedName,
        nationality: target.nationality,
        currency: target.currency,
        amount: String(target.amount),
        rewardAmount: String(target.rewardAmount),
        displayOrder: String(target.displayOrder),
        enabled: target.enabled,
      });
    }
    setFormTarget(target);
  };

  /** 保存（新增 → POST；编辑 → PUT），成功后刷新列表 */
  const saveForm = async () => {
    const maskedName = form.maskedName.trim();
    if (!maskedName) {
      setFormError('请填写匿名用户名称');
      return;
    }
    if (!form.time) {
      setFormError('请选择展示时间');
      return;
    }
    const amount = Number(form.amount);
    const rewardAmount = Number(form.rewardAmount);
    const displayOrder = Number(form.displayOrder);
    if (!Number.isFinite(amount) || amount < 0) {
      setFormError('入金金额须为不小于 0 的数字');
      return;
    }
    if (!Number.isFinite(rewardAmount) || rewardAmount < 0) {
      setFormError('解锁奖励金额须为不小于 0 的数字');
      return;
    }
    if (!Number.isInteger(displayOrder) || displayOrder < 0) {
      setFormError('轮播顺序须为非负整数');
      return;
    }
    const payload = {
      time: form.time,
      maskedName,
      nationality: form.nationality,
      currency: form.currency,
      amount,
      rewardAmount,
      displayOrder,
      enabled: form.enabled,
    };
    const isEdit = formTarget !== 'new' && formTarget !== null;
    setSaving(true);
    try {
      await apiClient.request({
        method: isEdit ? 'put' : 'post',
        url: isEdit ? `${FEED_API}/${(formTarget as DepositFeedItem).id}` : FEED_API,
        data: payload,
      });
      setToast({
        message: `入金动态已${isEdit ? '更新' : '新增'}，展示中的记录将进入前端轮播`,
        type: 'success',
      });
      setFormTarget(null);
      await fetchItems(true);
    } catch (error) {
      setToast({ message: extractMessage(error, isEdit ? '更新失败' : '新增失败'), type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  /** 排序：与相邻记录交换 displayOrder（PUT 更新后刷新） */
  const moveItem = async (item: DepositFeedItem, direction: -1 | 1) => {
    const index = sorted.findIndex((row) => row.id === item.id);
    const target = sorted[index + direction];
    if (!target) return;
    try {
      await Promise.all([
        apiClient.put(`${FEED_API}/${item.id}`, { displayOrder: target.displayOrder }),
        apiClient.put(`${FEED_API}/${target.id}`, { displayOrder: item.displayOrder }),
      ]);
      setToast({ message: '轮播顺序已更新', type: 'success' });
      await fetchItems(true);
    } catch (error) {
      setToast({ message: extractMessage(error, '排序更新失败'), type: 'error' });
    }
  };

  /** 上下线：切换 enabled 状态（PUT 更新后刷新） */
  const toggleEnabled = async (item: DepositFeedItem) => {
    try {
      await apiClient.put(`${FEED_API}/${item.id}`, { enabled: !item.enabled });
      setToast({ message: item.enabled ? `「${item.maskedName}」已下线，不再进入前端轮播` : `「${item.maskedName}」已恢复展示`, type: 'success' });
      await fetchItems(true);
    } catch (error) {
      setToast({ message: extractMessage(error, '操作失败'), type: 'error' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
        前端 APP 资产页轮播文案示例：「<span className="font-medium">14:32 138****22 已入金 $5,000.00 USD，已解锁 $50,000.00 USD奖励</span>」或「<span className="font-medium">14:32 138****22 已入金 ₫5,000.00 VND，已解锁 ₫50,000.00 VND奖励</span>」；
        金额按记录配置的币种展示（币种符号 + 金额 + 币种代码，支持 USD/VND 等多币种混配）；
        按展示顺序循环轮播（每 3.5 秒切换一条），仅读取「展示中」的记录；
        演示口径下解锁奖励通常为入金额度的 10 倍，请合理配置避免与活动规则冲突；匿名数据不关联真实用户敏感信息。
      </div>

      {/* 独立筛选条：左搜索 + 右刷新 */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${fieldClass} w-56`}
          placeholder="搜索匿名用户 / 国籍"
          value={keyword}
          onChange={(event) => {
            setKeyword(event.target.value);
            setPage(1);
          }}
        />
        <span className="text-xs text-slate-400">筛选出 {filtered.length}/{sorted.length} 条</span>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="primary" onClick={() => openForm('new')}>
            <Plus className="h-4 w-4" />
            新增动态
          </Button>
          <Button onClick={() => void fetchItems()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>
      </div>

      <DataTable
        loading={loading}
        rows={paged}
        rowKey={(row) => row.id}
        emptyText="暂无入金动态，点击右上角「新增动态」创建"
        columns={[
          { key: 'order', title: '轮播顺序', frozen: 'left', render: (item) => <span className="font-semibold">#{item.displayOrder}</span> },
          { key: 'time', title: '展示时间', frozen: 'left', render: (item) => <span className="font-mono">{item.time}</span> },
          { key: 'name', title: '匿名用户', frozen: 'left', render: (item) => <span className="font-mono">{item.maskedName}</span> },
          { key: 'nationality', title: '国籍', render: (item) => <StatusBadge tone="blue">{nationalityLabel(item.nationality)}</StatusBadge> },
          { key: 'amount', title: '已入金', render: (item) => <span className="font-medium text-emerald-700">{fmtMoney(item.amount, item.currency)}</span> },
          { key: 'reward', title: '已解锁奖励', render: (item) => <span className="font-medium text-amber-600">{fmtMoney(item.rewardAmount, item.currency)}</span> },
          {
            key: 'preview',
            title: '轮播文案预览',
            render: (item) => (
              <span className="text-xs text-slate-500">
                {item.time} {item.maskedName} 已入金 <span className="text-slate-700">{fmtMoney(item.amount, item.currency)}</span>，已解锁 <span className="text-amber-600">{fmtMoney(item.rewardAmount, item.currency)}</span>奖励
              </span>
            ),
          },
          {
            key: 'status',
            title: '状态',
            render: (item) => (
              <StatusBadge tone={item.enabled ? 'green' : 'slate'}>{item.enabled ? '展示中' : '已下线'}</StatusBadge>
            ),
          },
          { key: 'createdTime', title: '配置时间', render: (item) => <span className="font-mono text-xs text-slate-500">{item.createdTime}</span> },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            className: 'w-52',
            render: (item) => {
              const index = sorted.findIndex((row) => row.id === item.id);
              return (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    className="h-7 px-1.5 text-xs"
                    title="上移一位"
                    disabled={index <= 0}
                    onClick={() => void moveItem(item, -1)}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    className="h-7 px-1.5 text-xs"
                    title="下移一位"
                    disabled={index < 0 || index >= sorted.length - 1}
                    onClick={() => void moveItem(item, 1)}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button className="h-7 px-1.5 text-xs" onClick={() => openForm(item)}>
                    <Pencil className="h-3.5 w-3.5" />
                    编辑
                  </Button>
                  <Button
                    variant={item.enabled ? 'danger' : 'success'}
                    className="h-7 px-1.5 text-xs"
                    onClick={() => void toggleEnabled(item)}
                  >
                    {item.enabled ? '下线' : '恢复'}
                  </Button>
                </div>
              );
            },
          },
        ]}
      />

      <Pagination
        page={page}
        totalPages={totalPages}
        total={filtered.length}
        limit={pageSize}
        onPageChange={setPage}
        onLimitChange={(limit) => {
          setPageSize(limit);
          setPage(1);
        }}
      />

      {formTarget && (
        <Modal
          title={formTarget === 'new' ? '新增入金动态' : '编辑入金动态'}
          onClose={() => setFormTarget(null)}
          footer={
            <>
              <Button onClick={() => setFormTarget(null)}>取消</Button>
              <Button variant="primary" disabled={saving} onClick={() => void saveForm()}>
                保存
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">展示时间（轮播文案开头时间）</label>
                <input
                  className={fieldClass}
                  type="time"
                  value={form.time}
                  onChange={(event) => setForm({ ...form, time: event.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">匿名用户（如 138****22、张**）</label>
                <input
                  className={fieldClass}
                  placeholder="138****22"
                  value={form.maskedName}
                  onChange={(event) => setForm({ ...form, maskedName: event.target.value })}
                />
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">国籍（存 ISO 代码，APP 据此映射国旗，语言中立）</label>
                <select
                  className={fieldClass}
                  value={form.nationality}
                  onChange={(event) => setForm({ ...form, nationality: event.target.value })}
                >
                  {depositFeedNationalityOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}（{option.value}）
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">金额币种</label>
                <select
                  className={fieldClass}
                  value={form.currency}
                  onChange={(event) => setForm({ ...form, currency: event.target.value })}
                >
                  {depositFeedCurrencyOptions.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.symbol} {option.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">已入金金额（按配置币种计价）</label>
                <input
                  className={fieldClass}
                  type="number"
                  min={0}
                  placeholder="5000"
                  value={form.amount}
                  onChange={(event) => setForm({ ...form, amount: event.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">已解锁奖励金额（同币种，通常为入金额度 10 倍）</label>
                <input
                  className={fieldClass}
                  type="number"
                  min={0}
                  placeholder="50000"
                  value={form.rewardAmount}
                  onChange={(event) => setForm({ ...form, rewardAmount: event.target.value })}
                />
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">轮播顺序（小者靠前）</label>
                <input
                  className={fieldClass}
                  type="number"
                  min={0}
                  value={form.displayOrder}
                  onChange={(event) => setForm({ ...form, displayOrder: event.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">上下线状态</label>
                <label className="flex h-9 items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
                  />
                  展示中（前端轮播仅读取展示中的记录）
                </label>
              </div>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
              轮播文案预览：{form.time || '--:--'} {form.maskedName || '(匿名用户)'} 已入金{' '}
              {fmtMoney(Number(form.amount) || 0, form.currency)}，已解锁{' '}
              {fmtMoney(Number(form.rewardAmount) || 0, form.currency)}奖励
            </div>
            {formError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">{formError}</div>
            )}
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
