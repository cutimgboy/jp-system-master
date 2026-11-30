import { useState, useEffect, type ReactNode } from 'react';
import { ChevronLeft, Info, X, ArrowRight, Gift } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { tx, getLocale } from '../../i18n/text';
import { fetchBonusOverview, type BonusOverview } from '../../services/bonusOverview';

// USD 金额格式化（千分位，2 位小数）
const fmtUsd = (amount: number) => {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

// 说明文案按语言重组：后台备注格式为「前缀：任务名」（如「新手启航计划：添加银行账户」），
// 两段各自有 i18n key，分段翻译后按语言拼回（zh 用全角冒号，其他语言用 ": "）；无冒号整句翻译
const formatBonusCondition = (condition: string) => {
  const idx = condition.indexOf('：');
  if (idx <= 0) return tx(condition);
  const sep = getLocale().startsWith('zh') ? '：' : ': ';
  return `${tx(condition.slice(0, idx))}${sep}${tx(condition.slice(idx + 1))}`;
};

// 底部弹窗壳组件（挂载到 body，避免被父级层叠上下文困住）
function BottomSheet({ open, onClose, title, children }: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  return createPortal(<AnimatePresence>
      {open && <motion.div className="fixed inset-0 z-[60]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
        <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'tween', duration: 0.28, ease: 'easeOut' }} className="absolute bottom-0 start-0 end-0 bg-[#14141c] rounded-t-[24px] border-t border-white/10 pb-8 shadow-[0_-10px_40px_rgba(0,0,0,0.6)]">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <div className="text-[16px] font-bold text-white">{title}</div>
            <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer">
              <X size={16} className="text-[#8a8a93]" />
            </button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto px-5">{children}</div>
        </motion.div>
      </motion.div>}
    </AnimatePresence>, document.body);
}

export default function BonusRulesPage() {
  const navigate = useNavigate();
  const handleBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/positions', { replace: true });
  };

  // 增金数据：仅来自后台资产详情 + 赠金台账（接口不可用时保持 null → 显示空态，不使用演示资金数据）
  const [bonusData, setBonusData] = useState<BonusOverview | null>(null);
  useEffect(() => {
    void fetchBonusOverview('real').then(data => {
      if (data) setBonusData(data);
    });
  }, []);
  const [infoOpen, setInfoOpen] = useState(false);

  // 进度条：总长度 = 当前总赠金，已走完进度 = 已解锁赠金
  const unlockedBonus = bonusData?.unlockedBonus ?? 0;
  const totalBonus = bonusData?.totalBonus ?? 0;
  const lockedBonus = bonusData?.lockedBonus ?? 0;
  const availableBalance = bonusData?.availableBalance ?? 0;
  const needDeposit = bonusData?.needDeposit ?? 0;
  const details = bonusData?.details ?? [];
  const progressPercent = totalBonus > 0 ? Math.min(100, (unlockedBonus / totalBonus) * 100) : 0;

  return <div className="min-h-screen bg-[#09090b] pb-16">
      {/* Header */}
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={handleBack} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft size={24} className="rtl:rotate-180 text-white"  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[16px] font-bold text-white">{tx("增金奖励说明")}</h1>
        <div className="w-10" />
      </div>

      {/* 顶部文案 + 金币插画（紫色光晕背景） */}
      <div className="relative overflow-hidden px-5 pb-5 pt-5">
        <div className="pointer-events-none absolute -top-16 end-[-30px] h-[180px] w-[180px] rounded-full bg-[#6c48f5]/25 blur-[60px]" />
        <img src="/images/reward-hero.webp" alt="" className="pointer-events-none absolute end-8 top-2 h-[min(112px,28vw)] w-auto object-contain drop-shadow-[0_10px_24px_rgba(245,158,11,0.35)]" draggable={false} />
        <h2 className="relative max-w-[62%] break-words text-[24px] font-bold leading-[32px] tracking-tight text-white">{tx("增金奖励说明")}</h2>
        <p className="relative mt-2 max-w-[62%] text-[12px] leading-[20px] text-[#8a8a93]">
          {tx("赠金作为交易保证金，不能直接提现。")}<span className="font-medium text-[#f59e0b]">{tx("赠金交易产生的利润，可100%全额提取到银行。")}</span>
        </p>
      </div>

      <div className="space-y-3 px-5">
        {bonusData ? <>
        {/* 增金资金情况 */}
        <div className="relative overflow-hidden rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] p-4 shadow-md">
          <div className="pointer-events-none absolute -end-10 -top-10 h-[120px] w-[120px] rounded-full bg-[#6c48f5]/15 blur-[40px]" />

          {/* 重点字段突出显示：已解锁赠金为主指标（大字号），总赠金/待解锁作次级小块，与下方明细列表区分层次 */}
          <div className="relative rounded-[14px] bg-[#1a1a24] p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-[12px] text-[#8a8a93]">
                {tx("已解锁赠金")}
                <span onClick={() => setInfoOpen(true)} className="cursor-pointer opacity-70 hover:opacity-100 transition-opacity">
                  <Info size={11} />
                </span>
              </span>
              <span className="text-[20px] font-bold font-mono leading-none text-white">
                ${fmtUsd(unlockedBonus)}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-[10px] bg-white/[0.04] px-3 py-2">
                <p className="text-[11px] text-[#8a8a93]">{tx("当前总赠金")}</p>
                <p className="mt-1.5 text-[14px] font-bold font-mono leading-none text-white">${fmtUsd(totalBonus)}</p>
              </div>
              <div className="rounded-[10px] bg-white/[0.04] px-3 py-2">
                <p className="text-[11px] text-[#8a8a93]">{tx("待解锁赠金")}</p>
                <p className="mt-1.5 text-[14px] font-bold font-mono leading-none text-[#f59e0b]">${fmtUsd(lockedBonus)}</p>
              </div>
            </div>
          </div>

          {lockedBonus > 0 ? <>
              {/* 进度条：已解锁赠金 / 当前总赠金 */}
              <div className="relative mt-5">
                <div className="relative h-3 w-full overflow-visible rounded-full bg-[#1a1a24] p-[3px]">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${progressPercent}%` }} transition={{ duration: 0.7, ease: 'easeOut' }} className="relative h-full rounded-full bg-gradient-to-r from-[#6c48f5] to-[#8c6bff]">
                    <span className="absolute end-0 top-1/2 h-4 w-4 -translate-y-1/2 translate-x-1/2 rtl:-translate-x-1/2 rounded-full border-2 border-[#8c6bff] bg-[#14141c] shadow-[0_0_8px_rgba(140,107,255,0.6)]" />
                  </motion.div>
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#a58dff]">{tx("已解锁")} {progressPercent.toFixed(1)}%</span>
                  <span className="text-[#8a8a93]">${fmtUsd(unlockedBonus)} / ${fmtUsd(totalBonus)}</span>
                </div>
              </div>

              {/* 入金与激活情况 */}
              <div className="mt-4 space-y-3 rounded-[14px] bg-[#1a1a24] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-[#8a8a93]">{tx("您当前的可用余额")}</span>
                  <span className="text-[14px] font-bold font-mono text-white">${fmtUsd(availableBalance)}</span>
                </div>
                <div className="h-px bg-white/5" />
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-[#8a8a93]">{tx("已为您激活的赠金")}</span>
                  <span className="text-[14px] font-bold font-mono text-white">${fmtUsd(unlockedBonus)}</span>
                </div>
                <div className="h-px bg-white/5" />
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-[#8a8a93]">{tx("距离拿满赠金，入金金额还差")}</span>
                  <span className="text-[14px] font-bold font-mono text-[#f59e0b]">${fmtUsd(needDeposit)}</span>
                </div>
              </div>

              {/* 去充值 CTA */}
              <button onClick={() => navigate('/deposit')} className="relative mt-4 flex w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#6c48f5] to-[#8c6bff] py-3.5 text-[14px] font-bold text-white shadow-[0_8px_24px_rgba(108,72,245,0.4)] transition-all hover:opacity-90 active:scale-[0.98] cursor-pointer">
                {tx("去充值，解锁赠金")}
                <ArrowRight className="rtl:rotate-180" size={16}  />
              </button>
            </> : <div className="mt-4 flex items-center gap-2 rounded-[14px] border border-[#10b981]/20 bg-[#10b981]/10 px-3.5 py-3 text-[12px] font-medium text-[#34d399]">
              <Gift size={15} />
              {tx("当前赠金已全部解锁")}
            </div>}
        </div>

        {/* 增金明细 */}
        <div className="rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] p-4 shadow-md">
          <div className="flex items-center justify-between">
            <p className="text-[14px] font-bold text-white">{tx("增金明细")}</p>
            <span className="text-[11px] text-[#8a8a93]">{tx("笔", { count: details.length })}</span>
          </div>
          <div className="mt-3 space-y-2">
            {details.map(item => {
              const isDeduct = item.type === 'deduct';
              return <div key={item.id} className="flex items-center gap-3 rounded-[14px] bg-[#1a1a24] px-3 py-2.5">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border bg-gradient-to-br to-transparent ${isDeduct ? 'border-[#f87171]/25 from-[#f87171]/25 via-[#f87171]/8' : 'border-[#10b981]/25 from-[#10b981]/25 via-[#10b981]/8'}`}>
                  <img src="/images/reward-cash-bundle.png" alt="" className="w-[30px] object-contain" draggable={false} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`text-[14px] font-bold font-mono ${isDeduct ? 'text-[#f87171]' : 'text-white'}`}>{isDeduct ? '-' : '+'}${fmtUsd(Math.abs(item.amount))}</span>
                    {isDeduct ? <span className="rounded-full bg-[#f87171]/10 px-1.5 py-px text-[10px] font-medium text-[#f87171]">{tx("已扣除")}</span> : <span className="rounded-full bg-[#10b981]/10 px-1.5 py-px text-[10px] font-medium text-[#34d399]">{tx("已生效")}</span>}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[#8a8a93]">
                    {tx(item.source)} - {formatBonusCondition(item.condition)}
                  </div>
                </div>
                <span className="shrink-0 self-center text-end text-[10px] font-mono leading-tight text-[#8a8a93] whitespace-nowrap">{item.time}</span>
              </div>;
            })}
          </div>
        </div>
        </> : <div className="rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] px-4 py-10 text-center text-[13px] text-[#8a8a93]">
            {tx("增金数据加载失败，请稍后重试")}
          </div>}
      </div>

      {/* 已解锁赠金介绍弹窗 */}
      <BottomSheet open={infoOpen} onClose={() => setInfoOpen(false)} title={tx("关于已解锁赠金")}>
        <div className="pb-2">
          <p className="text-[13px] leading-[21px] text-[#8a8a93]">{tx("已解锁赠金是当前可实际用于交易的赠金部分。赠金作为交易保证金使用，不能直接提现；赠金参与交易所产生的利润，可100%全额提取到银行。赠金将随您的真实入金按规则逐步解锁。")}</p>
          <button onClick={() => setInfoOpen(false)} className="mt-4 w-full py-3 rounded-full text-[14px] font-bold text-white bg-[#6c48f5] hover:bg-[#5a3bd9] active:scale-[0.98] transition-all cursor-pointer">
            {tx("知道了")}
          </button>
        </div>
      </BottomSheet>
    </div>;
}
