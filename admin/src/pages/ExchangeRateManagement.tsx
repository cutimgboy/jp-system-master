import { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, History, RefreshCw } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  DataTable,
  fieldClass,
  Modal,
  Pagination,
  StatusBadge,
  StatCard,
} from '../components/AdminUI';
import { Toast } from '../components/Toast';
import { apiClient, extractData } from '../utils/api';
import { InfoField } from './user-management/shared';
import { formatApiTime } from '../mock/userManagement';
import type { ExchangeRate, ExchangeRateHistory } from '../mock/operations';

/** 汇率（1 USD 兑换）相对上一次的变化：数值上涨=该币种相对 USD 贬值 */
function renderChange(changePct: number) {
  const rounded = Number(changePct.toFixed(4));
  if (Math.abs(rounded) < 0.00005) {
    return <span className="text-slate-400">0.0000%（持平）</span>;
  }
  const up = rounded > 0;
  return (
    <span className={`inline-flex items-center gap-1 font-medium ${up ? 'text-rose-600' : 'text-emerald-600'}`}>
      {up ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
      {up ? '+' : ''}{rounded.toFixed(4)}%
      <span className="text-xs text-slate-400">{up ? '贬值' : '升值'}</span>
    </span>
  );
}

/** 后端 /admin/exchange-rates 汇率 → 页面 ExchangeRate 形状（数值/时间归一化） */
const mapApiRate = (raw: Record<string, any>): ExchangeRate => ({
  ...(raw as ExchangeRate),
  ratePerUsd: Number(raw.ratePerUsd || 0),
  updatedTime: raw.updatedTime ? formatApiTime(raw.updatedTime) : '-',
  nextUpdateTime: raw.nextUpdateTime ? formatApiTime(raw.nextUpdateTime) : '-',
});

/** 后端汇率历史 → 页面 ExchangeRateHistory 形状（changePct 空值归零、时间归一化） */
const mapApiRateHistory = (raw: Record<string, any>): ExchangeRateHistory => ({
  id: Number(raw.id),
  code: String(raw.code ?? ''),
  ratePerUsd: Number(raw.ratePerUsd || 0),
  changePct: Number(raw.changePct ?? 0),
  source: raw.source === 'manual' ? 'manual' : 'scheduled',
  fetchedTime: raw.fetchedTime ? formatApiTime(raw.fetchedTime) : '-',
  updater: String(raw.updater ?? '-'),
  note: String(raw.note ?? ''),
});

export function ExchangeRateManagement() {
  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [editTarget, setEditTarget] = useState<ExchangeRate | null>(null);
  const [rateInput, setRateInput] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** 明细弹窗：当前查看的币种 + 已获取的历史汇率 */
  const [historyTarget, setHistoryTarget] = useState<ExchangeRate | null>(null);
  const [historyRows, setHistoryRows] = useState<ExchangeRateHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  /** 会话内手动覆盖留痕：编辑保存后写入，明细弹窗合并展示（演示模式无后端时的对账一致性） */
  const [manualHistory, setManualHistory] = useState<Record<string, ExchangeRateHistory[]>>({});
  // 列表状态筛选：all=全部 / active=正常生效 / fallback=回退使用
  const [statusFilter, setStatusFilter] = useState<'all' | ExchangeRate['status']>('all');
  // 分页状态：默认每页 10 条
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  useEffect(() => {
    void fetchRates();
  }, []);

  const fetchRates = async () => {
    setLoading(true);
    try {
      // 目标接口：GET /admin/exchange-rates
      const response = await apiClient.get('/admin/exchange-rates');
      const payload = extractData<ExchangeRate[]>(response);
      setRates(Array.isArray(payload) ? payload.map(mapApiRate) : []);
    } catch {
      // 接口失败展示空态，不回退 mock
      setRates([]);
    } finally {
      setLoading(false);
    }
  };

  const manualCount = useMemo(() => rates.filter((rate) => rate.source === 'manual').length, [rates]);
  const fallbackCount = useMemo(() => rates.filter((rate) => rate.status === 'fallback').length, [rates]);
  // 按生效状态筛选后的列表数据
  const filteredRates = useMemo(
    () => (statusFilter === 'all' ? rates : rates.filter((rate) => rate.status === statusFilter)),
    [rates, statusFilter],
  );
  const lastRun = rates[0]?.updatedTime ?? '-';
  const nextRun = rates[0]?.nextUpdateTime ?? '-';

  const totalPageCount = Math.max(1, Math.ceil(filteredRates.length / pageSize));
  const pagedRates = useMemo(
    () => filteredRates.slice((page - 1) * pageSize, page * pageSize),
    [filteredRates, page, pageSize],
  );

  /** 筛选/刷新后数据变少导致页码越界时回收 */
  useEffect(() => {
    if (page > totalPageCount) setPage(totalPageCount);
  }, [page, totalPageCount]);

  const openEdit = (rate: ExchangeRate) => {
    setEditTarget(rate);
    setRateInput(String(rate.ratePerUsd));
    setReason('');
    setError('');
  };

  /** 明细弹窗：拉取该币种已获取的历史汇率（对账/分析用） */
  const openHistory = async (rate: ExchangeRate) => {
    setHistoryTarget(rate);
    setHistoryLoading(true);
    try {
      // 目标接口：GET /admin/exchange-rates/:code/history
      const response = await apiClient.get(`/admin/exchange-rates/${rate.code}/history`);
      const payload = extractData<ExchangeRateHistory[]>(response);
      const list = Array.isArray(payload) ? payload.map(mapApiRateHistory) : [];
      setHistoryRows([...(manualHistory[rate.code] ?? []), ...list]);
    } catch {
      // 接口失败展示空态，不回退 mock（保留会话内手动覆盖留痕）
      setHistoryRows([...(manualHistory[rate.code] ?? [])]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const submitEdit = () => {
    const value = Number(rateInput);
    if (!value || value <= 0) {
      setError('请输入大于 0 的汇率');
      return;
    }
    if (editTarget && value === editTarget.ratePerUsd) {
      setError('新汇率与当前汇率相同');
      return;
    }
    if (!reason.trim()) {
      setError('覆盖原因必填');
      return;
    }
    setError('');
    setConfirmOpen(true);
  };

  const applyEdit = () => {
    if (!editTarget) return;
    const value = Number(rateInput);
    // 目标接口：PUT /admin/exchange-rates/:code { ratePerUsd, reason }
    setRates((prev) =>
      prev.map((rate) =>
        rate.code === editTarget.code
          ? {
              ...rate,
              prevRatePerUsd: rate.ratePerUsd,
              ratePerUsd: value,
              source: 'manual',
              apiSource: '手动覆盖',
              status: 'active',
              updatedTime: '2026-11-03 10:30:00',
              updater: 'admin',
            }
          : rate,
      ),
    );
    // 会话内写入覆盖留痕（后端落地后由审计日志/历史接口返回）
    const override: ExchangeRateHistory = {
      id: Date.now(),
      code: editTarget.code,
      ratePerUsd: value,
      changePct: ((value - editTarget.ratePerUsd) / editTarget.ratePerUsd) * 100,
      source: 'manual',
      fetchedTime: '2026-11-03 10:30:00',
      updater: 'admin',
      note: `手动覆盖：${reason.trim()}（审计留痕）`,
    };
    setManualHistory((prev) => ({ ...prev, [editTarget.code]: [override, ...(prev[editTarget.code] ?? [])] }));
    setConfirmOpen(false);
    setEditTarget(null);
    setToast({ message: '汇率已手动覆盖，下次定时任务运行前保持生效', type: 'success' });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="币种数量" value={rates.length.toLocaleString()} tone="blue" />
        <StatCard label="手动覆盖中" value={manualCount.toLocaleString()} tone="yellow" />
        <StatCard label="API 失败回退中" value={fallbackCount.toLocaleString()} tone="violet" />
        <StatCard label="定时任务" value={<span className="text-sm">上次 {lastRun}<br />下次 {nextRun}</span>} tone="cyan" />
      </div>

      <DataTable
        loading={loading}
        rows={pagedRates}
        rowKey={(row) => row.code}
        emptyText="暂无汇率数据"
        toolbar={
          <>
            <select
              className={`${fieldClass} w-44 bg-white`}
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as typeof statusFilter);
                setPage(1);
              }}
            >
              <option value="all">全部状态</option>
              <option value="active">正常生效</option>
              <option value="fallback">回退使用</option>
            </select>
            {filteredRates.length !== rates.length && (
              <span className="text-xs text-slate-400">筛选出 {filteredRates.length}/{rates.length} 条</span>
            )}
          </>
        }
        actions={
          <Button onClick={() => void fetchRates()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        }
        columns={[
          {
            key: 'code',
            title: '币种',
            frozen: 'left',
            render: (rate) => (
              <div className="flex items-center gap-2">
                <span className="font-mono font-medium text-slate-950">{rate.code}</span>
                <span className="text-xs text-slate-400">{rate.name}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-500">{rate.symbol}</span>
              </div>
            ),
          },
          {
            key: 'rate',
            title: '当前汇率（1 USD 兑换）',
            render: (rate) => <span className="font-mono">{rate.ratePerUsd.toFixed(6)}</span>,
          },
          {
            key: 'prevRate',
            title: '上次汇率',
            render: (rate) => (
              <span className="font-mono text-slate-500">
                {rate.prevRatePerUsd != null ? rate.prevRatePerUsd.toFixed(6) : '—'}
              </span>
            ),
          },
          {
            key: 'change',
            title: '较上次涨跌',
            render: (rate) =>
              rate.prevRatePerUsd != null && rate.prevRatePerUsd !== 0 ? (
                renderChange(((rate.ratePerUsd - rate.prevRatePerUsd) / rate.prevRatePerUsd) * 100)
              ) : (
                <span className="text-slate-400">0.0000%（持平）</span>
              ),
          },
          {
            key: 'source',
            title: '来源',
            render: (rate) => (
              <StatusBadge tone={rate.source === 'manual' ? 'yellow' : 'blue'}>
                {rate.source === 'manual' ? '手动覆盖' : '定时任务'}
              </StatusBadge>
            ),
          },
          {
            key: 'status',
            title: '生效状态',
            render: (rate) => (
              <StatusBadge tone={rate.status === 'fallback' ? 'red' : 'green'}>
                {rate.status === 'fallback' ? '回退使用' : '正常生效'}
              </StatusBadge>
            ),
          },
          {
            key: 'apiSource',
            title: '数据来源',
            render: (rate) => <span className="text-xs text-slate-500">{rate.apiSource}</span>,
          },
          { key: 'updatedTime', title: '更新时间', render: (rate) => <span className="font-mono text-xs">{rate.updatedTime}</span> },
          { key: 'nextUpdateTime', title: '下次更新', render: (rate) => <span className="font-mono text-xs text-slate-500">{rate.nextUpdateTime}</span> },
          { key: 'updater', title: '更新人', render: (rate) => rate.updater },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            className: 'w-40',
            render: (rate) => (
              <div className="flex gap-1.5">
                <Button className="h-8 px-2 text-xs" onClick={() => void openHistory(rate)}>
                  <History className="h-3.5 w-3.5" />
                  明细
                </Button>
                <Button className="h-8 px-2 text-xs" onClick={() => openEdit(rate)}>
                  编辑
                </Button>
              </div>
            ),
          },
        ]}
      />

      <Pagination
        page={page}
        totalPages={totalPageCount}
        total={filteredRates.length}
        limit={pageSize}
        onPageChange={setPage}
        onLimitChange={(limit) => {
          setPageSize(limit);
          setPage(1);
        }}
      />

      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
        注意：汇率由定时任务每日 00:05 从汇率 API 获取，每次获取（含手动覆盖）都会写入该币种的历史记录，可在「明细」中查看
        用于对账与分析；较上次涨跌为正值时表示该币种相对 USD 贬值；已锁定的权益档位和到账金额不随汇率变化调整，编辑需填写原因并写入审计日志。
      </div>

      {/* 汇率获取历史明细弹窗：对账与分析 */}
      {historyTarget && (
        <Modal
          title={`汇率明细 · ${historyTarget.code}（${historyTarget.name}）`}
          onClose={() => setHistoryTarget(null)}
          widthClass="max-w-4xl"
          footer={<Button onClick={() => setHistoryTarget(null)}>关闭</Button>}
        >
          <div className="space-y-3">
            <div className="grid gap-x-6 text-xs text-slate-500 md:grid-cols-2">
              <InfoField label="当前汇率（1 USD 兑换）" value={<span className="font-mono">{historyTarget.ratePerUsd.toFixed(6)}</span>} />
              <InfoField label="数据来源" value={historyTarget.apiSource} />
            </div>
            <DataTable
              loading={historyLoading}
              rows={historyRows}
              rowKey={(row) => row.id}
              emptyText="暂无历史记录"
              columns={[
                { key: 'fetchedTime', title: '获取时间', frozen: 'left', render: (row) => <span className="font-mono text-xs">{row.fetchedTime}</span> },
                { key: 'rate', title: '汇率（1 USD 兑换）', render: (row) => <span className="font-mono">{row.ratePerUsd.toFixed(6)}</span> },
                { key: 'change', title: '较前次涨跌', render: (row) => renderChange(row.changePct) },
                {
                  key: 'source',
                  title: '来源',
                  render: (row) => (
                    <StatusBadge tone={row.source === 'manual' ? 'yellow' : 'blue'}>
                      {row.source === 'manual' ? '手动覆盖' : '定时任务'}
                    </StatusBadge>
                  ),
                },
                { key: 'updater', title: '更新人', render: (row) => row.updater },
                { key: 'note', title: '备注', render: (row) => <span className="text-xs text-slate-500">{row.note}</span> },
              ]}
            />
            <p className="text-xs text-slate-400">
              历史记录按获取时间倒序展示，覆盖近 14 个自然日的每日 00:05 抓取结果；手动覆盖记录穿插其间并标注原因，可作为资金结算与资产展示的对账依据。
            </p>
          </div>
        </Modal>
      )}

      {editTarget && (
        <Modal
          title={`编辑汇率 · ${editTarget.code}`}
          onClose={() => setEditTarget(null)}
          widthClass="max-w-md"
          footer={
            <>
              <Button onClick={() => setEditTarget(null)}>取消</Button>
              <Button variant="primary" onClick={submitEdit}>下一步</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <InfoField label="币种" value={`${editTarget.code} · ${editTarget.name}`} />
            <InfoField label="当前汇率" value={<span className="font-mono">{editTarget.ratePerUsd.toFixed(6)}</span>} />
            <div>
              <label className="mb-1 block text-xs text-slate-500">新汇率（1 USD 兑换，6 位小数）</label>
              <input
                className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                value={rateInput}
                onChange={(event) => setRateInput(event.target.value)}
                placeholder="例如 25400.000000"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">覆盖原因（必填）</label>
              <textarea
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="例如：API 源异常，临时手动校正"
              />
            </div>
            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>
        </Modal>
      )}

      {editTarget && confirmOpen && (
        <ConfirmDialog
          title="二次确认"
          message={`确认将 ${editTarget.code} 汇率从 ${editTarget.ratePerUsd.toFixed(6)} 调整为 ${Number(rateInput).toFixed(6)}？`}
          confirmText="确认覆盖"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={applyEdit}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
