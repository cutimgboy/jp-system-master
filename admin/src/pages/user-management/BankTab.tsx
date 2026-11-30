import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { Button, ConfirmDialog, DataTable, StatusBadge } from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { exportCsv } from '../../utils/exportCsv';
import { apiClient, extractData, isSuccessResponse } from '../../utils/api';
import {
  depositApplyStatusText,
  depositApplyStatusTone,
  withdrawStatusText,
  type MockBankCard,
  type MockDepositRecord,
  type MockUser,
  type MockWithdrawRecord,
} from '../../mock/userManagement';
import { SectionCard } from './shared';

const maskAccount = (account: string) => (account.length <= 4 ? account : `${account.slice(0, 4)} **** ${account.slice(-4)}`);

const fmtUsd = (value: number) =>
  `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** 有效期至当月最后一天有效（与 APP 添加卡校验口径一致） */
const isCardExpired = (expiry?: string | null) => {
  if (!expiry) return false;
  const digits = expiry.replace(/\D/g, '');
  if (digits.length !== 4) return false;
  const month = Number(digits.slice(0, 2));
  const year = 2000 + Number(digits.slice(2));
  return new Date(year, month, 1) <= new Date();
};

interface BankTabProps {
  user: MockUser;
}

export function BankTab({ user }: BankTabProps) {
  const [cards, setCards] = useState<MockBankCard[]>([]);
  const [deposits, setDeposits] = useState<MockDepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<MockWithdrawRecord[]>([]);
  /** 卡片停用/启用二次确认 */
  const [toggleTarget, setToggleTarget] = useState<MockBankCard | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  useEffect(() => {
    const loadData = async (silent: boolean = false) => {
      const loadCards = async () => {
        try {
          // 目标接口：GET /admin/users/:id/bank-cards
          const cardRes = await apiClient.get(`/admin/users/${user.id}/bank-cards`);
          if (!isSuccessResponse(cardRes)) throw new Error('接口返回失败');
          const cardPayload = extractData<MockBankCard[]>(cardRes);
          setCards(Array.isArray(cardPayload) ? cardPayload : []);
        } catch {
          // 接口异常时展示空态，绝不回退静态演示数据
          if (!silent) setCards([]);
        }
      };
      // 出入金申请记录
      const loadRecords = async () => {
        try {
          // 目标接口：GET /admin/users/:id/deposits | /admin/users/:id/withdrawals
          const [depositRes, withdrawRes] = await Promise.all([
            apiClient.get(`/admin/users/${user.id}/deposits`),
            apiClient.get(`/admin/users/${user.id}/withdrawals`),
          ]);
          if (!isSuccessResponse(depositRes) || !isSuccessResponse(withdrawRes)) {
            throw new Error('接口返回失败');
          }
          const depositPayload = extractData<MockDepositRecord[]>(depositRes);
          const withdrawPayload = extractData<MockWithdrawRecord[]>(withdrawRes);
          setDeposits(Array.isArray(depositPayload) ? depositPayload : []);
          setWithdrawals(Array.isArray(withdrawPayload) ? withdrawPayload : []);
        } catch {
          // 接口异常时展示空态，绝不回退静态演示数据
          if (!silent) {
            setDeposits([]);
            setWithdrawals([]);
          }
        }
      };
      await Promise.all([loadCards(), loadRecords()]);
    };
    void loadData();
    // 入金打款/出金审核变更后自动同步（页面隐藏时暂停）
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadData(true);
    }, 8000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  /** 停用/启用卡片：停用后用户出入金不可再选择该卡，OCT 原卡退回亦会受阻 */
  const submitToggleCard = async () => {
    if (!toggleTarget) return;
    const nextStatus = toggleTarget.status === 1 ? 0 : 1;
    try {
      // 目标接口：PUT /admin/bank-cards/:id/status
      await apiClient.put(`/admin/bank-cards/${toggleTarget.id}/status`, { status: nextStatus });
      setCards((prev) =>
        prev.map((card) => (card.id === toggleTarget.id ? { ...card, status: nextStatus as 0 | 1 } : card)),
      );
      setToast({ message: `卡片（尾号 ${toggleTarget.cardTail}）已${nextStatus === 1 ? '启用' : '停用'}`, type: 'success' });
    } catch {
      setToast({ message: '操作失败，请重试', type: 'error' });
    }
    setToggleTarget(null);
  };

  const activeCount = cards.filter((card) => card.status === 1 && !isCardExpired(card.expiry)).length;
  const disabledCount = cards.filter((card) => card.status === 0).length;
  const expiredCount = cards.filter((card) => card.status === 1 && isCardExpired(card.expiry)).length;

  return (
    <div className="space-y-4">
      <SectionCard title="出入金银行信息（Visa 信用卡）">
        <p className="mb-3 text-xs leading-5 text-slate-500">
          出入金渠道当前仅支持 Visa 信用卡：入金 = 信用卡收单扣款（3DS 验证），出金 = OCT 原卡退回（必须退回入金使用的 Visa 卡）。
          持卡人姓名须与实名认证一致；停用卡片后用户出入金将不可再选择该卡。
        </p>
        <div className="mb-3 flex items-center gap-3 text-xs text-slate-500">
          <span>绑定卡片 <span className="font-medium text-slate-900">{cards.length}</span> 张</span>
          <span>正常 <span className="font-medium text-emerald-600">{activeCount}</span> 张</span>
          <span>已停用 <span className="font-medium text-slate-900">{disabledCount}</span> 张</span>
          <span>已过期 <span className="font-medium text-rose-600">{expiredCount}</span> 张</span>
        </div>
        <DataTable
          columns={[
            {
              key: 'card',
              title: '卡片',
              frozen: 'left',
              render: (card: MockBankCard) => (
                <div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge tone="violet">{card.cardBrand}</StatusBadge>
                    <span className="text-xs text-slate-400">{card.cardType === 'credit' ? '信用卡' : card.cardType}</span>
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-slate-950">{card.accountNumber}</div>
                </div>
              ),
            },
            { key: 'accountName', title: '持卡人', render: (card: MockBankCard) => <span className="font-mono text-xs">{card.accountName}</span> },
            {
              key: 'issuer',
              title: '发卡行 / BIN',
              render: (card: MockBankCard) => (
                <div>
                  <div className="text-slate-950">{card.cardIssuingBank ?? '-'}</div>
                  <div className="text-xs text-slate-400 font-mono">BIN {card.cardBin ?? '-'} · {card.cardBinCountry ?? '-'}</div>
                </div>
              ),
            },
            {
              key: 'expiry',
              title: '有效期',
              render: (card: MockBankCard) => (
                <span className={`font-mono text-xs ${isCardExpired(card.expiry) ? 'text-rose-600' : 'text-slate-950'}`}>
                  {card.expiry ?? '-'}{isCardExpired(card.expiry) ? '（已过期）' : ''}
                </span>
              ),
            },
            {
              key: 'verify',
              title: '卡片验证',
              render: (card: MockBankCard) =>
                card.verifyStatus === 1 ? (
                  <StatusBadge tone="green">3DS/预授权通过</StatusBadge>
                ) : (
                  <StatusBadge tone="yellow">待验证</StatusBadge>
                ),
            },
            {
              key: 'status',
              title: '状态',
              render: (card: MockBankCard) =>
                card.status === 0 ? (
                  <StatusBadge tone="slate">已停用</StatusBadge>
                ) : isCardExpired(card.expiry) ? (
                  <StatusBadge tone="red">已过期</StatusBadge>
                ) : (
                  <StatusBadge tone="green">正常</StatusBadge>
                ),
            },
            { key: 'createTime', title: '绑定时间', render: (card: MockBankCard) => card.createTime },
            {
              key: 'action',
              title: '操作',
              frozen: 'right',
              render: (card: MockBankCard) => (
                <button
                  type="button"
                  className={`text-xs font-medium ${card.status === 1 ? 'text-rose-600 hover:text-rose-700' : 'text-emerald-600 hover:text-emerald-700'}`}
                  onClick={() => setToggleTarget(card)}
                >
                  {card.status === 1 ? '停用' : '启用'}
                </button>
              ),
            },
          ]}
          rows={cards}
          rowKey={(card) => card.id}
          emptyText="该用户尚未绑定 Visa 信用卡"
        />
      </SectionCard>

      <SectionCard
        title="入金申请记录"
        extra={
          <Button
            className="h-8 px-2 text-xs"
            disabled={!deposits.length}
            onClick={() =>
              exportCsv(
                `入金申请记录_UID${user.id}_${new Date().toISOString().slice(0, 10)}`,
                ['申请单号', '申请金额(USD)', '付款银行', '付款人', '付款账号', '状态', '手续费(USD)', '入账金额(USD)', '审核时间', '审核备注', '申请时间'],
                deposits.map((record) => [
                  `D${record.id}`,
                  Number(record.amount.toFixed(2)),
                  record.bankName,
                  record.accountName,
                  // 导出敏感字段脱敏：与页面展示同口径（maskAccount），防止明文账号随报表扩散
                  maskAccount(record.accountNumber),
                  depositApplyStatusText[record.status],
                  record.feeUsd != null ? Number(record.feeUsd.toFixed(2)) : '-',
                  record.creditedUsd ?? '',
                  record.reviewTime ?? '',
                  record.remark ?? '',
                  record.createTime,
                ]),
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            导出 CSV
          </Button>
        }
      >
        <p className="mb-3 text-xs leading-5 text-slate-500">
          状态口径（Visa 收单回调，无凭证无人工审核）：收单处理中（网关扣款中）→ 自动入账成功（回调自动入账）；
          入账异常待补账 / 拒付处理中为异常订单，可通过「去处理」跳转审核管理-入金审核处理；网关扣款失败用户未扣款可重试，无需人工。
        </p>
        <DataTable
          columns={[
            { key: 'id', title: '申请单号', render: (record: MockDepositRecord) => <span className="font-mono text-xs">D{record.id}</span> },
            {
              key: 'amount',
              title: '申请金额（USD）',
              render: (record: MockDepositRecord) => (
                <div className="font-medium text-slate-950">{fmtUsd(record.amount)}</div>
              ),
            },
            {
              key: 'payer',
              title: '付款账户',
              render: (record: MockDepositRecord) => (
                <div>
                  <div className="text-slate-950">{record.bankName}</div>
                  <div className="text-xs text-slate-400">{record.accountName} · {maskAccount(record.accountNumber)}</div>
                </div>
              ),
            },
            {
              key: 'status',
              title: '状态',
              render: (record: MockDepositRecord) => (
                <StatusBadge tone={depositApplyStatusTone[record.status]}>{depositApplyStatusText[record.status]}</StatusBadge>
              ),
            },
            {
              key: 'feeUsd',
              title: '手续费（USD）',
              render: (record: MockDepositRecord) => (
                <span className="font-mono text-xs text-slate-700">{record.feeUsd != null ? fmtUsd(record.feeUsd) : '-'}</span>
              ),
            },
            {
              key: 'creditedUsd',
              title: '入账金额（USD）',
              render: (record: MockDepositRecord) => (record.creditedUsd != null ? fmtUsd(record.creditedUsd) : '-'),
            },
            { key: 'reviewTime', title: '审核时间', render: (record: MockDepositRecord) => record.reviewTime ?? '-' },
            { key: 'remark', title: '审核备注/原因', render: (record: MockDepositRecord) => record.remark ?? '-' },
            { key: 'createTime', title: '申请时间', render: (record: MockDepositRecord) => record.createTime },
            {
              key: 'action',
              title: '操作',
              frozen: 'right',
              render: (record: MockDepositRecord) =>
                record.status === 1 || record.status === 5 ? (
                  <Link to="/reviews/deposit" className="text-xs font-medium text-blue-600 hover:text-blue-700">
                    去处理
                  </Link>
                ) : (
                  <span className="text-xs text-slate-400">-</span>
                ),
            },
          ]}
          rows={deposits}
          rowKey={(record) => record.id}
        />
      </SectionCard>

      <SectionCard
        title="出金申请记录"
        extra={
          <Button
            className="h-8 px-2 text-xs"
            disabled={!withdrawals.length}
            onClick={() =>
              exportCsv(
                `出金申请记录_UID${user.id}_${new Date().toISOString().slice(0, 10)}`,
                ['申请单号', '申请金额(USD)', '收款银行', '收款人', '收款账号', '状态', '出金手续费(USD)', '实际打款金额(USD)', '审核时间', '备注', '申请时间'],
                withdrawals.map((record) => [
                  `W${record.id}`,
                  Number(record.amount.toFixed(2)),
                  record.bankName,
                  record.accountName,
                  // 导出敏感字段脱敏：与页面展示同口径（maskAccount）
                  maskAccount(record.accountNumber),
                  withdrawStatusText[record.status],
                  record.feeUsd,
                  record.actualAmountUsd != null ? Number(record.actualAmountUsd.toFixed(2)) : '-',
                  record.reviewTime ?? '',
                  record.remark ?? '',
                  record.createTime,
                ]),
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            导出 CSV
          </Button>
        }
      >
        <p className="mb-3 text-xs leading-5 text-slate-500">
          状态口径（OCT 原路退回）：申请中（待审核）→ 审核通过·OCT 处理中 → OCT 打款成功（原路退回原卡）；
          已拒绝与打款失败（金额已解冻，可重新申请）。「申请中」的记录可通过「去审核」跳转审核管理-出金审核处理该笔申请。
        </p>
        <DataTable
          columns={[
            { key: 'id', title: '申请单号', render: (record: MockWithdrawRecord) => <span className="font-mono text-xs">W{record.id}</span> },
            {
              key: 'amount',
              title: '申请金额（USD）',
              render: (record: MockWithdrawRecord) => (
                <div>
                  <div className="font-medium text-slate-950">{fmtUsd(record.amount)}</div>
                  <div className="text-xs text-slate-400">手续费 {fmtUsd(record.feeUsd)}</div>
                </div>
              ),
            },
            {
              key: 'payee',
              title: '收款账户',
              render: (record: MockWithdrawRecord) => (
                <div>
                  <div className="text-slate-950">{record.bankName}</div>
                  <div className="text-xs text-slate-400">{record.accountName} · {maskAccount(record.accountNumber)}</div>
                </div>
              ),
            },
            {
              key: 'status',
              title: '状态',
              render: (record: MockWithdrawRecord) => (
                <StatusBadge
                  tone={record.status === 2 ? 'green' : record.status === 0 ? 'yellow' : record.status === 1 ? 'blue' : 'red'}
                >
                  {withdrawStatusText[record.status]}
                </StatusBadge>
              ),
            },
            {
              key: 'feeUsd',
              title: '出金手续费（USD）',
              render: (record: MockWithdrawRecord) => <span className="font-mono text-xs">{fmtUsd(record.feeUsd)}</span>,
            },
            {
              key: 'actualAmountUsd',
              title: '实际打款金额（USD）',
              render: (record: MockWithdrawRecord) => (
                <div>
                  <div className="text-slate-800">{record.actualAmountUsd != null ? fmtUsd(record.actualAmountUsd) : '-'}</div>
                  {record.actualAmountUsd != null && record.actualAmountUsd !== record.amount && (
                    <div className="text-xs text-slate-400">申请 {fmtUsd(record.amount)} − 手续费</div>
                  )}
                </div>
              ),
            },
            { key: 'reviewTime', title: '审核时间', render: (record: MockWithdrawRecord) => record.reviewTime ?? '-' },
            { key: 'remark', title: '备注', render: (record: MockWithdrawRecord) => record.remark ?? '-' },
            { key: 'createTime', title: '申请时间', render: (record: MockWithdrawRecord) => record.createTime },
            {
              key: 'action',
              title: '操作',
              frozen: 'right',
              render: (record: MockWithdrawRecord) =>
                record.status === 0 ? (
                  <Link to="/reviews/withdraw" className="text-xs font-medium text-blue-600 hover:text-blue-700">
                    去审核
                  </Link>
                ) : (
                  <span className="text-xs text-slate-400">-</span>
                ),
            },
          ]}
          rows={withdrawals}
          rowKey={(record) => record.id}
        />
      </SectionCard>

      {/* 卡片停用/启用二次确认 */}
      {toggleTarget && (
        <ConfirmDialog
          title={toggleTarget.status === 1 ? '停用卡片' : '启用卡片'}
          danger={toggleTarget.status === 1}
          confirmText={toggleTarget.status === 1 ? '确认停用' : '确认启用'}
          message={
            toggleTarget.status === 1 ? (
              <div className="space-y-1 text-sm text-slate-600">
                <p>确认停用 Visa 信用卡（尾号 {toggleTarget.cardTail}）？</p>
                <p className="text-xs text-amber-600">
                  停用后该用户出入金将不可再选择此卡；若存在未完成的 OCT 原卡退回打款，将无法退回至该卡。
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-600">确认启用 Visa 信用卡（尾号 {toggleTarget.cardTail}）？启用后用户出入金可重新选择该卡。</p>
            )
          }
          onCancel={() => setToggleTarget(null)}
          onConfirm={submitToggleCard}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
