import { useMemo, useState } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { AlertCircle, ChevronLeft, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { Toast } from '../../components/Toast';
import { VisaCard } from '../../components/VisaCard';
import { tx } from "../../i18n/text";

const formatCardNumber = (value: string) => value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
const formatExpiry = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
};

// Luhn 算法校验
function luhnCheck(digits: string) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

function isExpiryValid(value: string) {
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 4) return false;
  const month = Number(digits.slice(0, 2));
  const year = 2000 + Number(digits.slice(2));
  if (month < 1 || month > 12) return false;
  // 有效期至当月最后一天
  return new Date(year, month, 1) > new Date();
}

interface FieldErrors {
  cardNumber?: string;
  expiry?: string;
  cvv?: string;
  accountName?: string;
}
export function AddBankCard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'warning';
  } | null>(null);
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [accountName, setAccountName] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const cardDigits = useMemo(() => cardNumber.replace(/\D/g, ''), [cardNumber]);
  const previewLast4 = cardDigits.slice(-4).padStart(4, '•');
  // 表单完整性：所有字段输入完成后「确认添加」才可点击（有效性校验仍由提交时的 validate 负责）
  const formComplete = cardDigits.length === 16 && isExpiryValid(expiry) && cvv.length === 3 && accountName.trim().length > 0;
  const validate = (): FieldErrors => {
    const nextErrors: FieldErrors = {};
    if (cardDigits.length !== 16) {
      nextErrors.cardNumber = cardDigits.length === 0 ? tx("请填写完整的银行卡信息") : tx("请输入16位卡号");
    } else if (!cardDigits.startsWith('4') || !luhnCheck(cardDigits)) {
      nextErrors.cardNumber = tx("仅支持 Visa 信用卡，请检查卡号");
    }
    const expDigits = expiry.replace(/\D/g, '');
    if (expDigits.length !== 4) {
      nextErrors.expiry = tx("请输入有效期");
    } else if (!isExpiryValid(expiry)) {
      nextErrors.expiry = tx("卡片已过期，请检查有效期");
    }
    if (cvv.length !== 3) {
      nextErrors.cvv = tx("请输入CVV");
    }
    if (!accountName.trim()) {
      nextErrors.accountName = tx("请输入持卡人姓名");
    }
    return nextErrors;
  };
  // 添加成功后直接进入存入资金页继续入金流程（replace 避免历史栈残留添加页）
  const handleSubmit = async () => {
    const nextErrors = validate();
    setErrors(nextErrors);
    const firstError = nextErrors.cardNumber || nextErrors.expiry || nextErrors.cvv || nextErrors.accountName;
    if (firstError) {
      setToast({
        message: firstError,
        type: 'warning'
      });
      return;
    }
    setLoading(true);
    try {
      const response = await apiClient.post('/bank-card', {
        bankName: 'Visa 信用卡',
        accountName: accountName.trim(),
        accountNumber: cardDigits,
        // 有效期随卡提交（CVV 属敏感信息不提交/不落库）
        expiry: expiry
      });
      const result = extractData(response);
      // 仅接口真正成功才提示成功；业务失败码如实报错，保留表单供修改重试
      if (result && isSuccessResponse(response)) {
        setToast({
          message: tx("添加成功"),
          type: 'success'
        });
        // replace 跳转：把添加页从历史栈替换掉，避免返回时回到添加页
        setTimeout(() => {
          navigate('/deposit', { replace: true });
        }, 800);
        return;
      }
      setToast({
        message: extractMessage(response?.data, tx("操作失败，请检查网络后重试")),
        type: 'error'
      });
    } catch (error) {
      // 请求失败：报错且不写本地演示数据，保留表单供重试
      devWarnOnce(tx("添加银行卡失败:"), error);
      setToast({
        message: tx("操作失败，请检查网络后重试"),
        type: 'error'
      });
    } finally {
      setLoading(false);
    }
  };
  return <div className="min-h-screen bg-[#09090b] text-white">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={() => navigate(-1)} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium text-white">{tx("添加 Visa 信用卡")}</h1>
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
          <h2 className="mb-2 text-[24px] font-bold tracking-tight">{tx("添加 Visa 信用卡")}</h2>
          <p className="mb-8 text-[13px] text-[#8a8a93]">{tx("请您使用本人名下的银行账户")}</p>

          <div className="mb-8">
            <VisaCard accountNumber={cardDigits} previewLast4={previewLast4} accountName={accountName} expiry={expiry} />
          </div>

          <div className="space-y-6">
            <div>
              <label className="mb-3 block text-[14px] font-medium text-white/90">{tx("卡号")}</label>
              <input value={cardNumber} onChange={event => {
              setCardNumber(formatCardNumber(event.target.value));
              setErrors(prev => ({
                ...prev,
                cardNumber: undefined
              }));
            }} dir="ltr" inputMode="numeric" autoComplete="cc-number" placeholder={tx("请输入16位卡号")} className={`h-[56px] w-full rounded-[16px] border bg-[#1a1a24] px-4 font-mono text-white shadow-sm outline-none transition-colors placeholder:font-sans placeholder:text-[#8a8a93] focus:border-[#6c48f5]/50 ${errors.cardNumber ? 'border-[#ef4444]' : 'border-white/5'}`} />
              {errors.cardNumber && <p className="mt-2 flex items-center gap-1.5 text-[12px] text-[#ef4444]">
                  <AlertCircle size={14} className="shrink-0" />{errors.cardNumber}</p>}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-3 block text-[14px] font-medium text-white/90">{tx("有效期")}</label>
                <input value={expiry} onChange={event => {
                setExpiry(formatExpiry(event.target.value));
                setErrors(prev => ({
                  ...prev,
                  expiry: undefined
                }));
              }} dir="ltr" inputMode="numeric" autoComplete="cc-exp" placeholder="MM/YY" maxLength={5} className={`h-[56px] w-full rounded-[16px] border bg-[#1a1a24] px-4 font-mono text-white shadow-sm outline-none transition-colors placeholder:font-sans placeholder:text-[#8a8a93] focus:border-[#6c48f5]/50 ${errors.expiry ? 'border-[#ef4444]' : 'border-white/5'}`} />
              </div>
              <div>
                <label className="mb-3 block text-[14px] font-medium text-white/90">{tx("CVV")}</label>
                <input type="password" value={cvv} onChange={event => {
                setCvv(event.target.value.replace(/\D/g, '').slice(0, 3));
                setErrors(prev => ({
                  ...prev,
                  cvv: undefined
                }));
              }} dir="ltr" inputMode="numeric" autoComplete="cc-csc" placeholder={tx("请输入CVV")} className={`h-[56px] w-full rounded-[16px] border bg-[#1a1a24] px-4 font-mono text-white shadow-sm outline-none transition-colors placeholder:font-sans placeholder:text-[#8a8a93] focus:border-[#6c48f5]/50 ${errors.cvv ? 'border-[#ef4444]' : 'border-white/5'}`} />
              </div>
            </div>
            {(errors.expiry || errors.cvv) && <p className="-mt-3 flex items-center gap-1.5 text-[12px] text-[#ef4444]">
                <AlertCircle size={14} className="shrink-0" />{errors.expiry || errors.cvv}</p>}

            <div>
              <label className="mb-3 block text-[14px] font-medium text-white/90">{tx("持卡人姓名")}</label>
              <input value={accountName} onChange={event => {
              setAccountName(event.target.value);
              setErrors(prev => ({
                ...prev,
                accountName: undefined
              }));
            }} placeholder={tx("请输入持卡人姓名")} className={`h-[56px] w-full rounded-[16px] border bg-[#1a1a24] px-4 text-white shadow-sm outline-none transition-colors placeholder:text-[#8a8a93] focus:border-[#6c48f5]/50 ${errors.accountName ? 'border-[#ef4444]' : 'border-white/5'}`} />
              {errors.accountName && <p className="mt-2 flex items-center gap-1.5 text-[12px] text-[#ef4444]">
                  <AlertCircle size={14} className="shrink-0" />{errors.accountName}</p>}
            </div>
          </div>

          <div className="mt-8 rounded-2xl border border-[#6c48f5]/20 bg-[#6c48f5]/10 p-4">
            <h3 className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium text-[#8c6bff]">
              <ShieldCheck size={14} />{tx("温馨提示：")}</h3>
            <div className="space-y-2 text-[12px] leading-relaxed text-[#8a8a93]">
              <p className="flex items-start gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#6c48f5]" />{tx("为了您的资金安全，请确保 Visa 信用卡信息与实名认证信息保持一致，以避免入金失败，以及影响到账速度")}</p>
            </div>
          </div>
        </motion.div>
      </div>

      <div className="fixed bottom-0 start-0 end-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/95 to-transparent p-5 pt-10">
        <button onClick={handleSubmit} disabled={loading || !formComplete} className={`h-[52px] w-full rounded-[16px] border text-[16px] font-medium transition-colors ${loading || !formComplete ? 'cursor-not-allowed border-white/10 bg-[#1a1a24] text-white/30' : 'cursor-pointer border-white/10 bg-[#6c48f5] text-white shadow-[0_4px_15px_rgba(108,72,245,0.35)] hover:bg-[#5b3ad9]'}`}>
          {loading ? tx("提交中...") : tx("确认添加")}
        </button>
      </div>
    </div>;
}
