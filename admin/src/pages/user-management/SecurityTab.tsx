import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiClient, extractData } from '../../utils/api';
import {
  Button,
  DataTable,
  StatusBadge,
} from '../../components/AdminUI';
import { InfoField, SectionCard } from './shared';
import {
  type MockLoginLog,
  type MockUser,
} from '../../mock/userManagement';

interface SessionInfo {
  key: string;
  device: string;
  browser: string;
  ip: string;
  location: string;
  lastActive: string;
}

export function SecurityTab({
  user,
  onToast,
}: {
  user: MockUser;
  onToast: (message: string, type?: 'success' | 'error' | 'warning') => void;
}) {
  const [logs, setLogs] = useState<MockLoginLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [kickedSessions, setKickedSessions] = useState<string[]>([]);

  const fetchLogs = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      // 目标接口：GET /admin/users/:id/login-logs
      const response = await apiClient.get(`/admin/users/${user.id}/login-logs`);
      const records = extractData<MockLoginLog[]>(response);
      setLogs(Array.isArray(records) ? records : []);
    } catch {
      // 接口异常时展示空态，绝不回退静态演示数据
      if (!silent) setLogs([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void fetchLogs();
    const timer = window.setInterval(() => {
      if (!document.hidden) void fetchLogs(true);
    }, 8000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  /** 在线会话：按「设备 + IP」聚合最近的成功登录记录 */
  const sessions = useMemo<SessionInfo[]>(() => {
    const map = new Map<string, SessionInfo>();
    logs
      .filter((log) => log.result === 'success')
      .forEach((log) => {
        const key = `${log.device}|${log.ip}`;
        const existing = map.get(key);
        if (!existing || log.time > existing.lastActive) {
          map.set(key, {
            key,
            device: log.device,
            browser: log.browser,
            ip: log.ip,
            location: log.location,
            lastActive: log.time,
          });
        }
      });
    return [...map.values()].sort((a, b) => b.lastActive.localeCompare(a.lastActive));
  }, [logs]);

  const activeSessions = sessions.filter((session) => !kickedSessions.includes(session.key));

  return (
    <div className="space-y-4">
      <SectionCard title="安全设置">
        <div className="grid gap-x-6 md:grid-cols-2">
          <div>
            <InfoField
              label="登录密码"
              value={
                <StatusBadge tone={(user.hasPassword ?? true) ? 'green' : 'slate'}>
                  {(user.hasPassword ?? true) ? '已设置' : '未设置'}
                </StatusBadge>
              }
            />
            {/* APP 端暂未开发注销账户申请功能，如实展示「未开发」 */}
            <InfoField
              label="注销账户申请"
              value={<StatusBadge tone="slate">未开发</StatusBadge>}
            />
          </div>
          <div className="flex flex-col justify-center gap-2 border-t border-slate-100 pt-3 md:border-l md:border-t-0 md:pl-6 md:pt-0">
            <p className="text-xs leading-5 text-slate-500">
              风控处置（演示交互）：强制下线将终止该用户全部端上的登录会话。
              正式环境需写入操作审计日志并短信通知用户。
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="danger"
                className="h-8 px-2 text-xs"
                onClick={() => {
                  setKickedSessions(sessions.map((session) => session.key));
                  onToast('已强制下线全部会话');
                }}
                disabled={activeSessions.length === 0}
              >
                强制下线全部会话
              </Button>
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title={`在线会话（${activeSessions.length}）`}>
        <DataTable
          loading={loading}
          rows={activeSessions}
          rowKey={(row) => row.key}
          emptyText="暂无在线会话"
          columns={[
            { key: 'device', title: '设备', render: (row) => <span className="font-medium text-slate-950">{row.device}</span> },
            { key: 'browser', title: '浏览器', render: (row) => row.browser },
            { key: 'location', title: '地点', render: (row) => row.location },
            { key: 'ip', title: 'IP', render: (row) => <span className="font-mono text-xs">{row.ip}</span> },
            { key: 'lastActive', title: '最近活跃', render: (row) => row.lastActive },
            {
              key: 'action',
              title: '操作',
              frozen: 'right',
              render: (row) => (
                <Button
                  variant="danger"
                  className="h-8 px-2 text-xs"
                  onClick={() => {
                    setKickedSessions((prev) => [...prev, row.key]);
                    onToast(`已下线会话：${row.device}（${row.ip}）`);
                  }}
                >
                  下线
                </Button>
              ),
            },
          ]}
        />
      </SectionCard>

      <SectionCard title="登录日志">
        <DataTable
          loading={loading}
          rows={logs}
          rowKey={(row) => row.id}
          emptyText="暂无登录记录"
          toolbar={
            <span className="text-xs text-slate-500">共 {logs.length} 条</span>
          }
          actions={
            <Button variant="secondary" disabled={loading} onClick={() => void fetchLogs()}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
          }
          columns={[
            { key: 'time', title: '时间', frozen: 'left', render: (log) => <span className="text-slate-800">{log.time}</span> },
            { key: 'location', title: '地点', render: (log) => log.location },
            { key: 'ip', title: 'IP', render: (log) => <span className="font-mono text-xs">{log.ip}</span> },
            { key: 'device', title: '设备', render: (log) => log.device },
            {
              key: 'deviceId',
              title: '设备ID',
              render: (log) => <span className="font-mono text-xs text-slate-500">{log.deviceId ?? '-'}</span>,
            },
            { key: 'browser', title: '浏览器', render: (log) => log.browser },
            {
              key: 'result',
              title: '结果',
              render: (log) => (
                <StatusBadge tone={log.result === 'success' ? 'green' : 'red'}>
                  {log.result === 'success' ? '成功' : '失败'}
                </StatusBadge>
              ),
            },
            {
              key: 'remark',
              title: '备注',
              render: (log) =>
                log.remark ? <span className="text-xs text-rose-600">{log.remark}</span> : <span className="text-slate-300">-</span>,
            },
          ]}
        />
      </SectionCard>
    </div>
  );
}
