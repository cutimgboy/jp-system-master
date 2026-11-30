import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient, extractData, extractMessage } from '../utils/api';
import { normalizeUserInfo, setStoredUser } from '../utils/permissions';

export function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const requestedPath = new URLSearchParams(location.search).get('redirect');
  const redirectPath = requestedPath && !/^\/login\/?(?:[?#]|$)/i.test(requestedPath)
    ? requestedPath
    : '/';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // RBAC 员工账户登录：POST /auth/admin-login → { access_token, userInfo }
      const response = await apiClient.post('/auth/admin-login', {
        username: username.trim(),
        password,
      });
      const loginData = extractData<{ access_token: string; userInfo?: Record<string, unknown> }>(response);

      // 保存 token 与完整账户信息（含 permissions/roleKey/roleName，供菜单与按钮鉴权）
      if (!loginData?.access_token) {
        throw new Error('登录响应缺少 access_token');
      }
      localStorage.setItem('admin_token', loginData.access_token);
      if (loginData.userInfo && typeof loginData.userInfo === 'object') {
        setStoredUser(normalizeUserInfo(loginData.userInfo));
      }

      // 跳转到后台首页
      navigate(redirectPath, { replace: true });
    } catch (err: any) {
      setError(
        extractMessage(err.response?.data, '登录失败，请检查用户名和密码'),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md rounded-md border border-slate-200 bg-white p-8 shadow-sm">
        <div className="text-center mb-8">
          <h1 className="mb-2 text-2xl font-semibold text-slate-950">JP 后台管理系统</h1>
          <p className="text-sm text-slate-500">管理员登录</p>
        </div>

        {error && (
          <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              用户名
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              placeholder="请输入用户名"
              required
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              密码
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              placeholder="请输入密码"
              required
              disabled={loading}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-blue-600 py-3 font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? '登录中...' : '登录'}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs text-slate-400">或</span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <button
          type="button"
          onClick={() => {
            // 演示模式：后端接口未接入时，使用演示数据浏览全部页面
            localStorage.setItem('admin_token', 'demo-token');
            setStoredUser({ username: 'demo', name: '演示管理员', roleKey: 'super_admin', roleName: '演示模式', permissions: ['*'] });
            navigate(redirectPath, { replace: true });
          }}
          className="w-full rounded-md border border-slate-300 bg-white py-3 font-semibold text-slate-700 transition-colors hover:bg-slate-50"
        >
          演示模式进入（无需账号）
        </button>
        <p className="mt-3 text-center text-xs text-slate-400">
          演示模式下页面展示演示数据；内置超级管理员 admin / admin123
        </p>
      </div>
    </div>
  );
}
