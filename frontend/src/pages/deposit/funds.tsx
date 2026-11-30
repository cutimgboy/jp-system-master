import { useEffect, useMemo, useState } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { track } from '../../utils/track';
import { AlertCircle, ChevronLeft, CreditCard, ShieldCheck, Zap } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { fetchPaymentChannel, type PaymentChannel } from '../../services/paymentChannels';
import { fetchCountryConfigs, resolveActiveCountry, FALLBACK_COUNTRY_CONFIG } from '../../services/countryConfig';
import { getCurrentDisplayCurrency } from '../../utils/currencies';
import { useAuth } from '../../contexts/AuthContext';
import { banReasonFallback, banReasonText } from '../../utils/accountRestrictions';
import { Toast } from '../../components/Toast';
import { VisaCard } from '../../components/VisaCard';
import { Confetti } from '../../components/Confetti';
import { AwardMarquee } from '../account-open/AwardBanner';
import { tx } from "../../i18n/text";
interface BankCard {
  id: number;
  bankName: string;
  accountName: string;
  accountNumber: string;
  swiftCode?: string | null;
}
const QUICK_AMOUNTS = [50, 100, 500, 1000];
const formatUsd = (value: number) => Number(value).toLocaleString('en-US', {
  maximumFractionDigits: 2
});
export function DepositFunds() {
  const navigate = useNavigate();
  const location = useLocation();
  const userBankCard = location.state?.userBankCard as BankCard | undefined;
  const [amount, setAmount] = useState('');
  const [processing, setProcessing] = useState(false);
  const [successAmount, setSuccessAmount] = useState<number | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'warning';
  } | null>(null);
  // 账户限制报错弹窗（禁止出入金：后台高危操作生效后服务端拦截入金提交，按用户语言说明原因）
  const [banModal, setBanModal] = useState<{ title: string; message: string } | null>(null);
  const numericAmount = Number(amount);
  // 当前登录用户（用于匹配开户国家配置：币种/最低入金额度按用户国籍下发）
  const { user } = useAuth();
  // 存入渠道：来自后台出入金渠道配置（单笔限额/启用状态/收款账户）；携带开户国家匹配渠道地区，接口不可用时按默认渠道处理
  const [channel, setChannel] = useState<PaymentChannel | null>(null);
  useEffect(() => {
    let cancelled = false;
    // 未拿到开户国家前不请求渠道：缺省会取到其它国家的渠道配置（收款账户串地区）
    if (!user?.country) {
      setChannel(null);
      return () => {
        cancelled = true;
      };
    }
    void fetchPaymentChannel('deposit', user.country).then(data => {
      // 用户信息刷新可能触发重新请求，丢弃过期响应，避免旧结果覆盖新国家的渠道
      if (!cancelled) setChannel(data);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.country]);
  // 收款账户展示：后台该渠道未配置收款信息（null）时不展示，避免用写死占位值冒充后台配置
  const hasPayeeInfo = Boolean(channel?.systemBankName || channel?.systemAccountName || channel?.systemAccountNumber);
  // 单笔最低入金额（USD 基准）：来自开户国家配置（按用户国籍匹配）；接口不可用时用兜底配置值（0=不限）
  const [minDepositUsd, setMinDepositUsd] = useState(FALLBACK_COUNTRY_CONFIG.minDepositUsd);
  useEffect(() => {
    let cancelled = false;
    void fetchCountryConfigs().then(configs => {
      if (cancelled) return;
      setMinDepositUsd(resolveActiveCountry(configs, user?.country).minDepositUsd);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.country]);
  const channelDisabled = channel ? !channel.enabled : false;
  const overPerTxLimit = channel && channel.perTxLimit > 0 && numericAmount > channel.perTxLimit;
  // 单笔最低入金校验（输入为 USD，直接与配置最低额比较）：低于最低额时提示并禁用支付（0=不限）
  const belowMinDeposit = Boolean(amount) && Number.isFinite(numericAmount) && minDepositUsd > 0 && numericAmount < minDepositUsd;
  const canPay = Boolean(amount) && Number.isFinite(numericAmount) && numericAmount > 0 && !processing && !belowMinDeposit;
  // 最低入金提示：USD 基准 + 按当前展示币种汇率换算的当地币种金额（参照出金页换算方式）
  const minDepositHint = useMemo(() => {
    const usdText = formatUsd(minDepositUsd);
    const currency = getCurrentDisplayCurrency();
    if (currency.code === 'USD') {
      return tx("单笔最低入金 ${{usd}} USD", { usd: usdText });
    }
    const localMin = minDepositUsd * currency.rate;
    const formatted = localMin.toLocaleString('en-US', {
      minimumFractionDigits: currency.decimals,
      maximumFractionDigits: currency.decimals
    });
    return tx("单笔最低入金 ${{usd}} USD（≈ {{amount}} {{code}}）", {
      usd: usdText,
      amount: formatted,
      code: currency.code
    });
  }, [minDepositUsd]);
  const handleAmountChange = (value: string) => {
    const cleaned = value.replace(/[^\d.]/g, '');
    const matched = cleaned.match(/^\d*(\.\d{0,2})?/);
    setAmount(matched ? matched[0] : '');
  };
  // 禁止出入金拦截弹窗：服务端返回 DEPOSIT_BANNED（reasonKey 按用户语言翻译，未命中回退后台落库说明）
  const showBanModalFrom = (data: any): boolean => {
    if (!data || (data.errorCode !== 'DEPOSIT_BANNED' && !data.reasonKey)) return false;
    const reason = banReasonText(data.reasonKey) || banReasonFallback(data.reason);
    setBanModal({
      title: tx('无法完成支付'),
      message: reason
        ? tx('您的账户已被限制出入金，原因：{{reason}}', { reason })
        : tx('您的账户已被限制出入金，暂时无法完成支付，如有疑问请联系在线客服。'),
    });
    return true;
  };
  const handlePay = () => {
    if (!canPay || !userBankCard) return;
    if (channelDisabled) {
      setToast({ message: tx("当前存入渠道维护中，请稍后再试"), type: 'warning' });
      return;
    }
    if (overPerTxLimit) {
      setToast({ message: tx("单笔存入金额不能超过 {{amount}} USD，请调整金额", { amount: `$${formatUsd(channel!.perTxLimit)}` }), type: 'error' });
      return;
    }
    setProcessing(true);
    // 模拟 Visa 授权处理
    setTimeout(async () => {
      try {
        const response = await apiClient.post('/deposit', {
          amount: numericAmount,
          // 卡号不回传（列表已脱敏）：改传 bankCardId，服务端按 id+登录用户解析真实卡号
          bankCardId: userBankCard.id,
          userBankName: 'Visa 信用卡',
          userAccountName: userBankCard.accountName,
          // 收款方信息由后台出入金渠道配置下发；渠道未配置时传空串（后台落库字段非空）
          systemBankName: channel?.systemBankName || '',
          systemAccountName: channel?.systemAccountName || '',
          systemAccountNumber: channel?.systemAccountNumber || '',
          receiptImages: []
        });
        if (isSuccessResponse(response) && extractData(response)) {
          // deposit_submit：入金提交成功（到账以服务端 deposit_success 为准）
          track('deposit_submit', { amount: numericAmount, channel: 'visa' });
          setSuccessAmount(numericAmount);
          return;
        }
        // 禁止出入金拦截：弹窗说明原因（按用户语言展示）
        if (showBanModalFrom(response?.data)) {
          setProcessing(false);
          return;
        }
        // 后端返回失败码（如超日累计限额等校验）：直接展示后端错误信息
        setToast({
          message: extractMessage(response?.data, tx("提交失败，请稍后重试")),
          type: 'error'
        });
        setProcessing(false);
      } catch (error: any) {
        devWarnOnce(tx("提交入金记录失败:"), error);
        // 禁止出入金拦截（HTTP 错误形态）：弹窗说明原因（按用户语言展示）
        if (showBanModalFrom(error?.response?.data)) {
          setProcessing(false);
          return;
        }
        setToast({
          message: extractMessage(error?.response?.data, tx("提交失败，请稍后重试")),
          type: 'error'
        });
        setProcessing(false);
      }
    }, 1200);
  };
  return <div className="min-h-screen bg-[#09090b] text-white">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={() => navigate(-1)} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium text-white">{tx("存入资金")}</h1>
        <div className="w-10" />
      </div>

      <div className="px-5 pb-[120px] pt-8">
        <motion.div initial={{
        opacity: 0,
        y: 20
      }} animate={{
        opacity: 1,
        y: 0
      }} transition={{
        duration: 0.4
      }}>
          {/* 平台奖项滚动横幅：与开户流程顶部宣传栏保持一致 */}
          <div className="mb-6">
            <AwardMarquee />
          </div>
          <h2 className="mb-3 text-[16px] font-medium">{tx("付款卡")}</h2>
          {userBankCard ? <VisaCard accountNumber={userBankCard.accountNumber} accountName={userBankCard.accountName} /> : <button type="button" onClick={() => navigate('/deposit')} className="flex h-[110px] w-full flex-col items-center justify-center rounded-[16px] border-[1.5px] border-dashed border-white/20 bg-[#14141c]/60 text-[#8a8a93] transition-all hover:border-white/40 hover:bg-white/5">
              <CreditCard size={28} className="mb-2 text-white/20" />
              <span className="text-[14px] font-medium">{tx("请选择付款卡")}</span>
            </button>}

          <h2 className="mb-3 mt-8 text-[16px] font-medium">{tx("存入金额 (USD)")}</h2>
          <div className="relative overflow-hidden rounded-[16px] border border-white/5 bg-[#1a1a24] transition-colors focus-within:border-[#6c48f5]/50">
            <div className="absolute start-4 top-1/2 -translate-y-1/2 font-mono text-[24px] font-semibold text-white/40">
              $
            </div>
            <input value={amount} onChange={event => handleAmountChange(event.target.value)} dir="ltr" inputMode="decimal" placeholder="0.00" className="h-[64px] w-full bg-transparent ps-11 pe-4 font-mono text-[26px] font-bold text-white outline-none placeholder:text-white/20" />
          </div>
          <div className="mt-3 grid grid-cols-4 gap-3">
            {QUICK_AMOUNTS.map(value => <button key={value} type="button" onClick={() => setAmount(String(value))} className={`h-[40px] rounded-full border text-[14px] font-medium transition-colors ${Number(amount) === value ? 'border-[#6c48f5] bg-[#6c48f5]/20 text-white' : 'border-white/5 bg-[#1a1a24] text-[#8a8a93] hover:border-white/20 hover:text-white'}`}>
                ${value}
              </button>)}
          </div>

          {/* 单笔最低入金校验提示（额度来自开户国家配置）：红色提示 + 确认支付按钮禁用 */}
          {belowMinDeposit && <motion.div initial={false} animate={{
          opacity: 1,
          height: 'auto'
        }} className="overflow-hidden">
              <div className="mt-3 flex items-start gap-1.5 text-[12px] leading-relaxed text-[#ef4444]">
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <span>{minDepositHint}</span>
              </div>
            </motion.div>}

          {/* 资金安全认证标识：VISA Secure / SSL 256-bit / PCI DSS（透明底 PNG，弱化展示） */}
          <div className="mt-8 grid grid-cols-3 items-center justify-items-center gap-3">
            <img src="/images/security/visa-secure.webp" alt="VISA Secure" draggable={false} className="h-[52px] w-auto opacity-70" />
            <img src="/images/security/ssl-256.webp" alt="SSL certified 256-bit Security" draggable={false} className="h-[52px] w-auto opacity-70" />
            <img src="/images/security/pci-dss.webp" alt="PCI DSS Compliant" draggable={false} className="h-[52px] w-auto opacity-70" />
          </div>

          {/* 收款方信息：仅展示后台渠道实际配置的字段；未配置时不渲染，避免用写死占位值冒充后台配置 */}
          {hasPayeeInfo && (
            <div className="mt-8 space-y-3 rounded-[16px] border border-white/5 bg-[#14141c]/60 p-5">
              <p className="mb-1 text-[13px] font-semibold text-white/90">{tx("收款方信息")}</p>
              <div className="flex items-center justify-between gap-3 text-[13px] leading-relaxed">
                <span className="shrink-0 text-[#8a8a93]">{tx("收款方")}</span>
                <span className="break-all text-end text-white">{channel?.systemBankName || '-'}</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[13px] leading-relaxed">
                <span className="shrink-0 text-[#8a8a93]">{tx("收款账户")}</span>
                <span className="break-all text-end text-white">{channel?.systemAccountName || '-'}</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[13px] leading-relaxed">
                <span className="shrink-0 text-[#8a8a93]">{tx("收款账号")}</span>
                <span className="break-all text-end font-mono text-white" dir="ltr">{channel?.systemAccountNumber || '-'}</span>
              </div>
            </div>
          )}

          <div className="mt-8 space-y-3 rounded-[16px] border border-white/5 bg-[#14141c]/60 p-5">
            <p className="mb-1 text-[13px] font-semibold text-white/90">{tx("温馨提示")}</p>
            <p className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#8a8a93]">
              <Zap size={15} className="mt-0.5 shrink-0 text-[#6c48f5]" />{tx("Visa 支付申请已提交，资金将在审核通过后到账")}</p>
            <p className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#8a8a93]">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#6c48f5]" />{tx("部分银行需完成 3D Secure 验证")}</p>
            <p className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#8a8a93]">
              <AlertCircle size={15} className="mt-0.5 shrink-0 text-[#6c48f5]" />{tx("如支付失败请联系发卡行")}</p>
          </div>
        </motion.div>
      </div>

      <div className="fixed bottom-0 start-0 end-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/95 to-transparent p-5 pt-10">
        <button onClick={handlePay} disabled={!canPay} className={`h-[52px] w-full rounded-[16px] text-[16px] font-medium text-white transition-all ${canPay ? 'border border-[#6c48f5]/30 bg-[#6c48f5] shadow-[0_4px_16px_rgba(108,72,245,0.3)] hover:bg-[#5a3be0]' : 'cursor-not-allowed border border-white/10 bg-[#1a1a24] text-white/30'}`}>
          {processing ? tx("支付处理中…") : tx("确认支付")}
        </button>
      </div>

      <AnimatePresence>
        {banModal && <motion.div initial={{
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
              <div className="relative mb-5 flex h-16 w-16 items-center justify-center rounded-full">
                <div className="absolute inset-0 rounded-full bg-[#ef4444] opacity-25 blur-xl" />
                <div className="relative flex h-full w-full items-center justify-center rounded-full bg-[#ef4444]">
                  <svg viewBox="0 0 24 24" fill="none" className="h-8 w-8 text-white" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" strokeWidth={2.5} />
                    <path d="M5.5 5.5l13 13" />
                  </svg>
                </div>
              </div>
              <h3 className="mb-2 text-[18px] font-bold text-black">{banModal.title}</h3>
              <p className="mb-6 text-[14px] leading-relaxed font-medium text-black/60">{banModal.message}</p>
              <button onClick={() => setBanModal(null)} className="h-[48px] w-full rounded-[12px] bg-[#ef4444] text-[16px] font-bold text-white shadow-[0_4px_12px_rgba(239,68,68,0.3)] transition-colors hover:bg-[#dc2626]">{tx("知道了")}</button>
            </motion.div>
          </motion.div>}
        {successAmount !== null && <>
            {/* 支付成功庆祝撒花：弹窗展示期间持续播放，弹窗关闭即卸载 */}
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
                  <svg viewBox="0 0 24 24" fill="none" className="h-8 w-8 text-white" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </div>
              </div>

              <h3 className="mb-2 text-[18px] font-bold text-black">{tx("Visa 支付申请成功")}</h3>
              <p className="mb-6 flex items-baseline gap-2">
                <span className="font-mono text-[24px] font-bold text-[#10b981]">
                  ${formatUsd(successAmount)}
                </span>
                <span className="text-[13px] font-semibold text-black/50">{tx("审核通过后到账")}</span>
              </p>

              <button onClick={() => {
          setSuccessAmount(null);
          navigate('/fund-records');
        }} className="h-[48px] w-full rounded-[12px] bg-[#10b981] text-[16px] font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition-colors hover:bg-[#059669]">{tx("查看资金记录")}</button>
            </motion.div>
          </motion.div>
          </>}
      </AnimatePresence>
    </div>;
}
