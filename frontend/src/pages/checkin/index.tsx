import { useEffect, useState } from 'react';
import { Check, ChevronLeft, Share, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Toast } from '../../components/Toast';
import { ClaimRewardModal } from '../../components/ClaimRewardModal';
import { ShareSheet } from '../../components/ShareSheet';
import { tx } from '../../i18n/text';
import {
  claimCheckinRewardApi,
  createEmptyCheckinRuntime,
  doCheckinApi,
  fetchCheckinRuntimeApi,
  makeupCheckinApi,
  type CheckinRewardDef,
  type CheckinRuntime
} from '../../mock/checkinData';

// 日历表头（周日起始，与原型一致）
const WEEKDAY_KEYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

// 页面加载态：loading=加载中 / ready=服务端数据就绪 / failed=加载失败（空态+重试）
type CheckinLoadState = 'loading' | 'ready' | 'failed';

export default function CheckinPage() {
  const navigate = useNavigate();
  // 返回：站内有上一页则返回上一页；以新标签直接打开（无站内历史）时回退到"我的"页
  const handleBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/profile', { replace: true });
  };

  // 状态以服务端为准：初始为空态运行时（不伪造已打卡/已入账数据）
  const [runtime, setRuntime] = useState<CheckinRuntime>(() => createEmptyCheckinRuntime());
  const [loadState, setLoadState] = useState<CheckinLoadState>('loading');
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [showMakeupInfo, setShowMakeupInfo] = useState(false);
  const [claimReward, setClaimReward] = useState<CheckinRewardDef | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  // 打卡分享（方案 v2.0 场景 6）：统一分享窗口
  const [showShare, setShowShare] = useState(false);

  // Toast 自动消失
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  // 运行时：接口优先（GET /user/checkin/runtime），失败展示空态并支持重试
  useEffect(() => {
    void fetchCheckinRuntimeApi().then(remote => {
      if (remote) {
        setRuntime(remote);
        setLoadState('ready');
      } else {
        setLoadState('failed');
      }
    });
  }, []);

  // 操作成功后刷新服务端运行时；刷新失败保留当前（服务端上次成功）数据
  const refresh = () => {
    void fetchCheckinRuntimeApi().then(remote => {
      if (remote) setRuntime(remote);
    });
  };

  // 操作结果处理：接口失败如实报错，不写本地成功态；成功后以服务端返回为准
  const applyActionResult = (result: { ok: boolean; runtime: CheckinRuntime | null }, successMessage: string, failMessage: string) => {
    if (!result.ok) {
      setToast({ message: failMessage, type: 'error' });
      return;
    }
    if (result.runtime) {
      setRuntime(result.runtime);
    } else {
      refresh();
    }
    setToast({ message: successMessage, type: 'success' });
  };

  const checkedSet = new Set(runtime.checkedDays);
  const todayChecked = checkedSet.has(runtime.today);
  // 底部按钮默认展示当日情况；点击其他日期后切换为对应日期的状态
  const activeDay = selectedDay ?? runtime.today;
  const activeChecked = checkedSet.has(activeDay);
  const activeMissed = !activeChecked && activeDay < runtime.today;

  // 非本月日期补位：上月末尾 + 下月开头（弱化展示，填充网格避免留白）
  const prevMonthDays = new Date(runtime.year, runtime.month - 1, 0).getDate();
  const totalCells = Math.ceil((runtime.firstWeekday + runtime.daysInMonth) / 7) * 7;
  const trailingDays = totalCells - runtime.firstWeekday - runtime.daysInMonth;

  const handleDayClick = (day: number) => {
    // 再次点击已选日期 → 取消选择，按钮恢复当日状态
    setSelectedDay(prev => (prev === day ? null : day));
    // 已过且未打卡：弹出补签说明
    if (!checkedSet.has(day) && day < runtime.today) {
      setShowMakeupInfo(true);
    }
  };

  // 底部主按钮：今日打卡（POST /user/checkin/checkin，失败报错且不改本地状态）
  const handleCheckin = () => {
    void (async () => {
      const result = await doCheckinApi();
      applyActionResult(result, tx('打卡成功'), tx('打卡失败，请稍后重试'));
    })();
  };

  // 底部主按钮：对选中日期补签（POST /user/checkin/makeup，失败报错且不改本地状态）
  const handleMakeup = () => {
    if (!activeMissed) return;
    if (runtime.makeupUsedToday) {
      setToast({ message: tx('今日补签次数已用完，请明天再来'), type: 'error' });
      return;
    }
    void (async () => {
      const result = await makeupCheckinApi(activeDay);
      if (result.ok) {
        setSelectedDay(null);
      }
      applyActionResult(result, tx('补签成功'), tx('补签失败，请稍后重试'));
    })();
  };

  // 分享：唤起统一分享窗口（底部左侧分享入口）
  const handleShare = () => {
    setShowShare(true);
  };

  // 领取打卡奖励（POST /user/checkin/rewards/:id/claim，服务端发放赠金；失败报错并保持未领取状态）
  const handleClaimConfirm = () => {
    if (!claimReward) {
      return;
    }
    const rewardId = claimReward.id;
    void (async () => {
      const result = await claimCheckinRewardApi(rewardId);
      applyActionResult(result, tx('领取成功！奖励已发放到您的账户'), tx('领取失败，请稍后重试'));
      setClaimReward(null);
    })();
  };

  return <div className="min-h-screen bg-[#09090b] pb-[120px]">
      {/* Header - Fixed */}
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={handleBack} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft size={24} className="rtl:rotate-180 text-white"  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[16px] font-bold text-white">{tx("打卡签到")}</h1>
        <div className="w-10" />
      </div>

      <div className="px-5 pt-5">
        {/* 顶部文案（日历插画移至卡片右上角，底边贴卡顶边缘） */}
        <div className="pt-2 pe-24">
          <h2 className="text-[22px] font-bold leading-[30px] tracking-tight text-white">{tx("本月交易打卡挑战")}</h2>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#8a8a93]">{tx("完成打卡签到，每月领赠金")}</p>
        </div>

        {/* 日历卡片：异形页签（左上高位页签 + 右侧大弯下沉包裹日历），右上角插画底边紧贴低位卡顶 */}
        {loadState === 'loading' ? <div className="mt-8 py-16 text-center text-[13px] text-[#8a8a93]">{tx("加载中...")}</div>
          : loadState === 'failed' ? <div className="mt-8 flex flex-col items-center rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] px-4 py-14 text-center">
              <p className="text-[14px] text-[#8a8a93]">{tx("网络异常，请检查网络后重试")}</p>
              <button onClick={() => {
                setLoadState('loading');
                void fetchCheckinRuntimeApi().then(remote => {
                  if (remote) {
                    setRuntime(remote);
                    setLoadState('ready');
                  } else {
                    setLoadState('failed');
                  }
                });
              }} className="mt-5 h-10 cursor-pointer rounded-full bg-[#10b981] px-8 text-[13px] font-bold text-white transition-all hover:bg-[#0ea35d] active:scale-[0.98]">
                {tx("重试")}
              </button>
            </div>
          : <>
        <div className="relative mt-4 pt-[56px]" style={{ filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.2))' }}>
          {/* 右上角日历插画：高 120px，底边与右侧卡顶边缘（页签顶 + 56px）齐平，填满卡片右上空间 */}
          <img src="/images/checkin-calendar.webp" alt="" className="absolute end-2 top-[-64px] z-10 h-[120px] w-auto object-contain drop-shadow-[0_8px_20px_rgba(16,185,129,0.3)]" draggable={false} />
          {/* 顶部异形轮廓：页签高位 → 大弯曲 → 低位卡顶（凹陷区透出页面背景） */}
          <svg className="absolute start-0 top-0 block h-[56px] w-full" viewBox="0 0 343 56" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 56 L0 20 Q0 0 20 0 L156 0 C196 0 206 56 246 56 L343 56 Z" fill="#14141c" />
          </svg>
          {/* 页签文字（月份 + 打卡天数） */}
          <div className="absolute start-0 top-0 flex h-[56px] w-[45.5%] flex-col justify-center ps-5">
            <p className="text-[15px] font-bold leading-none text-white">{runtime.year}年{runtime.month}月</p>
            <p className="mt-1.5 text-[11px] font-bold leading-none text-[#34d399]">{tx("已打卡 {{count}} 天", { count: runtime.checkedCount })}</p>
          </div>
          {/* 卡片主体（顶部由异形轮廓包裹） */}
          <div className="relative rounded-b-[20px] rounded-tr-[20px] bg-[#14141c] p-4">
          {/* 星期表头 */}
          <div className="grid grid-cols-7 gap-y-1">
            {WEEKDAY_KEYS.map(w => <div key={w} className="text-center text-[10px] text-[#8a8a93]">{tx(w)}</div>)}
          </div>
          {/* 日期网格 */}
          <div className="mt-2 grid grid-cols-7 gap-y-2.5">
            {Array.from({ length: runtime.firstWeekday }).map((_, i) => {
              const day = prevMonthDays - runtime.firstWeekday + 1 + i;
              return <div key={`prev-${i}`} className="flex flex-col items-center">
                <span className="flex h-9 w-9 items-center justify-center text-[13px] font-bold text-white/20">{day}</span>
                <span className="mt-0.5 h-4" />
              </div>;
            })}
            {Array.from({ length: runtime.daysInMonth }).map((_, i) => {
              const day = i + 1;
              const isChecked = checkedSet.has(day);
              const isPast = day < runtime.today;
              const isToday = day === runtime.today;
              const isMissed = isPast && !isChecked;
              const isSelected = selectedDay === day;
              return <button key={day} onClick={() => handleDayClick(day)} className="flex cursor-pointer flex-col items-center">
                <span className={`relative flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-bold transition-all ${
                  isChecked ? 'bg-[#10b981] text-white shadow-[0_2px_10px_rgba(16,185,129,0.35)]'
                  : isMissed ? 'bg-[#ef4444]/90 text-white shadow-[0_2px_10px_rgba(239,68,68,0.3)]'
                  : isToday ? 'border-2 border-[#f59e0b] text-[#f59e0b]'
                  : 'text-white/45'
                } ${isSelected ? 'ring-2 ring-[#f59e0b] ring-offset-2 ring-offset-[#14141c]' : ''}`}>
                  {day}
                  {isChecked && <span className="absolute -bottom-0.5 -end-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#10b981] ring-2 ring-[#14141c]">
                      <Check size={8} className="text-white" strokeWidth={3.5} />
                    </span>}
                </span>
                <span className="mt-0.5 flex h-4 items-center">
                  {isMissed && <span className="rounded-full bg-[#ef4444]/15 px-1.5 text-[10px] font-medium leading-[14px] text-[#f87171]">{tx("补签")}</span>}
                </span>
              </button>;
            })}
            {Array.from({ length: trailingDays }).map((_, i) => <div key={`next-${i}`} className="flex flex-col items-center">
                <span className="flex h-9 w-9 items-center justify-center text-[13px] font-bold text-white/20">{i + 1}</span>
                <span className="mt-0.5 h-4" />
              </div>)}
          </div>
          </div>
        </div>

        {/* 奖励列表 */}
        <div className="mt-3 rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] px-4 shadow-md">
          {runtime.rewards.map((reward, idx) => <div key={reward.id} className={`flex items-center gap-3 py-3.5 ${idx < runtime.rewards.length - 1 ? 'border-b border-white/5' : ''}`}>
              <img src="/images/reward-cash-bundle.png" alt="" className="w-[38px] shrink-0 object-contain" draggable={false} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-[14px] font-bold text-white">{tx(reward.name)}</span>
                  <span className="font-mono text-[13px] font-bold text-[#34d399]">+{reward.reward.toFixed(2)} USD</span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-[#8a8a93]">{tx(reward.subtitle)}</p>
              </div>
              {reward.status === 'claimed' ? <span className="flex shrink-0 items-center gap-1 text-[13px] font-bold text-[#34d399]">
                  <Check size={14} strokeWidth={2.5} />{tx("已入账")}
                </span>
                : reward.status === 'claimable' ? <button onClick={() => setClaimReward(reward)} className="h-9 shrink-0 cursor-pointer rounded-full border border-[#10b981]/60 bg-[#10b981]/5 px-5 text-[13px] font-bold text-[#34d399] transition-all hover:bg-[#10b981]/15 active:scale-[0.97]">
                  {tx("领取")}
                </button>
                : <span className="shrink-0 font-mono text-[13px] font-semibold text-white/45">
                  {runtime.checkedCount} / {reward.progressTarget}
                </span>}
            </div>)}
        </div>
          </>}
      </div>

      {/* 底部操作栏：分享 + 打卡/补签（服务端数据就绪后展示，避免基于空态误操作） */}
      {loadState === 'ready' && <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-white/5 bg-[#09090b]/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md">
        <button onClick={handleShare} aria-label={tx("分享")} className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-[14px] border border-white/5 bg-[#1a1a24] transition-colors hover:bg-[#2a2a36] active:scale-[0.97]">
          <Share size={20} className="text-white" />
        </button>
        {activeMissed ? <button onClick={handleMakeup} className="h-12 flex-1 cursor-pointer rounded-full bg-[#10b981] text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition-all hover:bg-[#0ea35d] active:scale-[0.98]">
            {tx("补签")} · {runtime.month}{tx("月")}{activeDay}{tx("日")}
          </button>
          : !activeChecked && activeDay === runtime.today ? <button onClick={handleCheckin} className="h-12 flex-1 cursor-pointer rounded-full bg-[#10b981] text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition-all hover:bg-[#0ea35d] active:scale-[0.98]">
            {tx("今日打卡")}
          </button>
          : activeChecked ? <div className="flex h-12 flex-1 items-center justify-center rounded-full bg-[#1a1a24] text-[15px] font-bold text-[#5a5a64]">
            {activeDay === runtime.today ? tx("今日已打卡") : tx("已打卡")}
          </div>
          : <div className="flex h-12 flex-1 items-center justify-center rounded-full bg-[#1a1a24] text-[15px] font-bold text-[#5a5a64]">
            {tx("待打卡")}
          </div>}
      </div>}

      {/* 补签说明弹窗 */}
      {showMakeupInfo && <div className="fixed inset-0 z-[70] flex items-center justify-center" onClick={() => setShowMakeupInfo(false)}>
          <div className="absolute inset-0 bg-black/70" />
          <div className="relative w-[300px] rounded-[24px] border-[0.5px] border-white/10 bg-[#1a1a24] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.5)]" onClick={e => e.stopPropagation()}>
            {/* 右上角关闭按钮 */}
            <button onClick={() => setShowMakeupInfo(false)} aria-label={tx("关闭")} className="absolute end-3.5 top-3.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/5 text-[#8a8a93] transition-colors hover:bg-white/10">
              <X size={14} />
            </button>
            <p className="text-center text-[16px] font-bold text-white">{tx("补签说明")}</p>
            <p className="mt-4 text-center text-[13px] leading-[20px] text-[#b4b4bc]">
              {tx("补签条件：")}<span className="font-bold text-[#34d399]">{tx("完成 1 笔真实交易")}</span>
            </p>
            <button onClick={() => { setShowMakeupInfo(false); navigate('/market'); }} className="mt-5 h-11 w-full cursor-pointer rounded-full bg-[#12b76a] text-[15px] font-bold text-white transition-all hover:bg-[#0ea35d] active:scale-[0.98]">
              {tx("去交易")}
            </button>
          </div>
        </div>}

      {/* 领取奖励弹窗（与新手启航计划一致） */}
      <ClaimRewardModal amount={claimReward ? claimReward.reward : null} onConfirm={handleClaimConfirm} onClose={() => setClaimReward(null)} />

      {/* 统一分享窗口（场景：本月交易打卡挑战） */}
      <ShareSheet
        open={showShare}
        onClose={() => setShowShare(false)}
        scene="checkin"
        headerText={tx("我的打卡日历")}
        title={tx("本月交易打卡挑战")}
        subtitle={tx("完成打卡签到，每月领赠金")}
        hookText={tx("扫码加入，一起全勤")}
        footnote={tx("每日打卡领赠金 · 全勤额外大奖")}
        shareText={(code, link) => `${tx("我在 JPMTrading 本月已打卡")} ${runtime.checkedCount} ${tx("天，赠金领到手软。每天交易就打卡，全勤还有额外大奖。来组队全勤 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`}
        fileName={`${tx('JPMTrading-打卡月历')}-${runtime.year}-${runtime.month}`}
      >
        {/* 核心视觉区：连续打卡大数字 + 迷你打卡日历 */}
        <div className="mt-3 flex items-center gap-4 rounded-[14px] bg-[#1c1c24] p-3.5">
          <div className="shrink-0 text-center">
            <div className="font-mono text-[34px] font-bold leading-none text-[#34d399]">{runtime.checkedCount}</div>
            <div className="mt-1 text-[10px] text-[#8a8a93]">{tx("已打卡")}({tx("天")})</div>
          </div>
          <div className="grid min-w-0 flex-1 grid-cols-7 gap-1">
            {Array.from({ length: runtime.daysInMonth }).map((_, i) => {
              const day = i + 1;
              const isChecked = checkedSet.has(day);
              const isToday = day === runtime.today;
              return <span key={day} className={`flex h-5 items-center justify-center rounded-[5px] text-[9px] font-bold ${isChecked ? 'bg-[#10b981] text-white' : isToday ? 'border border-[#f59e0b] text-[#f59e0b]' : 'bg-white/5 text-white/35'}`}>
                  {day}
                </span>;
            })}
          </div>
        </div>
      </ShareSheet>

      {/* Toast 提示 */}
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>;
}
