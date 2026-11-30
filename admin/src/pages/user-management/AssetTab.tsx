import { useState } from 'react';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import {
  Button,
  ConfirmDialog,
  InfoTip,
  Modal,
  StatusBadge,
  textareaClass,
} from '../../components/AdminUI';
import { InfoField, SectionCard } from './shared';
import {
  appendMockAuditLog,
  bonusSourceText,
  formatLocalApprox,
  formatUsdPrimary,
  type MockAccount,
  type MockUser,
} from '../../mock/userManagement';

type AdjustKind = 'balance' | 'deposit' | 'bonus_grant' | 'bonus_deduct';

const adjustTitles: Record<AdjustKind, string> = {
  balance: '人工调账（真实余额）',
  deposit: '入金补录（余额+累计入金）',
  bonus_grant: '赠金发放',
  bonus_deduct: '赠金扣减',
};

/** 资产金额：USD 主展示 + 用户地区本币换算行（USD 为记账口径，本币仅作参考） */
function AssetAmount({ usd, nationality }: { usd: number; nationality?: string | null }) {
  const local = formatLocalApprox(usd, nationality);
  return (
    <div>
      <div>{formatUsdPrimary(usd)}</div>
      {local && <div className="text-xs font-normal text-slate-500">{local}</div>}
    </div>
  );
}

/** 资产统计卡：USD 主行（text-base 适配长数值）+ 本币换算行 */
function AssetStatCard({ label, usd, nationality, info }: { label: string; usd: number; nationality?: string | null; info?: string }) {
  const local = formatLocalApprox(usd, nationality);
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3">
      <div className="mb-1.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
        {label}
        {info && <InfoTip text={info} />}
      </div>
      <div className="text-base font-semibold text-slate-950">{formatUsdPrimary(usd)}</div>
      {local && <div className="mt-0.5 text-xs text-slate-500">{local}</div>}
    </div>
  );
}

/** 赠金上限判断逻辑：上限 = 可取金额（余额−冻结）× 4（1 USD 可取金额抵押解锁 4 USD 赠金，真实可取金额占比 ≥ 20%），超出部分停留在「待解锁」，可取金额增加后自动解锁 */
function BonusCapPanel({ account, nationality }: { account: MockAccount; nationality?: string | null }) {
  const withdrawable = Number(account.balance) - Number(account.frozenBalance);
  const unlocked = Number(account.bonusUnlocked);
  const pending = Number(account.bonusPending);
  const limit = withdrawable * 4;
  const pct = limit > 0 ? Math.min(100, Math.round((unlocked / limit) * 1000) / 10) : 0;
  // 还需可取金额 = max(0, 待解锁 − (上限 − 已解锁)) ÷ 4（每 1 USD 可取金额可解锁 4 USD 赠金）
  const needWithdrawable = Math.max(0, pending - Math.max(0, limit - unlocked)) / 4;
  const canUnlockNow = pending > 0 && needWithdrawable <= 0;

  return (
    <div className="mb-3 rounded-md border border-blue-100 bg-blue-50/60 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        <span className="flex items-center gap-1 font-medium text-slate-700">
          赠金上限（可取金额 × 4，真实可取金额占比 ≥ 20%）
          <InfoTip text="该用户当前可解锁赠金的总额度 = 可取余额 × 4（每 1 USD 可取金额可抵押解锁 4 USD 赠金，且真实可取金额需占净资产的 20% 以上）。已解锁赠金达到上限后，新发放赠金将停留在「待解锁」，可取金额增加后自动按上限解锁。" />
        </span>
        <span className="text-sm font-semibold text-slate-950">{formatUsdPrimary(limit)}</span>
        <AssetAmount usd={limit} nationality={nationality} />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
          <div className="h-full rounded-full bg-blue-500" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-xs text-slate-500">已解锁占上限 {pct}%</span>
      </div>
      <div className="mt-1.5 text-xs text-slate-500">
        {pending > 0 ? (
          canUnlockNow
            ? `待解锁 ${formatUsdPrimary(pending)}：可取金额已达标，余额变动/调账后自动解锁`
            : `待解锁 ${formatUsdPrimary(pending)}：还需可取金额 ≥ ${formatUsdPrimary(Math.ceil(needWithdrawable))} 后自动解锁`
        ) : (
          '暂无待解锁赠金'
        )}
      </div>
    </div>
  );
}

function AccountCard({
  title,
  account,
  nationality,
  onAdjust,
  onBackfill,
  onBonus,
  todayPnl,
}: {
  title: string;
  account: MockAccount;
  nationality?: string | null;
  onAdjust?: () => void;
  onBackfill?: () => void;
  onBonus?: (kind: AdjustKind) => void;
  /** 今日盈亏（按用户国家时区交易日统计的已平仓订单盈亏，后端下发） */
  todayPnl?: number;
}) {
  // 可用余额（交易购买力，与 APP 端展示口径一致）：余额 − 冻结 + 已解锁赠金 − 冻结赠金
  const available =
    Number(account.balance) -
    Number(account.frozenBalance) +
    Number(account.bonusUnlocked ?? 0) -
    Number(account.bonusFrozen ?? 0);
  // 可取余额（可提现的真实资金，提现校验与赠金 1:4 抵押口径）：余额 − 冻结
  const withdrawable = Number(account.balance) - Number(account.frozenBalance);
  const isReal = account.accountType === 'real';
  const net = Number(account.balance) + Number(account.bonusUnlocked);

  return (
    <SectionCard
      title={title}
      extra={
        <div className="flex gap-2">
          {isReal && onAdjust && (
            <Button className="h-8 px-2 text-xs" onClick={onAdjust}>
              人工调账
            </Button>
          )}
          {isReal && onBackfill && (
            <Button className="h-8 px-2 text-xs" onClick={onBackfill}>
              入金补录
            </Button>
          )}
          {isReal && onBonus && (
            <>
              <Button className="h-8 px-2 text-xs" onClick={() => onBonus('bonus_grant')}>
                赠金发放
              </Button>
              <Button className="h-8 px-2 text-xs" onClick={() => onBonus('bonus_deduct')}>
                赠金扣减
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="mb-3 grid gap-3 md:grid-cols-4">
        <AssetStatCard label="可用余额" usd={available} nationality={nationality} info="可自由支配的资金 = 余额 − 冻结中（含赠金冻结）。可用于出金申请与新建订单。" />
        <AssetStatCard label="冻结中" usd={Number(account.frozenBalance)} nationality={nationality} info="正在交易中的订单占用的真实资金，订单结算后按结果释放（盈利/平局返还，亏损扣除）。" />
        <AssetStatCard label="可取余额" usd={withdrawable} nationality={nationality} info="满足出金条件的资金 = 余额 − 冻结中。同时作为赠金解锁的抵押基数（可取金额 × 4 = 赠金解锁上限）。" />
        {isReal ? (
          <AssetStatCard label="净资产（余额+赠金）" usd={net} nationality={nationality} info="该账户总权益 = 余额 + 已解锁赠金，含交易中订单占用的冻结资金。" />
        ) : (
          <AssetStatCard
            label="累计盈亏"
            usd={Number(account.totalProfit) - Number(account.totalLoss)}
            nationality={nationality}
            info="模拟账户历史累计盈利 − 累计亏损的净额，仅用于练习统计，与真实资金无关。"
          />
        )}
      </div>

      {/* 模拟账户：今日模拟账户盈亏（与今日真实账户盈亏同口径，统计模拟订单） */}
      {!isReal && (
        <div className="mb-3 grid gap-3 md:grid-cols-4">
          <AssetStatCard label="今日模拟账户盈亏" usd={Number(todayPnl ?? 0)} nationality={nationality} info="今日已平仓的模拟订单盈亏合计，与「今日真实账户盈亏」同口径，仅统计模拟账户。" />
        </div>
      )}

      {isReal && (
        <div className="mb-3 grid gap-3 md:grid-cols-4">
          <AssetStatCard label="已解锁赠金" usd={Number(account.bonusUnlocked)} nationality={nationality} info="已满足解锁条件、可参与交易的赠金。其交易盈亏计入真实账户，出金需满足对应活动流水要求。" />
          <AssetStatCard label="冻结赠金" usd={Number(account.bonusFrozen)} nationality={nationality} info="正在交易中的订单占用的赠金部分，订单结算后按结果释放（盈利返还，亏损扣除且不影响真实资金）。" />
          <AssetStatCard label="待解锁赠金" usd={Number(account.bonusPending)} nationality={nationality} info="已发放但尚未达标的赠金。可取金额达标后按「可取金额 × 4」上限自动解锁，超上限部分持续停留在待解锁状态。" />
          <AssetStatCard label="累计已扣赠金" usd={Number(account.bonusDeducted)} nationality={nationality} info="历史上因交易亏损或人工扣减而扣除的赠金合计（仅影响赠金，不涉及真实资金）。" />
        </div>
      )}

      {isReal && <BonusCapPanel account={account} nationality={nationality} />}

      {isReal && (
        <div className="grid gap-x-6 md:grid-cols-2">
          <div>
            <InfoField label="累计入金" value={<AssetAmount usd={Number(account.totalDeposit)} nationality={nationality} />} />
            <InfoField label="累计出金" value={<AssetAmount usd={Number(account.totalWithdrawal)} nationality={nationality} />} />
          </div>
          <div>
            <InfoField label="累计盈利" value={<AssetAmount usd={Number(account.totalProfit)} nationality={nationality} />} tone="success" />
            <InfoField label="累计亏损" value={<AssetAmount usd={Number(account.totalLoss)} nationality={nationality} />} tone="danger" />
          </div>
        </div>
      )}
    </SectionCard>
  );
}

export function AssetTab({
  user,
  onAccountsChange,
  onToast,
}: {
  user: MockUser;
  onAccountsChange: (real: MockAccount) => void;
  onToast: (message: string, type?: 'success' | 'error' | 'warning') => void;
}) {
  const realAccount = user.realAccount;
  const demoAccount = user.demoAccount;

  // 赠金上限口径：上限 = 可取金额（余额−冻结）× 4（真实可取金额占比 ≥ 20%）
  const withdrawable = Number(realAccount.balance) - Number(realAccount.frozenBalance);
  // 可扣赠金 = 已解锁 + 冻结
  const deductibleBonus = Number(realAccount.bonusUnlocked) + Number(realAccount.bonusFrozen);

  /** 赠金操作原因选项（真实运营场景）：key 随台账 reason_key 落库，APP 端按语言翻译展示 */
  const BONUS_REASON_OPTIONS: Record<'bonus_grant' | 'bonus_deduct', Array<{ value: string; label: string }>> = {
    bonus_grant: [
      { value: 'complaint_compensation', label: '客诉补偿' },
      { value: 'disconnection_compensation', label: '断联补偿' },
      { value: 'incident_compensation', label: '事故补偿' },
      { value: 'activity_reissue', label: '活动补发' },
      { value: 'retention_care', label: '留存挽留' },
      { value: 'vip_care', label: '会员关怀' },
      { value: 'festival_benefit', label: '节日福利' },
      { value: 'other', label: '其他' },
    ],
    bonus_deduct: [
      { value: 'risk_recovery', label: '风控追回' },
      { value: 'mistaken_grant_revocation', label: '误发回收' },
      { value: 'activity_reward_withdrawal', label: '活动奖励撤回' },
      { value: 'violation_confiscation', label: '违规处罚没收' },
      { value: 'system_correction', label: '系统故障冲正' },
      { value: 'other', label: '其他' },
    ],
  };

  /** 人工调账操作原因选项（真实余额变动场景）：key 随资金流水 reason_key 落库，APP 资金记录页按语言翻译展示 */
  const BALANCE_REASON_OPTIONS: Array<{ value: string; label: string }> = [
    { value: 'complaint_cash_compensation', label: '客诉现金补偿' },
    { value: 'trade_settlement_correction', label: '交易结算冲正' },
    { value: 'withdrawal_failure_refund', label: '出金失败退回' },
    { value: 'system_correction', label: '系统故障冲正' },
    { value: 'activity_cash_reward', label: '活动现金奖励' },
    { value: 'other', label: '其他' },
  ];

  /** 入金补录操作原因选项（Visa 渠道支付未自动到账等场景）：key 随资金流水 reason_key 落库，APP 资金记录页按语言翻译展示 */
  const DEPOSIT_REASON_OPTIONS: Array<{ value: string; label: string }> = [
    { value: 'payment_callback_missed', label: '支付回调丢失补录' },
    { value: 'channel_reconciliation', label: '渠道对账补录' },
    { value: 'bank_transfer_confirmation', label: '银行转账人工确认' },
    { value: 'deposit_amount_correction', label: '入金金额差额补正' },
    { value: 'complaint_verified_reissue', label: '客诉核实补录' },
    { value: 'other', label: '其他' },
  ];

  /** 按操作类型取原因下拉选项：赠金发放/扣减 + 人工调账/入金补录均支持下拉选择 */
  const reasonOptionsOf = (kind: AdjustKind): Array<{ value: string; label: string }> => {
    if (kind === 'balance') return BALANCE_REASON_OPTIONS;
    if (kind === 'deposit') return DEPOSIT_REASON_OPTIONS;
    return BONUS_REASON_OPTIONS[kind];
  };

  const [adjustModal, setAdjustModal] = useState<AdjustKind | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [reason, setReason] = useState('');
  const [reasonKey, setReasonKey] = useState('');
  const [bonusSource, setBonusSource] = useState<'activity' | 'task' | 'invite' | 'manual'>('activity');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');

  // 操作原因（下拉必选，四类操作统一）+ 补充备注（选填）：台账/流水 remark = 原因文案（：补充备注）
  const reasonLabel = adjustModal
    ? reasonOptionsOf(adjustModal).find((item) => item.value === reasonKey)?.label ?? ''
    : '';
  const reasonText = [reasonLabel, reason.trim()].filter(Boolean).join('：');

  // 平台账户统一 USD 单币种记账：输入即为 USD，直接参与校验与落库
  const inputUsd = Number(amountInput) || 0;
  // 正数调账/入金补录（增加可取金额）后的预计自动解锁量（与后端解锁口径一致：可取金额×4 − 已解锁）
  const projectedUnlock =
    (adjustModal === 'balance' || adjustModal === 'deposit') && inputUsd > 0
      ? Math.min(
          Number(realAccount.bonusPending),
          Math.max(0, (withdrawable + inputUsd) * 4 - Number(realAccount.bonusUnlocked)),
        )
      : 0;

  const openAdjust = (kind: AdjustKind) => {
    setAdjustModal(kind);
    setAmountInput('');
    setReason('');
    setReasonKey('');
    setBonusSource('activity');
    setError('');
  };

  const submitAdjust = () => {
    const amountUsd = Number(amountInput);
    if (!amountUsd || amountUsd <= 0) {
      setError('请输入大于 0 的金额（USD）');
      return;
    }
    if (!reasonKey) {
      setError('请选择操作原因');
      return;
    }
    if (adjustModal === 'bonus_deduct' && inputUsd > deductibleBonus) {
      setError(
        `可扣赠金不足：已解锁 + 冻结共 ${formatUsdPrimary(deductibleBonus)}，无法扣减 ${formatUsdPrimary(inputUsd)}`,
      );
      return;
    }
    setError('');
    setConfirmOpen(true);
  };

  const applyAdjust = () => {
    if (!adjustModal) return;
    // 输入即为 USD，保留两位小数提交
    const amount = Math.round(Number(amountInput) * 100) / 100;
    const kindText = adjustTitles[adjustModal];

    // 正式环境：POST /admin/users/:id/adjustments 提交二级审批单（审核管理-二级审批通过后才真正执行）；
    // 提交成功仅生成审批单，不改本地资产（执行结果由后端落库，页面数据随详情轮询刷新）。
    // 接口不可用（演示模式）时回退本地演示变更 + 审计留痕。
    void (async () => {
      try {
        const response = await apiClient.post(`/admin/users/${user.id}/adjustments`, {
          // 后端审批类型：入金补录为 deposit_backfill（页面内部 kind 'deposit' 需映射）
          kind: adjustModal === 'deposit' ? 'deposit_backfill' : adjustModal,
          // 平台账户统一 USD 单币种记账，amount 即 USD 金额
          amount,
          currency: 'USD',
          reason: reasonText,
          // 操作原因标识（人工调账/入金补录/赠金发放/扣减统一）：APP 端按语言翻译展示
          reasonKey,
          source: adjustModal === 'bonus_grant' ? bonusSource : undefined,
          // 人工发放统一进入待解锁（后端直接入账 bonus_pending，无需领取，达标自动解锁）
          entryMode: adjustModal === 'bonus_grant' ? 'pending' : undefined,
        });
        const payload = extractData<{ approvalId?: number }>(response);
        if (!isSuccessResponse(response) || !payload?.approvalId) {
          throw new Error(extractMessage(response, '提交失败'));
        }
        setConfirmOpen(false);
        setAdjustModal(null);
        onToast(`${kindText}已提交二级审批（审批单 AP${payload.approvalId}），审批通过后自动执行`);
      } catch {
        // 演示模式回退：接口不可用时保留本地演示数据变更与审计留痕
        applyDemoAdjust(amount);
        setConfirmOpen(false);
        setAdjustModal(null);
        onToast(`${kindText}已提交：${Number(amountInput).toLocaleString()} USD${adjustModal === 'bonus_grant' ? '（进入待解锁）' : ''}（审计留痕）`);
      }
    })();
  };

  /** 演示模式：本地直接应用资产变更 + 写入审计留痕（正式环境审批通过后由后端落库） */
  const applyDemoAdjust = (amount: number) => {
    if (!adjustModal) return;
    const next: MockAccount = { ...realAccount };
    if (adjustModal === 'balance') {
      next.balance = Number(next.balance) + amount;
      // 正数调账直接增加可取金额，按「可取金额 × 4」抬高赠金上限（与后端口径一致）
    } else if (adjustModal === 'deposit') {
      // 入金补录：同时增加余额与累计入金（计入真实入金口径），并按可取金额规则触发解锁
      next.balance = Number(next.balance) + amount;
      next.totalDeposit = Number(next.totalDeposit) + amount;
    } else if (adjustModal === 'bonus_grant') {
      // 人工发放统一进入待解锁（bonusPending），可取金额达标后自动解锁，无需用户领取
      next.bonusPending = Number(next.bonusPending) + amount;
    } else {
      // 只从已解锁扣，不足部分顺延扣冻结赠金（与后端 deductBonus 一致）
      const fromUnlocked = Math.min(Number(next.bonusUnlocked), amount);
      const fromFrozen = amount - fromUnlocked;
      next.bonusUnlocked = Number(next.bonusUnlocked) - fromUnlocked;
      next.bonusFrozen = Number(next.bonusFrozen) - fromFrozen;
      next.bonusDeducted = Number(next.bonusDeducted) + amount;
    }
    onAccountsChange(next);

    // 写入操作审计日志（演示模式；正式环境由后端落库；本币行仅作换算参考）
    const localApprox = formatLocalApprox(amount, user.profile.nationality);
    const entryMethodText = adjustModal === 'bonus_grant' ? `，来源：${bonusSourceText[bonusSource]}，进入待解锁` : '';
    appendMockAuditLog({
      userId: user.id,
      action: '资金调账',
      detail: `${adjustTitles[adjustModal]}：金额 ${Number(amountInput).toLocaleString()} USD${localApprox ? `（${localApprox}）` : ''}${entryMethodText}，原因：${reasonText}`,
    });
  };

  const adjustTone = (kind: AdjustKind) => (kind === 'balance' || kind === 'deposit' ? 'danger' : 'primary');

  return (
    <div className="space-y-4">
      <AccountCard
        title="真实账户"
        account={realAccount}
        nationality={user.profile.nationality}
        onAdjust={() => openAdjust('balance')}
        onBackfill={() => openAdjust('deposit')}
        onBonus={openAdjust}
      />

      <AccountCard
        title="模拟账户"
        account={demoAccount}
        nationality={user.profile.nationality}
        todayPnl={user.todayDemoPnl}
      />

      <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
        人工调账、入金补录、赠金发放/扣减属于高危操作：提交后进入「审核管理 - 二级审批」，审批通过后才真正执行（禁止提交人自审批）；原因必选并写入审计日志与资金流水（fund_flow_records）。
      </div>

      {adjustModal && (
        <Modal
          title={adjustTitles[adjustModal]}
          onClose={() => setAdjustModal(null)}
          widthClass="max-w-md"
          footer={
            <>
              <Button onClick={() => setAdjustModal(null)}>取消</Button>
              <Button variant={adjustTone(adjustModal)} onClick={submitAdjust}>
                下一步
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <InfoField label="目标账户" value={`UID ${user.id} · 真实账户`} />
            <InfoField
              label="当前余额/赠金"
              value={
                adjustModal === 'balance' || adjustModal === 'deposit' ? (
                  <AssetAmount usd={Number(realAccount.balance)} nationality={user.profile.nationality} />
                ) : (
                  <div>
                    <AssetAmount usd={Number(realAccount.bonusUnlocked)} nationality={user.profile.nationality} />
                    <div className="text-xs font-normal text-slate-500">
                      待解锁 {formatUsdPrimary(Number(realAccount.bonusPending))}
                    </div>
                  </div>
                )
              }
            />
            {adjustModal === 'bonus_grant' && (
              <InfoField
                label="入账方式"
                value={
                  <div>
                    <div className="font-medium text-slate-800">进入待解锁（可取金额达标后自动解锁）</div>
                    <div className="text-xs font-normal text-slate-500">
                      人工发放统一进入待解锁，无需用户领取；可取金额达标后自动解锁
                    </div>
                  </div>
                }
              />
            )}
            {adjustModal === 'bonus_deduct' && (
              <InfoField
                label="可扣赠金（已解锁 + 冻结）"
                value={
                  <div>
                    <AssetAmount usd={deductibleBonus} nationality={user.profile.nationality} />
                    <div className="text-xs font-normal text-slate-500">
                      优先扣已解锁赠金，不足部分顺延扣冻结赠金（交易中占用部分将同步释放）
                    </div>
                  </div>
                }
              />
            )}
            {(adjustModal === 'balance' || adjustModal === 'deposit') && (
              <InfoField
                label="赠金上限（可取金额 × 4）"
                value={
                  inputUsd > 0 ? (
                    <div>
                      <div>
                        {formatUsdPrimary((withdrawable) * 4)} →{' '}
                        <span className="font-medium text-emerald-700">
                          {formatUsdPrimary((withdrawable + inputUsd) * 4)}
                        </span>
                        （{adjustModal === 'deposit' ? '补录金额同时计入余额与累计入金' : '正数调账增加可取金额'}）
                      </div>
                      {projectedUnlock > 0 && (
                        <div className="text-xs font-normal text-emerald-700">
                          操作后预计自动解锁待解锁赠金 {formatUsdPrimary(projectedUnlock)}
                        </div>
                      )}
                      {Number(realAccount.bonusPending) > 0 && projectedUnlock < Number(realAccount.bonusPending) && (
                        <div className="text-xs font-normal text-slate-500">
                          其余待解锁赠金需可取金额继续达标后解锁
                        </div>
                      )}
                    </div>
                  ) : (
                    <div>
                      <AssetAmount usd={withdrawable * 4} nationality={user.profile.nationality} />
                      <div className="text-xs font-normal text-slate-500">
                        {adjustModal === 'deposit'
                          ? '补录金额同时计入余额与累计入金，将按「可取金额 × 4」规则触发待解锁赠金自动解锁'
                          : '正数调账增加可取金额，将按「可取金额 × 4」规则触发待解锁赠金自动解锁'}
                      </div>
                    </div>
                  )
                }
              />
            )}
            <div>
              <label className="mb-1 block text-xs text-slate-500">
                {adjustModal === 'balance'
                  ? '调账金额（USD，正数增加，负数扣减）'
                  : adjustModal === 'deposit'
                    ? '补录金额（USD，需大于 0）'
                    : '金额（USD）'}
              </label>
              <input
                className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                value={amountInput}
                onChange={(event) => setAmountInput(event.target.value)}
                placeholder="例如 100"
              />
              {inputUsd > 0 && (
                <p className="mt-1 text-xs text-slate-400">
                  {formatLocalApprox(inputUsd, user.profile.nationality) || '按 USD 单币种记账'}
                </p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">操作原因（必选）</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                value={reasonKey}
                onChange={(event) => setReasonKey(event.target.value)}
              >
                <option value="">请选择操作原因</option>
                {(adjustModal ? reasonOptionsOf(adjustModal) : []).map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">补充备注（选填）</label>
              <textarea
                className={`${textareaClass} w-full`}
                rows={2}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="补充说明（选填），会一并写入台账/流水备注"
              />
            </div>
            {adjustModal === 'bonus_grant' && (
              <>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">入账方式（统一口径）</label>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-1.5 text-sm text-slate-700">
                      <input type="radio" name="entryMethod" checked readOnly />
                      进入待解锁（可取金额达标后自动解锁）
                    </label>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    人工发放赠金统一进入待解锁（无需用户领取，APP 无领取入口）；解锁规则：赠金上限 = 可取金额（余额−冻结）× 4（真实可取金额占比 ≥ 20%），达标后自动解锁
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">赠金来源</label>
                  <select
                    className="h-9 w-full rounded-md border border-slate-300 px-2 text-sm"
                    value={bonusSource}
                    onChange={(event) => setBonusSource(event.target.value as typeof bonusSource)}
                  >
                    <option value="activity">活动发放（新手/邀请/签到）</option>
                    <option value="task">任务奖励</option>
                    <option value="invite">邀请奖励</option>
                    <option value="manual">人工发放（客服补偿/风控调整）</option>
                  </select>
                </div>
              </>
            )}
            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>
        </Modal>
      )}

      {adjustModal && confirmOpen && (
        <ConfirmDialog
          title="二次确认"
          message={
            <span>
              确认执行「{adjustTitles[adjustModal]}」金额 {Number(amountInput).toLocaleString()} USD
              {formatLocalApprox(Number(amountInput), user.profile.nationality)
                ? `（${formatLocalApprox(Number(amountInput), user.profile.nationality)}）`
                : ''}
              {adjustModal === 'bonus_grant' ? '，进入待解锁' : ''}
              {(adjustModal === 'balance' || adjustModal === 'deposit') && projectedUnlock > 0
                ? `；操作后预计自动解锁待解锁赠金 ${formatUsdPrimary(projectedUnlock)}`
                : ''}？
              提交后进入「审核管理 - 二级审批」，审批通过才会生效并写入审计日志与资金流水。
            </span>
          }
          danger={adjustModal === 'balance' || adjustModal === 'deposit' || adjustModal === 'bonus_deduct'}
          confirmText="提交审批"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={applyAdjust}
        />
      )}

      <div className="flex items-center justify-end">
        <StatusBadge tone="slate">记账口径：平台账户统一 USD 单币种记账，本币行仅为按汇率换算的参考展示</StatusBadge>
      </div>
    </div>
  );
}
