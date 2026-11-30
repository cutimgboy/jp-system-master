import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import {
  Button,
  DataTable,
  Modal,
  StatCard,
  StatusBadge,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { WITHDRAWAL_REJECT_REASONS } from '../../constants/fundsRejectReasons';
import { InfoField } from '../user-management/shared';
import { emptyReviewListFilter, reviewInputCls, reviewSelectCls, ReviewListFilter, ReviewListFilterBar } from './shared';
import {
  withdrawStatusText,
  withdrawStatusTone,
  type WithdrawReview,
} from '../../mock/platformData';

type StatusFilter = 'all' | WithdrawReview['status'];

/** ISO 时间 → 本地时区 YYYY-MM-DD HH:mm:ss（解析失败按原样兜底） */
const formatTime = (value?: string | null): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.replace('T', ' ').slice(0, 19);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

/** 大额出金二级审批阈值配置（GET/PUT /admin/reviews/withdrawals/secondary-config） */
interface SecondaryConfig {
  threshold: number;
  enabled: boolean;
}

export function WithdrawReview() {
  const [records, setRecords] = useState<WithdrawReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<WithdrawReview | null>(null);
  const [rejectTarget, setRejectTarget] = useState<WithdrawReview | null>(null);
  const [reason, setReason] = useState('');
  const [customReason, setCustomReason] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  // 筛选：关键词 / 状态 / 时间范围与国籍（后端筛选，AUD-017）
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [listFilter, setListFilter] = useState<ReviewListFilter>({ ...emptyReviewListFilter });
  // 大额出金二级审批阈值：展示 + 编辑
  const [secondaryConfig, setSecondaryConfig] = useState<SecondaryConfig | null>(null);
  const [thresholdEditing, setThresholdEditing] = useState(false);
  const [thresholdInput, setThresholdInput] = useState('');
  const [thresholdSaving, setThresholdSaving] = useState(false);

  useEffect(() => {
    void fetchRecords();
    void fetchSecondaryConfig();
  }, []);

  const fetchSecondaryConfig = async () => {
    try {
      const response = await apiClient.get('/admin/reviews/withdrawals/secondary-config');
      if (isSuccessResponse(response)) {
        setSecondaryConfig(extractData<SecondaryConfig>(response));
      }
    } catch {
      // 配置读取失败不阻塞列表，仅不展示阈值
    }
  };

  const saveThreshold = async () => {
    const value = Number(thresholdInput);
    if (!Number.isFinite(value) || value < 0) {
      setToast({ message: '阈值必须为不小于 0 的金额（0=关闭二级审批）', type: 'error' });
      return;
    }
    setThresholdSaving(true);
    try {
      const response = await apiClient.put('/admin/reviews/withdrawals/secondary-config', { threshold: value });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setSecondaryConfig(extractData<SecondaryConfig>(response));
      setThresholdEditing(false);
      setToast({ message: value > 0 ? `二级审批阈值已更新为 $${value.toLocaleString()}` : '大额出金二级审批已关闭', type: 'success' });
      await fetchRecords();
    } catch (err) {
      setToast({ message: extractMessage(err, '阈值更新失败，请重试'), type: 'error' });
    } finally {
      setThresholdSaving(false);
    }
  };

  // 深链定位：/reviews/withdraw?uid=1006 → 打开该用户的审核记录明细（优先待审核），引导审核人员直达审核页
  useEffect(() => {
    const uid = searchParams.get('uid');
    if (loading || !uid) return;
    const list = records
      .filter((item) => String(item.userId) === uid)
      .sort((a, b) => b.appliedTime.localeCompare(a.appliedTime));
    const target = list.find((item) => item.status === 'pending') ?? list[0];
    if (target) setDetail(target);
    setSearchParams({}, { replace: true });
  }, [loading, records, searchParams, setSearchParams]);

  const fetchRecords = async (filter: ReviewListFilter = listFilter) => {
    setLoading(true);
    try {
      // 出金审核列表：GET /admin/reviews/withdrawals（支持时间范围/国籍筛选）
      const response = await apiClient.get('/admin/reviews/withdrawals', {
        params: {
          startTime: filter.startTime || undefined,
          endTime: filter.endTime || undefined,
          country: filter.country || undefined,
        },
      });
      if (!isSuccessResponse(response)) throw new Error('接口返回失败');
      const payload = extractData<Record<string, any>[]>(response);
      const records = Array.isArray(payload) ? payload : [];
      // 接口字段与页面契约一致（见 withdrawal.service.findAllAdmin），仅规范化申请时间展示
      setRecords(records.map((item): WithdrawReview => ({ ...(item as WithdrawReview), appliedTime: formatTime(item.appliedTime) })));
    } catch {
      setRecords([]); // 接口失败 → 空态，不回退演示数据
    } finally {
      setLoading(false);
    }
  };

  const stats = {
    pending: records.filter((item) => item.status === 'pending').length,
    pendingAmount: records.filter((item) => item.status === 'pending').reduce((sum, item) => sum + item.amount, 0),
    approved: records.filter((item) => item.status === 'approved').length,
    failed: records.filter((item) => item.status === 'frozen_fail').length,
  };

  const filtered = useMemo(
    () =>
      records.filter((item) => {
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        return (
          item.nickname.toLowerCase().includes(text) ||
          String(item.userId).includes(text) ||
          item.cardNumber.toLowerCase().includes(text)
        );
      }),
    [records, keyword, statusFilter],
  );

  const approve = async (record: WithdrawReview) => {
    // 原卡退回校验：退回卡必须与该用户入金使用的 Visa 卡一致
    if (!record.cardMatch) {
      setToast({ message: '退回卡与该用户入金卡不一致，禁止通过；请拒绝并通知用户使用入金原卡申请出金', type: 'error' });
      return;
    }
    // 目标接口：POST /admin/reviews/withdrawals/:id/approve（解冻 + 累计出金 + 流水打款成功）
    try {
      const response = await apiClient.post(`/admin/reviews/withdrawals/${record.id}/approve`);
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: '出金申请已通过审核，进入 OCT 原卡退回打款流程', type: 'success' });
      await fetchRecords();
    } catch (error) {
      setToast({ message: extractMessage(error, '审核失败，请重试'), type: 'error' });
    }
  };

  const submitReject = async () => {
    if (!rejectTarget) return;
    if (!reason.trim()) {
      setError('拒绝原因必填');
      return;
    }
    // 目标接口：POST /admin/reviews/withdrawals/:id/reject { reason }（金额解冻退回账户余额 + 流水退回）
    try {
      const response = await apiClient.post(`/admin/reviews/withdrawals/${rejectTarget.id}/reject`, {
        reason: reason.trim(),
      });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: '出金申请已拒绝，冻结金额解退至账户余额', type: 'warning' });
      setRejectTarget(null);
      await fetchRecords();
    } catch (error) {
      setToast({ message: extractMessage(error, '操作失败，请重试'), type: 'error' });
      setRejectTarget(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
        出入金当前仅支持 Visa 信用卡：出金采用原卡退回（OCT）方式打款至用户入金使用的 Visa 卡，审核时须校验原卡一致性。
        灰度提示：本期不包含正式出金的申请、审核、打款、回执及失败解冻流程，本模块为流程预留，上线前仅支持查看与演练。
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="待审核单数" value={stats.pending.toLocaleString()} tone="yellow" />
        <StatCard label="待审核金额" value={`$${stats.pendingAmount.toLocaleString()}`} tone="yellow" />
        <StatCard label="已通过（待打款）" value={stats.approved.toLocaleString()} tone="green" />
        <StatCard label="失败解冻" value={stats.failed.toLocaleString()} tone="slate" />
      </div>

      {/* 筛选区：与其他列表页一致，独立于表格上方 */}
      <ReviewListFilterBar
        value={listFilter}
        onChange={(filter) => { setListFilter(filter); void fetchRecords(filter); }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${reviewInputCls} w-52`}
          placeholder="搜索昵称 / UID / 卡号"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <select
          className={reviewSelectCls}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
        >
          <option value="all">全部状态</option>
          <option value="pending">申请中</option>
          <option value="approved">汇款中</option>
          <option value="secondary_pending">待二审（审核中）</option>
          <option value="rejected">已拒绝</option>
          <option value="frozen_fail">已拒绝（金额已解冻）</option>
        </select>
        {secondaryConfig && (
          <div className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <span className="text-xs text-slate-500">二级审批阈值</span>
            <span className="text-xs font-medium text-slate-800">
              {secondaryConfig.enabled ? `$${secondaryConfig.threshold.toLocaleString()}` : '关闭'}
            </span>
            <button
              type="button"
              className="text-xs text-blue-600 hover:underline"
              onClick={() => { setThresholdInput(String(secondaryConfig.threshold)); setThresholdEditing(true); }}
            >
              编辑
            </button>
          </div>
        )}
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
        emptyText="当前筛选条件下没有出金申请"
        columns={[
          { key: 'id', title: '申请号', frozen: 'left', render: (item) => <span className="font-mono text-xs text-slate-500">WD{item.id}</span> },
          {
            key: 'user',
            title: '用户',
            frozen: 'left',
            render: (item) => (
              <div>
                <div className="font-medium text-slate-950">{item.nickname}</div>
                <div className="text-xs text-slate-500">UID {item.userId}</div>
              </div>
            ),
          },
          {
            key: 'amount',
            title: '出金金额',
            render: (item) => (
              <div>
                <div className="font-medium text-slate-950">${item.amount.toLocaleString()}</div>
                <div className="text-xs text-slate-500">手续费 ${item.fee} · 到账 ${item.actualAmount.toLocaleString()}</div>
                {item.requireSecondary && <div className="mt-0.5 text-[11px] font-medium text-amber-600">大额 · 需二级审批</div>}
              </div>
            ),
          },
          {
            key: 'card',
            title: '退回卡（Visa）',
            render: (item) => (
              <div>
                <div className="font-mono text-xs text-slate-700">{item.cardNumber}</div>
                <div className="text-xs text-slate-500">{item.cardHolder} · {item.issuer}</div>
              </div>
            ),
          },
          {
            key: 'cardMatch',
            title: '原卡校验',
            render: (item) => (
              <StatusBadge tone={item.cardMatch ? 'green' : 'red'}>{item.cardMatch ? '与入金卡一致' : '与入金卡不一致'}</StatusBadge>
            ),
          },
          { key: 'appliedTime', title: '申请时间', render: (item) => item.appliedTime },
          {
            key: 'status',
            title: '状态',
            render: (item) => (
              <div>
                <StatusBadge tone={withdrawStatusTone[item.status]}>{withdrawStatusText[item.status]}</StatusBadge>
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
                <Button className="h-8 px-2 text-xs" onClick={() => setDetail(item)}>明细</Button>
                {item.status === 'pending' && (
                  <>
                    <Button variant="success" className="h-8 px-2 text-xs" onClick={() => approve(item)}>通过</Button>
                    <Button variant="danger" className="h-8 px-2 text-xs" onClick={() => { setRejectTarget(item); setReason(''); setCustomReason(false); setError(''); }}>拒绝</Button>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />

      {detail && (
        <Modal title={`出金明细 ${detail.orderNo ?? `WD${detail.id}`}`} onClose={() => setDetail(null)} widthClass="max-w-lg">
          <div className="divide-y divide-slate-100">
            <InfoField label="用户" value={`${detail.nickname}（UID ${detail.userId}）`} />
            <InfoField label="出金金额" value={`$${detail.amount.toLocaleString()}`} />
            <InfoField label="手续费" value={`$${detail.fee}`} />
            <InfoField label="实际到账" value={`$${detail.actualAmount.toLocaleString()}`} tone="success" />
            <InfoField
              label="出金方式"
              value={
                <span className="flex items-center gap-2">
                  <StatusBadge tone="violet">Visa 信用卡 · 原卡退回（OCT）</StatusBadge>
                </span>
              }
            />
            <InfoField label="退回卡号" value={detail.cardNumber} />
            <InfoField label="持卡人 / 发卡行" value={`${detail.cardHolder} · ${detail.issuer}`} />
            <InfoField label="收单机构" value={detail.acquirer} />
            <InfoField label="OCT 交易流水号" value={detail.octTxnId ?? '打款后回填'} />
            <InfoField
              label="原卡校验"
              value={
                <StatusBadge tone={detail.cardMatch ? 'green' : 'red'}>
                  {detail.cardMatch ? '退回卡与入金卡一致' : '退回卡与入金卡不一致'}
                </StatusBadge>
              }
            />
            <InfoField label="申请时间" value={detail.appliedTime} />
            <InfoField label="状态" value={withdrawStatusText[detail.status]} />
            {detail.requireSecondary && <InfoField label="二级审批" value="大额出金：一审通过后需二审复核，二审通过才打款出账" />}
            {detail.reason && <InfoField label="原因" value={detail.reason} tone="danger" />}
            {detail.note && <InfoField label="备注" value={detail.note} />}
          </div>
        </Modal>
      )}

      {rejectTarget && (
        <Modal
          title={`拒绝出金 · ${rejectTarget.nickname}（$${rejectTarget.amount.toLocaleString()}，金额解冻退回余额）`}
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
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs text-slate-500">拒绝原因（必填）</label>
                <button
                  type="button"
                  className="text-xs text-blue-600 hover:underline"
                  onClick={() => { setCustomReason((prev) => !prev); setReason(''); }}
                >
                  {customReason ? '改用预设原因' : '自定义原因'}
                </button>
              </div>
              {customReason ? (
                <textarea
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  rows={3}
                  maxLength={255}
                  placeholder="输入自定义拒绝原因，APP 端将按原文展示（预设字典原因则按用户语言多语言展示）"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              ) : (
                <select
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                >
                  <option value="">请选择拒绝原因</option>
                  {WITHDRAWAL_REJECT_REASONS.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                </select>
              )}
              <p className="mt-1 text-[11px] text-slate-400">预设原因按用户语言多语言展示；自定义文案按原文展示。</p>
            </div>
            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>
        </Modal>
      )}

      {thresholdEditing && (
        <Modal
          title="大额出金二级审批阈值"
          onClose={() => setThresholdEditing(false)}
          widthClass="max-w-sm"
          footer={
            <>
              <Button onClick={() => setThresholdEditing(false)}>取消</Button>
              <Button disabled={thresholdSaving} onClick={() => void saveThreshold()}>保存</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <p>出金金额 ≥ 阈值的单据需二级审批：一审通过后进入二审待办，二审通过才打款出账；任一审驳回即解冻终止。</p>
            <div>
              <label className="mb-1 block text-xs text-slate-500">阈值（USD，0 = 关闭二级审批）</label>
              <input
                type="number"
                min={0}
                step="0.01"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                value={thresholdInput}
                onChange={(event) => setThresholdInput(event.target.value)}
                placeholder="例如 1000"
              />
            </div>
            <p className="text-xs text-slate-400">阈值调整不追溯已提交的单据（下单时按当次阈值固化标记）。</p>
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
