import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Modal,
  StatCard,
  StatusBadge,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { KYC_IDENTITY_REJECT_REASONS } from '../../constants/kycRejectReasons';
import { ensureUserDirectory, getUserDirectoryMap, useUserDirectory } from '../../utils/userDirectory';
import { InfoField } from '../user-management/shared';
import { MaterialCard, MaterialLightbox, emptyReviewListFilter, reviewInputCls, reviewSelectCls, ReviewListFilter, ReviewListFilterBar, userNationalityOf, userStageOf, userStageText, userStageTone, type UserStage } from './shared';
import {
  reviewStatusText,
  reviewStatusTone,
  type IdentityReview,
  type ReviewStatus,
} from '../../mock/platformData';

type StatusFilter = 'all' | ReviewStatus;
type StageFilter = 'all' | UserStage;

/** ISO 时间 → 本地时区 YYYY-MM-DD HH:mm:ss（解析失败按原样兜底） */
const formatTime = (value?: string | null): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.replace('T', ' ').slice(0, 19);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

/** 身份认证记录（GET /admin/user-identities）→ 页面契约：status 0待审核 / 1已通过 / 2已拒绝 */
const toIdentityReview = (raw: Record<string, any>): IdentityReview => {
  const directoryUser = getUserDirectoryMap().get(raw.userId);
  return {
    id: raw.id,
    userId: raw.userId,
    nickname: raw.user?.nickname || directoryUser?.nickname || `用户${raw.userId}`,
    realName: raw.name ?? '',
    // user_identities 表无证件类型字段，从用户开户档案兜底展示
    idType: directoryUser?.profile.idType || '—',
    idNumber: raw.idNumber ?? '',
    idFront: raw.idFrontImage ?? '',
    idBack: raw.idBackImage ?? '',
    frontUrl: raw.idFrontImage || undefined,
    backUrl: raw.idBackImage || undefined,
    submittedTime: formatTime(raw.createTime),
    status: raw.status === 1 ? 'approved' : raw.status === 2 ? 'rejected' : 'pending',
    reason: raw.remark ?? null,
    reviewerId: null,
  };
};

export function IdentityReview() {
  useUserDirectory(); // 用户目录懒加载完成后触发重渲染，刷新国籍 / 用户阶段展示
  const [records, setRecords] = useState<IdentityReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<IdentityReview | null>(null);
  const [approveTarget, setApproveTarget] = useState<IdentityReview | null>(null);
  const [rejectTarget, setRejectTarget] = useState<IdentityReview | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState<{ url: string; label: string } | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // 筛选：关键词 / 审核状态 / 用户阶段 / 时间范围与国籍（后端筛选，AUD-017）
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [listFilter, setListFilter] = useState<ReviewListFilter>({ ...emptyReviewListFilter });

  useEffect(() => {
    void fetchRecords();
  }, []);

  const fetchRecords = async (filter: ReviewListFilter = listFilter) => {
    setLoading(true);
    try {
      // 实名审核记录：GET /admin/user-identities（后端 limit 上限 100，支持时间范围/国籍筛选）
      await ensureUserDirectory(); // 目录就绪后再映射，昵称/证件类型可用开户档案兜底
      const response = await apiClient.get('/admin/user-identities', {
        params: {
          page: 1,
          limit: 100,
          startTime: filter.startTime || undefined,
          endTime: filter.endTime || undefined,
          country: filter.country || undefined,
        },
      });
      const payload = extractData<{ records?: Record<string, any>[] }>(response);
      const records = Array.isArray(payload?.records) ? payload.records : [];
      setRecords(records.map(toIdentityReview));
    } catch {
      setRecords([]); // 接口失败 → 空态，不回退演示数据
    } finally {
      setLoading(false);
    }
  };

  const stats = {
    pending: records.filter((item) => item.status === 'pending').length,
    approved: records.filter((item) => item.status === 'approved').length,
    rejected: records.filter((item) => item.status === 'rejected').length,
  };

  const filtered = useMemo(
    () =>
      records.filter((item) => {
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (stageFilter !== 'all' && userStageOf(item.userId) !== stageFilter) return false;
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        return (
          item.nickname.toLowerCase().includes(text) ||
          String(item.userId).includes(text) ||
          item.realName.toLowerCase().includes(text) ||
          item.idNumber.toLowerCase().includes(text)
        );
      }),
    [records, keyword, statusFilter, stageFilter],
  );

  const approve = async (record: IdentityReview) => {
    // 审核动作走真实端点：POST /admin/users/:id/identity-review（KYC 按用户维度审核，action = approve）
    try {
      const response = await apiClient.post(`/admin/users/${record.userId}/identity-review`, { action: 'approve' });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: `用户 ${record.nickname} 身份认证已通过`, type: 'success' });
      setApproveTarget(null);
      await fetchRecords();
    } catch (error) {
      setToast({ message: extractMessage(error, '审核操作失败，请重试'), type: 'error' });
    }
  };

  const submitReject = async () => {
    if (!rejectTarget) return;
    if (!reason.trim()) {
      setError('拒绝原因必填');
      return;
    }
    // POST /admin/users/:id/identity-review { action: 'reject', remark }
    try {
      const response = await apiClient.post(`/admin/users/${rejectTarget.userId}/identity-review`, {
        action: 'reject',
        remark: reason.trim(),
      });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: '身份认证已拒绝，原因将通知用户', type: 'warning' });
      setRejectTarget(null);
      await fetchRecords();
    } catch (error) {
      setToast({ message: extractMessage(error, '操作失败，请重试'), type: 'error' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <StatCard label="待审核" value={stats.pending.toLocaleString()} tone="yellow" />
        <StatCard label="已通过" value={stats.approved.toLocaleString()} tone="green" />
        <StatCard label="已拒绝" value={stats.rejected.toLocaleString()} tone="red" />
      </div>

      {/* 筛选区：与其他列表页一致，独立于表格上方 */}
      <ReviewListFilterBar
        value={listFilter}
        onChange={(filter) => { setListFilter(filter); void fetchRecords(filter); }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${reviewInputCls} w-52`}
          placeholder="搜索昵称 / UID / 实名 / 证件号"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <select
          className={reviewSelectCls}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
        >
          <option value="all">全部审核状态</option>
          <option value="pending">待审核</option>
          <option value="approved">已通过</option>
          <option value="rejected">已拒绝</option>
        </select>
        <select
          className={reviewSelectCls}
          value={stageFilter}
          onChange={(event) => setStageFilter(event.target.value as StageFilter)}
        >
          <option value="all">全部用户阶段</option>
          <option value="registered">已注册</option>
          <option value="deposited">已入金</option>
          <option value="traded">已真实交易</option>
        </select>
        {filtered.length !== records.length && (
          <span className="text-xs text-slate-400">筛选出 {filtered.length}/{records.length} 条</span>
        )}
        <div className="ml-auto">
          <Button onClick={() => void fetchRecords()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>
      </div>

      <DataTable
        loading={loading}
        rows={filtered}
        rowKey={(row) => row.id}
        emptyText="当前筛选条件下没有身份认证记录"
        columns={[
          { key: 'id', title: '记录号', frozen: 'left', render: (item) => <span className="font-mono text-xs text-slate-500">KY{item.id}</span> },
          {
            key: 'user',
            title: '用户',
            frozen: 'left',
            render: (item) => (
              <div>
                <Link to={`/users/${item.userId}`} className="font-medium text-slate-950 hover:text-blue-700">
                  {item.nickname}
                </Link>
                <div className="text-xs text-slate-500">UID {item.userId}</div>
              </div>
            ),
          },
          { key: 'nationality', title: '国籍', render: (item) => userNationalityOf(item.userId) },
          {
            key: 'stage',
            title: '用户状态',
            render: (item) => {
              const stage = userStageOf(item.userId);
              return <StatusBadge tone={userStageTone[stage]}>{userStageText[stage]}</StatusBadge>;
            },
          },
          { key: 'realName', title: '实名', render: (item) => item.realName },
          { key: 'idType', title: '证件类型', render: (item) => item.idType },
          { key: 'idNumber', title: '证件号码', render: (item) => <span className="font-mono text-xs">{item.idNumber}</span> },
          { key: 'submittedTime', title: '提交时间', render: (item) => <span className="font-mono text-xs text-slate-500">{item.submittedTime}</span> },
          {
            key: 'status',
            title: '状态',
            render: (item) => (
              <div>
                <StatusBadge tone={reviewStatusTone[item.status]}>{reviewStatusText[item.status]}</StatusBadge>
                {item.reason && <div className="mt-1 text-xs text-rose-600">{item.reason}</div>}
              </div>
            ),
          },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (item) => (
              <div className="flex flex-wrap gap-1">
                <Button className="h-8 px-2 text-xs" onClick={() => setDetail(item)}>查看材料</Button>
                {item.status === 'pending' && (
                  <>
                    <Button variant="success" className="h-8 px-2 text-xs" onClick={() => setApproveTarget(item)}>通过</Button>
                    <Button variant="danger" className="h-8 px-2 text-xs" onClick={() => { setRejectTarget(item); setReason(''); setError(''); }}>拒绝</Button>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />

      {/* 查看材料：用户信息 + 证件照片（点击放大） */}
      {detail && (
        <Modal title={`身份材料 · ${detail.nickname}`} onClose={() => setDetail(null)} widthClass="max-w-3xl">
          <div className="space-y-4">
            <div className="grid gap-x-6 rounded-lg border border-slate-200 p-4 md:grid-cols-2">
              <InfoField label="用户" value={`${detail.nickname}（UID ${detail.userId}）`} />
              <InfoField label="国籍" value={userNationalityOf(detail.userId)} />
              <InfoField label="实名" value={detail.realName} />
              <InfoField label="证件类型" value={detail.idType} />
              <InfoField label="证件号码" value={detail.idNumber} />
              <InfoField label="提交时间" value={detail.submittedTime} />
              <InfoField label="状态" value={reviewStatusText[detail.status]} />
              {detail.reason && <InfoField label="拒绝原因" value={detail.reason} tone="danger" />}
            </div>
            <div>
              <p className="mb-2 text-xs text-slate-500">证件材料（点击照片可放大查看）</p>
              <div className="grid gap-3 md:grid-cols-2">
                <MaterialCard label="证件正面" file={detail.idFront} url={detail.frontUrl} onZoom={setZoom} />
                <MaterialCard label="证件反面" file={detail.idBack} url={detail.backUrl} onZoom={setZoom} />
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* 通过审核：二次确认，避免误触 */}
      {approveTarget && (
        <ConfirmDialog
          title="确认通过身份认证"
          confirmText="确认通过"
          message={
            <div className="space-y-1 text-sm text-slate-600">
              <p>
                确认通过用户 <span className="font-medium text-slate-950">{approveTarget.nickname}</span>（UID {approveTarget.userId}）的身份认证？
              </p>
              <p className="text-xs text-slate-400">
                证件：{approveTarget.idType} {approveTarget.idNumber} · 提交时间 {approveTarget.submittedTime}
              </p>
              <p className="text-xs text-amber-600">通过后用户将解锁真实交易与出金权限，请确认已核对证件材料。</p>
            </div>
          }
          onCancel={() => setApproveTarget(null)}
          onConfirm={() => approve(approveTarget)}
        />
      )}

      {rejectTarget && (
        <Modal
          title={`拒绝身份认证 · ${rejectTarget.nickname}`}
          onClose={() => setRejectTarget(null)}
          widthClass="max-w-sm"
          footer={
            <>
              <Button onClick={() => setRejectTarget(null)}>取消</Button>
              <Button variant="danger" onClick={submitReject}>确认拒绝</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <div>
              <label className="mb-1 block text-xs text-slate-500">拒绝原因（必填，将按用户语言多语言展示）</label>
              <select
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              >
                <option value="">请选择拒绝原因</option>
                {KYC_IDENTITY_REJECT_REASONS.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </div>
            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>
        </Modal>
      )}

      <MaterialLightbox image={zoom} onClose={() => setZoom(null)} />
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
