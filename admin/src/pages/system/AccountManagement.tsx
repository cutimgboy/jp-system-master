import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Power, ShieldCheck, Trash2 } from 'lucide-react';
import { Toast } from '../../components/Toast';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Modal,
  RefreshButton,
  StatusBadge,
  fieldClass,
  textareaClass,
  type Column,
} from '../../components/AdminUI';
import { SectionTabs } from '../campaigns/shared';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { formatApiTime } from '../../mock/userManagement';
import {
  getStoredAccountId,
  getStoredUsername,
  hasPerm,
} from '../../utils/permissions';

type TabKey = 'accounts' | 'roles';

const tabs: Array<{ key: TabKey; label: string }> = [
  { key: 'accounts', label: '员工账户' },
  { key: 'roles', label: '角色权限' },
];

/** 权限勾选矩阵行：后端 13 个权限模块（顺序与 ADMIN_PERMISSION_MODULES 一致） */
const PERM_MODULES: Array<{ key: string; label: string }> = [
  { key: 'users', label: '用户管理' },
  { key: 'orders', label: '订单管理' },
  { key: 'reviews', label: '审核管理' },
  { key: 'funds', label: '资金流水' },
  { key: 'rebates', label: '返佣管理' },
  { key: 'market', label: '行情管理' },
  { key: 'campaigns', label: '活动管理' },
  { key: 'community', label: '社区内容' },
  { key: 'message', label: '消息推送' },
  { key: 'service', label: '客服工作台' },
  { key: 'frontend_config', label: '前端配置' },
  { key: 'analytics', label: '数据分析' },
  { key: 'system', label: '系统设置' },
];

/** 员工账户（GET /admin/accounts，无密码，含 roleName） */
interface AdminAccount {
  id: string;
  username: string;
  name: string;
  roleKey: string;
  roleName: string;
  status?: unknown;
  lastLoginAt?: string | null;
  remark?: string;
}

/** 角色（GET /admin/roles） */
interface AdminRole {
  key: string;
  name: string;
  description?: string;
  permissions: string[];
  builtin?: boolean;
  accountCount?: number;
}

/** 账户状态归一：后端可能返回 active/disabled 字符串、布尔或数值 */
function accountActive(status: unknown): boolean {
  if (status == null || status === '') return true;
  if (typeof status === 'boolean') return status;
  if (typeof status === 'number') return status === 1;
  const text = String(status).toLowerCase();
  return text !== 'disabled' && text !== 'inactive' && text !== 'frozen' && text !== 'banned';
}

const mapApiAccount = (raw: Record<string, any>): AdminAccount => ({
  id: String(raw.id ?? raw.staffId ?? ''),
  username: String(raw.username ?? ''),
  name: String(raw.name ?? raw.username ?? ''),
  roleKey: String(raw.roleKey ?? ''),
  roleName: String(raw.roleName ?? raw.roleKey ?? '-'),
  status: raw.status,
  lastLoginAt: raw.lastLoginAt ?? raw.lastLoginTime ?? raw.last_login_at ?? null,
  remark: raw.remark != null ? String(raw.remark) : '',
});

const mapApiRole = (raw: Record<string, any>): AdminRole => ({
  key: String(raw.key ?? ''),
  name: String(raw.name ?? raw.key ?? ''),
  description: raw.description != null ? String(raw.description) : '',
  permissions: Array.isArray(raw.permissions) ? raw.permissions.map(String) : [],
  builtin: Boolean(raw.builtin),
  accountCount: raw.accountCount != null ? Number(raw.accountCount) : undefined,
});

/** 系统设置 → 账户管理：员工账户（Tab1）与角色权限（Tab2），RBAC 账户体系管理入口 */
export function AccountManagement() {
  const [tab, setTab] = useState<TabKey>('accounts');
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const canWrite = hasPerm('system:write');

  // ── 员工账户：新增/编辑弹窗 ──
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminAccount | null>(null);
  const [createForm, setCreateForm] = useState({ username: '', name: '', password: '', roleKey: '', remark: '' });
  const [editForm, setEditForm] = useState({ name: '', roleKey: '', status: 'active', remark: '' });
  const [editPassword, setEditPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toggleTarget, setToggleTarget] = useState<AdminAccount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminAccount | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // ── 角色权限：新建/编辑弹窗（权限勾选矩阵）──
  const [roleModal, setRoleModal] = useState<{ mode: 'create' } | { mode: 'edit'; role: AdminRole } | null>(null);
  const [roleForm, setRoleForm] = useState({ key: '', name: '', description: '', permissions: [] as string[] });
  const [roleError, setRoleError] = useState('');
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleDeleteTarget, setRoleDeleteTarget] = useState<AdminRole | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [accountRes, roleRes] = await Promise.allSettled([
        apiClient.get('/admin/accounts'),
        apiClient.get('/admin/roles'),
      ]);
      if (accountRes.status === 'fulfilled') {
        const payload = extractData<Record<string, any>>(accountRes.value);
        const list = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.accounts)
            ? payload.accounts
            : [];
        setAccounts(list.map(mapApiAccount).filter((item) => item.id || item.username));
      } else {
        setAccounts([]);
      }
      if (roleRes.status === 'fulfilled') {
        const payload = extractData<Record<string, any>>(roleRes.value);
        const list = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.roles)
            ? payload.roles
            : [];
        setRoles(list.map(mapApiRole).filter((item) => item.key));
      } else {
        setRoles([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  // ── 内置账户 / 当前登录人不可删除 ──
  const isSelfAccount = (row: AdminAccount) =>
    (getStoredAccountId() != null && row.id === getStoredAccountId()) ||
    (getStoredUsername() != null && row.username === getStoredUsername());
  const isBuiltinAdmin = (row: AdminAccount) => row.username === 'admin';
  const deleteGuardText = (row: AdminAccount): string | null => {
    if (isBuiltinAdmin(row)) return '内置超级管理员不可删除';
    if (isSelfAccount(row)) return '不能删除当前登录账户';
    return null;
  };

  const openCreate = () => {
    setCreateForm({ username: '', name: '', password: '', roleKey: roles[0]?.key ?? '', remark: '' });
    setFormError('');
    setCreating(true);
  };

  const openEdit = (row: AdminAccount) => {
    setEditForm({
      name: row.name,
      roleKey: row.roleKey,
      status: accountActive(row.status) ? 'active' : 'disabled',
      remark: row.remark ?? '',
    });
    setEditPassword('');
    setFormError('');
    setEditing(row);
  };

  const submitCreate = async () => {
    if (!createForm.username.trim() || !createForm.name.trim() || !createForm.password) {
      setFormError('请填写用户名、姓名与初始密码');
      return;
    }
    if (!createForm.roleKey) {
      setFormError('请选择角色');
      return;
    }
    setSaving(true);
    try {
      // POST /admin/accounts { username, name, password, roleKey, remark? }
      const response = await apiClient.post('/admin/accounts', {
        username: createForm.username.trim(),
        name: createForm.name.trim(),
        password: createForm.password,
        roleKey: createForm.roleKey,
        remark: createForm.remark.trim() || undefined,
      });
      if (!isSuccessResponse(response)) {
        throw new Error(extractMessage(response, '创建失败'));
      }
      setToast({ message: `员工「${createForm.name.trim()}」已创建`, type: 'success' });
      setCreating(false);
      await fetchAll();
    } catch (err: any) {
      setFormError(extractMessage(err?.response?.data, '创建员工失败，请稍后重试'));
    } finally {
      setSaving(false);
    }
  };

  const submitEdit = async () => {
    if (!editing) return;
    if (!editForm.name.trim()) {
      setFormError('请填写姓名');
      return;
    }
    if (!editForm.roleKey) {
      setFormError('请选择角色');
      return;
    }
    if (editPassword && editPassword.length < 6) {
      setFormError('重置密码至少 6 位');
      return;
    }
    setSaving(true);
    try {
      // PUT /admin/accounts/:id { name?, roleKey?, status?, remark?, password? }
      const response = await apiClient.put(`/admin/accounts/${editing.id}`, {
        name: editForm.name.trim(),
        roleKey: editForm.roleKey,
        status: editForm.status,
        remark: editForm.remark.trim() || undefined,
        ...(editPassword ? { password: editPassword } : {}),
      });
      if (!isSuccessResponse(response)) {
        throw new Error(extractMessage(response, '保存失败'));
      }
      setToast({ message: `账户「${editing.username}」已更新`, type: 'success' });
      setEditing(null);
      await fetchAll();
    } catch (err: any) {
      setFormError(extractMessage(err?.response?.data, '保存账户失败，请稍后重试'));
    } finally {
      setSaving(false);
    }
  };

  const submitToggle = async () => {
    if (!toggleTarget) return;
    const next = !accountActive(toggleTarget.status);
    setConfirmLoading(true);
    try {
      const response = await apiClient.put(`/admin/accounts/${toggleTarget.id}`, {
        status: next ? 'active' : 'disabled',
      });
      if (!isSuccessResponse(response)) {
        throw new Error(extractMessage(response, '操作失败'));
      }
      setToast({
        message: `账户「${toggleTarget.username}」已${next ? '启用' : '停用'}`,
        type: next ? 'success' : 'warning',
      });
      setToggleTarget(null);
      await fetchAll();
    } catch (err: any) {
      setToast({ message: extractMessage(err?.response?.data, `${next ? '启用' : '停用'}账户失败，请稍后重试`), type: 'error' });
    } finally {
      setConfirmLoading(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setConfirmLoading(true);
    try {
      const response = await apiClient.delete(`/admin/accounts/${deleteTarget.id}`);
      if (!isSuccessResponse(response)) {
        throw new Error(extractMessage(response, '删除失败'));
      }
      setToast({ message: `账户「${deleteTarget.username}」已删除`, type: 'success' });
      setDeleteTarget(null);
      await fetchAll();
    } catch (err: any) {
      setToast({ message: extractMessage(err?.response?.data, '删除账户失败，请稍后重试'), type: 'error' });
    } finally {
      setConfirmLoading(false);
    }
  };

  // ── 角色权限 ──
  const roleAllPerms = roleForm.permissions.includes('*');

  const openRoleCreate = () => {
    setRoleForm({ key: '', name: '', description: '', permissions: [] });
    setRoleError('');
    setRoleModal({ mode: 'create' });
  };

  const openRoleEdit = (role: AdminRole) => {
    setRoleForm({
      key: role.key,
      name: role.name,
      description: role.description ?? '',
      permissions: [...role.permissions],
    });
    setRoleError('');
    setRoleModal({ mode: 'edit', role });
  };

  const toggleRolePerm = (moduleKey: string, action: 'read' | 'write') => {
    const perm = `${moduleKey}:${action}`;
    setRoleForm((prev) => {
      const has = prev.permissions.includes(perm);
      let next = has
        ? prev.permissions.filter((item) => item !== perm)
        : [...prev.permissions, perm];
      // write 隐含 read：取消 write 时保留 read，避免误取消查看权
      if (has && action === 'write' && !next.includes(`${moduleKey}:read`)) {
        next = [...next, `${moduleKey}:read`];
      }
      return { ...prev, permissions: next };
    });
  };

  const submitRole = async () => {
    if (!roleForm.name.trim()) {
      setRoleError('请填写角色名称');
      return;
    }
    if (roleModal?.mode === 'create' && !roleForm.key.trim()) {
      setRoleError('请填写角色标识（英文 key）');
      return;
    }
    if (!roleAllPerms && roleForm.permissions.length === 0) {
      setRoleError('请至少勾选一项权限');
      return;
    }
    setRoleSaving(true);
    try {
      if (roleModal?.mode === 'create') {
        // POST /admin/roles { key, name, description, permissions }
        const response = await apiClient.post('/admin/roles', {
          key: roleForm.key.trim(),
          name: roleForm.name.trim(),
          description: roleForm.description.trim() || undefined,
          permissions: roleAllPerms ? ['*'] : roleForm.permissions,
        });
        if (!isSuccessResponse(response)) {
          throw new Error(extractMessage(response, '创建失败'));
        }
        setToast({ message: `角色「${roleForm.name.trim()}」已创建`, type: 'success' });
      } else if (roleModal?.mode === 'edit') {
        // PUT /admin/roles/:key
        const response = await apiClient.put(`/admin/roles/${roleModal.role.key}`, {
          name: roleForm.name.trim(),
          description: roleForm.description.trim() || undefined,
          permissions: roleAllPerms ? ['*'] : roleForm.permissions,
        });
        if (!isSuccessResponse(response)) {
          throw new Error(extractMessage(response, '保存失败'));
        }
        setToast({ message: `角色「${roleForm.name.trim()}」已更新`, type: 'success' });
      }
      setRoleModal(null);
      await fetchAll();
    } catch (err: any) {
      setRoleError(extractMessage(err?.response?.data, '保存角色失败，请稍后重试'));
    } finally {
      setRoleSaving(false);
    }
  };

  const submitRoleDelete = async () => {
    if (!roleDeleteTarget) return;
    setConfirmLoading(true);
    try {
      const response = await apiClient.delete(`/admin/roles/${roleDeleteTarget.key}`);
      if (!isSuccessResponse(response)) {
        throw new Error(extractMessage(response, '删除失败'));
      }
      setToast({ message: `角色「${roleDeleteTarget.name}」已删除`, type: 'success' });
      setRoleDeleteTarget(null);
      await fetchAll();
    } catch (err: any) {
      setToast({ message: extractMessage(err?.response?.data, '删除角色失败，请稍后重试'), type: 'error' });
    } finally {
      setConfirmLoading(false);
    }
  };

  const permissionSummary = (role: AdminRole): string => {
    if (role.permissions.includes('*')) return '全部权限';
    return `${role.permissions.length} 项权限`;
  };

  const accountColumns: Array<Column<AdminAccount>> = [
    { key: 'username', title: '用户名', frozen: 'left', render: (row: AdminAccount) => <span className="font-medium text-slate-950">{row.username}</span> },
    { key: 'name', title: '姓名', render: (row: AdminAccount) => row.name || '-' },
    {
      key: 'role',
      title: '角色',
      render: (row: AdminAccount) => (
        <div>
          <div>{row.roleName}</div>
          {row.roleKey && <div className="text-xs text-slate-400">{row.roleKey}</div>}
        </div>
      ),
    },
    {
      key: 'status',
      title: '状态',
      render: (row: AdminAccount) => (
        <StatusBadge tone={accountActive(row.status) ? 'green' : 'slate'}>
          {accountActive(row.status) ? '启用' : '停用'}
        </StatusBadge>
      ),
    },
    {
      key: 'lastLogin',
      title: '最近登录',
      render: (row: AdminAccount) => (row.lastLoginAt ? formatApiTime(row.lastLoginAt) : '-'),
    },
    { key: 'remark', title: '备注', render: (row: AdminAccount) => row.remark || '-' },
    {
      key: 'actions',
      title: '操作',
      frozen: 'right',
      render: (row: AdminAccount) => {
        const guard = deleteGuardText(row);
        return (
          <div className="flex items-center gap-1.5">
            <Button className="h-8 px-2 text-xs" disabled={!canWrite} onClick={() => openEdit(row)}>
              <Pencil className="h-3.5 w-3.5" />
              编辑
            </Button>
            <Button
              className="h-8 px-2 text-xs"
              disabled={!canWrite}
              onClick={() => setToggleTarget(row)}
            >
              <Power className="h-3.5 w-3.5" />
              {accountActive(row.status) ? '停用' : '启用'}
            </Button>
            <span title={guard ?? undefined}>
              <Button
                variant="danger"
                className="h-8 px-2 text-xs"
                disabled={!canWrite || Boolean(guard)}
                onClick={() => setDeleteTarget(row)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                删除
              </Button>
            </span>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTabs tabs={tabs} active={tab} onChange={setTab} />
        <div className="flex items-center gap-2">
          <RefreshButton loading={loading} onClick={() => void fetchAll()} />
          {tab === 'accounts' ? (
            <Button variant="primary" disabled={!canWrite} onClick={openCreate} title={canWrite ? undefined : '没有权限执行该操作'}>
              <Plus className="h-4 w-4" />
              新增员工
            </Button>
          ) : (
            <Button variant="primary" disabled={!canWrite} onClick={openRoleCreate} title={canWrite ? undefined : '没有权限执行该操作'}>
              <ShieldCheck className="h-4 w-4" />
              新建角色
            </Button>
          )}
        </div>
      </div>

      {tab === 'accounts' ? (
        <DataTable
          columns={accountColumns}
          rows={accounts}
          rowKey={(row) => row.id || row.username}
          loading={loading}
          emptyText="暂无员工账户"
        />
      ) : (
        <div className="space-y-3">
          {loading && roles.length === 0 ? (
            <div className="rounded-md border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
              加载中...
            </div>
          ) : roles.length === 0 ? (
            <div className="rounded-md border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
              暂无角色
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {roles.map((role) => (
                <div key={role.key} className="flex flex-col rounded-md border border-slate-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-slate-950">{role.name}</span>
                        {role.builtin && <StatusBadge tone="violet">内置</StatusBadge>}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-slate-400">{role.key}</div>
                    </div>
                    <StatusBadge tone={role.permissions.includes('*') ? 'blue' : 'slate'}>
                      {permissionSummary(role)}
                    </StatusBadge>
                  </div>
                  <p className="mt-2 line-clamp-2 min-h-[2rem] text-xs text-slate-500">
                    {role.description || '-'}
                  </p>
                  <div className="mt-2 text-xs text-slate-500">
                    绑定账户：<span className="font-medium text-slate-800">{role.accountCount ?? 0}</span> 人
                  </div>
                  <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                    <span title={role.builtin ? '内置角色不可编辑' : undefined}>
                      <Button className="h-8 px-2 text-xs" disabled={!canWrite || role.builtin} onClick={() => openRoleEdit(role)}>
                        <Pencil className="h-3.5 w-3.5" />
                        编辑
                      </Button>
                    </span>
                    <span title={role.builtin ? '内置角色不可删除' : undefined}>
                      <Button
                        variant="danger"
                        className="h-8 px-2 text-xs"
                        disabled={!canWrite || role.builtin}
                        onClick={() => setRoleDeleteTarget(role)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        删除
                      </Button>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-400">
            说明：内置超级管理员（super_admin）拥有全部权限且不可编辑删除；持有 :write 权限自动隐含对应模块 :read 查看权。
          </p>
        </div>
      )}

      {/* 新增员工弹窗 */}
      {creating && (
        <Modal
          title="新增员工"
          onClose={() => setCreating(false)}
          footer={
            <>
              <Button onClick={() => setCreating(false)} disabled={saving}>取消</Button>
              <Button variant="primary" onClick={() => void submitCreate()} disabled={saving}>
                {saving ? '创建中...' : '创建'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {formError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{formError}</div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">用户名</label>
                <input
                  type="text"
                  value={createForm.username}
                  onChange={(e) => setCreateForm((prev) => ({ ...prev, username: e.target.value }))}
                  className={`w-full ${fieldClass}`}
                  placeholder="登录用户名"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">姓名</label>
                <input
                  type="text"
                  value={createForm.name}
                  onChange={(e) => setCreateForm((prev) => ({ ...prev, name: e.target.value }))}
                  className={`w-full ${fieldClass}`}
                  placeholder="员工姓名"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">初始密码</label>
                <input
                  type="password"
                  value={createForm.password}
                  onChange={(e) => setCreateForm((prev) => ({ ...prev, password: e.target.value }))}
                  className={`w-full ${fieldClass}`}
                  placeholder="至少 6 位"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">角色</label>
                <select
                  value={createForm.roleKey}
                  onChange={(e) => setCreateForm((prev) => ({ ...prev, roleKey: e.target.value }))}
                  className={`w-full ${fieldClass}`}
                  disabled={saving}
                >
                  <option value="">请选择角色</option>
                  {roles.map((role) => (
                    <option key={role.key} value={role.key}>
                      {role.name}（{role.key}）
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">备注（可选）</label>
              <textarea
                value={createForm.remark}
                onChange={(e) => setCreateForm((prev) => ({ ...prev, remark: e.target.value }))}
                className={`w-full ${textareaClass}`}
                rows={2}
                placeholder="职责说明等"
                disabled={saving}
              />
            </div>
          </div>
        </Modal>
      )}

      {/* 编辑员工弹窗 */}
      {editing && (
        <Modal
          title={`编辑账户：${editing.username}`}
          onClose={() => setEditing(null)}
          footer={
            <>
              <Button onClick={() => setEditing(null)} disabled={saving}>取消</Button>
              <Button variant="primary" onClick={() => void submitEdit()} disabled={saving}>
                {saving ? '保存中...' : '保存'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {formError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{formError}</div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">姓名</label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                  className={`w-full ${fieldClass}`}
                  disabled={saving}
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">角色</label>
                <select
                  value={editForm.roleKey}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, roleKey: e.target.value }))}
                  className={`w-full ${fieldClass}`}
                  disabled={saving}
                >
                  <option value="">请选择角色</option>
                  {roles.map((role) => (
                    <option key={role.key} value={role.key}>
                      {role.name}（{role.key}）
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">状态</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, status: e.target.value }))}
                  className={`w-full ${fieldClass}`}
                  disabled={saving}
                >
                  <option value="active">启用</option>
                  <option value="disabled">停用</option>
                </select>
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">重置密码（可选）</label>
                <input
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  className={`w-full ${fieldClass}`}
                  placeholder="留空则不修改"
                  disabled={saving}
                />
              </div>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">备注</label>
              <textarea
                value={editForm.remark}
                onChange={(e) => setEditForm((prev) => ({ ...prev, remark: e.target.value }))}
                className={`w-full ${textareaClass}`}
                rows={2}
                disabled={saving}
              />
            </div>
          </div>
        </Modal>
      )}

      {/* 停用/启用账户确认 */}
      {toggleTarget && (
        <ConfirmDialog
          title={accountActive(toggleTarget.status) ? '停用账户' : '启用账户'}
          message={
            accountActive(toggleTarget.status)
              ? `确定停用账户「${toggleTarget.username}」？停用后该员工将无法登录后台。`
              : `确定启用账户「${toggleTarget.username}」？启用后可重新登录后台。`
          }
          confirmText={accountActive(toggleTarget.status) ? '停用' : '启用'}
          danger={accountActive(toggleTarget.status)}
          loading={confirmLoading}
          onCancel={() => setToggleTarget(null)}
          onConfirm={() => void submitToggle()}
        />
      )}

      {/* 删除账户确认 */}
      {deleteTarget && (
        <ConfirmDialog
          title="删除账户"
          message={`确定删除账户「${deleteTarget.username}」？删除后不可恢复。`}
          confirmText="删除"
          danger
          loading={confirmLoading}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void submitDelete()}
        />
      )}

      {/* 新建/编辑角色弹窗 */}
      {roleModal && (
        <Modal
          title={roleModal.mode === 'create' ? '新建角色' : `编辑角色：${roleModal.role.name}`}
          onClose={() => setRoleModal(null)}
          widthClass="max-w-2xl"
          footer={
            <>
              <Button onClick={() => setRoleModal(null)} disabled={roleSaving}>取消</Button>
              <Button variant="primary" onClick={() => void submitRole()} disabled={roleSaving}>
                {roleSaving ? '保存中...' : '保存'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {roleError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{roleError}</div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {roleModal.mode === 'create' ? (
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">角色标识（key）</label>
                  <input
                    type="text"
                    value={roleForm.key}
                    onChange={(e) => setRoleForm((prev) => ({ ...prev, key: e.target.value }))}
                    className={`w-full ${fieldClass}`}
                    placeholder="如 ops_manager"
                    disabled={roleSaving}
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">角色标识（key）</label>
                  <input type="text" value={roleForm.key} className={`w-full ${fieldClass}`} disabled />
                </div>
              )}
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">角色名称</label>
                <input
                  type="text"
                  value={roleForm.name}
                  onChange={(e) => setRoleForm((prev) => ({ ...prev, name: e.target.value }))}
                  className={`w-full ${fieldClass}`}
                  placeholder="如 运营专员"
                  disabled={roleSaving}
                />
              </div>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">描述</label>
              <textarea
                value={roleForm.description}
                onChange={(e) => setRoleForm((prev) => ({ ...prev, description: e.target.value }))}
                className={`w-full ${textareaClass}`}
                rows={2}
                placeholder="角色职责说明"
                disabled={roleSaving}
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">权限配置</label>
              {roleAllPerms ? (
                <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
                  该角色拥有「全部权限」（*），无需逐项勾选。
                </div>
              ) : (
                <div className="overflow-hidden rounded-md border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">模块</th>
                        <th className="w-24 px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">查看</th>
                        <th className="w-24 px-4 py-2.5 text-left text-xs font-semibold uppercase text-slate-500">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {PERM_MODULES.map((module) => {
                        const readKey = `${module.key}:read`;
                        const writeKey = `${module.key}:write`;
                        const readChecked = roleForm.permissions.includes(readKey);
                        const writeChecked = roleForm.permissions.includes(writeKey);
                        return (
                          <tr key={module.key}>
                            <td className="px-4 py-2">
                              <span className="text-slate-800">{module.label}</span>
                              <span className="ml-2 font-mono text-xs text-slate-400">{module.key}</span>
                            </td>
                            <td className="px-4 py-2">
                              <input
                                type="checkbox"
                                checked={readChecked || writeChecked}
                                disabled={roleSaving || writeChecked}
                                onChange={() => toggleRolePerm(module.key, 'read')}
                              />
                            </td>
                            <td className="px-4 py-2">
                              <input
                                type="checkbox"
                                checked={writeChecked}
                                disabled={roleSaving}
                                onChange={() => toggleRolePerm(module.key, 'write')}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-2 text-xs text-slate-400">
                勾选「操作」自动包含「查看」；取消「操作」时保留「查看」。
              </p>
            </div>
          </div>
        </Modal>
      )}

      {/* 删除角色确认 */}
      {roleDeleteTarget && (
        <ConfirmDialog
          title="删除角色"
          message={`确定删除角色「${roleDeleteTarget.name}」？删除后绑定该角色的账户需重新分配角色。`}
          confirmText="删除"
          danger
          loading={confirmLoading}
          onCancel={() => setRoleDeleteTarget(null)}
          onConfirm={() => void submitRoleDelete()}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
