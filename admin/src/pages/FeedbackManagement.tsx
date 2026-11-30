import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import {
  Button,
  DataTable,
  Modal,
  Pagination,
  RefreshButton,
  StatCard,
  StatusBadge,
  textareaClass,
  type Column,
} from '../components/AdminUI';
import { apiClient, extractData, extractMessage, API_BASE_URL } from '../utils/api';
import { reviewInputCls, reviewSelectCls } from './reviews/shared';

interface FeedbackReply {
  id: number;
  content: string;
  isOfficial: boolean;
  author: string | null;
  createTime: string;
}

interface FeedbackRow {
  id: number;
  userId: number;
  content: string;
  images: string[] | null;
  status: 'pending' | 'processing' | 'replied' | 'closed';
  createTime: string;
  replies: FeedbackReply[];
  nickname: string | null;
  phone: string | null;
  /** 开户国家（后端归一化为中文名），未填写为 null */
  country: string | null;
  /** 是否入金：真实账户累计充值 > 0 */
  hasDeposit: boolean;
}

interface FeedbackStats {
  total: number;
  pending: number;
  processing: number;
  replied: number;
  closed: number;
  today: number;
}

const API_BASE = '/admin/feedback';

const STATUS_OPTIONS = [
  { value: 'pending', label: '待处理', tone: 'yellow' as const },
  { value: 'processing', label: '处理中', tone: 'blue' as const },
  { value: 'replied', label: '已回复', tone: 'green' as const },
  { value: 'closed', label: '已关闭', tone: 'slate' as const },
] as const;

type FeedbackStatus = (typeof STATUS_OPTIONS)[number]['value'];
type StatusFilter = 'all' | FeedbackStatus;

const statusMeta = (status: string) =>
  STATUS_OPTIONS.find((option) => option.value === status) || STATUS_OPTIONS[0];

const formatTime = (value: string) => (value || '').replace('T', ' ').slice(0, 16);

export function FeedbackManagement() {
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState<FeedbackStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<FeedbackRow | null>(null);

  // 筛选条件：关键词 / 状态 / 提交时间范围（对齐后台列表页筛选交互）
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');

  const load = useCallback(
    async (targetPage = 1, targetLimit = limit) => {
      setLoading(true);
      setError('');
      try {
        const params: Record<string, string | number> = { page: targetPage, limit: targetLimit };
        if (statusFilter !== 'all') params.status = statusFilter;
        if (search.trim()) params.search = search.trim();
        if (dateStart) params.dateStart = dateStart;
        if (dateEnd) params.dateEnd = dateEnd;
        const response = await apiClient.get(API_BASE, { params });
        const data = extractData<{
          items?: FeedbackRow[];
          total?: number;
          page?: number;
          totalPages?: number;
        }>(response);
        setRows(data?.items || []);
        setTotal(data?.total || 0);
        setPage(data?.page || 1);
        setTotalPages(data?.totalPages || 1);
      } catch (err) {
        setError(extractMessage(err) || '加载失败');
      } finally {
        setLoading(false);
      }
    },
    [statusFilter, search, dateStart, dateEnd, limit],
  );

  const loadStats = useCallback(async () => {
    try {
      const response = await apiClient.get(`${API_BASE}/stats`);
      const data = extractData<FeedbackStats>(response);
      if (data) setStats(data);
    } catch {
      // 统计卡加载失败不阻塞列表
    }
  }, []);

  useEffect(() => {
    void load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, search, dateStart, dateEnd, limit]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const applySearch = () => setSearch(searchInput.trim());

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setStatusFilter('all');
    setDateStart('');
    setDateEnd('');
  };

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (search ? 1 : 0) +
    (dateStart ? 1 : 0) +
    (dateEnd ? 1 : 0);

  const columns: Column<FeedbackRow>[] = [
    {
      key: 'id',
      title: 'ID',
      frozen: 'left',
      render: (row) => <span className="font-mono text-xs text-slate-500">#{row.id}</span>,
    },
    {
      key: 'user',
      title: '用户',
      frozen: 'left',
      render: (row) => (
        <div>
          <Link
            to={`/users/${row.userId}`}
            className="font-medium text-slate-950 hover:text-blue-700"
            title="查看用户详情"
          >
            {row.nickname || '-'}
          </Link>
          <div className="text-xs text-slate-500">
            {row.phone || `UID ${row.userId}`}
          </div>
        </div>
      ),
    },
    {
      key: 'country',
      title: '开户国家',
      render: (row) =>
        row.country ? (
          <span className="text-slate-700">{row.country}</span>
        ) : (
          <span className="text-slate-400">未填写</span>
        ),
    },
    {
      key: 'hasDeposit',
      title: '是否入金',
      render: (row) => (
        <StatusBadge tone={row.hasDeposit ? 'green' : 'slate'}>
          {row.hasDeposit ? '已入金' : '未入金'}
        </StatusBadge>
      ),
    },
    {
      key: 'content',
      title: '反馈内容',
      className: 'max-w-xs',
      render: (row) => (
        <div className="max-w-xs">
          <div className="truncate text-slate-700" title={row.content}>{row.content}</div>
          {row.images && row.images.length > 0 && (
            <div className="mt-1 flex gap-1">
              {row.images.slice(0, 4).map((url) => (
                <a key={url} href={`${API_BASE_URL}${url}`} target="_blank" rel="noreferrer">
                  <img
                    src={`${API_BASE_URL}${url}`}
                    alt=""
                    className="h-6 w-6 rounded border border-slate-200 object-cover"
                  />
                </a>
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      title: '状态',
      render: (row) => {
        const meta = statusMeta(row.status);
        return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
      },
    },
    {
      key: 'reply',
      title: '官方回复',
      className: 'max-w-[200px]',
      render: (row) => {
        const official = row.replies.filter((item) => item.isOfficial);
        const latest = official[official.length - 1];
        if (!latest) return <span className="text-slate-400">暂无回复</span>;
        return (
          <div className="max-w-[200px]">
            <div className="truncate text-slate-700" title={latest.content}>{latest.content}</div>
            <div className="text-xs text-slate-400">
              {latest.author || '官方'} · {formatTime(latest.createTime)}
            </div>
          </div>
        );
      },
    },
    {
      key: 'createTime',
      title: '提交时间',
      render: (row) => <span className="text-slate-500">{formatTime(row.createTime)}</span>,
    },
    {
      key: 'action',
      title: '操作',
      frozen: 'right',
      render: (row) => (
        <div className="flex items-center gap-2">
          <Button variant="primary" className="h-8 px-2.5 text-xs" onClick={() => setDetail(row)}>
            处理
          </Button>
          <Link
            to={`/users/${row.userId}`}
            className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            用户详情
          </Link>
        </div>
      ),
    },
  ];

  const statCards: Array<{ label: string; value: number; tone: 'blue' | 'yellow' | 'cyan' | 'green' | 'slate' }> = [
    { label: '全部反馈', value: stats?.total ?? 0, tone: 'blue' },
    { label: '待处理', value: stats?.pending ?? 0, tone: 'yellow' },
    { label: '处理中', value: stats?.processing ?? 0, tone: 'cyan' },
    { label: '已回复', value: stats?.replied ?? 0, tone: 'green' },
    { label: '已关闭', value: stats?.closed ?? 0, tone: 'slate' },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 lg:grid-cols-6">
        {statCards.map((item) => (
          <StatCard key={item.label} label={item.label} value={item.value.toLocaleString()} tone={item.tone} />
        ))}
        <StatCard label="今日新增" value={(stats?.today ?? 0).toLocaleString()} tone="violet" />
      </div>

      {/* 筛选区：与其他列表页一致，独立于表格上方 */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className={`${reviewInputCls} w-64 pl-8`}
            placeholder="搜索昵称 / 手机号 / UID / 反馈内容"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && applySearch()}
          />
        </div>
        <Button variant="primary" onClick={applySearch}>
          查询
        </Button>
        <select
          className={reviewSelectCls}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
        >
          <option value="all">全部状态</option>
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-500">提交时间</span>
          <input
            type="date"
            className={reviewSelectCls}
            value={dateStart}
            onChange={(event) => setDateStart(event.target.value)}
          />
          <span className="text-xs text-slate-400">至</span>
          <input
            type="date"
            className={reviewSelectCls}
            value={dateEnd}
            onChange={(event) => setDateEnd(event.target.value)}
          />
        </div>
        {activeFilterCount > 0 && (
          <>
            <span className="text-xs text-slate-400">筛选出 {total} 条</span>
            <Button variant="ghost" onClick={resetFilters}>
              重置
            </Button>
          </>
        )}
        <div className="ml-auto">
          <RefreshButton
            loading={loading}
            onClick={() => {
              void load(page);
              void loadStats();
            }}
          />
        </div>
      </div>

      {error && <div className="rounded-md bg-rose-50 px-4 py-2.5 text-sm text-rose-600">{error}</div>}

      <DataTable
        loading={loading}
        rows={rows}
        rowKey={(row) => row.id}
        emptyText="当前筛选条件下没有反馈记录"
        columns={columns}
      />

      <Pagination
        page={page}
        totalPages={totalPages}
        total={total}
        limit={limit}
        onPageChange={(target) => void load(target)}
        onLimitChange={(value) => setLimit(value)}
      />

      {detail && (
        <FeedbackDetailModal
          row={detail}
          onClose={() => setDetail(null)}
          onUpdated={() => {
            setDetail(null);
            void load(page);
            void loadStats();
          }}
        />
      )}
    </div>
  );
}

function FeedbackDetailModal({
  row,
  onClose,
  onUpdated,
}: {
  row: FeedbackRow;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [reply, setReply] = useState('');
  const [status, setStatus] = useState<FeedbackStatus>(row.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submitReply = async () => {
    if (saving || !reply.trim()) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.put(`${API_BASE}/${row.id}/reply`, { content: reply.trim() });
      onUpdated();
    } catch (err) {
      setError(extractMessage(err) || '回复失败');
    } finally {
      setSaving(false);
    }
  };

  const saveStatus = async () => {
    if (saving || status === row.status) return;
    setSaving(true);
    setError('');
    try {
      await apiClient.put(`${API_BASE}/${row.id}/status`, { status });
      onUpdated();
    } catch (err) {
      setError(extractMessage(err) || '更新失败');
    } finally {
      setSaving(false);
    }
  };

  const officialReplies = row.replies.filter((item) => item.isOfficial);
  const meta = statusMeta(row.status);

  return (
    <Modal
      title={`反馈详情 #${row.id}`}
      onClose={onClose}
      widthClass="max-w-lg"
      footer={
        <Button variant="primary" onClick={() => void submitReply()} disabled={saving || !reply.trim()}>
          {saving ? '提交中...' : '提交回复'}
        </Button>
      }
    >
      <div className="space-y-3 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-slate-500">状态</span>
          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">用户</span>
          <Link
            to={`/users/${row.userId}`}
            className="font-medium text-slate-950 hover:text-blue-700"
            title="查看用户详情"
          >
            {row.nickname || '-'} · {row.phone || `UID ${row.userId}`}
          </Link>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">开户国家</span>
          <span className="text-slate-800">{row.country || '未填写'}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">是否入金</span>
          <StatusBadge tone={row.hasDeposit ? 'green' : 'slate'}>
            {row.hasDeposit ? '已入金' : '未入金'}
          </StatusBadge>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">提交时间</span>
          <span className="text-slate-800">{formatTime(row.createTime)}</span>
        </div>
        <div>
          <div className="mb-1 text-slate-500">反馈内容</div>
          <div className="whitespace-pre-wrap rounded-md bg-slate-50 p-3 leading-relaxed text-slate-800">
            {row.content}
          </div>
        </div>
        {row.images && row.images.length > 0 && (
          <div>
            <div className="mb-1 text-slate-500">截图</div>
            <div className="flex gap-2">
              {row.images.map((url) => (
                <a key={url} href={`${API_BASE_URL}${url}`} target="_blank" rel="noreferrer">
                  <img
                    src={`${API_BASE_URL}${url}`}
                    alt=""
                    className="h-16 w-16 rounded-md border border-slate-200 object-cover"
                  />
                </a>
              ))}
            </div>
          </div>
        )}
        {officialReplies.length > 0 && (
          <div>
            <div className="mb-1 text-slate-500">官方回复记录</div>
            <div className="space-y-2">
              {officialReplies.map((item) => (
                <div key={item.id} className="rounded-md border border-blue-100 bg-blue-50/60 p-3">
                  <div className="text-slate-800">{item.content}</div>
                  <div className="mt-1 text-xs text-slate-400">
                    {item.author || '官方'} · {formatTime(item.createTime)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <div>
          <div className="mb-1 text-slate-500">回复内容</div>
          <textarea
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            rows={3}
            placeholder="填写官方回复，提交后用户端「我的反馈」将展示该回复，状态自动置为已回复"
            className={`${textareaClass} w-full resize-none`}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-slate-500">处理状态</span>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as FeedbackStatus)}
            className={reviewSelectCls}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          {status !== row.status && (
            <Button onClick={() => void saveStatus()} disabled={saving}>
              保存状态
            </Button>
          )}
        </div>
        {error && <div className="rounded-md bg-rose-50 px-3 py-2 text-rose-600">{error}</div>}
      </div>
    </Modal>
  );
}
