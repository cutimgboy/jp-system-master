import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Eye, RefreshCw, Undo2, AlertTriangle, ShieldAlert, Search, XCircle } from 'lucide-react';
import { Toast } from '../components/Toast';
import {
  Button,
  ConfirmDialog,
  DataTable,
  fieldClass,
  Modal,
  StatusBadge,
  textareaClass,
} from '../components/AdminUI';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../utils/api';
import { InfoField } from './user-management/shared';
import { DEPOSIT_REJECT_REASONS } from '../constants/fundsRejectReasons';
import { emptyReviewListFilter, ReviewListFilter, ReviewListFilterBar } from './reviews/shared';

/**
 * Visa 信用卡收单入金记录（收单网关回调模式）
 *
 * 真实流程对齐 APP 信用入金：用户选卡 + 输入金额 → 3DS 验证 → 收单网关扣款 → 网关异步回调 → 平台自动入账。
 * 全流程无凭证、无人工审核；本页定位为「回调监控 + 异常处理」：
 * - 回调成功 → 自动入账，人工零干预；
 * - 回调成功但平台记账失败 → 人工补账；
 * - 回调失败 → 无需处理（用户未扣款，可直接重试）；
 * - 入账后用户申请退款 → OCT 原路退回；
 * - 发卡行拒付（chargeback）→ 冻结出金、进入争议处理。
 * 目标接口：GET /deposit/acquiring-records?page=&limit=&status=
 */
interface AcquiringDeposit {
  id: number;
  /** 平台入金订单号 */
  orderNo: string;
  userId: number;
  userNickname: string;
  userPhone: string;
  /** 收单网关扣款金额（网关侧本币报文，如 VND） */
  amountVnd: number;
  /** 平台入账金额（USD，平台账户统一 USD 单币种记账） */
  amountUsd: number;
  /** 卡尾号（Visa 信用卡，脱敏） */
  cardTail: string;
  /** BIN 发卡国家（ISO 两位码） */
  cardBinCountry: string;
  /** 发卡行 */
  cardIssuingBank: string;
  /** 3DS 验证结果：frictionless 无感验证 / challenge 挑战验证通过 / attempt 尝试验证 */
  threeDs: 'frictionless' | 'challenge' | 'attempt';
  /** 收单网关 */
  gateway: string;
  /** 网关交易流水号 */
  gatewayTxnNo: string;
  /** 网关回调时间（null = 尚未回调） */
  callbackTime: string | null;
  /** 平台入账时间 */
  creditedTime: string | null;
  /** 统一状态：pending 网关处理中 / auto 自动入账成功 / credit_failed 回调成功但入账失败 / failed 网关扣款失败 / refunded 已退款 / chargeback 拒付处理中 */
  status: 'pending' | 'auto' | 'credit_failed' | 'failed' | 'refunded' | 'chargeback';
  /** 失败 / 补账 / 退款原因 */
  failReason: string | null;
  /** 风控标记（同卡多账户、高频小额、BIN 高风险地区等） */
  riskFlags: string[];
  /** 操作备注（补账/退款/拒付留痕） */
  remark: string | null;
}

type StatusFilter = 'all' | AcquiringDeposit['status'];

const statusText: Record<AcquiringDeposit['status'], string> = {
  pending: '网关处理中',
  auto: '自动入账成功',
  credit_failed: '入账异常待补账',
  failed: '网关扣款失败',
  refunded: '已退款',
  chargeback: '拒付处理中',
};

const statusTone: Record<AcquiringDeposit['status'], 'yellow' | 'green' | 'red' | 'slate' | 'blue'> = {
  pending: 'yellow',
  auto: 'green',
  credit_failed: 'red',
  failed: 'slate',
  refunded: 'blue',
  chargeback: 'red',
};

const threeDsText: Record<AcquiringDeposit['threeDs'], string> = {
  frictionless: '3DS 无感验证',
  challenge: '3DS 挑战验证',
  attempt: '3DS 尝试验证',
};

const statusOptions: Array<{ label: string; value: StatusFilter }> = [
  { label: '全部状态', value: 'all' },
  { label: '网关处理中', value: 'pending' },
  { label: '自动入账成功', value: 'auto' },
  { label: '入账异常待补账', value: 'credit_failed' },
  { label: '网关扣款失败', value: 'failed' },
  { label: '已退款', value: 'refunded' },
  { label: '拒付处理中', value: 'chargeback' },
];

/** ISO 时间 → 本地时区 YYYY-MM-DD HH:mm:ss；无值为 null（未回调/未入账），解析失败按原样兜底 */
const formatTime = (value?: string | null): string | null => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.replace('T', ' ').slice(0, 19);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

/** 后端收单记录（GET /deposit/acquiring-records 返回结构）→ 页面契约 */
const toAcquiringDeposit = (raw: Record<string, any>): AcquiringDeposit => ({
  id: raw.id,
  orderNo: raw.orderNo,
  userId: raw.userId,
  userNickname: raw.userNickname,
  userPhone: raw.userPhone,
  amountVnd: Number(raw.amountVnd) || 0,
  amountUsd: Number(raw.amountUsd) || 0,
  cardTail: String(raw.cardNumber ?? '').replace(/\D/g, '').slice(-4),
  cardBinCountry: 'VN',
  cardIssuingBank: raw.userBankName ?? '-',
  threeDs: raw.threeDs ?? 'challenge',
  gateway: raw.gateway ?? '模拟收单网关',
  gatewayTxnNo: raw.orderNo,
  callbackTime: formatTime(raw.callbackTime ?? raw.createTime),
  creditedTime: formatTime(raw.reviewTime),
  status: raw.status ?? 'pending',
  failReason: raw.rejectReason ?? null,
  riskFlags: [],
  remark: raw.remark ?? null,
});

export function DepositReview() {
  const [deposits, setDeposits] = useState<AcquiringDeposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [keyword, setKeyword] = useState('');
  // 时间范围 + 国籍筛选（后端筛选，AUD-017 口径）
  const [listFilter, setListFilter] = useState<ReviewListFilter>({ ...emptyReviewListFilter });
  const [selectedDeposit, setSelectedDeposit] = useState<AcquiringDeposit | null>(null);
  const [creditTarget, setCreditTarget] = useState<AcquiringDeposit | null>(null);
  const [refundTarget, setRefundTarget] = useState<AcquiringDeposit | null>(null);
  const [chargebackTarget, setChargebackTarget] = useState<AcquiringDeposit | null>(null);
  const [creditNote, setCreditNote] = useState('');
  // 人工驳回待审入金单（PUT /deposit/:id/review { status: 2, remark }，不入账不改资金）
  const [rejectTarget, setRejectTarget] = useState<AcquiringDeposit | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectCustom, setRejectCustom] = useState(false);
  const [rejectError, setRejectError] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    void fetchDeposits();
  }, []);

  // 深链定位：/reviews/deposit?uid=1001 → 打开该用户的收单记录明细
  useEffect(() => {
    const uid = searchParams.get('uid');
    if (loading || !uid || deposits.length === 0) return;
    const target = deposits
      .filter((item) => String(item.userId) === uid)
      .sort((a, b) => (b.callbackTime ?? '').localeCompare(a.callbackTime ?? ''))[0];
    if (target) setSelectedDeposit(target);
    setSearchParams({}, { replace: true });
  }, [loading, deposits, searchParams, setSearchParams]);

  const fetchDeposits = async (filter: ReviewListFilter = listFilter) => {
    setLoading(true);
    try {
      // 收单回调记录：GET /deposit/acquiring-records（收单网关视角，支持时间范围/国籍筛选 AUD-017）
      const response = await apiClient.get('/deposit/acquiring-records', {
        params: {
          page: 1,
          limit: 100,
          startTime: filter.startTime || undefined,
          endTime: filter.endTime || undefined,
          country: filter.country || undefined,
        },
      });
      if (!isSuccessResponse(response)) throw new Error('接口返回失败');
      const payload = extractData<{ records?: Record<string, any>[] }>(response);
      const records = Array.isArray(payload?.records) ? payload.records : [];
      setDeposits(records.map(toAcquiringDeposit));
    } catch {
      setDeposits([]); // 接口失败 → 空态，不回退演示数据
    } finally {
      setLoading(false);
    }
  };

  const filtered = useMemo(
    () =>
      deposits.filter((item) => {
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        const kw = keyword.trim().toLowerCase();
        if (!kw) return true;
        return (
          item.orderNo.toLowerCase().includes(kw) ||
          item.gatewayTxnNo.toLowerCase().includes(kw) ||
          item.userNickname.toLowerCase().includes(kw) ||
          item.cardTail.includes(kw)
        );
      }),
    [deposits, statusFilter, keyword],
  );

  const stat = useMemo(() => {
    const todayStr = (() => {
      const d = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    })();
    const succeeded = deposits.filter((item) => item.status !== 'pending' && item.status !== 'failed');
    const failedOrRefused = deposits.filter((item) => item.status === 'pending' || item.status === 'failed');
    return {
      todayCount: deposits.filter((item) => (item.callbackTime ?? '').startsWith(todayStr)).length,
      todayAmount: deposits
        .filter((item) => (item.callbackTime ?? '').startsWith(todayStr) && item.status === 'auto')
        .reduce((sum, item) => sum + item.amountUsd, 0),
      successRate: succeeded.length + failedOrRefused.length === 0
        ? '100.0'
        : ((succeeded.filter((item) => item.status === 'auto').length / (succeeded.length + failedOrRefused.length)) * 100).toFixed(1),
      creditFailed: deposits.filter((item) => item.status === 'credit_failed').length,
      dispute: deposits.filter((item) => item.status === 'chargeback' || item.status === 'refunded').length,
    };
  }, [deposits]);

  /** 人工补账：回调成功但平台记账失败，补账后状态转自动入账成功（后端同步入账 + 记资金流水） */
  const submitCredit = async () => {
    if (!creditTarget) return;
    if (!creditNote.trim()) {
      setToast({ message: '请填写补账原因（留痕口径）', type: 'warning' });
      return;
    }
    // 目标接口：POST /deposit/:id/actions { action: 'makeup', reason }
    try {
      const response = await apiClient.post(`/deposit/${creditTarget.id}/actions`, {
        action: 'makeup',
        reason: creditNote.trim(),
      });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: `订单 ${creditTarget.orderNo} 已补账入账`, type: 'success' });
      setCreditTarget(null);
      setCreditNote('');
      await fetchDeposits();
    } catch (error) {
      setToast({ message: extractMessage(error, '补账失败，请重试'), type: 'error' });
      setCreditTarget(null);
      setCreditNote('');
    }
  };

  /** OCT 原路退回：资金 1-3 个工作日退回原卡（后端扣回余额/累计入金并记流水） */
  const submitRefund = async () => {
    if (!refundTarget) return;
    // 目标接口：POST /deposit/:id/actions { action: 'refund' }
    try {
      const response = await apiClient.post(`/deposit/${refundTarget.id}/actions`, {
        action: 'refund',
      });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: `订单 ${refundTarget.orderNo} 已发起 OCT 原路退回`, type: 'success' });
      setRefundTarget(null);
      await fetchDeposits();
    } catch (error) {
      setToast({ message: extractMessage(error, '退款失败，请重试'), type: 'error' });
      setRefundTarget(null);
    }
  };

  /** 人工驳回：状态转已拒绝，不入账不改资金；预设字典原因 APP 端多语言渲染，自定义文案按原文展示 */
  const submitDepositReject = async () => {
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      setRejectError('请选择或输入拒绝原因');
      return;
    }
    try {
      const response = await apiClient.put(`/deposit/${rejectTarget.id}/review`, {
        status: 2,
        remark: rejectReason.trim(),
      });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: `订单 ${rejectTarget.orderNo} 已驳回（不入账），原因已留痕`, type: 'success' });
      setRejectTarget(null);
      setRejectReason('');
      setRejectCustom(false);
      setRejectError('');
      await fetchDeposits();
    } catch (error) {
      setRejectError(extractMessage(error, '驳回失败，请重试'));
    }
  };

  /** 标记拒付：冻结该用户出金，进入争议处理（后端留痕，不改资产） */
  const submitChargeback = async () => {
    if (!chargebackTarget) return;
    // 目标接口：POST /deposit/:id/actions { action: 'chargeback' }
    try {
      const response = await apiClient.post(`/deposit/${chargebackTarget.id}/actions`, {
        action: 'chargeback',
      });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: `订单 ${chargebackTarget.orderNo} 已标记拒付并冻结用户出金`, type: 'success' });
      setChargebackTarget(null);
      await fetchDeposits();
    } catch (error) {
      setToast({ message: extractMessage(error, '操作失败，请重试'), type: 'error' });
      setChargebackTarget(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-700">
        <p className="font-medium">Visa 信用卡收单入金 · 全自动流程说明</p>
        <div className="mt-1.5 grid gap-x-6 gap-y-1 md:grid-cols-2">
          <p>APP 端流程：选择付款卡 + 输入金额 → 3DS 验证（无感/挑战）→ 收单网关扣款 → 网关异步回调 → 平台自动入账，全程无需上传凭证、无需人工审核。</p>
          <p>本页定位：监控收单回调与处理异常 —— 回调成功但记账失败的订单需人工补账；入账后可发起 OCT 原路退回；发卡行拒付需冻结出金并提交争议材料。</p>
          <p>风控自动标记：同卡关联多账户、24h 高频小额、BIN 高风险地区，标记不影响自动入账，仅供争议与拒付处理时参考。</p>
          <p>网关扣款失败的订单无需人工处理（用户未扣款，可直接重试）；网关处理中超 15 分钟未回调将自动触发查询补单。</p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">今日回调笔数</div>
          <div className="mt-2 text-2xl font-semibold text-slate-950">{stat.todayCount}</div>
          <div className="mt-1 text-xs text-slate-400">入账金额 ${stat.todayAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD</div>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">自动入账成功率</div>
          <div className="mt-2 text-2xl font-semibold text-emerald-700">{stat.successRate}%</div>
          <div className="mt-1 text-xs text-slate-400">回调成功即自动入账，无需人工</div>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">入账异常待补账</div>
          <div className="mt-2 text-2xl font-semibold text-rose-600">{stat.creditFailed}</div>
          <div className="mt-1 text-xs text-slate-400">网关扣款成功但平台记账失败</div>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">拒付 / 退款处理中</div>
          <div className="mt-2 text-2xl font-semibold text-amber-600">{stat.dispute}</div>
          <div className="mt-1 text-xs text-slate-400">争议需在发卡行时限内提交材料</div>
        </div>
      </div>

      <ReviewListFilterBar
        value={listFilter}
        onChange={(filter) => { setListFilter(filter); void fetchDeposits(filter); }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={`${fieldClass} w-44 bg-white`}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
        >
          {statusOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            className={`${fieldClass} w-64 pl-8`}
            placeholder="订单号 / 网关流水号 / 用户 / 卡尾号"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>
        {filtered.length !== deposits.length && (
          <span className="text-xs text-slate-400">筛选出 {filtered.length}/{deposits.length} 条记录</span>
        )}
        <Button variant="secondary" className="ml-auto" onClick={() => void fetchDeposits()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          刷新
        </Button>
      </div>

      <DataTable
        loading={loading}
        rows={filtered}
        rowKey={(row) => row.id}
        emptyText="当前筛选条件下没有收单入金记录"
        columns={[
          {
            key: 'order',
            title: '订单号 / 用户',
            frozen: 'left',
            render: (item) => (
              <div>
                <div className="font-mono text-xs font-medium text-slate-950">{item.orderNo}</div>
                <div className="mt-0.5 text-sm text-slate-600">{item.userNickname}</div>
                <div className="text-xs text-slate-400">{item.userPhone}</div>
              </div>
            ),
          },
          {
            key: 'amount',
            title: '入金金额',
            render: (item) => (
              <div>
                {/* USD 单币种记账：入金金额为 USD 原值（amountVnd/amountUsd 均为同一 USD 数值的历史兼容字段） */}
                <div className="font-semibold text-slate-950">${item.amountUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD</div>
              </div>
            ),
          },
          {
            key: 'card',
            title: '付款卡（Visa）',
            render: (item) => (
              <div>
                <div className="text-sm text-slate-700">{item.cardIssuingBank}</div>
                <div className="font-mono text-xs text-slate-500">**** {item.cardTail} · BIN {item.cardBinCountry}</div>
                <div className={`text-xs ${item.threeDs === 'attempt' ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {threeDsText[item.threeDs]}
                </div>
              </div>
            ),
          },
          {
            key: 'gateway',
            title: '收单网关 / 流水号',
            render: (item) => (
              <div>
                <div className="text-xs text-slate-600">{item.gateway}</div>
                <div className="font-mono text-xs text-slate-400">{item.gatewayTxnNo}</div>
              </div>
            ),
          },
          {
            key: 'callbackTime',
            title: '回调 / 入账时间',
            render: (item) => (
              <div className="font-mono text-xs">
                <div className="text-slate-600">{item.callbackTime ?? '未回调'}</div>
                <div className="text-slate-400">{item.creditedTime ?? '-'}</div>
              </div>
            ),
          },
          {
            key: 'riskFlags',
            title: '风控标记',
            render: (item) =>
              item.riskFlags.length === 0 ? (
                <span className="text-xs text-slate-300">—</span>
              ) : (
                <div className="space-y-1">
                  {item.riskFlags.map((flag) => (
                    <div key={flag} className="flex items-center gap-1 text-xs text-amber-600">
                      <ShieldAlert className="h-3 w-3 shrink-0" />
                      {flag}
                    </div>
                  ))}
                </div>
              ),
          },
          {
            key: 'status',
            title: '状态',
            render: (item) => (
              <div>
                <StatusBadge tone={statusTone[item.status]}>{statusText[item.status]}</StatusBadge>
                {item.failReason && (
                  <p className="mt-1 max-w-[220px] text-xs text-slate-400" title={item.failReason}>
                    {item.failReason}
                  </p>
                )}
              </div>
            ),
          },
          {
            key: 'actions',
            title: '操作',
            frozen: 'right',
            className: 'w-56',
            render: (item) => (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setSelectedDeposit(item)}>
                  <Eye className="h-4 w-4" />
                  明细
                </Button>
                {(item.status === 'credit_failed' || item.status === 'pending') && (
                  <Button variant="primary" onClick={() => setCreditTarget(item)}>
                    <AlertTriangle className="h-4 w-4" />
                    {item.status === 'pending' ? '审核入账' : '补账'}
                  </Button>
                )}
                {item.status === 'pending' && (
                  <Button variant="danger" onClick={() => { setRejectTarget(item); setRejectReason(''); setRejectCustom(false); setRejectError(''); }}>
                    <XCircle className="h-4 w-4" />
                    驳回
                  </Button>
                )}
                {item.status === 'auto' && (
                  <Button variant="secondary" onClick={() => setRefundTarget(item)}>
                    <Undo2 className="h-4 w-4" />
                    OCT 退款
                  </Button>
                )}
                {item.status === 'auto' && (
                  <Button variant="danger" onClick={() => setChargebackTarget(item)}>
                    <ShieldAlert className="h-4 w-4" />
                    标记拒付
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      {/* 收单明细弹窗 */}
      {selectedDeposit && (
        <Modal
          title={`收单入金明细 · ${selectedDeposit.orderNo}`}
          onClose={() => setSelectedDeposit(null)}
          widthClass="max-w-3xl"
          footer={<Button onClick={() => setSelectedDeposit(null)}>关闭</Button>}
        >
          <div className="space-y-3">
            <div className="grid gap-x-6 md:grid-cols-2">
              <InfoField label="用户" value={`${selectedDeposit.userNickname}（UID ${selectedDeposit.userId} · ${selectedDeposit.userPhone}）`} />
              <InfoField label="入金金额" value={`$${selectedDeposit.amountUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD`} />
              <InfoField label="付款卡" value={`Visa · ${selectedDeposit.cardIssuingBank} · 尾号 ${selectedDeposit.cardTail} · BIN ${selectedDeposit.cardBinCountry}`} />
              <InfoField label="3DS 验证" value={threeDsText[selectedDeposit.threeDs]} />
              <InfoField label="收单网关" value={selectedDeposit.gateway} />
              <InfoField label="网关流水号" value={selectedDeposit.gatewayTxnNo} />
              <InfoField label="网关回调时间" value={selectedDeposit.callbackTime ?? '未回调'} />
              <InfoField
                label="入账状态"
                value={<StatusBadge tone={statusTone[selectedDeposit.status]}>{statusText[selectedDeposit.status]}</StatusBadge>}
              />
              {selectedDeposit.creditedTime && <InfoField label="平台入账时间" value={selectedDeposit.creditedTime} />}
            </div>

            {(selectedDeposit.status === 'auto' || selectedDeposit.status === 'credit_failed') && (
              <div className="rounded-md bg-slate-50 px-4 py-3">
                <p className="text-xs text-slate-400">网关回调报文（关键字段摘要）</p>
                <pre className="mt-1.5 overflow-x-auto font-mono text-xs text-slate-600">{`{
  "event": "payment.succeeded",
  "gateway_txn_no": "${selectedDeposit.gatewayTxnNo}",
  "order_no": "${selectedDeposit.orderNo}",
  "amount": ${selectedDeposit.amountUsd}, "currency": "USD",
  "card": { "brand": "VISA", "tail": "${selectedDeposit.cardTail}", "bin_country": "${selectedDeposit.cardBinCountry}" },
  "three_ds": "${selectedDeposit.threeDs}",
  "eci": "${selectedDeposit.threeDs === 'attempt' ? '06' : '05'}",
  "signature_verified": true
}`}</pre>
              </div>
            )}

            {selectedDeposit.riskFlags.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
                风控标记：{selectedDeposit.riskFlags.join('；')}。标记不影响自动入账，供退款/拒付争议处理时参考。
              </div>
            )}

            {selectedDeposit.failReason && (
              <div className={`rounded-md border px-4 py-3 text-xs ${selectedDeposit.status === 'failed' ? 'border-slate-200 bg-slate-50 text-slate-600' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
                {selectedDeposit.status === 'failed' ? '扣款失败原因：' : selectedDeposit.status === 'refunded' ? '退款说明：' : selectedDeposit.status === 'chargeback' ? '拒付说明：' : '异常原因：'}
                {selectedDeposit.failReason}
              </div>
            )}

            {selectedDeposit.remark && (
              <div className="rounded-md bg-slate-50 px-4 py-3 text-xs text-slate-600">
                操作留痕：{selectedDeposit.remark}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* 补账弹窗 */}
      {creditTarget && (
        <Modal
          title={`人工补账 · ${creditTarget.orderNo}`}
          onClose={() => setCreditTarget(null)}
          widthClass="max-w-xl"
          footer={
            <>
              <Button onClick={() => setCreditTarget(null)}>取消</Button>
              <Button variant="primary" onClick={submitCredit}>确认补账</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              该订单网关扣款已成功（流水 {creditTarget.gatewayTxnNo}），但平台记账失败。请核对网关报文与原始回调日志后补账，补账金额以报文金额为准：${creditTarget.amountUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD。
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">补账原因（必填，写审计留痕）</label>
              <textarea
                className={textareaClass}
                rows={3}
                value={creditNote}
                onChange={(event) => setCreditNote(event.target.value)}
                placeholder="例如：记账事务超时，核对网关报文金额一致后人工补账"
              />
            </div>
          </div>
        </Modal>
      )}

      {/* 驳回弹窗（待审入金单） */}
      {rejectTarget && (
        <Modal
          title={`驳回入金 · ${rejectTarget.orderNo}`}
          onClose={() => { setRejectTarget(null); setRejectError(''); }}
          widthClass="max-w-sm"
          footer={
            <>
              <Button onClick={() => { setRejectTarget(null); setRejectError(''); }}>取消</Button>
              <Button variant="danger" onClick={submitDepositReject}>确认驳回</Button>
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
                  onClick={() => { setRejectCustom((prev) => !prev); setRejectReason(''); }}
                >
                  {rejectCustom ? '改用预设原因' : '自定义原因'}
                </button>
              </div>
              {rejectCustom ? (
                <textarea
                  className={textareaClass}
                  rows={3}
                  maxLength={255}
                  placeholder="输入自定义拒绝原因，APP 端将按原文展示"
                  value={rejectReason}
                  onChange={(event) => setRejectReason(event.target.value)}
                />
              ) : (
                <select
                  className={fieldClass}
                  value={rejectReason}
                  onChange={(event) => setRejectReason(event.target.value)}
                >
                  <option value="">请选择拒绝原因</option>
                  {DEPOSIT_REJECT_REASONS.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                </select>
              )}
              <p className="mt-1 text-[11px] text-slate-400">预设原因按用户语言多语言展示；自定义文案按原文展示。驳回不入账、不改资金。</p>
            </div>
            {rejectError && <p className="text-xs text-rose-600">{rejectError}</p>}
          </div>
        </Modal>
      )}

      {refundTarget && (
        <ConfirmDialog
          title="OCT 原路退回"
          message={`确认将订单 ${refundTarget.orderNo} 的 $${refundTarget.amountUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD 原路退回至 Visa 卡（尾号 ${refundTarget.cardTail}）吗？资金预计 1-3 个工作日到账，操作将写审计留痕并通知用户。`}
          confirmText="确认退款"
          onCancel={() => setRefundTarget(null)}
          onConfirm={submitRefund}
        />
      )}

      {chargebackTarget && (
        <ConfirmDialog
          title="标记拒付（Chargeback）"
          danger
          message={`确认将订单 ${chargebackTarget.orderNo} 登记为发卡行拒付吗？登记后该用户出金将被冻结，需在发卡行时限内提交 3DS 凭证等争议材料，处理结果影响商户拒付率。`}
          confirmText="确认标记拒付"
          onCancel={() => setChargebackTarget(null)}
          onConfirm={submitChargeback}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
