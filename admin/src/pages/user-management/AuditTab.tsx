import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, DataTable, StatusBadge } from '../../components/AdminUI';
import { SectionCard } from './shared';
import { type MockAuditLog, type MockUser } from '../../mock/userManagement';
import { apiClient, extractData } from '../../utils/api';

const actionTone = (action: string): 'yellow' | 'red' | 'blue' | 'green' | 'slate' => {
  // 高危资金操作（赠金发放/扣减与调账同级留痕）：标红提示
  if (action.includes('赠金')) return 'red';
  if (action.includes('调账')) return 'yellow';
  if (action.includes('停用') || action.includes('拒绝')) return 'red';
  if (action.includes('审核')) return 'blue';
  if (action.includes('打款') || action.includes('启用')) return 'green';
  return 'slate';
};

export function AuditTab({ user }: { user: MockUser }) {
  const [logs, setLogs] = useState<MockAuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLogs = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      // 目标接口：GET /admin/users/:id/audit-logs
      const response = await apiClient.get(`/admin/users/${user.id}/audit-logs`);
      const records = extractData<MockAuditLog[]>(response);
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

  return (
    <div className="space-y-4">
      <SectionCard title="操作审计日志">
        <p className="mb-3 text-xs leading-5 text-slate-500">
          记录后台管理员针对该用户的全部敏感操作（资金调账、实名审核、出入金打款、账户状态变更、密码重置等），
          不可删除、不可修改，用于合规审计与责任追溯。
        </p>
        <DataTable
          loading={loading}
          rows={logs}
          rowKey={(row) => row.id}
          emptyText="暂无操作记录"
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
            {
              key: 'operator',
              title: '操作人',
              render: (log) => <span className="font-medium text-slate-950">{log.operatorName}</span>,
            },
            {
              key: 'action',
              title: '动作',
              render: (log) => <StatusBadge tone={actionTone(log.action)}>{log.action}</StatusBadge>,
            },
            { key: 'detail', title: '详情', render: (log) => <span className="text-slate-600">{log.detail}</span> },
          ]}
        />
      </SectionCard>
    </div>
  );
}
