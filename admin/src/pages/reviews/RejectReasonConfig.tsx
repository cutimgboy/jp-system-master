import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, RefreshCw } from 'lucide-react';
import {
  Button,
  DataTable,
  Modal,
  StatCard,
  StatusBadge,
  fieldClass,
  type Column,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage } from '../../utils/api';

const API = '/admin/reject-reasons';

/** 审核场景（与 backend REJECT_REASON_SCENES 一致） */
const SCENES = [
  { key: 'deposit', label: '入金审核', desc: '入金记录驳回备注的可选原因' },
  { key: 'withdrawal', label: '出金审核', desc: '出金申请驳回原因（审核驳回必选字典项）' },
  { key: 'rebate', label: '交易返佣审核', desc: '返佣结算单驳回原因' },
  { key: 'kyc_identity', label: '身份认证审核', desc: '开户 KYC 实名审核拒绝原因' },
  { key: 'kyc_address', label: '地址认证审核', desc: '开户地址证明审核拒绝原因' },
] as const;

type SceneKey = (typeof SCENES)[number]['key'];

/** 多语言文案（APP 全量 18 语；zh-CN 即 reasonKey 本身，不可单独编辑） */
const I18N_LANGS: Array<{ key: string; label: string }> = [
  { key: 'zh-TW', label: '繁体中文' },
  { key: 'vi', label: '越南语' },
  { key: 'th', label: '泰语' },
  { key: 'ms', label: '马来语' },
  { key: 'id', label: '印尼语' },
  { key: 'fil', label: '菲律宾语' },
  { key: 'en', label: '英语' },
  { key: 'es', label: '西班牙语' },
  { key: 'pt', label: '葡萄牙语' },
  { key: 'ar', label: '阿拉伯语' },
  { key: 'tr', label: '土耳其语' },
  { key: 'ru', label: '俄语' },
  { key: 'hi', label: '印地语' },
  { key: 'ko', label: '韩语' },
  { key: 'ja', label: '日语' },
  { key: 'bn', label: '孟加拉语' },
  { key: 'ur', label: '乌尔都语' },
];
const LANG_COUNT = I18N_LANGS.length + 1; // 含 zh-CN（恒等 reasonKey）

interface RejectReasonRow {
  id: number;
  scene: string;
  reasonKey: string;
  i18n: Record<string, string>;
  status: number;
  sort: number;
  updater: string | null;
  createdAt: string;
  updateTime: string;
}

interface ReasonForm {
  reasonKey: string;
  sort: string;
  enabled: boolean;
  i18n: Record<string, string>;
}

const emptyForm = (): ReasonForm => ({
  reasonKey: '',
  sort: '0',
  enabled: true,
  i18n: Object.fromEntries(I18N_LANGS.map(({ key }) => [key, ''])),
});

/**
 * 审核管理-驳回原因字典：
 * 五个审核场景（入金/出金/返佣/KYC 身份/KYC 地址）的驳回原因统一维护。
 * - reasonKey 即中文文案（审核驳回落库值，与「中文文案即 key」约定一致）
 * - 多语言文案供 APP 端按用户语言展示，zh-CN 恒等于 reasonKey
 * - 停用后审核端下拉不再出现该原因（DB 启用键为校验口径，静态默认字典兜底）
 */
export function RejectReasonConfig() {
  const [scene, setScene] = useState<SceneKey>('withdrawal');
  const [rows, setRows] = useState<RejectReasonRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<RejectReasonRow | 'new' | null>(null);
  const [form, setForm] = useState<ReasonForm>(emptyForm());
  const [error, setError] = useState('');
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  const fetchRows = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await apiClient.get(`${API}?scene=${scene}`);
      const payload = extractData<RejectReasonRow[]>(response);
      setRows(Array.isArray(payload) ? payload : []);
    } catch (err) {
      setToast({ message: extractMessage(err, '驳回原因列表获取失败'), type: 'error' });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void fetchRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  const stats = useMemo(
    () => ({
      total: rows.length,
      enabled: rows.filter((row) => row.status === 1).length,
      i18nFull: rows.filter((row) => Object.values(row.i18n ?? {}).filter((v) => v?.trim()).length >= LANG_COUNT).length,
    }),
    [rows],
  );

  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => a.sort - b.sort || a.id - b.id),
    [rows],
  );

  const openForm = (item: RejectReasonRow | 'new') => {
    setError('');
    if (item === 'new') {
      setForm({ ...emptyForm(), sort: String(Math.max(0, ...rows.map((row) => row.sort)) + 1) });
    } else {
      setForm({
        reasonKey: item.reasonKey,
        sort: String(item.sort),
        enabled: item.status === 1,
        i18n: { ...Object.fromEntries(I18N_LANGS.map(({ key }) => [key, ''])), ...item.i18n },
      });
    }
    setTarget(item);
  };

  const compactI18n = (source: Record<string, string>) =>
    Object.fromEntries(Object.entries(source).filter(([, value]) => value.trim()).map(([key, value]) => [key, value.trim()]));

  const save = async () => {
    const reasonKey = form.reasonKey.trim();
    if (!reasonKey || reasonKey.length > 128) {
      setError('驳回原因（中文文案）不能为空且不超过 128 字');
      return;
    }
    const sort = Number(form.sort);
    if (!Number.isInteger(sort) || sort < 0) {
      setError('展示排序须为非负整数');
      return;
    }
    const payloadI18n = compactI18n(form.i18n);
    try {
      if (target === 'new') {
        await apiClient.post(API, {
          scene,
          reasonKey,
          sort,
          status: form.enabled ? 1 : 0,
          i18n: payloadI18n,
        });
        setToast({ message: '驳回原因已新增', type: 'success' });
      } else if (target) {
        await apiClient.put(`${API}/${target.id}`, {
          reasonKey,
          sort,
          status: form.enabled ? 1 : 0,
          i18n: payloadI18n,
        });
        setToast({ message: '驳回原因已更新', type: 'success' });
      }
      setTarget(null);
      await fetchRows(true);
    } catch (err) {
      setError(extractMessage(err, '保存失败'));
    }
  };

  const toggleStatus = async (row: RejectReasonRow) => {
    setTogglingId(row.id);
    try {
      await apiClient.put(`${API}/${row.id}`, { status: row.status === 1 ? 0 : 1 });
      setToast({ message: row.status === 1 ? '已停用，审核端不再可选' : '已启用，审核端恢复可选', type: 'success' });
      await fetchRows(true);
    } catch (err) {
      setToast({ message: extractMessage(err, '状态切换失败'), type: 'error' });
    } finally {
      setTogglingId(null);
    }
  };

  const columns: Column<RejectReasonRow>[] = [
    {
      key: 'reasonKey',
      title: '驳回原因（中文文案）',
      frozen: 'left',
      render: (row) => <span className="font-medium text-slate-800">{row.reasonKey}</span>,
    },
    {
      key: 'i18nCount',
      title: '多语言覆盖',
      render: (row) => {
        const count = Object.values(row.i18n ?? {}).filter((v) => v?.trim()).length;
        return (
          <StatusBadge tone={count >= LANG_COUNT ? 'green' : count > 1 ? 'yellow' : 'slate'}>
            {count}/{LANG_COUNT} 语
          </StatusBadge>
        );
      },
    },
    {
      key: 'status',
      title: '状态',
      render: (row) =>
        row.status === 1 ? (
          <StatusBadge tone="green">启用</StatusBadge>
        ) : (
          <StatusBadge tone="slate">停用</StatusBadge>
        ),
    },
    { key: 'sort', title: '排序', render: (row) => <span className="tabular-nums text-slate-600">{row.sort}</span> },
    {
      key: 'updater',
      title: '最后操作人',
      render: (row) => <span className="text-slate-600">{row.updater ?? '—'}</span>,
    },
    {
      key: 'updateTime',
      title: '更新时间',
      render: (row) => (
        <span className="text-xs text-slate-500">{row.updateTime ? new Date(row.updateTime).toLocaleString('zh-CN') : '—'}</span>
      ),
    },
    {
      key: 'actions',
      title: '操作',
      frozen: 'right',
      render: (row) => (
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => openForm(row)}>
            <Pencil className="h-3.5 w-3.5" /> 编辑
          </Button>
          <Button
            variant={row.status === 1 ? 'ghost' : 'secondary'}
            disabled={togglingId === row.id}
            onClick={() => void toggleStatus(row)}
          >
            {row.status === 1 ? '停用' : '启用'}
          </Button>
        </div>
      ),
    },
  ];

  const sceneMeta = SCENES.find((item) => item.key === scene)!;

  return (
    <div className="space-y-4 p-4">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="字典总数" value={stats.total} tone="blue" />
        <StatCard label="启用中" value={stats.enabled} tone="green" />
        <StatCard label="18 语齐全" value={stats.i18nFull} tone="slate" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {SCENES.map((item) => (
          <button
            key={item.key}
            onClick={() => setScene(item.key)}
            className={
              scene === item.key
                ? 'rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white'
                : 'rounded-md bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200'
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      <DataTable
        columns={columns}
        rows={sortedRows}
        rowKey={(row) => row.id}
        loading={loading}
        emptyText="该场景暂无字典项（DB 为空时审核端回退默认字典）"
        toolbar={
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">{sceneMeta.desc}</span>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="ghost" onClick={() => void fetchRows()}>
                <RefreshCw className="h-3.5 w-3.5" /> 刷新
              </Button>
              <Button onClick={() => openForm('new')}>
                <Plus className="h-3.5 w-3.5" /> 新增原因
              </Button>
            </div>
          </div>
        }
      />

      {target !== null && (
        <Modal
          title={target === 'new' ? `新增驳回原因（${sceneMeta.label}）` : `编辑驳回原因（${sceneMeta.label}）`}
          onClose={() => setTarget(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              取消
            </Button>
            <Button onClick={() => void save()}>保存</Button>
          </>
        }
      >
        <div className="space-y-3">
          {error && <div className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-600">{error}</div>}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              驳回原因（中文文案）<span className="text-red-500">*</span>
            </label>
            <input
              className={fieldClass}
              value={form.reasonKey}
              maxLength={128}
              placeholder="审核驳回时落库的原文，如：交易流水不足"
              onChange={(e) => setForm((prev) => ({ ...prev, reasonKey: e.target.value }))}
            />
            <p className="mt-1 text-[11px] text-slate-400">即字典 key，zh-CN 文案与之恒等；审核驳回记录以此落库</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">展示排序（小在前）</label>
              <input
                className={fieldClass}
                value={form.sort}
                inputMode="numeric"
                onChange={(e) => setForm((prev) => ({ ...prev, sort: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">状态</label>
              <label className="flex h-[38px] items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm((prev) => ({ ...prev, enabled: e.target.checked }))}
                />
                启用（审核端可选）
              </label>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">多语言文案</label>
            <div className="space-y-2 rounded-md border border-slate-200 p-3">
              <div className="grid grid-cols-[80px_1fr] items-center gap-2">
                <span className="text-xs text-slate-500">zh-CN</span>
                <input className={`${fieldClass} bg-slate-50`} value={form.reasonKey || '（随中文文案自动同步）'} disabled />
              </div>
              {I18N_LANGS.map(({ key, label }) => (
                <div key={key} className="grid grid-cols-[80px_1fr] items-center gap-2">
                  <span className="text-xs text-slate-500">{label}</span>
                  <input
                    className={fieldClass}
                    value={form.i18n[key] ?? ''}
                    placeholder={`该原因的${label}文案（APP 端按用户语言展示）`}
                    onChange={(e) => setForm((prev) => ({ ...prev, i18n: { ...prev.i18n, [key]: e.target.value } }))}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
        </Modal>
      )}
    </div>
  );
}
