import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, DataTable, Modal, Pagination, StatusBadge } from '../../components/AdminUI';
import { InfoField } from '../user-management/shared';
import { apiClient, extractData, isSuccessResponse } from '../../utils/api';
import {
  depositApplyStatusText,
  depositApplyStatusTone,
  formatLocalApprox,
  formatUsdPrimary,
  type MockDepositRecord,
  type MockUser,
  type MockWithdrawRecord,
} from '../../mock/userManagement';

/** 本地时区当日（YYYY-MM-DD） */
const TODAY = (() => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
})();

/** ISO 时间 → 本地时区 YYYY-MM-DD HH:mm:ss（供时间范围筛选与展示；解析失败按原样兜底） */
const formatTime = (value?: string | null): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.replace('T', ' ').slice(0, 19);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

interface FundRecord {
  key: string;
  type: 'deposit' | 'withdraw';
  userId: number;
  /** 申请金额（USD，平台账户统一 USD 单币种记账） */
  amount: number;
  /** 最终入账金额（USD，仅已入账入金有值；出金不涉及） */
  creditedUsd: number | null;
  /** 出金手续费（USD，仅出金有值） */
  feeUsd: number | null;
  /** 实际打款金额（USD = 出金金额 - 手续费，仅审核通过/已打款有值） */
  actualUsd: number | null;
  bank: string;
  status: number;
  remark: string | null;
  createTime: string;
  /** 原始申请单（详情弹窗展示付款卡 / 收单信息用） */
  raw: MockDepositRecord | MockWithdrawRecord;
}

const typeText: Record<FundRecord['type'], string> = { deposit: '入金', withdraw: '出金' };

/** 出金状态（OCT 原路退回口径，与 userManagement.withdrawStatusText 文案对齐） */
const withdrawStatus: Record<number, { text: string; tone: 'yellow' | 'green' | 'red' | 'slate' | 'blue' }> = {
  0: { text: '申请中', tone: 'yellow' },
  1: { text: '审核通过·OCT 处理中', tone: 'blue' },
  2: { text: 'OCT 打款成功', tone: 'green' },
  3: { text: '已拒绝', tone: 'red' },
  4: { text: '打款失败（金额已解冻）', tone: 'red' },
};

const statusMeta = (r: FundRecord) =>
  r.type === 'deposit'
    ? { text: depositApplyStatusText[r.status as MockDepositRecord['status']], tone: depositApplyStatusTone[r.status as MockDepositRecord['status']] }
    : withdrawStatus[r.status];

type TimeRange = 'all' | 'today' | '7d' | '30d';

const timeRangeOptions: Array<{ label: string; value: TimeRange }> = [
  { label: '全部时间', value: 'all' },
  { label: '今日', value: 'today' },
  { label: '近 7 天', value: '7d' },
  { label: '近 30 天', value: '30d' },
];

/** 演示口径：以 TODAY 为基准日；接口就绪后由服务端按时间范围查询 */
const withinTimeRange = (time: string, range: TimeRange): boolean => {
  if (range === 'all') return true;
  if (range === 'today') return time.startsWith(TODAY);
  const days = range === '7d' ? 7 : 30;
  const t = new Date(time.replace(' ', 'T')).getTime();
  const base = new Date(`${TODAY}T23:59:59`).getTime();
  return base - t <= days * 86400000;
};

/** 入金实体（GET /deposit/all）→ 收单回调口径 MockDepositRecord：状态 0待审核→0 / 1入账→2 / 2拒绝→3 / 3退款→4 / 4拒付→5 */
const toMockDeposit = (raw: Record<string, any>): MockDepositRecord => {
  const statusMap: Record<number, MockDepositRecord['status']> = { 0: 0, 1: 2, 2: 3, 3: 4, 4: 5 };
  const status = statusMap[Number(raw.status)] ?? 0;
  const amount = Number(raw.amount) || 0;
  return {
    id: raw.id,
    userId: raw.userId,
    orderNo: raw.orderNo ?? null,
    amount,
    bankName: raw.userBankName ?? '',
    accountName: raw.userAccountName ?? '',
    accountNumber: raw.userAccountNumber ?? '',
    channel: 'visa' as const,
    acquirer: '模拟收单网关',
    acquirerTxnId: `APY${String(raw.id).padStart(10, '0')}`,
    threeDs: true,
    binCountry: 'VN',
    status,
    creditedUsd: status === 2 ? Math.round(amount * 100) / 100 : null,
    reviewerId: raw.reviewerId ?? null,
    reviewTime: formatTime(raw.reviewTime),
    remark: raw.remark ?? null,
    createTime: formatTime(raw.createTime),
  };
};

/** 出金审核 DTO（GET /admin/reviews/withdrawals）→ OCT 原路退回口径 MockWithdrawRecord */
const toMockWithdraw = (raw: Record<string, any>): MockWithdrawRecord => {
  const statusMap: Record<string, MockWithdrawRecord['status']> = { pending: 0, approved: 2, rejected: 3, frozen_fail: 4 };
  return {
    id: raw.id,
    userId: raw.userId,
    orderNo: raw.orderNo ?? null,
    amount: Number(raw.amount) || 0,
    bankName: raw.issuer ?? '',
    accountName: raw.cardHolder ?? '',
    accountNumber: raw.cardNumber ?? '',
    status: statusMap[raw.status] ?? 0,
    feeUsd: Number(raw.fee) || 0,
    reviewerId: raw.reviewerId ?? null,
    reviewTime: formatTime(raw.appliedTime),
    remark: raw.reason ?? raw.note ?? null,
    createTime: formatTime(raw.createTime ?? raw.appliedTime),
  };
};

function AmountCell({ vnd, nationality }: { vnd: number; nationality?: string | null }) {
  const local = formatLocalApprox(vnd, nationality);
  return (
    <div>
      <div className="font-medium text-slate-800">{formatUsdPrimary(vnd)}</div>
      {local && <div className="text-xs text-slate-500">{local}</div>}
    </div>
  );
}

function SummaryCard({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3">
      <div className="mb-1.5 inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
        {label}
      </div>
      <div className="text-base font-semibold text-slate-950">
        {value}
        {unit && <span className="ml-1 text-xs font-normal text-slate-500">{unit}</span>}
      </div>
    </div>
  );
}

export function DepositWithdrawRecords() {
  const navigate = useNavigate();
  const [typeFilter, setTypeFilter] = useState<'all' | 'deposit' | 'withdraw'>('all');
  // 筛选值格式：all | deposit-<status> | withdraw-<status>
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [pendingOnly, setPendingOnly] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [detail, setDetail] = useState<FundRecord | null>(null);
  // 入金/出金记录初始为空列表：接口失败保持空态，绝不回退本地演示数据
  const [depositSource, setDepositSource] = useState<MockDepositRecord[]>([]);
  const [withdrawSource, setWithdrawSource] = useState<MockWithdrawRecord[]>([]);
  // 用户映射初始为空目录：昵称/国籍按 GET /admin/users 实时拉取，未命中显示 UID 兜底（不回退 mock）
  const [userSource, setUserSource] = useState<MockUser[]>([]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        // 真实数据源：入金 GET /deposit/all、出金 GET /admin/reviews/withdrawals、用户 GET /admin/users
        const [depositRes, withdrawRes, userRes] = await Promise.all([
          apiClient.get('/deposit/all', { params: { page: 1, limit: 100 } }),
          apiClient.get('/admin/reviews/withdrawals'),
          apiClient.get('/admin/users', { params: { page: 1, limit: 100 } }),
        ]);
        if (!isSuccessResponse(depositRes) || !isSuccessResponse(withdrawRes)) {
          throw new Error('接口返回失败');
        }
        if (!mounted) return;
        const depositPayload = extractData<{ records?: Record<string, any>[] }>(depositRes);
        const withdrawPayload = extractData<Record<string, any>[]>(withdrawRes);
        const userPayload = extractData<{ records?: MockUser[] }>(userRes);
        const depositList = Array.isArray(depositPayload?.records) ? depositPayload.records : [];
        const withdrawList = Array.isArray(withdrawPayload) ? withdrawPayload : [];
        setDepositSource(depositList.map((item) => toMockDeposit(item)));
        setWithdrawSource(withdrawList.map((item) => toMockWithdraw(item)));
        if (Array.isArray(userPayload?.records) && userPayload.records.length) {
          setUserSource(userPayload.records);
        }
      } catch {
        if (!mounted) return;
        // 接口失败 → 空态，不回退演示数据
        setDepositSource([]);
        setWithdrawSource([]);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const userById = useMemo(() => new Map(userSource.map((u) => [u.id, u])), [userSource]);

  // 入金记录取自收单入金单（网关回调口径，无凭证无人工审核），出金记录取自出金申请单（OCT 原路退回）
  const records: FundRecord[] = useMemo(() => {
    const deposits: FundRecord[] = depositSource.map((item) => ({
      key: item.orderNo ?? `D${item.id}`,
      type: 'deposit',
      userId: item.userId,
      amount: item.amount,
      // 最终入账金额仅「自动入账成功」（status 2）有值
      creditedUsd: item.status === 2 ? item.creditedUsd ?? item.amount : null,
      feeUsd: null,
      actualUsd: null,
      bank: item.bankName,
      status: item.status,
      remark: item.remark,
      createTime: item.createTime,
      raw: item,
    }));
    const withdraws: FundRecord[] = withdrawSource.map((item) => ({
      key: item.orderNo ?? `W${item.id}`,
      type: 'withdraw',
      userId: item.userId,
      amount: item.amount,
      creditedUsd: null,
      feeUsd: item.feeUsd,
      actualUsd: item.status === 1 || item.status === 2 ? item.amount - item.feeUsd : null,
      bank: item.bankName,
      status: item.status,
      remark: item.remark,
      createTime: item.createTime,
      raw: item,
    }));
    return [...deposits, ...withdraws].sort((a, b) => (a.createTime < b.createTime ? 1 : -1));
  }, [depositSource, withdrawSource]);

  const summary = useMemo(() => {
    const deposits = records.filter((r) => r.type === 'deposit');
    const withdraws = records.filter((r) => r.type === 'withdraw');
    const todayDeposits = deposits.filter((r) => r.createTime.startsWith(TODAY));
    const todayWithdraws = withdraws.filter((r) => r.createTime.startsWith(TODAY));
    // 累计入金以「自动入账成功」（收单回调完成入账，status 2）为准
    const totalDepositUsd = deposits
      .filter((r) => r.status === 2)
      .reduce((s, r) => s + r.amount, 0);
    // 累计出金以审核通过（含 OCT 打款完成）为准
    const totalWithdrawUsd = withdraws
      .filter((r) => r.status === 1 || r.status === 2)
      .reduce((s, r) => s + r.amount, 0);
    return {
      todayDepositAmount: todayDeposits.reduce((s, r) => s + r.amount, 0),
      todayDepositUsers: new Set(todayDeposits.map((r) => r.userId)).size,
      todayWithdrawAmount: todayWithdraws.reduce((s, r) => s + r.amount, 0),
      todayWithdrawUsers: new Set(todayWithdraws.map((r) => r.userId)).size,
      todayDepositCount: todayDeposits.length,
      // 入金无待审核概念：异常待处理 = 入账异常待补账（1）+ 拒付处理中（5）
      todayDepositPending: todayDeposits.filter((r) => r.status === 1 || r.status === 5).length,
      todayWithdrawCount: todayWithdraws.length,
      todayWithdrawPending: todayWithdraws.filter((r) => r.status === 0).length,
      totalDepositUsd,
      totalWithdrawUsd,
      netDepositUsd: totalDepositUsd - totalWithdrawUsd,
    };
  }, [records]);

  // 待审核仅针对出金（入金为收单自动入账，无人工审核环节）
  const pendingCount = useMemo(
    () => records.filter((r) => r.type === 'withdraw' && r.status === 0).length,
    [records],
  );

  const filtered = useMemo(
    () =>
      records.filter((r) => {
        if (typeFilter !== 'all' && r.type !== typeFilter) return false;
        // 「待审核」快捷筛选仅针对出金（入金无审核环节）
        if (pendingOnly && !(r.type === 'withdraw' && r.status === 0)) return false;
        if (statusFilter !== 'all') {
          const [typePart, statusPart] = statusFilter.split('-');
          if (r.type !== typePart || String(r.status) !== statusPart) return false;
        }
        if (!withinTimeRange(r.createTime, timeRange)) return false;
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        const user = userById.get(r.userId);
        return (
          r.key.toLowerCase().includes(text) ||
          (user?.nickname ?? '').toLowerCase().includes(text) ||
          (user?.phone ?? '').includes(text)
        );
      }),
    [records, typeFilter, statusFilter, timeRange, pendingOnly, keyword],
  );

  // 筛选变化后回到第一页
  useEffect(() => {
    setPage(1);
  }, [typeFilter, statusFilter, timeRange, pendingOnly, keyword, limit]);

  const totalPages = Math.max(Math.ceil(filtered.length / limit), 1);
  const paged = useMemo(
    () => filtered.slice((page - 1) * limit, page * limit),
    [filtered, page, limit],
  );

  // 状态下拉：指定类型时展示该类型状态；全部时按「类型·状态」组合展示，避免不同类型状态值冲突
  const statusOptions = useMemo(() => {
    const types: Array<FundRecord['type']> = typeFilter === 'all' ? ['deposit', 'withdraw'] : [typeFilter];
    return types.flatMap((type) =>
      Object.entries(type === 'deposit' ? depositApplyStatusText : withdrawStatus).map(([value, meta]) => ({
        value: `${type}-${value}`,
        text: typeFilter === 'all' ? `${typeText[type]}·${typeof meta === 'string' ? meta : meta.text}` : typeof meta === 'string' ? meta : meta.text,
      })),
    );
  }, [typeFilter]);

  /** 详情弹窗：入金展示付款卡与收单信息，出金展示收款卡（OCT 原路退回）与手续费明细 */
  const renderDetail = (r: FundRecord) => {
    const user = userById.get(r.userId);
    const meta = statusMeta(r);
    const cardTail = r.raw.accountNumber.slice(-4);
    return (
      <div className="divide-y divide-slate-100">
        <InfoField label="单号" value={r.key} />
        <InfoField label="用户" value={`${user?.nickname ?? ''}（UID ${r.userId}）`} />
        <InfoField label="类型 / 状态" value={`${typeText[r.type]} · ${meta.text}`} />
        <InfoField
          label="申请金额（USD）"
          value={formatUsdPrimary(r.amount)}
        />
        {r.type === 'deposit' ? (
          <>
            <InfoField
              label="付款卡"
              value={`Visa · ${r.bank} · 尾号 ${cardTail} · BIN ${(r.raw as MockDepositRecord).binCountry}`}
            />
            <InfoField label="持卡人" value={(r.raw as MockDepositRecord).accountName} />
            <InfoField label="3DS 验证" value={(r.raw as MockDepositRecord).threeDs ? '通过' : '未通过'} />
            <InfoField
              label="收单机构 / 流水号"
              value={`${(r.raw as MockDepositRecord).acquirer} · ${(r.raw as MockDepositRecord).acquirerTxnId}`}
            />
            <InfoField
              label="最终入账金额"
              value={r.creditedUsd !== null ? formatUsdPrimary(r.creditedUsd) : '未入账'}
              tone={r.creditedUsd !== null ? 'success' : undefined}
            />
          </>
        ) : (
          <>
            <InfoField
              label="收款卡"
              value={`Visa · ${r.bank} · 尾号 ${cardTail} · OCT 原路退回`}
            />
            <InfoField label="收款人" value={(r.raw as MockWithdrawRecord).accountName} />
            <InfoField label="手续费" value={r.feeUsd !== null ? `-${formatUsdPrimary(r.feeUsd)}` : '—'} />
            <InfoField
              label="实际打款金额"
              value={r.actualUsd !== null ? formatUsdPrimary(r.actualUsd) : '未打款'}
              tone={r.actualUsd !== null ? 'success' : undefined}
            />
          </>
        )}
        <InfoField label="处理备注" value={r.remark || '—'} />
        <InfoField label="申请时间" value={r.createTime} />
        {/* 入金为收单自动入账，无审核环节；仅出金待审核（status 0）提供去审核入口 */}
        {r.type === 'withdraw' && r.status === 0 && (
          <div className="py-3">
            <Link
              to={`/reviews/withdraw?uid=${r.userId}`}
              className="inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-700"
            >
              前往审核该申请
            </Link>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <SummaryCard label="今日入金额度 / 人数" value={formatUsdPrimary(summary.todayDepositAmount)} unit={`${summary.todayDepositUsers} 人`} />
        <SummaryCard label="今日出金额度 / 人数" value={formatUsdPrimary(summary.todayWithdrawAmount)} unit={`${summary.todayWithdrawUsers} 人`} />
        <SummaryCard label="今日入金笔数 / 异常待处理" value={`${summary.todayDepositCount} 笔`} unit={`异常 ${summary.todayDepositPending}`} />
        <SummaryCard label="今日出金数量 / 待审核" value={`${summary.todayWithdrawCount} 笔`} unit={`待审 ${summary.todayWithdrawPending}`} />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <SummaryCard label="累计入金" value={formatUsdPrimary(summary.totalDepositUsd)} />
        <SummaryCard label="累计出金" value={formatUsdPrimary(summary.totalWithdrawUsd)} />
        <SummaryCard label="累计净入金" value={formatUsdPrimary(summary.netDepositUsd)} unit="入金 - 出金" />
      </div>

      <DataTable
        rows={paged}
        rowKey={(row) => row.key}
        emptyText="暂无出入金记录"
        toolbar={
          <>
            <input
              className="h-9 w-64 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500"
              placeholder="搜索单号 / 用户昵称 / 手机号"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
              value={timeRange}
              onChange={(event) => setTimeRange(event.target.value as TimeRange)}
            >
              {timeRangeOptions.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
              value={typeFilter}
              onChange={(event) => {
                setTypeFilter(event.target.value as typeof typeFilter);
                setStatusFilter('all');
              }}
            >
              <option value="all">全部类型</option>
              <option value="deposit">入金</option>
              <option value="withdraw">出金</option>
            </select>
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-blue-500"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">全部状态</option>
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.text}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setPendingOnly((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm font-medium transition ${
                pendingOnly ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              待审核
              <span className={`rounded-full px-1.5 text-xs ${pendingOnly ? 'bg-amber-200 text-amber-800' : 'bg-amber-100 text-amber-700'}`}>
                {pendingCount}
              </span>
            </button>
            {filtered.length !== records.length && (
              <span className="text-xs text-slate-400">筛选出 {filtered.length}/{records.length} 条记录</span>
            )}
          </>
        }
        columns={[
          { key: 'id', title: '单号', frozen: 'left', render: (r) => <span className="font-mono">{r.key}</span> },
          {
            key: 'user',
            title: '用户',
            frozen: 'left',
            render: (r) => {
              const user = userById.get(r.userId);
              return (
                <button type="button" className="text-left" onClick={() => navigate(`/users/${r.userId}`)}>
                  <div className="font-medium text-slate-950 hover:text-blue-700">{user?.nickname ?? `UID ${r.userId}`}</div>
                  <div className="text-xs text-slate-500">UID {r.userId}</div>
                </button>
              );
            },
          },
          {
            key: 'type',
            title: '类型',
            render: (r) => (
              <StatusBadge tone={r.type === 'deposit' ? 'green' : 'blue'}>{typeText[r.type]}</StatusBadge>
            ),
          },
          {
            key: 'amount',
            title: '金额（USD）',
            render: (r) => (
              <AmountCell vnd={r.amount} nationality={userById.get(r.userId)?.profile.nationality} />
            ),
          },
          {
            key: 'creditedUsd',
            title: '最终入账金额',
            render: (r) =>
              r.creditedUsd !== null ? (
                <span className="font-medium text-emerald-700">{formatUsdPrimary(r.creditedUsd)}</span>
              ) : (
                <span className="text-xs text-slate-400">—</span>
              ),
          },
          {
            key: 'feeUsd',
            title: '手续费',
            render: (r) =>
              r.type === 'withdraw' ? (
                <span className="text-rose-700">-{formatUsdPrimary(r.feeUsd ?? 0)}</span>
              ) : (
                <span className="text-xs text-slate-400">—</span>
              ),
          },
          {
            key: 'actualUsd',
            title: '实际打款',
            render: (r) =>
              r.actualUsd !== null ? (
                <span className="font-medium text-slate-900">{formatUsdPrimary(r.actualUsd)}</span>
              ) : (
                <span className="text-xs text-slate-400">—</span>
              ),
          },
          {
            key: 'card',
            title: '付款卡 / 收单',
            render: (r) => {
              const tail = r.raw.accountNumber.slice(-4);
              return (
                <div>
                  <div className="text-slate-800">Visa · {r.bank} · 尾号 {tail}</div>
                  {r.type === 'deposit' ? (
                    <>
                      <div className="text-xs text-slate-400">
                        BIN {(r.raw as MockDepositRecord).binCountry} · {(r.raw as MockDepositRecord).acquirer} {(r.raw as MockDepositRecord).acquirerTxnId}
                      </div>
                      <div className="text-xs text-slate-400">{(r.raw as MockDepositRecord).threeDs ? '3DS 通过' : '3DS 未通过'}</div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-400">OCT 原路退回</div>
                  )}
                </div>
              );
            },
          },
          {
            key: 'status',
            title: '状态',
            render: (r) => {
              const meta = statusMeta(r);
              return <StatusBadge tone={meta.tone}>{meta.text}</StatusBadge>;
            },
          },
          { key: 'remark', title: '备注', render: (r) => <span className="text-xs text-slate-500">{r.remark || '—'}</span> },
          { key: 'time', title: '时间', render: (r) => r.createTime },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (r) => (
              <div className="flex flex-wrap items-center gap-1">
                <Button className="h-8 px-2 text-xs" onClick={() => setDetail(r)}>
                  详情
                </Button>
                {/* 入金为收单自动入账无审核环节，仅出金待审核提供「去审核」入口 */}
                {r.type === 'withdraw' && r.status === 0 && (
                  <Link
                    to={`/reviews/withdraw?uid=${r.userId}`}
                    className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100"
                  >
                    去审核
                  </Link>
                )}
              </div>
            ),
          },
        ]}
      />

      <Pagination
        page={page}
        totalPages={totalPages}
        total={filtered.length}
        limit={limit}
        onPageChange={setPage}
        onLimitChange={setLimit}
      />

      <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        口径说明：入金由 Visa 收单网关回调自动入账，全程无凭证、无人工审核；入账异常待补账与拒付处理中的订单在「审核管理-入金审核」处理；
        出金经审核通过后 OCT 原路退回原卡，打款失败自动解冻、可重新申请；待审核出金可在操作列点击「去审核」前往审核管理处理。
      </div>

      {detail && (
        <Modal title={`出入金详情 ${detail.key}`} onClose={() => setDetail(null)} widthClass="max-w-md">
          {renderDetail(detail)}
        </Modal>
      )}
    </div>
  );
}
