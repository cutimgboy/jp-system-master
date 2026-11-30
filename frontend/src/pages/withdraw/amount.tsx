import { useEffect, useMemo, useState } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { track } from '../../utils/track';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Check, ChevronLeft, Zap, ShieldCheck, CreditCard } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../../contexts/AuthContext';
import apiClient, { extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { fetchPaymentChannel, type PaymentChannel } from '../../services/paymentChannels';
import { fetchCountryConfigs, resolveActiveCountry, FALLBACK_COUNTRY_CONFIG, type CountryConfig } from '../../services/countryConfig';
import { Toast } from '../../components/Toast';
import { VisaCard } from '../../components/VisaCard';
import { Confetti } from '../../components/Confetti';
import { tx } from "../../i18n/text";
import { CURRENCIES } from '../../utils/currencies';
interface SelectedBank {
  id: number;
  bankName: string;
  accountName: string;
  accountNumber: string;
}
interface BalanceResponse {
  availableBalance?: number;
  balance?: number;
  frozenBalance?: number;
}
// 限额提示金额格式化（USD 千分位）
const formatUsdLimit = (usd: number) => `$${Number(usd).toLocaleString('en-US')}`;
// 出金金额/手续费/到账均以 USD 结算展示（两位小数）
const formatUsdAmount = (usd: number) => `$${Number(usd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function WithdrawAmount() {
  const navigate = useNavigate();
  const location = useLocation();
  const bank = location.state?.bank as SelectedBank | undefined;
  const [amount, setAmount] = useState('');
  const [availableBalance, setAvailableBalance] = useState(0);
  const [loadingBalance, setLoadingBalance] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'warning';
  } | null>(null);
  // 最低出金额（USD）：来自开户国家配置（按用户国籍匹配）；接口不可用时用兜底配置值
  const { user } = useAuth();
  const [minWithdrawUsd, setMinWithdrawUsd] = useState(FALLBACK_COUNTRY_CONFIG.minWithdrawUsd);
  // 用户国家配置：若该国本币非 USD，则在输入框下方展示出金金额的本币换算
  const [countryConfig, setCountryConfig] = useState<CountryConfig | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetchCountryConfigs().then(configs => {
      if (cancelled) return;
      const resolved = resolveActiveCountry(configs, user?.country);
      setMinWithdrawUsd(resolved.minWithdrawUsd);
      setCountryConfig(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.country]);
  // 国家本币币种（非 USD 时展示换算）：汇率来自后台汇率管理（1 USD 兑该币种金额）
  const localCurrency = useMemo(() => {
    const code = countryConfig?.currencyCode;
    if (!code || code === 'USD') return null;
    return CURRENCIES.find(item => item.code === code) ?? null;
  }, [countryConfig]);
  const minAmount = minWithdrawUsd;
  // 出金渠道：来自后台出入金渠道配置（费率/固定手续费/单笔限额/启用状态）；携带开户国家匹配渠道地区，接口不可用时按默认渠道处理
  const [channel, setChannel] = useState<PaymentChannel | null>(null);
  useEffect(() => {
    void fetchPaymentChannel('withdraw', user?.country).then(data => setChannel(data));
  }, [user?.country]);
  const channelDisabled = channel ? !channel.enabled : false;
  useEffect(() => {
    if (!bank) {
      navigate('/withdraw', {
        replace: true
      });
    }
  }, [bank, navigate]);
  useEffect(() => {
    const fetchBalance = async () => {
      try {
        setLoadingBalance(true);
        // 出金固定取真实账户可取余额（USD），与持仓页顶部真实账户「可取金额」同源同口径
        const response = await apiClient.get('/account/balance', {
          params: {
            accountType: 'real'
          }
        });
        const balance = extractData<BalanceResponse>(response);
        // 可提现口径 = 真实资金（balance − frozenBalance），不含赠金：赠金不可提现，
        // availableBalance 已改为「真实余额 + 已激活赠金 − 交易冻结」，此处不能直接用它做提现上限
        setAvailableBalance(Number(balance?.balance ?? 0) - Number(balance?.frozenBalance ?? 0));
      } catch (error) {
        // 获取余额失败：提示并保持 0（不再使用本地演示余额）
        devWarnOnce(tx("获取可提现余额失败:"), error);
      } finally {
        setLoadingBalance(false);
      }
    };
    void fetchBalance();
  }, []);
  const numericInput = Number(amount);
  // 手续费 = 出金金额(USD) × 费率% + 固定手续费(USD)；接口不可用时费率/固定费均按 0 处理
  const feeAmount = useMemo(() => {
    if (!Number.isFinite(numericInput) || numericInput <= 0) return 0;
    const rateFee = numericInput * (channel?.feeRate || 0) / 100;
    const fixedFee = channel?.feeFixedUsd || 0;
    return Math.min(numericInput, Math.ceil((rateFee + fixedFee) * 100) / 100);
  }, [numericInput, channel]);
  const actualArrival = numericInput > 0 && Number.isFinite(numericInput) ? Math.max(0, numericInput - feeAmount) : 0;
  const error = useMemo(() => {
    if (!amount) return '';
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return tx("请输入有效的金额");
    // 出金以 USD 结算：最低出金要求按国家配置的 USD 基准提示
    if (numericAmount < minAmount) {
      return tx("单次出金申请的最低金额为{{usd}} USD，请调整金额后重新提交", {
        usd: minWithdrawUsd.toLocaleString('en-US')
      });
    }
    if (numericAmount > availableBalance) return tx("超出可出金额上限");
    // 后台渠道单笔限额（USD 基准）
    if (channel && channel.perTxLimit > 0 && numericAmount > channel.perTxLimit) {
      return tx("单笔出金金额不能超过 {{amount}}，请调整金额", { amount: formatUsdLimit(channel.perTxLimit) });
    }
    return '';
  }, [amount, availableBalance, minAmount, minWithdrawUsd, channel]);
  const isValid = Boolean(amount) && !error && Number(amount) > 0;
  const handleAmountChange = (value: string) => {
    setAmount(value.replace(/[^\d]/g, ''));
  };
  const handleSubmit = async () => {
    if (!isValid || submitting || !bank) return;
    if (channelDisabled) {
      setToast({ message: tx("当前出金渠道维护中，请稍后再试"), type: 'warning' });
      return;
    }
    setSubmitting(true);
    try {
      // 创建出金申请（冻结出金金额 → 审核管理-出金审核）：出金固定走真实账户，金额以 USD 结算
      const response = await apiClient.post('/withdraw', {
        amount: Number(amount),
        accountType: 'real',
        // 卡号不回传（列表已脱敏）：改传 bankCardId，服务端按 id+登录用户解析真实卡号（OCT 原卡退回）
        bankCardId: bank.id,
        userBankName: bank.bankName,
        userAccountName: bank.accountName
      });
      if (isSuccessResponse(response) && extractData(response)) {
        // withdraw_submit：出金申请提交（打款以服务端 withdraw_success 为准）
        track('withdraw_submit', {
          amount: Number(amount),
          is_first_withdraw: localStorage.getItem('withdraw_first_time_done') === null,
        });
        localStorage.setItem('withdraw_first_time_done', '1');
        setShowSuccess(true);
        setSubmitting(false);
        return;
      }
      // 后端返回失败码：直接展示后端错误信息
      setToast({
        message: extractMessage(response?.data, tx("出金申请提交失败，请稍后重试")),
        type: 'error'
      });
      setSubmitting(false);
    } catch (error: any) {
      // 提交失败直接展示后端错误提示，不再静默成功
      devWarnOnce(tx("提交出金申请失败:"), error);
      setToast({
        message: extractMessage(error?.response?.data, tx("出金申请提交失败，请稍后重试")),
        type: 'error'
      });
      setSubmitting(false);
    }
  };
  return <div className="min-h-screen bg-[#09090b] text-white">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={() => navigate(-1)} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx("输入出金金额")}</h1>
        <div className="w-10" />
      </div>

      <div className="px-5 pb-32 pt-6">
        <div className="mb-8">
          <div className="mb-3 flex items-center justify-between">
            <label className="text-[14px] text-[#8a8a93]">{tx("出金账户")}</label>
            <button onClick={() => navigate('/withdraw')} className="text-[13px] font-medium text-[#8c6bff] transition-colors hover:opacity-80">{tx("更换")}</button>
          </div>
          <VisaCard accountNumber={bank?.accountNumber} accountName={bank?.accountName} />
        </div>

        <div>
          <div className="mb-3 flex items-end justify-between gap-3">
            <label className="text-[14px] text-[#8a8a93]">{tx("出金金额 (USD)")}</label>
            <div className="text-end text-[13px] text-white/60">{tx("可出金余额:")}{' '}
              <span className="font-medium text-white">
                {loadingBalance ? tx("加载中") : formatUsdAmount(availableBalance)}
              </span>
            </div>
          </div>

          <div className={`relative overflow-hidden rounded-[16px] border bg-[#1a1a24] transition-colors ${error ? 'border-[#ef4444]' : 'border-white/5 focus-within:border-[#6c48f5]/50'}`}>
            <div className="absolute start-4 top-1/2 -translate-y-1/2 font-mono text-[24px] font-semibold text-white/40">
              $
            </div>
            <input type="text" dir="ltr" inputMode="numeric" value={amount} onChange={event => handleAmountChange(event.target.value)} placeholder="0" className="h-[64px] w-full bg-transparent ps-12 pe-4 font-mono text-[26px] font-bold text-white outline-none placeholder:text-white/20" />
          </div>

          {/* 本币换算：用户国家本币非 USD 时展示，按后台最新汇率折算到手法币参考金额 */}
          {localCurrency && numericInput > 0 && Number.isFinite(numericInput) && <motion.div initial={{
            opacity: 0,
            height: 0
          }} animate={{
            opacity: 1,
            height: 'auto'
          }} className="overflow-hidden">
              <div className="mt-2 text-[12px] text-[#8a8a93]">
                {formatUsdAmount(numericInput)} ≈ {(numericInput * localCurrency.rate).toLocaleString('en-US', { minimumFractionDigits: localCurrency.decimals, maximumFractionDigits: localCurrency.decimals })} {localCurrency.code}
              </div>
            </motion.div>}

          <motion.div initial={false} animate={{
          opacity: error ? 1 : 0,
          height: error ? 'auto' : 0
        }} className="overflow-hidden">
            <div className="mt-3 flex items-start gap-1.5 text-[12px] leading-relaxed text-[#ef4444]">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          </motion.div>

          {/* 手续费与实际到账：金额有效且无校验错误时展示（费率来自后台出入金渠道配置） */}
          <AnimatePresence>
            {isValid && <>
              <motion.div initial={{
              opacity: 0,
              height: 0
            }} animate={{
              opacity: 1,
              height: 'auto'
            }} exit={{
              opacity: 0,
              height: 0
            }} className="overflow-hidden">
                <div className="mt-3 space-y-1.5 rounded-[12px] border border-white/5 bg-[#14141c]/60 px-4 py-3 text-[13px]">
                  <div className="flex items-center justify-between">
                    <span className="text-white/60">{tx("手续费")}</span>
                    <span className="font-medium text-white">{formatUsdAmount(feeAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/60">{tx("实际到账")}</span>
                    <span className="font-semibold text-[#10b981]">{formatUsdAmount(actualArrival)}</span>
                  </div>
                </div>
              </motion.div>
            </>}
          </AnimatePresence>
        </div>

        <div className="mt-8 space-y-3 rounded-[16px] border border-white/5 bg-[#14141c]/60 p-5">
          <p className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-white/90">
            <CreditCard size={14} className="text-[#6c48f5]" />{tx("温馨提示")}</p>
          <p className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#8a8a93]">
            <Zap size={15} className="mt-0.5 shrink-0 text-[#6c48f5]" />{tx("出金申请提交后 1-3 个工作日原路退回至 Visa 信用卡")}</p>
          <p className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#8a8a93]">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#6c48f5]" />{tx("实际到账时间取决于发卡行处理速度")}</p>
          <p className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#8a8a93]">
            <AlertCircle size={15} className="mt-0.5 shrink-0 text-[#6c48f5]" />{(channel?.feeRate || 0) > 0 || (channel?.feeFixedUsd || 0) > 0 ? tx("出金手续费将在到账金额中扣除") : tx("出金不收取手续费")}</p>
        </div>
      </div>

      <div className="fixed bottom-0 start-0 end-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/95 to-transparent p-5 pt-10">
        <button onClick={handleSubmit} disabled={!isValid || submitting} className={`flex h-[52px] w-full items-center justify-center rounded-[16px] text-[16px] font-medium transition-all ${isValid && !submitting ? 'bg-[#6c48f5] text-white shadow-[0_4px_16px_rgba(108,72,245,0.3)] hover:bg-[#5a3be0]' : 'cursor-not-allowed bg-[#1a1a24] text-white/30'}`}>{submitting ? tx("提交中...") : tx("立即出金")}</button>
      </div>

      <AnimatePresence>
        {showSuccess && <>
            {/* 出金申请庆祝撒花：弹窗展示期间持续播放，弹窗关闭即卸载 */}
            <Confetti variant="win" loop />
            <motion.div initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-8 backdrop-blur-sm">
            <motion.div initial={{
          opacity: 0,
          scale: 0.95,
          y: 12
        }} animate={{
          opacity: 1,
          scale: 1,
          y: 0
        }} exit={{
          opacity: 0,
          scale: 0.95,
          y: 12
        }} className="flex w-full max-w-[320px] flex-col items-center rounded-[24px] bg-white p-6 text-center shadow-2xl">
              <div className="relative mb-6 flex h-16 w-16 items-center justify-center rounded-full">
                <div className="absolute inset-0 rounded-full bg-[#10b981] opacity-25 blur-xl" />
                <div className="relative flex h-full w-full items-center justify-center rounded-full bg-[#10b981]">
                  <Check size={32} className="text-white" strokeWidth={3} />
                </div>
              </div>
              <h3 className="mb-2 text-[18px] font-bold text-black">{tx("出金申请已提交")}</h3>
              <p className="mb-6 text-[14px] leading-relaxed text-black/60">{tx("1-3 个工作日原路退回至您的 Visa 信用卡")}</p>
              <button onClick={() => {
          setShowSuccess(false);
          navigate('/fund-records');
        }} className="h-[48px] w-full rounded-[12px] bg-[#10b981] text-[16px] font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition-colors hover:bg-[#059669]">{tx("查看资金记录")}</button>
            </motion.div>
          </motion.div>
          </>}
      </AnimatePresence>
    </div>;
}
