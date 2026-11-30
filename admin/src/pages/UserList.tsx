import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, RefreshCw, Search } from 'lucide-react';
import { API_BASE_URL, apiClient, extractData } from '../utils/api';
import {
  Button,
  DataTable,
  Pagination,
  StatusBadge,
  Toolbar,
  fieldClass,
} from '../components/AdminUI';
import {
  formatLocalApprox,
  formatUsdPrimary,
  kycStatusMeta,
  maskPhone,
  openStepIndex,
  openStepText,
  registerChannelText,
  type KycStatus,
  type MockUser,
  type OpenStep,
  type RegisterChannel,
} from '../mock/userManagement';

type ChannelFilter = 'all' | RegisterChannel;
type AccountStatusFilter = 'all' | 0 | 1;
type KycFilter = 'all' | KycStatus;

const kycFilters: Array<{ label: string; value: KycFilter }> = [
  { label: '全部实名状态', value: 'all' },
  { label: '未提交', value: -1 },
  { label: '待审核', value: 0 },
  { label: '已通过', value: 1 },
  { label: '已拒绝', value: 2 },
];

const channelFilters: Array<{ label: string; value: ChannelFilter }> = [
  { label: '全部方式', value: 'all' },
  { label: '手机', value: 'phone' },
  { label: '邮箱', value: 'email' },
  { label: 'Google', value: 'google' },
  { label: 'Facebook', value: 'facebook' },
];

const statusFilters: Array<{ label: string; value: AccountStatusFilter }> = [
  { label: '全部状态', value: 'all' },
  { label: '正常', value: 1 },
  { label: '禁用', value: 0 },
];

interface UserStats {
  totalUsers: number;
  monthNew: number;
  depositUsers: number;
  realTradeUsers: number;
  demoTradeUsers: number;
  disabledUsers: number;
}

export function UserList() {
  const [users, setUsers] = useState<MockUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  /** 用户状态筛选：registered=仅注册（未入金未交易）/ deposit=入金用户 / trade=交易用户 */
  const [userStateFilter, setUserStateFilter] = useState<'all' | 'registered' | 'deposit' | 'trade'>('all');
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>('all');
  /** 实名认证（KYC）状态筛选 */
  const [kycFilter, setKycFilter] = useState<KycFilter>('all');
  /** 国家地区筛选 */
  const [regionFilter, setRegionFilter] = useState<string>('all');

  useEffect(() => {
    void fetchUsers();
    // 实时跟随结算：订单结算调整用户资产后 10s 内自动同步（页面隐藏时暂停）
    const timer = window.setInterval(() => {
      if (!document.hidden) void fetchUsers(true);
    }, 10000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchUsers = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      // 目标接口：GET /admin/users（page/limit/search/channel/kycStatus/status）
      const response = await apiClient.get('/admin/users', {
        params: { page: 1, limit: 100 },
      });
      const payload = extractData<{ records?: MockUser[] }>(response);
      const records = Array.isArray(payload?.records) ? payload.records : Array.isArray(payload) ? payload : [];
      setUsers(records);
    } catch {
      // 接口失败：展示空态（不回退本地演示数据），可手动刷新重试
      setUsers([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  /** 全量导出走服务端流式端点（POST 前筛选由服务端执行，支持 search/status/kycStatus），大数据量不再受前端内存限制 */
  const handleExportCsv = async () => {
    const token = localStorage.getItem('admin_token');
    if (!token || token === 'demo-token') return;
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (statusFilter !== 'all') params.set('status', String(statusFilter));
    if (kycFilter !== 'all') params.set('kycStatus', String(kycFilter));
    try {
      const response = await fetch(`${API_BASE_URL}/admin/users/export?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `用户列表_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      window.dispatchEvent(
        new CustomEvent('admin:api-toast', { detail: { message: '导出失败，请稍后重试', type: 'error' } }),
      );
    }
  };

  const filteredUsers = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return users.filter((user) => {
      if (keyword) {
        const hit =
          String(user.id).includes(keyword) ||
          (user.phone || '').toLowerCase().includes(keyword) ||
          (user.email || '').toLowerCase().includes(keyword) ||
          (user.nickname || '').toLowerCase().includes(keyword) ||
          (user.profile.idNumber || '').toLowerCase().includes(keyword);
        if (!hit) return false;
      }
      if (channelFilter !== 'all' && user.registerChannel !== channelFilter) return false;
      if (userStateFilter !== 'all') {
        if (userStateFilter === 'deposit' && user.lastDepositTime === null) return false;
        if (userStateFilter === 'trade' && user.lastRealTradeTime === null) return false;
        if (userStateFilter === 'registered' && (user.lastDepositTime !== null || user.lastRealTradeTime !== null)) return false;
      }
      if (statusFilter !== 'all' && user.status !== statusFilter) return false;
      if (kycFilter !== 'all' && user.kycStatus !== kycFilter) return false;
      if (regionFilter !== 'all' && (user.profile.nationality || '未知') !== regionFilter) return false;
      return true;
    });
  }, [users, search, channelFilter, userStateFilter, statusFilter, kycFilter, regionFilter]);

  /** 国家地区筛选项：从当前用户数据中提取去重 */
  const regionOptions = useMemo(
    () => [...new Set(users.map((user) => user.profile.nationality || '未知'))].sort(),
    [users],
  );

  const stats = useMemo<UserStats>(() => {
    const monthPrefix = '2026-11';
    return {
      totalUsers: users.length,
      monthNew: users.filter((user) => user.createTime.startsWith(monthPrefix)).length,
      depositUsers: users.filter((user) => user.lastDepositTime !== null).length,
      realTradeUsers: users.filter((user) => user.lastRealTradeTime !== null).length,
      demoTradeUsers: users.filter((user) => user.lastDemoTradeTime !== null).length,
      disabledUsers: users.filter((user) => user.status === 0).length,
    };
  }, [users]);

  /** 资产类单元格：USD 主展示 + 按用户地区的本币换算参考行（平台账户统一 USD 单币种记账） */
  const AssetCell = ({ usd, nationality }: { usd: number; nationality: string | null | undefined }) => {
    const local = formatLocalApprox(usd, nationality);
    return (
      <div>
        <div className="font-medium text-slate-950">{formatUsdPrimary(usd)}</div>
        {local && <div className="text-xs text-slate-500">{local}</div>}
      </div>
    );
  };

  /** 盈亏单元格：正绿负红零灰（如「今日真实账户盈亏」），后端已按用户国家时区交易日统计 */
  const PnlCell = ({ usd, nationality }: { usd: number; nationality: string | null | undefined }) => {
    const local = formatLocalApprox(usd, nationality);
    const toneClass = usd > 0 ? 'text-emerald-600' : usd < 0 ? 'text-red-600' : 'text-slate-950';
    const signed = usd > 0 ? '+' : usd < 0 ? '-' : '';
    return (
      <div>
        <div className={`font-medium ${toneClass}`}>
          {signed}{formatUsdPrimary(Math.abs(usd))}
        </div>
        {local && <div className="text-xs text-slate-500">{local}</div>}
      </div>
    );
  };

  const totalPages = Math.max(Math.ceil(filteredUsers.length / limit), 1);
  const pageRows = filteredUsers.slice((page - 1) * limit, page * limit);

  const progressMeta = (step: OpenStep) => {
    if (step === 'done') return { text: '已完成', tone: 'green' as const };
    if (step === 'country') return { text: '未开始', tone: 'slate' as const };
    return { text: `进行中 · 第${openStepIndex[step]}步 ${openStepText[step]}`, tone: 'yellow' as const };
  };

  const applySearch = () => {
    setSearch(searchInput);
    setPage(1);
  };

  /** 顶部紧凑统计卡：单行展示，不挤占列表区域 */
  const compactStats: Array<{ label: string; value: number; tone: string }> = [
    { label: '注册用户数', value: stats.totalUsers, tone: 'text-blue-700' },
    { label: '本月新增', value: stats.monthNew, tone: 'text-cyan-700' },
    { label: '入金用户', value: stats.depositUsers, tone: 'text-emerald-700' },
    { label: '真实交易用户', value: stats.realTradeUsers, tone: 'text-violet-700' },
    { label: '模拟交易用户', value: stats.demoTradeUsers, tone: 'text-amber-700' },
    { label: '禁用用户', value: stats.disabledUsers, tone: 'text-rose-700' },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 lg:grid-cols-6">
        {compactStats.map((item) => (
          <div key={item.label} className="rounded-md border border-slate-200 bg-white px-3 py-2.5">
            <p className="text-xs text-slate-500">{item.label}</p>
            <p className={`text-lg font-semibold ${item.tone}`}>{item.value.toLocaleString()}</p>
          </div>
        ))}
      </div>

      <Toolbar>
        <div className="flex flex-1 flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex flex-1 items-center gap-2">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              className={`${fieldClass} flex-1`}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') applySearch();
              }}
              placeholder="搜索用户ID / 手机号 / 邮箱 / 昵称 / 证件号"
            />
          </div>
          <select
            className={fieldClass}
            value={channelFilter}
            onChange={(event) => {
              setChannelFilter(event.target.value as ChannelFilter);
              setPage(1);
            }}
          >
            {channelFilters.map((item) => (
              <option key={String(item.value)} value={item.value}>{item.label}</option>
            ))}
          </select>
          <select
            className={fieldClass}
            value={userStateFilter}
            onChange={(event) => {
              setUserStateFilter(event.target.value as typeof userStateFilter);
              setPage(1);
            }}
          >
            <option value="all">状态全部</option>
            <option value="registered">注册用户</option>
            <option value="deposit">入金用户</option>
            <option value="trade">交易用户</option>
          </select>
          <select
            className={fieldClass}
            value={String(statusFilter)}
            onChange={(event) => {
              setStatusFilter(event.target.value === 'all' ? 'all' : (Number(event.target.value) as 0 | 1));
              setPage(1);
            }}
          >
            {statusFilters.map((item) => (
              <option key={String(item.value)} value={String(item.value)}>{item.label}</option>
            ))}
          </select>
          <select
            className={fieldClass}
            value={String(kycFilter)}
            onChange={(event) => {
              setKycFilter(event.target.value === 'all' ? 'all' : (Number(event.target.value) as KycStatus));
              setPage(1);
            }}
          >
            {kycFilters.map((item) => (
              <option key={String(item.value)} value={String(item.value)}>{item.label}</option>
            ))}
          </select>
          <select
            className={fieldClass}
            value={regionFilter}
            onChange={(event) => {
              setRegionFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">全部地区</option>
            {regionOptions.map((region) => (
              <option key={region} value={region}>{region}</option>
            ))}
          </select>
          <Button variant="primary" onClick={applySearch}>
            <Search className="h-4 w-4" />
            搜索
          </Button>
          <Button onClick={() => void fetchUsers()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
          <Button onClick={() => void handleExportCsv()}>
            导出 CSV
          </Button>
        </div>
      </Toolbar>

      <DataTable
        loading={loading}
        rows={pageRows}
        rowKey={(row) => row.id}
        emptyText="当前筛选条件下没有用户"
        columns={[
          {
            key: 'id',
            title: 'ID',
            frozen: 'left',
            render: (user) => (
              <Link to={`/users/${user.id}`} className="font-mono text-slate-950 hover:text-blue-600 hover:underline">
                {user.id}
              </Link>
            ),
          },
          {
            key: 'user',
            title: '用户',
            frozen: 'left',
            render: (user) => (
              <Link to={`/users/${user.id}`} className="block hover:text-blue-600">
                <div className="font-medium text-slate-950 hover:text-blue-600 hover:underline">{user.nickname}</div>
                <div className="text-xs text-slate-500">
                  {maskPhone(user.phone)}
                  {user.email ? ` · ${user.email}` : ''}
                </div>
              </Link>
            ),
          },
          {
            key: 'nationality',
            title: '国籍',
            render: (user) => <span className="text-slate-700">{user.profile.nationality || '—'}</span>,
          },
          {
            key: 'channel',
            title: '注册方式',
            render: (user) => (
              <StatusBadge tone={user.registerChannel === 'phone' || user.registerChannel === 'email' ? 'blue' : 'violet'}>
                {registerChannelText[user.registerChannel]}
              </StatusBadge>
            ),
          },
          {
            key: 'kyc',
            title: '实名状态',
            render: (user) => (
              <StatusBadge tone={kycStatusMeta[user.kycStatus].tone}>
                {kycStatusMeta[user.kycStatus].text}
              </StatusBadge>
            ),
          },
          {
            key: 'progress',
            title: '开户进度',
            render: (user) => {
              const meta = progressMeta(user.profile.currentStep);
              return <StatusBadge tone={meta.tone}>{meta.text}</StatusBadge>;
            },
          },
          {
            key: 'status',
            title: '账户状态',
            render: (user) => (
              <StatusBadge tone={user.status === 1 ? 'green' : 'red'}>
                {user.status === 1 ? '正常' : '禁用'}
              </StatusBadge>
            ),
          },
          {
            key: 'netAsset',
            title: '净值',
            render: (user) => (
              <AssetCell
                usd={Number(user.realAccount.balance) + Number(user.realAccount.bonusUnlocked)}
                nationality={user.profile.nationality}
              />
            ),
          },
          {
            key: 'todayRealPnl',
            title: '今日真实账户盈亏',
            render: (user) => (
              <PnlCell usd={Number(user.todayRealPnl ?? 0)} nationality={user.profile.nationality} />
            ),
          },
          {
            key: 'todayDemoPnl',
            title: '今日模拟账户盈亏',
            render: (user) => (
              <PnlCell usd={Number(user.todayDemoPnl ?? 0)} nationality={user.profile.nationality} />
            ),
          },
          {
            key: 'deposit',
            title: '累计入金',
            render: (user) => (
              <AssetCell usd={user.realAccount.totalDeposit} nationality={user.profile.nationality} />
            ),
          },
          {
            key: 'withdrawal',
            title: '累计出金',
            render: (user) => (
              <AssetCell usd={user.realAccount.totalWithdrawal} nationality={user.profile.nationality} />
            ),
          },
          {
            key: 'bonus',
            title: '已解锁赠金',
            render: (user) => (
              <AssetCell usd={user.realAccount.bonusUnlocked} nationality={user.profile.nationality} />
            ),
          },
          {
            key: 'withdrawable',
            title: '可取金额',
            render: (user) => (
              <AssetCell
                usd={Math.max(0, Number(user.realAccount.balance) - Number(user.realAccount.frozenBalance))}
                nationality={user.profile.nationality}
              />
            ),
          },
          {
            key: 'customerLoss',
            title: '累计客损（去除赠金）',
            render: (user) => (
              <AssetCell
                usd={
                  Number(user.realAccount.totalDeposit) -
                  Number(user.realAccount.totalWithdrawal) -
                  (Number(user.realAccount.balance) - Number(user.realAccount.frozenBalance))
                }
                nationality={user.profile.nationality}
              />
            ),
          },
          {
            key: 'createTime',
            title: '注册时间',
            render: (user) => <span className="text-xs text-slate-600">{user.createTime}</span>,
          },
          {
            key: 'openTime',
            title: '开户时间',
            render: (user) =>
              user.profile.completedTime ? (
                <span className="text-xs text-slate-600">{user.profile.completedTime}</span>
              ) : (
                <StatusBadge tone="slate">未开户</StatusBadge>
              ),
          },
          {
            key: 'lastDepositTime',
            title: '最近入金时间',
            render: (user) =>
              user.lastDepositTime ? (
                <span className="text-xs text-slate-600">{user.lastDepositTime}</span>
              ) : (
                <span className="text-xs text-slate-300">从未入金</span>
              ),
          },
          {
            key: 'lastRealTradeTime',
            title: '最近真实交易时间',
            render: (user) =>
              user.lastRealTradeTime ? (
                <span className="text-xs text-slate-600">{user.lastRealTradeTime}</span>
              ) : (
                <span className="text-xs text-slate-300">从未交易</span>
              ),
          },
          {
            key: 'lastDemoTradeTime',
            title: '最近模拟交易时间',
            render: (user) =>
              user.lastDemoTradeTime ? (
                <span className="text-xs text-slate-600">{user.lastDemoTradeTime}</span>
              ) : (
                <span className="text-xs text-slate-300">从未交易</span>
              ),
          },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (user) => (
              <Link
                to={`/users/${user.id}`}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-700 transition hover:bg-slate-50"
              >
                <Eye className="h-3.5 w-3.5" />
                查看详情
              </Link>
            ),
          },
        ]}
      />

      <Pagination
        page={page}
        totalPages={totalPages}
        total={filteredUsers.length}
        limit={limit}
        onPageChange={setPage}
        onLimitChange={(value) => {
          setPage(1);
          setLimit(value);
        }}
      />
    </div>
  );
}
