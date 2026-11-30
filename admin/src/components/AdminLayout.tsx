import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  KeyRound,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  User2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  adminNavItems,
  filterAdminNavItems,
  firstVisibleNavPath,
  getNavItem,
  getChildNavLabel,
  getPageDescription,
} from '../config/navigation';
import { Modal, fieldClass } from './AdminUI';
import { Toast } from './Toast';
import { apiClient, extractMessage, isSuccessResponse } from '../utils/api';
import {
  clearStoredUser,
  ensurePermissionsLoaded,
  getPermissions,
  getStoredUser,
  type AdminUserInfo,
} from '../utils/permissions';

export function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  /** RBAC 账户信息与权限就绪标记：避免权限未加载时菜单闪现/误过滤 */
  const [ready, setReady] = useState(false);
  const [userInfo, setUserInfo] = useState<AdminUserInfo | null>(() => getStoredUser());
  // 修改密码弹窗（POST /admin/accounts/me/change-password，需校验原密码）
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwdOld, setPwdOld] = useState('');
  const [pwd, setPwd] = useState('');
  const [pwdConfirm, setPwdConfirm] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  useEffect(() => {
    void ensurePermissionsLoaded().then((user) => {
      setUserInfo(user ?? getStoredUser());
      setReady(true);
    });
  }, []);

  const visibleNav = useMemo(
    () => (ready ? filterAdminNavItems(getPermissions()) : []),
    [ready],
  );

  // 默认落地页（adminNavItems[0]）对当前账户不可见时，重定向到第一个可见模块
  useEffect(() => {
    if (!ready) return;
    const firstPath = adminNavItems[0]?.path;
    if (
      firstPath &&
      location.pathname === firstPath &&
      !visibleNav.some((item) => item.path === firstPath)
    ) {
      const fallback = firstVisibleNavPath(getPermissions());
      if (fallback) navigate(fallback, { replace: true });
    }
  }, [ready, location.pathname, visibleNav, navigate]);

  const activeNav = useMemo(() => getNavItem(location.pathname), [location.pathname]);
  const activeChildLabel = useMemo(() => getChildNavLabel(location.pathname), [location.pathname]);
  const pageDescription = useMemo(() => getPageDescription(location.pathname), [location.pathname]);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-100 text-sm text-slate-500">
        正在加载账户权限...
      </div>
    );
  }

  const isGroupActive = (path: string, children?: Array<{ path: string }>) =>
    children
      ? children.some((child) => location.pathname.startsWith(child.path))
      : location.pathname.startsWith(path);

  const groupOpen = (path: string, children?: Array<{ path: string }>) =>
    children && (expanded === path || (expanded === null && children.some((child) => location.pathname.startsWith(child.path))));

  const handleGroupClick = (path: string, children?: Array<{ path: string; label: string }>) => {
    if (!children) {
      navigate(path);
      return;
    }
    if (collapsed) {
      // 收起状态下点击父级直接进入第一个子模块
      navigate(children[0].path);
      return;
    }
    setExpanded(groupOpen(path, children) ? null : path);
  };

  const handleLogout = () => {
    localStorage.removeItem('admin_token');
    clearStoredUser();
    navigate('/login');
  };

  const openPasswordModal = () => {
    setPwdOld('');
    setPwd('');
    setPwdConfirm('');
    setPwdError('');
    setPwdOpen(true);
  };

  const submitPassword = async () => {
    if (!pwdOld) {
      setPwdError('请输入原密码');
      return;
    }
    if (!pwd || pwd.length < 6) {
      setPwdError('新密码至少 6 位');
      return;
    }
    if (pwd === pwdOld) {
      setPwdError('新密码不能与原密码相同');
      return;
    }
    if (pwd !== pwdConfirm) {
      setPwdError('两次输入的密码不一致');
      return;
    }
    setPwdSaving(true);
    try {
      const response = await apiClient.post('/admin/accounts/me/change-password', {
        oldPassword: pwdOld,
        newPassword: pwd,
      });
      if (!isSuccessResponse(response)) {
        throw new Error(extractMessage(response, '修改失败'));
      }
      setToast({ message: '登录密码已更新', type: 'success' });
      setPwdOpen(false);
      setPwdOld('');
      setPwd('');
      setPwdConfirm('');
      setPwdError('');
    } catch (err: any) {
      setPwdError(extractMessage(err?.response?.data, '修改密码失败，请稍后重试'));
    } finally {
      setPwdSaving(false);
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-slate-100 text-slate-900">
      <aside
        className={`flex shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-slate-950 text-white transition-all ${collapsed ? 'w-20' : 'w-72'}`}
      >
        <div className={`flex h-16 shrink-0 items-center border-b border-white/10 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600">
              <Shield className="h-4 w-4" />
            </div>
            {!collapsed && <div className="text-sm font-semibold">JP 后台管理</div>}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="rounded-md p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
              title="收起侧栏"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>
        {collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="mx-auto mt-2 rounded-md p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
            title="展开侧栏"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        <nav className="space-y-0.5 px-3 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = isGroupActive(item.path, item.children);
            const open = Boolean(groupOpen(item.path, item.children));

            return (
              <div key={item.path}>
                <button
                  type="button"
                  onClick={() => handleGroupClick(item.path, item.children)}
                  title={collapsed ? item.label : undefined}
                  className={`flex w-full items-center gap-3 rounded-lg text-sm transition ${
                    collapsed ? 'justify-center px-0 py-2.5' : 'px-3 py-2.5 text-left'
                  } ${
                    item.children
                      ? active
                        ? 'text-white'
                        : 'text-white/60 hover:bg-white/5 hover:text-white'
                      : active
                        ? 'bg-white/10 text-white'
                        : 'text-white/60 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>}
                  {!collapsed && item.children && (
                    <ChevronDown className={`h-4 w-4 shrink-0 text-white/40 transition-transform ${open ? 'rotate-180' : ''}`} />
                  )}
                </button>
                {item.children && open && !collapsed && (
                  <div className="ml-7 mt-0.5 space-y-0.5 border-l border-white/10 pl-3">
                    {item.children.map((child) => {
                      const childActive = location.pathname.startsWith(child.path);
                      return (
                        <button
                          key={child.path}
                          type="button"
                          onClick={() => navigate(child.path)}
                          className={`block w-full truncate rounded-md px-3 py-2 text-left text-sm transition ${
                            childActive ? 'bg-white/10 font-medium text-white' : 'text-white/55 hover:bg-white/5 hover:text-white'
                          }`}
                        >
                          {child.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-white/10 p-4">
          <div className={`flex items-center gap-3 ${collapsed ? 'justify-center' : ''}`}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
              <User2 className="h-4 w-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">
                  {userInfo?.name || userInfo?.username || '管理员'}
                </div>
                {userInfo?.roleName && (
                  <span className="mt-0.5 inline-flex max-w-full items-center truncate rounded-full bg-blue-500/20 px-2 py-0.5 text-[10px] font-medium text-blue-300">
                    {userInfo.roleName}
                  </span>
                )}
              </div>
            )}
            {/* 修改密码入口：用户信息右侧的小图标按钮 */}
            <button
              type="button"
              onClick={openPasswordModal}
              title="修改密码"
              className="shrink-0 rounded-md p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              <KeyRound className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? '退出登录' : undefined}
            className={`mt-3 inline-flex h-9 items-center justify-center gap-2 rounded-md border border-white/10 bg-white/5 text-sm text-white/80 transition hover:bg-white/10 ${
              collapsed ? 'w-full px-0' : 'w-full'
            }`}
          >
            <LogOut className="h-4 w-4" />
            {!collapsed && '退出登录'}
          </button>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-lg font-semibold text-slate-950">
                {activeNav.label}
                {activeChildLabel && <span className="ml-2 text-base font-normal text-slate-500">/ {activeChildLabel}</span>}
              </div>
            </div>
            <div className="text-sm text-slate-500">
              {pageDescription}
            </div>
          </div>
        </div>

        <div className="min-w-0 flex-1 overflow-auto px-6 py-5">
          <Outlet />
        </div>
      </main>

      {pwdOpen && (
        <Modal
          title="修改登录密码"
          onClose={() => setPwdOpen(false)}
        widthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPwdOpen(false)}
              disabled={pwdSaving}
              className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => void submitPassword()}
              disabled={pwdSaving}
              className="inline-flex h-9 items-center rounded-md border border-blue-600 bg-blue-600 px-3 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
            >
              {pwdSaving ? '提交中...' : '确认修改'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {pwdError && (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{pwdError}</div>
          )}
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">原密码</label>
            <input
              type="password"
              value={pwdOld}
              onChange={(e) => setPwdOld(e.target.value)}
              className={`w-full ${fieldClass}`}
              placeholder="请输入当前登录密码"
              disabled={pwdSaving}
              autoComplete="current-password"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">新密码</label>
            <input
              type="password"
              value={pwd}
              onChange={(e) => setPwd(e.target.value)}
              className={`w-full ${fieldClass}`}
              placeholder="至少 6 位，且不能与原密码相同"
              disabled={pwdSaving}
              autoComplete="new-password"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">确认新密码</label>
            <input
              type="password"
              value={pwdConfirm}
              onChange={(e) => setPwdConfirm(e.target.value)}
              className={`w-full ${fieldClass}`}
              placeholder="再次输入新密码"
              disabled={pwdSaving}
              autoComplete="new-password"
            />
          </div>
          <p className="text-xs text-slate-400">为保障账号安全，需先校验原密码；修改成功后请使用新密码重新登录。</p>
        </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
