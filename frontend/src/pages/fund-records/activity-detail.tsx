import { useEffect, useState } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { Check, CheckCircle2, ChevronLeft, Gift, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient, extractData } from '../../utils/api';
import { getLocale, tx } from "../../i18n/text";
import { formatAccountAmount } from '../../utils/currency';
import type { AdminFundFlow } from './index';
import { activityRemarkText } from './index';

/** 活动流水类型 → 展示文案（i18n key，经 tx() 按语言翻译） */
const ACTIVITY_KIND_TEXT: Record<string, string> = {
  invite_reward: '邀请奖励',
  rebate: '交易返佣',
};

/**
 * 活动资金详情页（邀请奖励 / 交易返佣等活动所得现金直发账户余额的流水详情）。
 * 数据源：GET /account/fund-flows（按 activityFlowId 定位），刷新页面后仍可通过重拉列表恢复。
 */
export function ActivityDetail() {
  const navigate = useNavigate();
  const location = useLocation();
  const [flow, setFlow] = useState<AdminFundFlow | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const flowId = location.state?.activityFlowId as number | undefined;
  useEffect(() => {
    if (!flowId) {
      navigate('/fund-records');
      return;
    }
    void fetchFlowDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowId, navigate]);
  const fetchFlowDetail = async () => {
    try {
      const response = await apiClient.get('/account/fund-flows', {
        params: { accountType: 'real', types: 'invite_reward,rebate', limit: 200 }
      });
      const flows = extractData<AdminFundFlow[]>(response);
      const target = Array.isArray(flows) ? flows.find(item => item.id === flowId) ?? null : null;
      if (target) {
        setFlow(target);
      }
    } catch (error) {
      devWarnOnce(tx("获取资金记录失败:"), error);
    } finally {
      setLoading(false);
    }
  };
  const formatDate = (dateString?: string | null) => {
    if (!dateString) return '——';
    return new Date(dateString).toLocaleString(getLocale(), {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).replace(/\//g, '-');
  };
  const handleCopy = () => {
    if (navigator.clipboard?.writeText && flow?.flowNo) {
      void navigator.clipboard.writeText(flow.flowNo);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-[#09090b]">
        <div className="text-[#8a8a93]">{tx("加载中...")}</div>
      </div>;
  }
  if (!flow) {
    return <div className="flex min-h-screen items-center justify-center bg-[#09090b] px-5 text-center">
        <div className="text-[#8a8a93]">{tx("未找到相关记录")}</div>
      </div>;
  }
  const kindText = ACTIVITY_KIND_TEXT[flow.flowType] ? tx(ACTIVITY_KIND_TEXT[flow.flowType]) : flow.flowType;
  const remarkText = activityRemarkText(flow);
  const signedAmount = flow.direction === 'in' ? Number(flow.amount || 0) : -Math.abs(Number(flow.amount || 0));
  const isPositive = signedAmount >= 0;
  return <div className="min-h-screen bg-[#09090b] text-white">
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/80 px-4 backdrop-blur-md">
        <button onClick={() => navigate(-1)} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx("活动详情")}</h1>
        <div className="w-10" />
      </div>

      <div className="px-5 pb-[100px] pt-6">
        <motion.div initial={{
        opacity: 0,
        scale: 0.95
      }} animate={{
        opacity: 1,
        scale: 1
      }} className="mb-8 flex flex-col items-center justify-center">
          <div className="mb-4 flex h-[56px] w-[56px] items-center justify-center rounded-full bg-[#f59e0b]/10 text-[#f59e0b]">
            <Gift size={28} />
          </div>
          <div className="mb-2 text-[14px] text-[#8a8a93]">{kindText}</div>
          <div className={`font-mono text-[42px] font-bold tracking-tight ${isPositive ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>
            {formatAccountAmount(signedAmount, { signed: true })}
          </div>
          <div className="mt-3 flex items-center justify-center">
            <span className="flex items-center gap-1.5 rounded-full border border-[#10b981]/20 bg-[#10b981]/10 px-3 py-1 text-[13px] font-medium text-[#10b981]">
              <CheckCircle2 size={14} />
              {tx("已到账")}
            </span>
          </div>
        </motion.div>

        <motion.div initial={{
        opacity: 0,
        y: 10
      }} animate={{
        opacity: 1,
        y: 0
      }} transition={{
        delay: 0.1
      }} className="mb-5 rounded-[24px] border border-white/5 bg-[#14141c] p-6 shadow-sm">
          <h3 className="mb-6 text-[15px] font-bold">{tx("资金流转状态")}</h3>
          <div className="ms-1">
            {/* 步骤一：奖励发放（连接线内嵌于步骤行，与入金详情页时间线同构） */}
            <div className="relative flex gap-4 pb-8">
              <div className="absolute bottom-0 start-[11px] top-6 w-[2px] bg-[#6c48f5]" />
              <div className="relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#6c48f5] bg-[#6c48f5] text-white">
                <Check size={14} />
              </div>
              <div className="-mt-0.5 flex-1">
                <div className="mb-1 text-[15px] font-medium text-white">{kindText}</div>
                <div className="text-[13px] leading-snug text-[#8a8a93]">{formatDate(flow.createTime)}</div>
              </div>
            </div>
            {/* 步骤二：已到账余额 */}
            <div className="relative flex gap-4 last:pb-0">
              <div className="relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#10b981] bg-[#10b981] text-white shadow-[0_0_12px_rgba(16,185,129,0.4)]">
                <CheckCircle2 size={14} />
              </div>
              <div className="-mt-0.5 flex-1">
                <div className="mb-1 text-[15px] font-medium text-white">{tx("已到账余额")}</div>
                <div className="text-[13px] leading-snug text-[#8a8a93]">{tx("奖励已直发账户余额，可交易或提现")}</div>
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div initial={{
        opacity: 0,
        y: 10
      }} animate={{
        opacity: 1,
        y: 0
      }} transition={{
        delay: 0.2
      }} className="space-y-5 rounded-[24px] border border-white/5 bg-[#14141c] p-5 shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <span className="shrink-0 text-[14px] text-[#8a8a93]">{tx("流水号")}</span>
            <div className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 truncate font-mono text-[14px]">{flow.flowNo || '——'}</span>
              {flow.flowNo && <button type="button" onClick={handleCopy} className="shrink-0 rounded p-1 text-[#6c48f5] transition-colors hover:bg-[#6c48f5]/10">
                  {copied ? <Check size={14} /> : <span className="text-[12px] font-medium">{tx("复制")}</span>}
                </button>}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="text-[14px] text-[#8a8a93]">{tx("奖励类型")}</span>
            <span className="text-[14px]">{kindText}</span>
          </div>

          {remarkText && <div className="flex items-start justify-between gap-4">
              <span className="shrink-0 text-[14px] text-[#8a8a93]">{tx("奖励说明")}</span>
              <span className="min-w-0 flex-1 truncate text-end text-[14px]">{remarkText}</span>
            </div>}

          <div className="flex items-center justify-between gap-4">
            <span className="shrink-0 text-[14px] text-[#8a8a93]">{tx("到账时间")}</span>
            <span className="font-mono text-[14px]">{formatDate(flow.createTime)}</span>
          </div>
        </motion.div>

        <motion.div initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} transition={{
        delay: 0.3
      }} className="mt-6 flex items-start gap-2 rounded-[16px] border border-[#6c48f5]/10 bg-[#6c48f5]/5 p-4">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-[#6c48f5]" />
          <p className="text-[12px] leading-relaxed text-[#8a8a93]">{tx("活动奖励资金直接计入账户余额，可用于交易或提现。如有疑问请联系在线客服。")}</p>
        </motion.div>
      </div>
    </div>;
}
