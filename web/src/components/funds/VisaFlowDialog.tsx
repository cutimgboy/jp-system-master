import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  CreditCard,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiClient, extractData, extractMessage } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { useI18n } from '../../store/language';
import type { BankCard, CountryConfig, PaymentChannel } from '../../lib/types';

type FlowMode = 'deposit' | 'withdraw';

const QUICK_AMOUNTS = [50, 100, 500, 1000];

const usdText = (value: number, digits = 2) =>
  `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

const limitText = (value: number) => `$${Number(value).toLocaleString('en-US')}`;

/** 手续费：金额 × 费率% + 固定费，且不超过本金（与后端快照口径一致） */
function calcFee(amount: number, channel: PaymentChannel | null): number {
  if (!channel || !Number.isFinite(amount) || amount <= 0) return 0;
  const rateFee = (amount * Number(channel.feeRate || 0)) / 100;
  const fixed = Number(channel.feeFixedUsd || 0);
  return Math.min(amount, Math.ceil((rateFee + fixed) * 100) / 100);
}

interface VisaFlowDialogProps {
  mode: FlowMode;
  onClose: () => void;
  /** 提交成功回调：用于刷新资金页数据 */
  onSuccess?: () => void;
}

/**
 * Visa 出入金流程弹窗
 * 数据来自后台「出入金渠道配置」：渠道限额/费率/3DS/原卡退回 + 收款账户信息；
 * 支付卡来自用户已绑定的 Visa 信用卡（列表已脱敏，仅回传 bankCardId）。
 */
export function VisaFlowDialog({ mode, onClose, onSuccess }: VisaFlowDialogProps) {
  const { t } = useI18n();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [channel, setChannel] = useState<PaymentChannel | null>(null);
  const [cards, setCards] = useState<BankCard[]>([]);
  const [cardId, setCardId] = useState<number | null>(null);
  const [available, setAvailable] = useState(0);
  const [minAmount, setMinAmount] = useState(0);

  const [amount, setAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [done, setDone] = useState(false);

  const isDeposit = mode === 'deposit';
  const card = cards.find((item) => item.id === cardId) ?? null;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const tasks: Array<Promise<unknown>> = [
      apiClient.get('/payment-channels', { params: { type: mode, country: user?.country || '' } }),
      apiClient.get('/bank-card/list'),
      apiClient.get('/api/config/countries'),
      isDeposit
        ? Promise.resolve(null)
        : apiClient.get('/account/balance', { params: { accountType: 'real' } }),
    ];

    void Promise.allSettled(tasks).then((results) => {
      if (cancelled) return;
      const [channelRes, cardRes, countryRes, balanceRes] = results;

      if (channelRes.status === 'fulfilled') {
        const list = extractData<PaymentChannel[]>(channelRes.value);
        setChannel(Array.isArray(list) ? list.find((item) => item.enabled) ?? null : null);
      }

      if (cardRes.status === 'fulfilled') {
        const list = extractData<BankCard[]>(cardRes.value);
        const visaCards = Array.isArray(list)
          ? list.filter((item) => (item.cardBrand || 'VISA').toUpperCase() === 'VISA' && item.status !== 0)
          : [];
        setCards(visaCards);
        setCardId(visaCards[0]?.id ?? null);
      }

      if (countryRes.status === 'fulfilled') {
        const list = extractData<CountryConfig[]>(countryRes.value);
        const matched = Array.isArray(list)
          ? list.find(
              (item) => item.countryCode === user?.country || item.countryNameZh === user?.country,
            )
          : undefined;
        const min = isDeposit ? matched?.minDepositUsd : matched?.minWithdrawUsd;
        setMinAmount(Number(min ?? 0));
      }

      if (!isDeposit && balanceRes.status === 'fulfilled' && balanceRes.value) {
        const data = extractData<{ balance?: number | string; frozenBalance?: number | string }>(
          balanceRes.value,
        );
        // 可提口径 = 真实余额 − 冻结（与 APP 出金页一致，赠金不可提）
        setAvailable(Math.max(0, Number(data?.balance ?? 0) - Number(data?.frozenBalance ?? 0)));
      }

      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [mode, isDeposit, user?.country]);

  const numericAmount = Number(amount) || 0;
  const fee = useMemo(() => calcFee(numericAmount, channel), [numericAmount, channel]);
  const arrival = Math.max(0, Math.round((numericAmount - fee) * 100) / 100);

  const error = useMemo(() => {
    if (!amount) return '';
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return t('请输入有效金额');
    if (minAmount > 0 && numericAmount < minAmount) {
      return t('单笔最低 {amount} USD', { amount: limitText(minAmount) });
    }
    if (channel && channel.perTxLimit > 0 && numericAmount > channel.perTxLimit) {
      return t('单笔限额 {amount} USD', { amount: limitText(channel.perTxLimit) });
    }
    if (!isDeposit && numericAmount > available) return t('超出可取余额');
    return '';
  }, [amount, numericAmount, minAmount, channel, isDeposit, available, t]);

  const canSubmit =
    Boolean(amount) && numericAmount > 0 && !error && Boolean(card) && Boolean(channel) && !submitting;

  const handleAmountChange = (value: string) => {
    const cleaned = value.replace(/[^\d.]/g, '');
    const matched = cleaned.match(/^\d*(\.\d{0,2})?/);
    setAmount(matched ? matched[0] : '');
    setSubmitError('');
  };

  const handleSubmit = async () => {
    if (!canSubmit || !card || !channel) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const payload = isDeposit
        ? {
            amount: numericAmount,
            bankCardId: card.id,
            userBankName: card.bankName || 'Visa 信用卡',
            userAccountName: card.accountName,
            // 收款方信息由后台渠道配置下发；未配置时传空串（后台落库字段非空）
            systemBankName: channel.systemBankName || '',
            systemAccountName: channel.systemAccountName || '',
            systemAccountNumber: channel.systemAccountNumber || '',
            receiptImages: [] as string[],
          }
        : {
            amount: numericAmount,
            accountType: 'real' as const,
            bankCardId: card.id,
            userBankName: card.bankName || 'Visa 信用卡',
            userAccountName: card.accountName,
          };

      const response = await apiClient.post(isDeposit ? '/deposit' : '/withdraw', payload);
      if (extractData(response)) {
        setDone(true);
        onSuccess?.();
      } else {
        setSubmitError(extractMessage(response?.data, t('提交失败，请稍后重试')));
      }
    } catch (err: unknown) {
      const data = (err as { response?: { data?: unknown } })?.response?.data;
      setSubmitError(extractMessage(data, t('提交失败，请稍后重试')));
    } finally {
      setSubmitting(false);
    }
  };

  const title = isDeposit ? t('Visa 信用卡入金') : t('Visa 原卡退回');
  const submitLabel = isDeposit ? t('确认入金') : t('确认出金');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={t('关闭')}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[86vh] w-full max-w-[460px] flex-col overflow-hidden rounded-2xl border"
        style={{
          background: 'var(--bg-panel)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <header
          className="flex items-center justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-xl"
              style={{
                background: 'rgba(108,72,245,0.14)',
                color: 'var(--brand-to)',
              }}
            >
              {isDeposit ? <ArrowDownToLine size={17} /> : <ArrowUpFromLine size={17} />}
            </span>
            <div>
              <h2 className="text-[15px] font-semibold leading-5">{title}</h2>
              <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                {isDeposit ? t('入金渠道') : t('出金渠道')}：{channel?.provider || 'Visa'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('关闭')}
            className="icon-btn -me-1.5 h-8 w-8"
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16">
              <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-tertiary)' }} />
              <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('加载中...')}
              </span>
            </div>
          ) : done ? (
            <div className="flex flex-col items-center py-8 text-center">
              <span
                className="flex h-14 w-14 items-center justify-center rounded-full"
                style={{ background: 'rgba(34,197,94,0.12)', color: 'var(--up)' }}
              >
                <CheckCircle2 size={30} />
              </span>
              <h3 className="mt-4 text-[16px] font-semibold">
                {isDeposit ? t('入金申请已提交') : t('出金申请已提交')}
              </h3>
              <p className="mt-1.5 max-w-[300px] text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}>
                {isDeposit ? t('审核通过后资金将计入您的账户') : t('审核通过后将按原卡退回')}
              </p>
              <div
                className="mt-5 w-full space-y-2 rounded-xl border p-3.5 text-start"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
              >
                <SummaryRow label={isDeposit ? t('入金金额 (USD)') : t('出金金额 (USD)')} value={usdText(numericAmount)} />
                {fee > 0 ? <SummaryRow label={t('手续费')} value={usdText(fee)} /> : null}
                <SummaryRow
                  label={isDeposit ? t('预计到账') : t('实际到账')}
                  value={usdText(arrival)}
                  strong
                />
              </div>
              <button type="button" onClick={onClose} className="btn-primary mt-5 h-10 w-full text-[13px]">
                {t('完成')}
              </button>
            </div>
          ) : !channel ? (
            <div className="flex flex-col items-center py-14 text-center">
              <AlertCircle size={26} style={{ color: 'var(--text-tertiary)' }} />
              <p className="mt-3 text-[13px] font-medium">{t('暂无可用渠道')}</p>
              <p className="mt-1 text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('请联系在线客服')}
              </p>
            </div>
          ) : (
            <>
              {/* 渠道信息：名称、限额、3DS / 原卡退回能力来自后台配置 */}
              <div
                className="flex items-center gap-3 rounded-xl border px-3.5 py-3"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
              >
                <span className="text-[15px] font-black italic tracking-wider" style={{ color: 'var(--brand-to)' }}>
                  VISA
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-medium">{channel.name}</p>
                  <p className="mt-0.5 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                    {channel.perTxLimit > 0
                      ? t('单笔限额 {amount} USD', { amount: limitText(channel.perTxLimit) })
                      : t('单笔限额不限')}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {channel.threeDs ? <Badge tone="up">{t('3DS 验证')}</Badge> : null}
                  {channel.originalCardOnly ? <Badge>{t('原卡退回')}</Badge> : null}
                </div>
              </div>

              {/* 支付卡：仅展示已绑定且启用的 Visa 信用卡（卡号服务端脱敏） */}
              <section className="mt-4">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {isDeposit ? t('选择支付卡') : t('选择出金卡')}
                  </h3>
                  {!isDeposit ? (
                    <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t('可出余额')} {usdText(available)}
                    </span>
                  ) : null}
                </div>

                {cards.length === 0 ? (
                  <div
                    className="rounded-xl border border-dashed px-4 py-6 text-center"
                    style={{ borderColor: 'var(--border-strong)' }}
                  >
                    <CreditCard size={22} className="mx-auto" style={{ color: 'var(--text-tertiary)' }} />
                    <p className="mt-2 text-[12.5px] font-medium">{t('请先添加 Visa 信用卡')}</p>
                    <p className="mt-1 text-[11px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
                      {t('请前往 APP「我的 - 银行卡」添加 Visa 信用卡后即可{action}', {
                        action: isDeposit ? t('入金') : t('出金'),
                      })}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {cards.map((item) => {
                      const active = item.id === cardId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setCardId(item.id)}
                          className="flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-start transition-colors"
                          style={{
                            borderColor: active ? 'var(--brand-to)' : 'var(--border-subtle)',
                            background: active ? 'rgba(108,72,245,0.08)' : 'transparent',
                          }}
                        >
                          <span
                            className="flex h-8 w-8 items-center justify-center rounded-lg"
                            style={{ background: 'var(--bg-panel-2)', color: 'var(--text-secondary)' }}
                          >
                            <CreditCard size={15} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-medium">
                              {item.bankName || 'Visa 信用卡'}
                            </span>
                            <span
                              className="tabular mt-0.5 block text-[11px]"
                              style={{ color: 'var(--text-tertiary)' }}
                            >
                              {item.accountNumber} · {item.accountName}
                            </span>
                          </span>
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full border"
                            style={{
                              borderColor: active ? 'var(--brand-to)' : 'var(--border-strong)',
                              boxShadow: active ? 'inset 0 0 0 3px var(--brand-to)' : 'none',
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 金额输入 */}
              <section className="mt-4">
                <h3 className="mb-2 text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {isDeposit ? t('入金金额 (USD)') : t('出金金额 (USD)')}
                </h3>
                <div
                  className="flex items-center gap-2 rounded-xl border px-3.5 transition-colors focus-within:border-[var(--brand-to)]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span className="text-[20px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                    $
                  </span>
                  <input
                    value={amount}
                    onChange={(event) => handleAmountChange(event.target.value)}
                    inputMode="decimal"
                    dir="ltr"
                    placeholder="0.00"
                    className="tabular h-12 flex-1 bg-transparent text-[22px] font-semibold outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {QUICK_AMOUNTS.map((value) => {
                    const active = Number(amount) === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => handleAmountChange(String(value))}
                        className="h-8 rounded-lg border text-[11.5px] font-medium transition-colors"
                        style={{
                          borderColor: active ? 'var(--brand-to)' : 'var(--border-subtle)',
                          background: active ? 'rgba(108,72,245,0.12)' : 'transparent',
                          color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                        }}
                      >
                        ${value}
                      </button>
                    );
                  })}
                </div>
                {error ? (
                  <p className="mt-2 flex items-start gap-1.5 text-[11px]" style={{ color: 'var(--down)' }}>
                    <AlertCircle size={12} className="mt-0.5 shrink-0" />
                    {error}
                  </p>
                ) : null}
              </section>

              {/* 费用与到账预估 */}
              <div
                className="mt-4 space-y-2 rounded-xl border p-3.5"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
              >
                <SummaryRow label={t('手续费')} value={fee > 0 ? usdText(fee) : t('免费')} />
                <SummaryRow
                  label={isDeposit ? t('预计到账') : t('实际到账')}
                  value={usdText(arrival)}
                  strong
                />
                {!isDeposit && channel.originalCardOnly ? (
                  <p className="flex items-start gap-1.5 pt-1 text-[10.5px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
                    <ShieldCheck size={12} className="mt-0.5 shrink-0" />
                    {t('资金将退回原入金卡，请选择用于入金的 Visa 信用卡')}
                  </p>
                ) : null}
              </div>

              {/* 收款方信息：仅展示后台渠道实际配置的字段 */}
              {isDeposit &&
              (channel.systemBankName || channel.systemAccountName || channel.systemAccountNumber) ? (
                <div
                  className="mt-3 space-y-1.5 rounded-xl border p-3.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <p className="mb-1 text-[11.5px] font-medium">{t('收款方信息')}</p>
                  {channel.systemBankName ? <SummaryRow label={t('收款方')} value={channel.systemBankName} /> : null}
                  {channel.systemAccountName ? (
                    <SummaryRow label={t('收款账户')} value={channel.systemAccountName} />
                  ) : null}
                  {channel.systemAccountNumber ? (
                    <SummaryRow label={t('收款账号')} value={channel.systemAccountNumber} mono />
                  ) : null}
                </div>
              ) : null}

              {submitError ? (
                <p
                  className="mt-3 rounded-lg border px-3 py-2 text-[11.5px] leading-4"
                  style={{
                    borderColor: 'rgba(239,68,68,0.35)',
                    background: 'rgba(239,68,68,0.08)',
                    color: 'var(--down)',
                  }}
                >
                  {submitError}
                </p>
              ) : null}
            </>
          )}
        </div>

        {!done && !loading && channel ? (
          <footer className="border-t px-5 py-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => void handleSubmit()}
              className="btn-primary flex h-10 w-full items-center justify-center gap-2 text-[13px]"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : null}
              {submitting ? t('提交中...') : submitLabel}
            </button>
          </footer>
        ) : null}
      </div>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  strong,
  mono,
}: {
  label: string;
  value: string;
  strong?: boolean;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-[11.5px] leading-4">
      <span className="shrink-0" style={{ color: 'var(--text-tertiary)' }}>
        {label}
      </span>
      <span
        className={`min-w-0 break-all text-end ${strong ? 'text-[13px] font-semibold' : ''} ${mono ? 'tabular' : ''}`}
        style={{ color: strong ? 'var(--text-primary)' : 'var(--text-secondary)' }}
      >
        {value}
      </span>
    </div>
  );
}

function Badge({ children, tone }: { children: ReactNode; tone?: 'up' }) {
  return (
    <span
      className="rounded-md px-1.5 py-0.5 text-[9.5px] font-medium"
      style={{
        background: tone === 'up' ? 'rgba(34,197,94,0.12)' : 'var(--bg-panel)',
        color: tone === 'up' ? 'var(--up)' : 'var(--text-tertiary)',
      }}
    >
      {children}
    </span>
  );
}
