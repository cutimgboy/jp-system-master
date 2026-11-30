import { useCallback, useEffect, useState } from 'react';
import { Toast } from '../../components/Toast';
import { Button, ConfirmDialog, DataTable, Modal, Pagination, StatusBadge, fieldClass, type Column } from '../../components/AdminUI';
import { SectionTabs } from '../campaigns/shared';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { formatApiTime } from '../../mock/userManagement';

type SectionKey = 'alerts' | 'send-logs' | 'dead-letters';

const LEVEL_TONES: Record<string, 'red' | 'yellow' | 'slate'> = { P0: 'red', P1: 'yellow', P2: 'slate' };
const STATUS_TONES: Record<string, 'red' | 'green' | 'slate'> = { open: 'red', recovered: 'green', closed: 'slate' };
const SEND_STATUS_TONES: Record<string, 'green' | 'red' | 'slate'> = { success: 'green', failed: 'red', skipped: 'slate' };

interface AlertRow {
  id: number;
  eventId: string;
  module: string;
  eventType: string;
  level: string;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  dedupKey: string;
  status: string;
  occurredAt: string;
  recoveredAt: string | null;
}

interface SendLogRow {
  id: number;
  alertId: number;
  channel: string;
  target: string;
  status: string;
  skipReason: string | null;
  httpStatus: number | null;
  respSummary: string | null;
  latencyMs: number | null;
  attempt: number;
  sentAt: string;
}

interface DeadLetterRow {
  id: number;
  alertId: number;
  channel: string;
  target: string;
  payload: { event?: { title?: string }; message?: { title?: string; text?: string } };
  error: string;
  retryCount: number;
  resolvedAt: string | null;
  createTime: string;
}

interface PageData<T> { items: T[]; total: number; page: number; pageSize: number }

const selectCls = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm';

/** 告警记录：事件流水 / 发送流水 / 死信查询与结案 */
export function NotificationAlerts() {
  const [section, setSection] = useState<SectionKey>('alerts');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // 告警事件
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [alertTotal, setAlertTotal] = useState(0);
  const [alertPage, setAlertPage] = useState(1);
  const [fStatus, setFStatus] = useState('');
  const [fLevel, setFLevel] = useState('');
  const [fModule, setFModule] = useState('');
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [detail, setDetail] = useState<{ alert: AlertRow; sendLogs: SendLogRow[]; deadLetters: DeadLetterRow[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // 发送流水
  const [sendLogs, setSendLogs] = useState<SendLogRow[]>([]);
  const [sendTotal, setSendTotal] = useState(0);
  const [sendPage, setSendPage] = useState(1);
  const [fSendChannel, setFSendChannel] = useState('');
  const [fSendStatus, setFSendStatus] = useState('');
  const [fSendAlertId, setFSendAlertId] = useState('');
  const [sendLoading, setSendLoading] = useState(false);

  // 死信
  const [deadLetters, setDeadLetters] = useState<DeadLetterRow[]>([]);
  const [deadTotal, setDeadTotal] = useState(0);
  const [deadPage, setDeadPage] = useState(1);
  const [fDeadResolved, setFDeadResolved] = useState('false');
  const [fDeadChannel, setFDeadChannel] = useState('');
  const [deadLoading, setDeadLoading] = useState(false);
  const [resolving, setResolving] = useState<DeadLetterRow | null>(null);
  const [resolveLoading, setResolveLoading] = useState(false);

  const fetchAlerts = useCallback(async () => {
    setAlertsLoading(true);
    try {
      const params = new URLSearchParams({ page: String(alertPage), pageSize: '20' });
      if (fStatus) params.set('status', fStatus);
      if (fLevel) params.set('level', fLevel);
      if (fModule) params.set('module', fModule);
      const response = await apiClient.get(`/admin/alerts?${params.toString()}`);
      const payload = extractData<PageData<AlertRow>>(response);
      if (payload?.items) {
        setAlerts(payload.items);
        setAlertTotal(payload.total ?? 0);
      }
    } catch (error) {
      setToast({ message: extractMessage(error, '告警列表加载失败'), type: 'error' });
    } finally {
      setAlertsLoading(false);
    }
  }, [alertPage, fStatus, fLevel, fModule]);

  const fetchSendLogs = useCallback(async () => {
    setSendLoading(true);
    try {
      const params = new URLSearchParams({ page: String(sendPage), pageSize: '20' });
      if (fSendChannel) params.set('channel', fSendChannel);
      if (fSendStatus) params.set('status', fSendStatus);
      if (fSendAlertId) params.set('alertId', fSendAlertId);
      const response = await apiClient.get(`/admin/alerts/send-logs?${params.toString()}`);
      const payload = extractData<PageData<SendLogRow>>(response);
      if (payload?.items) {
        setSendLogs(payload.items);
        setSendTotal(payload.total ?? 0);
      }
    } catch (error) {
      setToast({ message: extractMessage(error, '发送流水加载失败'), type: 'error' });
    } finally {
      setSendLoading(false);
    }
  }, [sendPage, fSendChannel, fSendStatus, fSendAlertId]);

  const fetchDeadLetters = useCallback(async () => {
    setDeadLoading(true);
    try {
      const params = new URLSearchParams({ page: String(deadPage), pageSize: '20' });
      if (fDeadResolved) params.set('resolved', fDeadResolved);
      if (fDeadChannel) params.set('channel', fDeadChannel);
      const response = await apiClient.get(`/admin/alerts/dead-letters?${params.toString()}`);
      const payload = extractData<PageData<DeadLetterRow>>(response);
      if (payload?.items) {
        setDeadLetters(payload.items);
        setDeadTotal(payload.total ?? 0);
      }
    } catch (error) {
      setToast({ message: extractMessage(error, '死信列表加载失败'), type: 'error' });
    } finally {
      setDeadLoading(false);
    }
  }, [deadPage, fDeadResolved, fDeadChannel]);

  useEffect(() => {
    if (section === 'alerts') void fetchAlerts();
    if (section === 'send-logs') void fetchSendLogs();
    if (section === 'dead-letters') void fetchDeadLetters();
  }, [section, fetchAlerts, fetchSendLogs, fetchDeadLetters]);

  const openDetail = async (row: AlertRow) => {
    setDetailLoading(true);
    try {
      const response = await apiClient.get(`/admin/alerts/${row.id}/logs`);
      const payload = extractData<{ sendLogs?: SendLogRow[]; deadLetters?: DeadLetterRow[] }>(response);
      setDetail({ alert: row, sendLogs: payload?.sendLogs ?? [], deadLetters: payload?.deadLetters ?? [] });
    } catch (error) {
      setToast({ message: extractMessage(error, '明细加载失败'), type: 'error' });
    } finally {
      setDetailLoading(false);
    }
  };

  const resolveDeadLetter = async () => {
    if (!resolving) return;
    setResolveLoading(true);
    try {
      const response = await apiClient.post(`/admin/alerts/dead-letters/${resolving.id}/resolve`);
      if (isSuccessResponse(response)) {
        setToast({ message: `死信 #${resolving.id} 已结案`, type: 'success' });
        setResolving(null);
        void fetchDeadLetters();
      } else {
        setToast({ message: extractMessage(response, '结案失败'), type: 'error' });
      }
    } catch (error) {
      setToast({ message: extractMessage(error, '结案失败'), type: 'error' });
    } finally {
      setResolveLoading(false);
    }
  };

  const alertColumns: Column<AlertRow>[] = [
    { key: 'id', title: 'ID', render: (r) => <span className="font-mono text-xs text-slate-500">#{r.id}</span> },
    { key: 'level', title: '级别', render: (r) => <StatusBadge tone={LEVEL_TONES[r.level] ?? 'slate'}>{r.level}</StatusBadge> },
    { key: 'module', title: '模块', render: (r) => <span className="text-xs">{r.module}</span> },
    { key: 'eventType', title: '事件类型', render: (r) => <span className="font-mono text-xs">{r.eventType}</span> },
    { key: 'title', title: '标题', render: (r) => <span className="font-medium">{r.title}</span> },
    { key: 'summary', title: '摘要', className: 'max-w-[320px] truncate', render: (r) => <span className="text-slate-600" title={r.summary}>{r.summary}</span> },
    { key: 'status', title: '状态', render: (r) => <StatusBadge tone={STATUS_TONES[r.status] ?? 'slate'}>{r.status}</StatusBadge> },
    { key: 'occurredAt', title: '发生时间', render: (r) => <span className="text-xs text-slate-500">{formatApiTime(r.occurredAt)}</span> },
    { key: 'actions', title: '操作', render: (r) => <Button variant="secondary" disabled={detailLoading} onClick={() => void openDetail(r)}>明细</Button> },
  ];

  const sendLogColumns: Column<SendLogRow>[] = [
    { key: 'id', title: 'ID', render: (r) => <span className="font-mono text-xs text-slate-500">#{r.id}</span> },
    { key: 'alertId', title: '告警', render: (r) => <span className="font-mono text-xs">#{r.alertId}</span> },
    { key: 'channel', title: '渠道', render: (r) => <span>{r.channel}</span> },
    { key: 'target', title: '目标', render: (r) => <span className="font-mono text-xs">{r.target}</span> },
    { key: 'status', title: '状态', render: (r) => <StatusBadge tone={SEND_STATUS_TONES[r.status] ?? 'slate'}>{r.status}{r.skipReason ? `(${r.skipReason})` : ''}</StatusBadge> },
    { key: 'httpStatus', title: 'HTTP', render: (r) => <span className="text-xs">{r.httpStatus ?? '-'}</span> },
    { key: 'respSummary', title: '响应摘要', className: 'max-w-[280px] truncate', render: (r) => <span className="text-xs text-slate-500" title={r.respSummary ?? ''}>{r.respSummary ?? '-'}</span> },
    { key: 'latencyMs', title: '耗时', render: (r) => <span className="text-xs">{r.latencyMs != null ? `${r.latencyMs}ms` : '-'}</span> },
    { key: 'attempt', title: '尝试', render: (r) => <span className="text-xs">#{r.attempt}</span> },
    { key: 'sentAt', title: '时间', render: (r) => <span className="text-xs text-slate-500">{formatApiTime(r.sentAt)}</span> },
  ];

  const deadLetterColumns: Column<DeadLetterRow>[] = [
    { key: 'id', title: 'ID', render: (r) => <span className="font-mono text-xs text-slate-500">#{r.id}</span> },
    { key: 'alertId', title: '告警', render: (r) => <span className="font-mono text-xs">#{r.alertId}</span> },
    { key: 'channel', title: '渠道', render: (r) => <span>{r.channel} → {r.target}</span> },
    { key: 'title', title: '消息', render: (r) => <span className="text-xs">{r.payload?.event?.title ?? r.payload?.message?.title ?? '-'}</span> },
    { key: 'error', title: '失败原因', className: 'max-w-[260px] truncate', render: (r) => <span className="text-xs text-rose-600" title={r.error}>{r.error}</span> },
    { key: 'retryCount', title: '重试', render: (r) => <span className="text-xs">{r.retryCount} 次</span> },
    { key: 'createTime', title: '进死信时间', render: (r) => <span className="text-xs text-slate-500">{formatApiTime(r.createTime)}</span> },
    {
      key: 'resolvedAt',
      title: '状态',
      render: (r) =>
        r.resolvedAt ? (
          <StatusBadge tone="slate">已结案 {formatApiTime(r.resolvedAt)}</StatusBadge>
        ) : (
          <StatusBadge tone="red">待处理</StatusBadge>
        ),
    },
    {
      key: 'actions',
      title: '操作',
      render: (r) =>
        r.resolvedAt ? null : (
          <Button variant="secondary" onClick={() => setResolving(r)}>结案</Button>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <SectionTabs
        tabs={[
          { key: 'alerts' as SectionKey, label: '告警事件' },
          { key: 'send-logs' as SectionKey, label: '发送流水' },
          { key: 'dead-letters' as SectionKey, label: '死信管理' },
        ]}
        active={section}
        onChange={(key) => { setSection(key); setAlertPage(1); setSendPage(1); setDeadPage(1); }}
      />

      {section === 'alerts' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select className={selectCls} value={fStatus} onChange={(e) => { setFStatus(e.target.value); setAlertPage(1); }}>
              <option value="">全部状态</option>
              <option value="open">open</option>
              <option value="recovered">recovered</option>
              <option value="closed">closed</option>
            </select>
            <select className={selectCls} value={fLevel} onChange={(e) => { setFLevel(e.target.value); setAlertPage(1); }}>
              <option value="">全部级别</option>
              <option value="P0">P0</option>
              <option value="P1">P1</option>
              <option value="P2">P2</option>
            </select>
            <input className={fieldClass} placeholder="模块过滤（如 reviews）" value={fModule} onChange={(e) => { setFModule(e.target.value); setAlertPage(1); }} />
          </div>
          <DataTable columns={alertColumns} rows={alerts} rowKey={(r) => r.id} loading={alertsLoading} emptyText="暂无告警事件" />
          <Pagination page={alertPage} totalPages={Math.max(1, Math.ceil(alertTotal / 20))} total={alertTotal} onPageChange={setAlertPage} />
        </div>
      )}

      {section === 'send-logs' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select className={selectCls} value={fSendChannel} onChange={(e) => { setFSendChannel(e.target.value); setSendPage(1); }}>
              <option value="">全部渠道</option>
              <option value="telegram">telegram</option>
              <option value="feishu">feishu</option>
            </select>
            <select className={selectCls} value={fSendStatus} onChange={(e) => { setFSendStatus(e.target.value); setSendPage(1); }}>
              <option value="">全部状态</option>
              <option value="success">success</option>
              <option value="failed">failed</option>
              <option value="skipped">skipped</option>
            </select>
            <input className={fieldClass} placeholder="告警 ID" value={fSendAlertId} onChange={(e) => { setFSendAlertId(e.target.value.replace(/\D/g, '')); setSendPage(1); }} />
          </div>
          <DataTable columns={sendLogColumns} rows={sendLogs} rowKey={(r) => r.id} loading={sendLoading} emptyText="暂无发送流水" />
          <Pagination page={sendPage} totalPages={Math.max(1, Math.ceil(sendTotal / 20))} total={sendTotal} onPageChange={setSendPage} />
        </div>
      )}

      {section === 'dead-letters' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select className={selectCls} value={fDeadResolved} onChange={(e) => { setFDeadResolved(e.target.value); setDeadPage(1); }}>
              <option value="false">待处理</option>
              <option value="true">已结案</option>
              <option value="">全部</option>
            </select>
            <select className={selectCls} value={fDeadChannel} onChange={(e) => { setFDeadChannel(e.target.value); setDeadPage(1); }}>
              <option value="">全部渠道</option>
              <option value="telegram">telegram</option>
              <option value="feishu">feishu</option>
            </select>
          </div>
          <DataTable columns={deadLetterColumns} rows={deadLetters} rowKey={(r) => r.id} loading={deadLoading} emptyText="暂无死信记录" />
          <Pagination page={deadPage} totalPages={Math.max(1, Math.ceil(deadTotal / 20))} total={deadTotal} onPageChange={setDeadPage} />
        </div>
      )}

      {detail && (
        <Modal title={`告警 #${detail.alert.id} 明细`} onClose={() => setDetail(null)} widthClass="max-w-3xl">
          <div className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <StatusBadge tone={LEVEL_TONES[detail.alert.level] ?? 'slate'}>{detail.alert.level}</StatusBadge>
                <StatusBadge tone={STATUS_TONES[detail.alert.status] ?? 'slate'}>{detail.alert.status}</StatusBadge>
                <span className="font-mono text-xs text-slate-500">{detail.alert.eventId}</span>
              </div>
              <p className="font-medium">{detail.alert.title}</p>
              <p className="text-slate-600">{detail.alert.summary}</p>
              <p className="font-mono text-xs text-slate-400">dedupKey: {detail.alert.dedupKey} · {formatApiTime(detail.alert.occurredAt)}{detail.alert.recoveredAt ? ` · 恢复于 ${formatApiTime(detail.alert.recoveredAt)}` : ''}</p>
            </div>
            <div>
              <p className="mb-1 font-medium text-slate-700">payload</p>
              <pre className="max-h-48 overflow-auto rounded-md bg-slate-50 p-3 font-mono text-xs text-slate-600">{JSON.stringify(detail.alert.payload, null, 2)}</pre>
            </div>
            <div>
              <p className="mb-1 font-medium text-slate-700">发送流水（{detail.sendLogs.length}）</p>
              {detail.sendLogs.length ? (
                <div className="space-y-1">
                  {detail.sendLogs.map((log) => (
                    <div key={log.id} className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-1.5 text-xs">
                      <StatusBadge tone={SEND_STATUS_TONES[log.status] ?? 'slate'}>{log.status}{log.skipReason ? `(${log.skipReason})` : ''}</StatusBadge>
                      <span>{log.channel} → {log.target}</span>
                      <span className="text-slate-400">attempt #{log.attempt}{log.latencyMs != null ? ` · ${log.latencyMs}ms` : ''}</span>
                      {log.respSummary && <span className="truncate text-slate-500" title={log.respSummary}>{log.respSummary}</span>}
                      <span className="ml-auto text-slate-400">{formatApiTime(log.sentAt)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">无发送流水</p>
              )}
            </div>
            {detail.deadLetters.length > 0 && (
              <div>
                <p className="mb-1 font-medium text-rose-600">死信（{detail.deadLetters.length}）</p>
                <div className="space-y-1">
                  {detail.deadLetters.map((d) => (
                    <div key={d.id} className="rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs">
                      <span className="font-medium">#{d.id}</span> {d.channel} → {d.target} · 重试 {d.retryCount} 次 · {d.error}
                      {d.resolvedAt ? <span className="ml-2 text-slate-500">已结案</span> : <span className="ml-2 text-rose-600">待处理</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {resolving && (
        <ConfirmDialog
          title="死信结案"
          message={<>确认将死信 <span className="font-mono">#{resolving.id}</span>（{resolving.channel} → {resolving.target}）标记为已处理？请先人工补发消息。</>}
          confirmText="确认结案"
          danger
          loading={resolveLoading}
          onCancel={() => setResolving(null)}
          onConfirm={() => void resolveDeadLetter()}
        />
      )}
    </div>
  );
}
