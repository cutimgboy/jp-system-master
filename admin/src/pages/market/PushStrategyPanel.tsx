import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, DataTable, Modal, Pagination, StatCard, StatusBadge } from '../../components/AdminUI';
import { apiClient, extractData } from '../../utils/api';

/** GET /admin/market/push-configs 行项 */
interface PushConfigRow {
  symbol: string;
  name: string;
  type: string;
  hasConfig: boolean;
  isEnabled: boolean;
  s1Enabled: boolean;
  s1Threshold: number;
  s1TimeWindow: number;
  s1CooldownMin: number;
  s2Enabled: boolean;
  s2Count: number;
  s2Threshold: number;
  s2CooldownMin: number;
  s3Enabled: boolean;
  s3Days: number;
  s3TimeWindow: number;
  s3Penetration: number;
  s3CooldownMin: number;
  s4Enabled: boolean;
  s4WindowMin: number;
  s4Multiplier: number;
  s4CooldownMin: number;
  updatedAt: string;
}

/** 编辑表单状态：配置行去掉展示字段 */
type PushFormState = Omit<PushConfigRow, 'symbol' | 'name' | 'type' | 'hasConfig' | 'updatedAt'>;

/** 数值字段校验规则（与后端 PUT 校验一致） */
const NUMERIC_RULES: Array<{ key: keyof PushFormState; min: number; max: number; label: string }> = [
  { key: 's1Threshold', min: 0.0001, max: 100, label: 'S1 阈值(%)' },
  { key: 's1TimeWindow', min: 1, max: 59, label: 'S1 观察窗口(秒)' },
  { key: 's1CooldownMin', min: 0, max: 1440, label: 'S1 冷却(分钟)' },
  { key: 's2Count', min: 2, max: 30, label: 'S2 连击根数' },
  { key: 's2Threshold', min: 0.0001, max: 100, label: 'S2 累计涨跌幅(%)' },
  { key: 's2CooldownMin', min: 0, max: 1440, label: 'S2 冷却(分钟)' },
  { key: 's3Days', min: 1, max: 60, label: 'S3 日线根数' },
  { key: 's3TimeWindow', min: 1, max: 600, label: 'S3 回落窗口(秒)' },
  { key: 's3Penetration', min: 0, max: 10, label: 'S3 穿透幅度(%)' },
  { key: 's3CooldownMin', min: 0, max: 1440, label: 'S3 冷却(分钟)' },
  { key: 's4WindowMin', min: 1, max: 120, label: 'S4 均值窗口(分钟)' },
  { key: 's4Multiplier', min: 1, max: 100, label: 'S4 异常倍数' },
  { key: 's4CooldownMin', min: 0, max: 1440, label: 'S4 冷却(分钟)' },
];

/** 测试推送策略选项 */
const TEST_STRATEGIES = [
  { value: 'momentum', label: '策略1 极速脉冲（急涨/急跌）' },
  { value: 'streak', label: '策略2 连击形态（连阳/连阴）' },
  { value: 'false_break', label: '策略3 假突破' },
  { value: 'spread', label: '策略4 点差异常' },
] as const;

const inputClass =
  'w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm outline-none transition focus:border-blue-500';

/** 工具栏紧凑控件（不换行、不定宽，配合固定 w-xx 使用） */
const toolbarFieldClass =
  'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm outline-none transition focus:border-blue-500';

/** 迷你开关（表格总开关用） */
function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${checked ? 'bg-emerald-500' : 'bg-slate-300'} disabled:cursor-not-allowed disabled:opacity-40`}
    >
      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition ${checked ? 'translate-x-5' : 'translate-x-1'}`} />
    </button>
  );
}

/** 策略开关徽标：启用绿 / 关闭灰 */
function StrategyBadge({ enabled, label }: { enabled: boolean; label: string }) {
  return (
    <StatusBadge tone={enabled ? 'green' : 'slate'}>
      {label}
    </StatusBadge>
  );
}

/**
 * 行情推送策略面板（品种行情数据页第二个 Tab）：
 * 配置列表 + 编辑弹窗 + 测试推送，对应后端 GET/PUT/POST /admin/market/push-configs*。
 */
export function PushStrategyPanel({ notify }: { notify: (message: string, type: 'success' | 'error' | 'warning') => void }) {
  /** 列表数据（服务端分页） */
  const [rows, setRows] = useState<PushConfigRow[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState({ total: 0, enabledCount: 0, strategyEnabledCount: 0, s4EnabledCount: 0 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  /** 编辑弹窗目标 + 表单 */
  const [editing, setEditing] = useState<PushConfigRow | null>(null);
  const [form, setForm] = useState<PushFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  /** 测试推送弹窗 */
  const [testTarget, setTestTarget] = useState<PushConfigRow | null>(null);
  const [testStrategy, setTestStrategy] = useState<string>('momentum');
  const [testDirection, setTestDirection] = useState<'up' | 'down'>('up');
  /** 测试推送指定客户 ID（逗号/空格分隔，留空=默认前 20 个有效用户） */
  const [testUserIds, setTestUserIds] = useState('');
  const [testing, setTesting] = useState(false);
  /** 列表搜索与筛选（keyword 防抖 300ms 后回第一页重新拉取） */
  const [keyword, setKeyword] = useState('');
  const [keywordDebounced, setKeywordDebounced] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setKeywordDebounced(keyword);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyword]);

  useEffect(() => {
    void fetchConfigs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keywordDebounced, typeFilter, statusFilter, page, pageSize]);

  const fetchConfigs = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/admin/market/push-configs', {
        params: {
          page,
          pageSize,
          ...(keywordDebounced.trim() ? { keyword: keywordDebounced.trim() } : {}),
          ...(typeFilter ? { type: typeFilter } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
        },
      });
      const payload = extractData<{ list: PushConfigRow[]; total: number; stats: typeof stats }>(response);
      setRows(Array.isArray(payload?.list) ? payload.list : []);
      setTotal(Number(payload?.total) || 0);
      if (payload?.stats) setStats(payload.stats);
    } catch {
      setRows([]);
      setTotal(0);
      notify('行情推送配置加载失败，请确认登录状态后重试', 'error');
    } finally {
      setLoading(false);
    }
  };

  /** 保存编辑：数值范围校验 → PUT */
  const saveForm = async () => {
    if (!editing || !form) return;
    for (const rule of NUMERIC_RULES) {
      const value = Number(form[rule.key]);
      if (!Number.isFinite(value) || value < rule.min || value > rule.max) {
        setFormError(`${rule.label}须为 ${rule.min} ~ ${rule.max} 之间的数值`);
        return;
      }
    }
    setFormError('');
    setSaving(true);
    try {
      await apiClient.put(`/admin/market/push-configs/${encodeURIComponent(editing.symbol)}`, form);
      notify(`已保存 ${editing.symbol} 的行情推送策略配置，引擎将在 1 秒内生效`, 'success');
      setEditing(null);
      setForm(null);
      await fetchConfigs();
    } catch {
      notify('保存失败，请稍后重试', 'error');
    } finally {
      setSaving(false);
    }
  };

  /** 表格总开关：直接保存当前行全部配置（开关翻转） */
  const toggleRowEnabled = async (row: PushConfigRow, next: boolean) => {
    try {
      const { symbol: _s, name: _n, type: _t, hasConfig: _h, updatedAt: _u, ...rest } = row;
      await apiClient.put(`/admin/market/push-configs/${encodeURIComponent(row.symbol)}`, { ...rest, isEnabled: next });
      notify(`${row.symbol} 行情推送已${next ? '开启' : '关闭'}`, 'success');
      await fetchConfigs();
    } catch {
      notify(`更新 ${row.symbol} 总开关失败，请稍后重试`, 'error');
    }
  };

  /** 发送测试推送 */
  const sendTest = async () => {
    if (!testTarget) return;
    setTesting(true);
    try {
      const ids = testUserIds.split(/[,，\s]+/).map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0);
      if (!ids.length) {
        notify('请先填写要发送测试推送的客户 ID（多个用逗号或空格分隔）', 'warning');
        return;
      }
      const response = await apiClient.post(
        `/admin/market/push-configs/${encodeURIComponent(testTarget.symbol)}/test`,
        { strategy: testStrategy, direction: testDirection, userIds: ids },
      );
      const data = extractData<{ sent: number; skipped?: number }>(response);
      const sent = data?.sent ?? 0;
      const skipped = data?.skipped ?? 0;
      notify(
        sent > 0
          ? `测试推送已发送至 ${testTarget.symbol} 的 ${sent} 个用户${skipped > 0 ? `（${skipped} 个无效 ID 已跳过）` : ''}，可在 APP 消息中心查看文案与跳转`
          : '没有可发送的有效用户（ID 不存在或未启用），测试推送未发送',
        sent > 0 ? 'success' : 'warning',
      );
      if (sent > 0) setTestTarget(null);
    } catch {
      notify('测试推送发送失败，请稍后重试', 'error');
    } finally {
      setTesting(false);
    }
  };

  const openEditor = (row: PushConfigRow) => {
    const { symbol: _s, name: _n, type: _t, hasConfig: _h, updatedAt: _u, ...rest } = row;
    setForm({ ...rest });
    setFormError('');
    setEditing(row);
  };

  // 统计卡与列表行均来自服务端（stats 为全量口径，rows 为当前页数据）

  return (
    <div className="space-y-4">
      {/* 说明卡片：四大策略 + 防抖 + 休市挂起 */}
      <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-xs leading-relaxed text-blue-900">
        <p className="mb-1 font-semibold">行情推送策略说明（达到条件时向全部有效用户推送多语言行情提醒）</p>
        <p>· S1 极速脉冲：分钟开盘价起算，观察窗口内波动达阈值且连续 5 秒确认 → 急涨/急跌推送；触发后按冷却分钟数防抖。</p>
        <p>· S2 连击形态：最近 N 根 1 分钟 K 线全阳/全阴且累计涨跌幅达标（自动过滤十字星与长影线）→ 连阳/连阴推送；S1 近 15 分钟同向触发则静默。</p>
        <p>· S3 假突破：价格突破 N 日高/低且穿透达标、窗口内跌回 → 假突破推送（超时未回落视为真突破，自动清除）。</p>
        <p>· S4 点差异常：点差高于「剔除极端样本后的均值 × 倍数」并持续 5 秒 → 点差推送；异常期间阻断 S1/S2/S3。⚠ 需行情快照含盘口 bid/ask 字段，当前买卖价为固定价差推导（常数），故默认关闭。</p>
        <p>· 全局：品种休市（非 Crypto 遇周末/假日）挂起全部计算；配置保存后引擎 1 秒内生效；同一触发事件按 bizKey 幂等去重，不会重复推送。</p>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="配置品种数" value={stats.total.toLocaleString()} tone="blue" />
        <StatCard label="推送总开关开启" value={stats.enabledCount.toLocaleString()} tone="green" />
        <StatCard label="策略启用中的品种" value={stats.strategyEnabledCount.toLocaleString()} tone="cyan" />
        <StatCard label="S4 盘口策略启用" value={stats.s4EnabledCount.toLocaleString()} tone="yellow" />
      </div>

      {/* 搜索与筛选已并入列表工具栏（DataTable actions） */}

      <DataTable
        loading={loading}
        rows={rows}
        rowKey={(row) => row.symbol}
        emptyText="暂无品种行情推送配置"
        toolbar={
          <>
            <input
              className={`${toolbarFieldClass} w-48`}
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索品种代码 / 名称"
            />
            <select
              className={`${toolbarFieldClass} w-32`}
              value={typeFilter}
              onChange={(event) => {
                setTypeFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">全部类型</option>
              {['Crypto', '外汇', '商品', '指数', '股票'].map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
            <select
              className={`${toolbarFieldClass} w-40`}
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">全部状态</option>
              <option value="enabled">总开关开启</option>
              <option value="disabled">总开关关闭</option>
              <option value="strategy_on">有策略启用</option>
            </select>
            {(keyword || typeFilter || statusFilter) && (
              <Button
                onClick={() => {
                  setKeyword('');
                  setTypeFilter('');
                  setStatusFilter('');
                  setPage(1);
                }}
              >
                清除筛选（{total}/{stats.total}）
              </Button>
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
          { key: 'symbol', title: '品种代码', frozen: 'left', render: (row) => <span className="font-mono font-medium text-slate-950">{row.symbol}</span> },
          { key: 'name', title: '名称', frozen: 'left', render: (row) => <span className="text-slate-950">{row.name}</span> },
          { key: 'type', title: '类型', render: (row) => <span className="text-slate-700">{row.type}</span> },
          {
            key: 'isEnabled',
            title: '推送总开关',
            render: (row) => (
              <Toggle checked={row.isEnabled} onChange={(next) => void toggleRowEnabled(row, next)} />
            ),
          },
          {
            key: 'strategies',
            title: '策略开关',
            render: (row) => (
              <div className="flex gap-1">
                <StrategyBadge enabled={row.s1Enabled} label="S1" />
                <StrategyBadge enabled={row.s2Enabled} label="S2" />
                <StrategyBadge enabled={row.s3Enabled} label="S3" />
                <StrategyBadge enabled={row.s4Enabled} label="S4" />
              </div>
            ),
          },
          {
            key: 'cooldown',
            title: '冷却(分钟)',
            render: (row) => (
              <span className="font-mono text-xs text-slate-600">
                S1 {row.s1CooldownMin} · S2 {row.s2CooldownMin} · S3 {row.s3CooldownMin} · S4 {row.s4CooldownMin}
              </span>
            ),
          },
          { key: 'updatedAt', title: '更新时间', render: (row) => <span className="text-xs text-slate-500">{row.updatedAt || '未保存（默认预填）'}</span> },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (row) => (
              <div className="flex gap-1">
                <Button className="h-8 px-2 text-xs" onClick={() => openEditor(row)}>编辑</Button>
                <Button
                  variant="primary"
                  className="h-8 px-2 text-xs"
                  onClick={() => {
                    setTestTarget(row);
                    setTestStrategy('momentum');
                    setTestDirection('up');
                    setTestUserIds('');
                  }}
                >
                  测试
                </Button>
              </div>
            ),
          },
        ]}
      />

      {/* 分页（服务端分页：切页/切每页条数重新拉取） */}
      <Pagination
        page={page}
        totalPages={Math.max(1, Math.ceil(total / pageSize))}
        total={total}
        limit={pageSize}
        onPageChange={(next) => setPage(next)}
        onLimitChange={(next) => {
          setPageSize(next);
          setPage(1);
        }}
      />

      {/* 编辑弹窗：总开关 + 四组策略参数 */}
      {editing && form && (
        <Modal
          title={`编辑行情推送策略 · ${editing.symbol}（${editing.name}）`}
          widthClass="max-w-2xl"
          onClose={() => {
            setEditing(null);
            setForm(null);
          }}
          footer={
            <>
              <Button onClick={() => setEditing(null)}>取消</Button>
              <Button variant="primary" onClick={() => void saveForm()} disabled={saving}>
                {saving ? '保存中…' : '保存'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {formError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</div>
            )}

            <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2">
              <div>
                <p className="text-sm font-medium text-slate-900">行情推送总开关</p>
                <p className="text-xs text-slate-500">关闭后该品种不再触发任何行情推送（各策略开关独立）</p>
              </div>
              <Toggle checked={form.isEnabled} onChange={(next) => setForm({ ...form, isEnabled: next })} />
            </div>

            {/* 策略1 */}
            <fieldset className="rounded-md border border-slate-200 p-3">
              <div className="mb-2 flex items-center justify-between">
                <legend className="px-1 text-sm font-medium text-slate-900">策略1 · 极速脉冲</legend>
                <Toggle checked={form.s1Enabled} onChange={(next) => setForm({ ...form, s1Enabled: next })} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { key: 's1Threshold', label: '波动阈值 (%)', placeholder: '如 0.05' },
                  { key: 's1TimeWindow', label: '观察窗口 (秒)', placeholder: '默认 45' },
                  { key: 's1CooldownMin', label: '冷却 (分钟)', placeholder: '默认 15' },
                ].map((field) => (
                  <label key={field.key} className="text-xs text-slate-600">
                    {field.label}
                    <input
                      className={inputClass}
                      type="number"
                      step="any"
                      min={0}
                      placeholder={field.placeholder}
                      value={String(form[field.key as keyof PushFormState])}
                      onChange={(event) => setForm({ ...form, [field.key]: event.target.value === '' ? '' : Number(event.target.value) })}
                    />
                  </label>
                ))}
              </div>
            </fieldset>

            {/* 策略2 */}
            <fieldset className="rounded-md border border-slate-200 p-3">
              <div className="mb-2 flex items-center justify-between">
                <legend className="px-1 text-sm font-medium text-slate-900">策略2 · 连击形态</legend>
                <Toggle checked={form.s2Enabled} onChange={(next) => setForm({ ...form, s2Enabled: next })} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { key: 's2Count', label: '连击根数', placeholder: '默认 3' },
                  { key: 's2Threshold', label: '累计涨跌幅 (%)', placeholder: '默认 0.2' },
                  { key: 's2CooldownMin', label: '冷却 (分钟)', placeholder: '默认 30' },
                ].map((field) => (
                  <label key={field.key} className="text-xs text-slate-600">
                    {field.label}
                    <input
                      className={inputClass}
                      type="number"
                      step="any"
                      min={0}
                      placeholder={field.placeholder}
                      value={String(form[field.key as keyof PushFormState])}
                      onChange={(event) => setForm({ ...form, [field.key]: event.target.value === '' ? '' : Number(event.target.value) })}
                    />
                  </label>
                ))}
              </div>
            </fieldset>

            {/* 策略3 */}
            <fieldset className="rounded-md border border-slate-200 p-3">
              <div className="mb-2 flex items-center justify-between">
                <legend className="px-1 text-sm font-medium text-slate-900">策略3 · 假突破</legend>
                <Toggle checked={form.s3Enabled} onChange={(next) => setForm({ ...form, s3Enabled: next })} />
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                {[
                  { key: 's3Days', label: 'N 日高/低', placeholder: '默认 5' },
                  { key: 's3TimeWindow', label: '回落窗口 (秒)', placeholder: '默认 10' },
                  { key: 's3Penetration', label: '穿透幅度 (%)', placeholder: '默认 0.1' },
                  { key: 's3CooldownMin', label: '冷却 (分钟)', placeholder: '默认 120' },
                ].map((field) => (
                  <label key={field.key} className="text-xs text-slate-600">
                    {field.label}
                    <input
                      className={inputClass}
                      type="number"
                      step="any"
                      min={0}
                      placeholder={field.placeholder}
                      value={String(form[field.key as keyof PushFormState])}
                      onChange={(event) => setForm({ ...form, [field.key]: event.target.value === '' ? '' : Number(event.target.value) })}
                    />
                  </label>
                ))}
              </div>
            </fieldset>

            {/* 策略4 */}
            <fieldset className="rounded-md border border-slate-200 p-3">
              <div className="mb-2 flex items-center justify-between">
                <legend className="px-1 text-sm font-medium text-slate-900">策略4 · 点差异常（需盘口 bid/ask 字段）</legend>
                <Toggle checked={form.s4Enabled} onChange={(next) => setForm({ ...form, s4Enabled: next })} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { key: 's4WindowMin', label: '均值窗口 (分钟)', placeholder: '默认 10' },
                  { key: 's4Multiplier', label: '异常倍数', placeholder: '默认 3' },
                  { key: 's4CooldownMin', label: '冷却 (分钟)', placeholder: '默认 30' },
                ].map((field) => (
                  <label key={field.key} className="text-xs text-slate-600">
                    {field.label}
                    <input
                      className={inputClass}
                      type="number"
                      step="any"
                      min={0}
                      placeholder={field.placeholder}
                      value={String(form[field.key as keyof PushFormState])}
                      onChange={(event) => setForm({ ...form, [field.key]: event.target.value === '' ? '' : Number(event.target.value) })}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </Modal>
      )}

      {/* 测试推送弹窗 */}
      {testTarget && (
        <Modal
          title={`测试推送 · ${testTarget.symbol}（${testTarget.name}）`}
          onClose={() => setTestTarget(null)}
          footer={
            <>
              <Button onClick={() => setTestTarget(null)}>取消</Button>
              <Button variant="primary" onClick={() => void sendTest()} disabled={testing}>
                {testing ? '发送中…' : '发送测试推送'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-xs text-slate-500">
              以「[测试]」前缀发送 triggerType=test 的推送，用于验收多语言文案与跳转（不参与频控）。
              必须指定客户 ID（多个用逗号或空格分隔，至多 100 个），仅发送给填写的客户。
            </p>
            <label className="block text-xs text-slate-600">
              客户 ID（必填）
              <input
                className={inputClass}
                value={testUserIds}
                onChange={(event) => setTestUserIds(event.target.value)}
                placeholder="如 1001, 1002, 1003"
              />
            </label>
            <label className="block text-xs text-slate-600">
              策略
              <select className={inputClass} value={testStrategy} onChange={(event) => setTestStrategy(event.target.value)}>
                {TEST_STRATEGIES.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
            {testStrategy !== 'spread' && (
              <label className="block text-xs text-slate-600">
                方向
                <select className={inputClass} value={testDirection} onChange={(event) => setTestDirection(event.target.value === 'down' ? 'down' : 'up')}>
                  <option value="up">向上（急涨/连阳/向上假突破）</option>
                  <option value="down">向下（急跌/连阴/向下假突破）</option>
                </select>
              </label>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
