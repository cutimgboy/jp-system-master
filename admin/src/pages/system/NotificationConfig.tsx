import { useCallback, useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { Toast } from '../../components/Toast';
import { Button, DataTable, RefreshButton, StatusBadge, textareaClass, type Column } from '../../components/AdminUI';
import { SectionTabs } from '../campaigns/shared';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { formatApiTime } from '../../mock/userManagement';

/** notify_configs 可写键（与后端 AlertConfigService.WRITABLE_KEYS 一致） */
const CONFIG_KEYS = ['global', 'channels', 'routes', 'events', 'templates'] as const;
type ConfigKey = (typeof CONFIG_KEYS)[number];
type SectionKey = 'heartbeat' | ConfigKey;

const CONFIG_DESCRIPTIONS: Record<ConfigKey, string> = {
  global: '全局开关：enabled=false 时事件只落库不入队发送',
  channels: '渠道参数：telegram/feishu 的限流、最大尝试次数与退避秒数',
  routes: '路由规则（rules 顺序匹配）+ P0 广播目标 + 静默时段 quietHours',
  events: '事件级开关与阈值：eventType → false 关闭；对象值含阈值（如 approval.timeout.slaMinutes）',
  templates: '渲染模板：mentionRoles 角色中文名映射等',
};

interface HeartbeatRow {
  jobName: string;
  description: string;
  staleSec: number;
  lastBeatAt: string | null;
  stale: boolean;
}

interface ConfigRow {
  id: number;
  key: string;
  value: Record<string, unknown>;
  remark: string | null;
  updatedBy: string | null;
  updateTime: string;
}

const heartbeatColumns: Column<HeartbeatRow>[] = [
  { key: 'jobName', title: '任务名', render: (r) => <span className="font-mono text-xs">{r.jobName}</span> },
  { key: 'description', title: '说明', render: (r) => <span className="text-slate-600">{r.description}</span> },
  { key: 'staleSec', title: '失效阈值', render: (r) => <span>{r.staleSec}s</span> },
  {
    key: 'lastBeatAt',
    title: '最后心跳',
    render: (r) => (r.lastBeatAt ? formatApiTime(r.lastBeatAt) : <span className="text-slate-400">启动宽限中</span>),
  },
  {
    key: 'stale',
    title: '状态',
    render: (r) =>
      r.stale ? (
        <StatusBadge tone="red">超期</StatusBadge>
      ) : (
        <StatusBadge tone="green">正常</StatusBadge>
      ),
  },
];

/** 通知配置：定时任务心跳监测（E24）+ notify_configs 五键 JSON 配置热编辑 */
export function NotificationConfig() {
  const [section, setSection] = useState<SectionKey>('heartbeat');
  const [heartbeats, setHeartbeats] = useState<HeartbeatRow[]>([]);
  const [hbLoading, setHbLoading] = useState(true);
  const [configs, setConfigs] = useState<Record<string, ConfigRow | null>>({});
  /** 各键编辑区草稿（JSON 文本） */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [draftErrors, setDraftErrors] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<ConfigKey | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  const fetchHeartbeats = useCallback(async () => {
    setHbLoading(true);
    try {
      const response = await apiClient.get('/admin/alerts/heartbeat');
      const payload = extractData<{ items?: HeartbeatRow[] }>(response);
      if (isSuccessResponse(response) && payload?.items) {
        setHeartbeats(payload.items);
      }
    } catch (error) {
      setToast({ message: extractMessage(error, '心跳快照加载失败'), type: 'error' });
    } finally {
      setHbLoading(false);
    }
  }, []);

  const fetchConfigs = useCallback(async () => {
    try {
      const response = await apiClient.get('/admin/alerts/config');
      const payload = extractData<{ items?: ConfigRow[] }>(response);
      if (isSuccessResponse(response) && payload?.items) {
        const next: Record<string, ConfigRow | null> = {};
        const nextDrafts: Record<string, string> = {};
        for (const key of CONFIG_KEYS) {
          const row = payload.items.find((item) => item.key === key) ?? null;
          next[key] = row;
          nextDrafts[key] = row ? JSON.stringify(row.value, null, 2) : '{}';
        }
        setConfigs(next);
        setDrafts(nextDrafts);
      }
    } catch (error) {
      setToast({ message: extractMessage(error, '通知配置加载失败'), type: 'error' });
    }
  }, []);

  useEffect(() => {
    void fetchHeartbeats();
    void fetchConfigs();
  }, [fetchHeartbeats, fetchConfigs]);

  /** 心跳 Tab 时 30s 轮询 */
  useEffect(() => {
    if (section !== 'heartbeat') return;
    const timer = setInterval(() => void fetchHeartbeats(), 30_000);
    return () => clearInterval(timer);
  }, [section, fetchHeartbeats]);

  const saveConfig = async (key: ConfigKey) => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(drafts[key] ?? '{}');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('必须是 JSON 对象');
    } catch (error) {
      setDraftErrors({ ...draftErrors, [key]: `JSON 解析失败：${error instanceof Error ? error.message : String(error)}` });
      return;
    }
    setDraftErrors({ ...draftErrors, [key]: '' });
    setSavingKey(key);
    try {
      const response = await apiClient.put(`/admin/alerts/config/${key}`, { value: parsed });
      if (isSuccessResponse(response)) {
        setToast({ message: `${key} 配置已保存并热生效`, type: 'success' });
        await fetchConfigs();
      } else {
        setToast({ message: extractMessage(response, '保存失败'), type: 'error' });
      }
    } catch (error) {
      setToast({ message: extractMessage(error, '保存失败'), type: 'error' });
    } finally {
      setSavingKey(null);
    }
  };

  const activeConfig = CONFIG_KEYS.includes(section as ConfigKey) ? configs[section as ConfigKey] : null;

  return (
    <div className="space-y-4">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <SectionTabs
        tabs={[
          { key: 'heartbeat' as SectionKey, label: '心跳监测' },
          ...CONFIG_KEYS.map((key) => ({ key: key as SectionKey, label: key })),
        ]}
        active={section}
        onChange={setSection}
      />

      {section === 'heartbeat' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">定时任务心跳注册表：超过失效阈值无心跳将触发 P0「定时任务失效」告警（恢复自动闭环）</p>
            <RefreshButton loading={hbLoading} onClick={() => void fetchHeartbeats()} />
          </div>
          <DataTable columns={heartbeatColumns} rows={heartbeats} rowKey={(r) => r.jobName} loading={hbLoading} emptyText="暂无心跳数据" />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <span className="font-medium text-slate-700">{section}</span>
            ：{CONFIG_DESCRIPTIONS[section as ConfigKey]}
            {activeConfig && (
              <span className="ml-3 text-xs text-slate-400">
                最后修改：{activeConfig.updatedBy ?? '-'} · {formatApiTime(activeConfig.updateTime)}
                {activeConfig.remark ? ` · ${activeConfig.remark}` : ''}
              </span>
            )}
          </div>
          <textarea
            className={`${textareaClass} min-h-[420px] font-mono text-xs leading-5`}
            value={drafts[section] ?? ''}
            onChange={(e) => setDrafts({ ...drafts, [section]: e.target.value })}
            spellCheck={false}
          />
          {draftErrors[section] && <p className="text-sm text-rose-600">{draftErrors[section]}</p>}
          <div className="flex justify-end">
            <Button variant="primary" onClick={() => void saveConfig(section as ConfigKey)} disabled={savingKey === section}>
              <Save className="mr-1 h-4 w-4" />
              {savingKey === section ? '保存中...' : '保存并热生效'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
