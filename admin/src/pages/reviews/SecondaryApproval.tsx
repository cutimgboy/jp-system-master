import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Modal,
  StatCard,
  StatusBadge,
  textareaClass,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { InfoField } from '../user-management/shared';
import { reviewInputCls, reviewSelectCls } from './shared';

/** 高危操作类型 → 展示文案（与后端 APPROVAL_KIND_TEXT 同口径） */
const KIND_TEXT: Record<string, string> = {
  balance: '人工调账',
  deposit_backfill: '入金补录',
  bonus_grant: '赠金发放',
  bonus_deduct: '赠金扣减',
  withdrawal: '大额出金二审',
};

const KIND_TONE: Record<string, 'blue' | 'violet' | 'green' | 'red'> = {
  balance: 'red',
  deposit_backfill: 'blue',
  bonus_grant: 'green',
  bonus_deduct: 'violet',
  withdrawal: 'red',
};

/** 审批单状态 → 文案/徽标色 */
const STATUS_TEXT: Record<string, string> = {
  pending: '待审批',
  approved: '已通过（已执行）',
  rejected: '已驳回',
};

const STATUS_TONE: Record<string, 'yellow' | 'green' | 'red'> = {
  pending: 'yellow',
  approved: 'green',
  rejected: 'red',
};

/** 审批单记录（GET /admin/approvals，见 admin_approvals 表） */
interface ApprovalRecord {
  id: number;
  kind: string;
  userId: number;
  userNickname?: string | null;
  userPhone?: string | null;
  amount: number;
  currency: string;
  /** 关联业务单号（大额出金二审为出金单号 WD…） */
  orderNo?: string | null;
  reason?: string | null;
  reasonKey?: string | null;
  source?: string | null;
  entryMode?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  applicantName?: string | null;
  reviewerName?: string | null;
  reviewRemark?: string | null;
  reviewedAt?: string | null;
  createTime: string;
}

type StatusFilter = 'all' | 'pending' | 'approved' | 'rejected';
type KindFilter = 'all' | 'balance' | 'deposit_backfill' | 'bonus_grant' | 'bonus_deduct' | 'withdrawal';

/** ISO 时间 → 本地时区 YYYY-MM-DD HH:mm:ss（解析失败按原样兜底） */
const formatTime = (value?: string | null): string => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).replace('T', ' ').slice(0, 19);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

/** 金额展示：符号 + 千分位（负数为扣减/负调账） */
const formatAmount = (amount: number) => `${amount > 0 ? '+' : ''}${Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function SecondaryApproval() {
  const [records, setRecords] = useState<ApprovalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<ApprovalRecord | null>(null);
  const [approveTarget, setApproveTarget] = useState<ApprovalRecord | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ApprovalRecord | null>(null);
  const [remark, setRemark] = useState('');
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  // 筛选：关键词 / 类型 / 状态
  const [keyword, setKeyword] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');

  useEffect(() => {
    void fetchRecords();
  }, []);

  const fetchRecords = async () => {
    setLoading(true);
    try {
      // 审批单列表：GET /admin/approvals（分页拉全量，前端筛选展示）
      const response = await apiClient.get('/admin/approvals', { params: { page: 1, limit: 200 } });
      if (!isSuccessResponse(response)) throw new Error('接口返回失败');
      const payload = extractData<{ records: ApprovalRecord[] }>(response);
      const list = Array.isArray(payload?.records) ? payload.records : [];
      setRecords(list.map((item) => ({ ...item, createTime: formatTime(item.createTime), reviewedAt: formatTime(item.reviewedAt) })));
    } catch {
      setRecords([]); // 接口失败 → 空态
    } finally {
      setLoading(false);
    }
  };

  const stats = {
    pending: records.filter((item) => item.status === 'pending').length,
    pendingAmount: records.filter((item) => item.status === 'pending').reduce((sum, item) => sum + Number(item.amount), 0),
    approved: records.filter((item) => item.status === 'approved').length,
    rejected: records.filter((item) => item.status === 'rejected').length,
  };

  const filtered = useMemo(
    () =>
      records.filter((item) => {
        if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        return (
          (item.userNickname || '').toLowerCase().includes(text) ||
          String(item.userId).includes(text) ||
          (item.reason || '').toLowerCase().includes(text) ||
          (item.applicantName || '').toLowerCase().includes(text)
        );
      }),
    [records, keyword, kindFilter, statusFilter],
  );

  /** 审批通过：ConfirmDialog 确认后 POST /admin/approvals/:id/approve（后端立即执行原高危操作） */
  const submitApprove = async () => {
    if (!approveTarget) return;
    setProcessing(true);
    try {
      const response = await apiClient.post(`/admin/approvals/${approveTarget.id}/approve`, { remark: remark.trim() || undefined });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: `审批通过，「${KIND_TEXT[approveTarget.kind]}」已执行（金额 ${formatAmount(Number(approveTarget.amount))} USD）`, type: 'success' });
      setApproveTarget(null);
      setRemark('');
      await fetchRecords();
    } catch (err) {
      setToast({ message: extractMessage(err, '审批失败，请重试'), type: 'error' });
    } finally {
      setProcessing(false);
    }
  };

  /** 审批驳回：备注选填，POST /admin/approvals/:id/reject（不执行任何资金操作） */
  const submitReject = async () => {
    if (!rejectTarget) return;
    setProcessing(true);
    try {
      const response = await apiClient.post(`/admin/approvals/${rejectTarget.id}/reject`, { remark: remark.trim() || undefined });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: `审批单 #${rejectTarget.id} 已驳回，高危操作未执行`, type: 'warning' });
      setRejectTarget(null);
      setRemark('');
      await fetchRecords();
    } catch (err) {
      setToast({ message: extractMessage(err, '操作失败，请重试'), type: 'error' });
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
        人工调账、入金补录、赠金发放、赠金扣减属于高危操作：用户详情提交后先进入本页审批，审批通过才真正执行（禁止提交人自审批）；
        大额出金二审为出金一审通过后自动生成，二审通过才打款出账、驳回则解冻终止；
        其他类型驳回则不产生任何资金变动。全部提交/审批动作写入用户操作日志留痕。
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="待审批单数" value={stats.pending.toLocaleString()} tone="yellow" />
        <StatCard label="待审批金额" value={`$${stats.pendingAmount.toLocaleString()}`} tone="yellow" />
        <StatCard label="已通过（已执行）" value={stats.approved.toLocaleString()} tone="green" />
        <StatCard label="已驳回" value={stats.rejected.toLocaleString()} tone="slate" />
      </div>

      {/* 筛选区：关键词 / 类型 / 状态 */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${reviewInputCls} w-56`}
          placeholder="搜索用户 / UID / 原因 / 提交人"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <select
          className={reviewSelectCls}
          value={kindFilter}
          onChange={(event) => setKindFilter(event.target.value as KindFilter)}
        >
          <option value="all">全部类型</option>
          <option value="balance">人工调账</option>
          <option value="deposit_backfill">入金补录</option>
          <option value="bonus_grant">赠金发放</option>
          <option value="bonus_deduct">赠金扣减</option>
          <option value="withdrawal">大额出金二审</option>
        </select>
        <select
          className={reviewSelectCls}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
        >
          <option value="pending">待审批</option>
          <option value="approved">已通过</option>
          <option value="rejected">已驳回</option>
          <option value="all">全部状态</option>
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
        emptyText="当前筛选条件下没有审批单"
        columns={[
          {
            key: 'id',
            title: '单号',
            frozen: 'left',
            render: (item) => (
              <div>
                <span className="font-mono text-xs text-slate-500">AP{item.id}</span>
                {item.orderNo && <div className="font-mono text-[10px] text-slate-400">{item.orderNo}</div>}
              </div>
            ),
          },
          {
            key: 'kind',
            title: '操作类型',
            frozen: 'left',
            render: (item) => <StatusBadge tone={KIND_TONE[item.kind] ?? 'slate'}>{KIND_TEXT[item.kind] ?? item.kind}</StatusBadge>,
          },
          {
            key: 'user',
            title: '目标用户',
            render: (item) => (
              <div>
                <div className="font-medium text-slate-950">{item.userNickname || '—'}</div>
                <div className="text-xs text-slate-500">UID {item.userId}{item.userPhone ? ` · ${item.userPhone}` : ''}</div>
              </div>
            ),
          },
          {
            key: 'amount',
            title: '金额（USD）',
            render: (item) => (
              <span className={`font-medium ${Number(item.amount) < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                {formatAmount(Number(item.amount))}
              </span>
            ),
          },
          { key: 'reason', title: '操作原因', render: (item) => <span className="text-xs text-slate-600">{item.reason || '—'}</span> },
          { key: 'applicantName', title: '提交人', render: (item) => item.applicantName || '—' },
          { key: 'createTime', title: '提交时间', render: (item) => item.createTime },
          {
            key: 'status',
            title: '状态',
            render: (item) => (
              <div>
                <StatusBadge tone={STATUS_TONE[item.status] ?? 'slate'}>{STATUS_TEXT[item.status] ?? item.status}</StatusBadge>
                {item.reviewRemark && <div className="mt-1 text-xs text-slate-500">备注：{item.reviewRemark}</div>}
              </div>
            ),
          },
          {
            key: 'review',
            title: '审批人 / 时间',
            render: (item) => (item.status === 'pending' ? <span className="text-slate-400">—</span> : (
              <div>
                <div className="text-slate-700">{item.reviewerName || '—'}</div>
                <div className="text-xs text-slate-500">{item.reviewedAt}</div>
              </div>
            )),
          },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (item) => (
              <div className="flex flex-wrap gap-1">
                <Button className="h-8 px-2 text-xs" onClick={() => setDetail(item)}>明细</Button>
                {item.status === 'pending' && (
                  <>
                    <Button variant="success" className="h-8 px-2 text-xs" onClick={() => { setApproveTarget(item); setRemark(''); setError(''); }}>通过</Button>
                    <Button variant="danger" className="h-8 px-2 text-xs" onClick={() => { setRejectTarget(item); setRemark(''); setError(''); }}>驳回</Button>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />

      {detail && (
        <Modal title={`审批单明细 AP${detail.id}`} onClose={() => setDetail(null)} widthClass="max-w-lg">
          <div className="divide-y divide-slate-100">
            <InfoField label="操作类型" value={<StatusBadge tone={KIND_TONE[detail.kind] ?? 'slate'}>{KIND_TEXT[detail.kind] ?? detail.kind}</StatusBadge>} />
            {detail.orderNo && <InfoField label="关联出金单号" value={<span className="font-mono text-xs">{detail.orderNo}</span>} />}
            <InfoField label="目标用户" value={`${detail.userNickname || '—'}（UID ${detail.userId}${detail.userPhone ? ` · ${detail.userPhone}` : ''}）`} />
            <InfoField label="金额" value={`${formatAmount(Number(detail.amount))} ${detail.currency || 'USD'}`} tone={Number(detail.amount) < 0 ? 'danger' : 'success'} />
            {detail.kind === 'bonus_grant' && (
              <InfoField
                label="入账方式"
                value={detail.entryMode === 'pending' ? '进入待解锁（可取金额达标后自动解锁）' : '直接入账'}
              />
            )}
            <InfoField label="操作原因" value={detail.reason || '—'} />
            {detail.reasonKey && <InfoField label="原因标识（多语言 key）" value={<span className="font-mono text-xs">{detail.reasonKey}</span>} />}
            <InfoField label="提交人" value={detail.applicantName || '—'} />
            <InfoField label="提交时间" value={detail.createTime} />
            <InfoField label="状态" value={<StatusBadge tone={STATUS_TONE[detail.status] ?? 'slate'}>{STATUS_TEXT[detail.status] ?? detail.status}</StatusBadge>} />
            {detail.status !== 'pending' && (
              <>
                <InfoField label="审批人" value={detail.reviewerName || '—'} />
                <InfoField label="审批时间" value={detail.reviewedAt || '—'} />
                {detail.reviewRemark && <InfoField label="审批备注" value={detail.reviewRemark} />}
              </>
            )}
          </div>
        </Modal>
      )}

      {approveTarget && (
        <ConfirmDialog
          title="确认通过审批"
          message={
            <span>
              确认通过「{KIND_TEXT[approveTarget.kind]}」审批单 AP{approveTarget.id}？
              通过后将立即执行：目标用户 UID {approveTarget.userId}，金额 {formatAmount(Number(approveTarget.amount))} USD。
            </span>
          }
          confirmText="确认通过"
          onCancel={() => { setApproveTarget(null); setRemark(''); }}
          onConfirm={submitApprove}
        />
      )}

      {rejectTarget && (
        <Modal
          title={`驳回审批单 AP${rejectTarget.id}`}
          onClose={() => { setRejectTarget(null); setRemark(''); }}
          widthClass="max-w-sm"
          footer={
            <>
              <Button onClick={() => { setRejectTarget(null); setRemark(''); }}>取消</Button>
              <Button variant="danger" disabled={processing} onClick={submitReject}>确认驳回</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <p>
              「{KIND_TEXT[rejectTarget.kind]}」金额 {formatAmount(Number(rejectTarget.amount))} USD
              （UID {rejectTarget.userId}），驳回后该操作不执行，提交人需重新发起。
            </p>
            <div>
              <label className="mb-1 block text-xs text-slate-500">驳回备注（选填，写入操作日志）</label>
              <textarea
                className={`${textareaClass} w-full`}
                rows={3}
                value={remark}
                onChange={(event) => setRemark(event.target.value)}
                placeholder="例如：金额与凭证不符，请核实后重新提交"
              />
            </div>
            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
