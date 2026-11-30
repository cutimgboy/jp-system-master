import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, Clock, Gift, Share2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Toast } from '../../components/Toast';
import { ClaimRewardModal } from '../../components/ClaimRewardModal';
import { ShareSheet } from '../../components/ShareSheet';
import { tx } from '../../i18n/text';
import {
  claimChallengeTaskApi,
  fetchChallengeRuntime,
  getChallengeRuntimeLocal,
  type ChallengePeriodKey,
  type ChallengeRuntime,
  type ChallengeTask
} from '../../mock/challengeData';

type PeriodBlock = ChallengeRuntime['weekly'];

// 页面加载态：loading=加载中 / ready=服务端数据就绪 / failed=加载失败（空态+重试）
type ChallengeLoadState = 'loading' | 'ready' | 'failed';

// 任务状态操作区：已入账 / 领取 / 去完成（与新手启航计划一致）
const TaskAction = ({ task, onClaim, onGo }: {
  task: ChallengeTask;
  onClaim: (task: ChallengeTask) => void;
  onGo: (target: string) => void;
}) => {
  if (task.status === 'claimed') {
    return <div className="flex shrink-0 items-center gap-1 text-[#34d399]">
        <Check size={15} strokeWidth={3} />
        <span className="text-[13px] font-medium">{tx("已入账")}</span>
      </div>;
  }
  if (task.status === 'claimable') {
    return <button onClick={() => onClaim(task)} className="shrink-0 h-9 px-5 rounded-full border border-[#10b981]/60 bg-[#10b981]/5 text-[#34d399] text-[13px] font-bold hover:bg-[#10b981]/15 active:scale-95 transition-all cursor-pointer">
        {tx("领取")}
      </button>;
  }
  return <button onClick={() => onGo(task.targetPath)} className="shrink-0 h-8 px-3.5 rounded-full bg-[#f59e0b]/10 border border-[#f59e0b]/35 text-[#f59e0b] text-[12px] font-bold hover:bg-[#f59e0b]/20 active:scale-95 transition-all cursor-pointer">
      {tx("去完成")}
    </button>;
};

// 进度文案：次数类 x/y，金额类 $x/$y
const progressText = (task: ChallengeTask) => {
  const isMoney = task.metric === 'deposit' || task.metric === 'categoryVolume';
  return isMoney
    ? `$${Math.min(task.progress, task.target)}/$${task.target}`
    : `${Math.min(task.progress, task.target)}/${task.target}`;
};

// 周期倒计时文案：本周 X天X小时 / 本月 X天
const countdownText = (block: PeriodBlock, periodType: ChallengePeriodKey) => {
  const { days, hours } = block.countdown;
  if (periodType === 'week') {
    return `${days}${tx("天")}${hours ?? 0}${tx("小时")}`;
  }
  return `${days}${tx("天")}`;
};

// 任务进度百分比：已领取视为 100%，其余按 当前值/目标值 计算
const progressPercent = (task: ChallengeTask) => {
  if (task.status === 'claimed' || task.target <= 0) return 100;
  return Math.min(100, Math.round((task.progress / task.target) * 100));
};

export function Challenge() {
  const navigate = useNavigate();
  // 返回：站内有上一页则返回上一页；以新标签直接打开（无站内历史）时回退到"我的"页
  const handleBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/profile', { replace: true });
  };
  // 状态以服务端为准：初始为中性空态运行时（不伪造任务进度/领取状态）
  const [runtime, setRuntime] = useState<ChallengeRuntime>(getChallengeRuntimeLocal);
  const [loadState, setLoadState] = useState<ChallengeLoadState>('loading');
  const [activePeriod, setActivePeriod] = useState<ChallengePeriodKey>('week');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  // 待领取弹窗：展示当前任务奖励金额，确认后真正入账
  const [claimTask, setClaimTask] = useState<ChallengeTask | null>(null);
  // 挑战进度分享（方案 v2.0 场景 4）：统一分享窗口
  const [showShare, setShowShare] = useState(false);
  // 倒计时归零自动刷新：记录本秒是否已在当前周期内触发过刷新
  const refreshingRef = useRef(false);

  const loadRuntime = () => {
    setLoadState('loading');
    void fetchChallengeRuntime().then(data => {
      if (data) {
        setRuntime(data);
        setLoadState('ready');
      } else {
        setLoadState('failed');
      }
    });
  };

  // 加载服务端运行时，失败展示空态并支持重试
  useEffect(() => {
    loadRuntime();
  }, []);

  // 每 30 秒校验倒计时：归零（周/月重置）时自动刷新页面数据并重置任务状态
  useEffect(() => {
    if (loadState !== 'ready') return;
    const timer = window.setInterval(() => {
      const block = activePeriod === 'week' ? runtime.weekly : runtime.monthly;
      if (!refreshingRef.current && block.countdown.totalMs <= 0) {
        refreshingRef.current = true;
        void fetchChallengeRuntime().then(data => {
          refreshingRef.current = false;
          if (data) setRuntime(data);
        });
      }
    }, 30 * 1000);
    return () => window.clearInterval(timer);
  }, [loadState, activePeriod, runtime]);

  // 点击列表"领取"：先弹窗展示奖励
  const handleClaimRequest = (task: ChallengeTask) => {
    setClaimTask(task);
  };

  // 弹窗内确认领取：走服务端领取（赠金入账）；失败报错并保持任务未领取状态
  const handleClaimConfirm = () => {
    const task = claimTask;
    const periodType = task?.id.startsWith('wk-') ? 'week' : 'month';
    setClaimTask(null);
    if (!task) return;
    void (async () => {
      const ok = await claimChallengeTaskApi(periodType, task.id);
      if (!ok) {
        setToast({ message: tx("领取失败，请稍后重试"), type: 'error' });
        return;
      }
      // 领取成功：以服务端最新数据为准；刷新失败时仅在本地标记该任务已入账
      const data = await fetchChallengeRuntime();
      if (data) {
        setRuntime(data);
      } else if (periodType === 'week') {
        setRuntime(prev => ({
          ...prev,
          weekly: { ...prev.weekly, tasks: prev.weekly.tasks.map(item => item.id === task.id ? { ...item, status: 'claimed' as const } : item) }
        }));
      } else {
        setRuntime(prev => ({
          ...prev,
          monthly: { ...prev.monthly, tasks: prev.monthly.tasks.map(item => item.id === task.id ? { ...item, status: 'claimed' as const } : item) }
        }));
      }
      setToast({ message: tx("领取成功！奖励已发放到您的账户"), type: 'success' });
    })();
  };

  const handleGoTask = (target: string) => {
    navigate(target);
  };

  const block = activePeriod === 'week' ? runtime.weekly : runtime.monthly;
  const tasks = block.tasks;
  const locked = loadState === 'ready' && !runtime.unlocked;
  const currentPeriodReward = block.claimedTotal;

  return <div className="min-h-screen bg-[#09090b] text-white">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* 顶部返回栏 */}
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={handleBack} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx("交易进阶挑战")}</h1>
        {/* 顶部右侧分享入口（方案 v2.0 场景 4） */}
        <button onClick={() => setShowShare(true)} aria-label={tx("分享")} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 active:scale-95">
          <Share2 size={20} />
        </button>
      </div>

      <div className="px-5 pb-[60px] pt-6">
        {loadState === 'loading' ? <div className="py-20 text-center text-[14px] text-[#8a8a93]">{tx("加载中...")}</div>
          : loadState === 'failed' ? <div className="flex flex-col items-center rounded-[16px] border border-white/5 bg-[#14141c] px-5 py-16 text-center">
              <p className="text-[14px] text-[#8a8a93]">{tx("网络异常，请检查网络后重试")}</p>
              <button onClick={loadRuntime} className="mt-5 h-10 cursor-pointer rounded-full bg-[#10b981] px-8 text-[13px] font-bold text-white transition-all hover:bg-[#0ea35d] active:scale-[0.98]">
                {tx("重试")}
              </button>
            </div>
          : <>
        {/* Hero：渐变横幅（标题 + 副标题 + 奖励池高亮） */}
        <div className="relative overflow-hidden rounded-[20px] border border-[#6c48f5]/25 bg-[linear-gradient(135deg,rgba(108,72,245,0.35)_0%,rgba(108,72,245,0.12)_55%,rgba(20,20,28,0.6)_100%)] px-5 py-5">
          <div className="pointer-events-none absolute -end-12 -top-16 h-44 w-44 rounded-full bg-[#6c48f5]/35 blur-[60px]" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-white/[0.06] to-transparent" />
          <div className="relative">
            <h2 className="text-[22px] font-bold tracking-tight">{tx("交易进阶挑战")}</h2>
            <p className="mt-1.5 text-[12px] leading-snug text-white/60">
              {tx("完成本周/本月指定挑战，每月最高可得")} <span className="font-mono text-[15px] font-bold text-[#f59e0b]">{runtime.rewardPool} USD</span> {tx("赠金")}
            </p>
          </div>
        </div>

        {/* 数据看板：本月/本周累计入账奖励（保留两位小数） */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="bg-[#14141c] border border-white/5 rounded-[14px] px-4 py-3.5">
            <p className="text-[11px] text-[#8a8a93]">{tx("本月累计入账奖励")}</p>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-[22px] font-bold font-mono leading-none text-[#34d399]">{runtime.monthly.claimedTotal.toFixed(2)}</span>
              <span className="text-[12px] text-[#8a8a93] font-medium">USD</span>
            </div>
          </div>
          <div className="bg-[#14141c] border border-white/5 rounded-[14px] px-4 py-3.5">
            <p className="text-[11px] text-[#8a8a93]">{tx("本周累计入账奖励")}</p>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-[22px] font-bold font-mono leading-none text-[#34d399]">{runtime.weekly.claimedTotal.toFixed(2)}</span>
              <span className="text-[12px] text-[#8a8a93] font-medium">USD</span>
            </div>
          </div>
        </div>

        {locked ? <div className="mt-6 bg-[#14141c] border border-white/5 rounded-[16px] px-5 py-8 text-center">
            <Gift size={30} className="mx-auto text-[#6c48f5]" />
            <p className="mt-3 text-[14px] text-white/80">{tx("完成新手启航任务后解锁")}</p>
            <button onClick={() => navigate('/newbie-tasks')} className="mt-5 h-10 px-6 rounded-full bg-[#6c48f5] text-[13px] font-bold text-white active:scale-95 transition-all cursor-pointer">
              {tx("前往新手任务")}
            </button>
          </div> : <>
          {/* 周期 Tabs：Tab 内嵌倒计时（本周 X天X小时 / 本月 X天） */}
          <div className="mt-4 flex gap-2">
            {(['week', 'month'] as ChallengePeriodKey[]).map(period => {
              const periodBlock = period === 'week' ? runtime.weekly : runtime.monthly;
              const active = period === activePeriod;
              const claimableCount = periodBlock.tasks.some(task => task.status === 'claimable');
              return <button key={period} onClick={() => setActivePeriod(period)} className={`relative flex-1 h-11 rounded-[12px] text-[13px] font-bold transition-all cursor-pointer ${active ? 'bg-[#10b981] text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)]' : 'bg-[#1a1a24] text-[#8a8a93] border border-white/5 hover:text-white/80'}`}>
                  <span className="inline-flex items-center gap-1.5">
                    {tx(period === 'week' ? "本周任务" : "本月任务")}
                    <span className={`text-[11px] font-medium font-mono ${active ? 'text-white/80' : 'text-[#5a5a64]'}`}>
                      ({countdownText(periodBlock, period)})
                    </span>
                  </span>
                  {claimableCount && <span className="absolute -end-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#f43f5e] shadow-[0_0_6px_rgba(244,63,94,0.6)]" aria-label={tx("有待领取奖励")} />}
                </button>;
            })}
          </div>

          {/* 当前周期累计入账 + 重置说明 */}
          <div className="mt-3 flex items-center justify-between bg-[#14141c] border border-white/5 rounded-[14px] px-4 py-3">
            <div className="flex items-center gap-2">
              <Gift size={15} className="text-[#f59e0b] shrink-0" />
              <span className="text-[12px] text-[#8a8a93]">
                {tx(activePeriod === 'week' ? "本周累计入账奖励" : "本月累计入账奖励")} <span className="text-[#f59e0b] font-bold font-mono">{currentPeriodReward.toFixed(2)} USD</span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Clock size={15} className="text-[#8a8a93] shrink-0" />
              <span className="text-[12px] text-[#8a8a93]">{tx("剩余")} <span className="text-[#f59e0b] font-bold">{countdownText(block, activePeriod)}</span></span>
            </div>
          </div>

          {/* 任务列表：当前进度 + 操作区 */}
          <div className="mt-3 bg-[#14141c] border border-white/5 rounded-[16px] px-4 py-1">
            {tasks.map(task => <div key={task.id} className="py-3.5 border-b border-white/5 last:border-b-0">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-[12px] bg-gradient-to-br from-[#10b981]/25 via-[#10b981]/8 to-transparent border border-[#10b981]/25 flex items-center justify-center shrink-0">
                    <img src="/images/reward-cash-bundle.png" alt="" className="w-[30px] object-contain" draggable={false} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <span className="text-[14px] font-bold text-white leading-tight">{tx(task.name)}</span>
                      <span className="text-[13px] font-bold text-[#34d399] font-mono">+{task.reward.toFixed(2)} USD</span>
                    </div>
                    <p className="text-[11px] text-[#8a8a93] mt-0.5 leading-snug">{tx(task.subtitle)}</p>
                  </div>
                  <TaskAction task={task} onClaim={handleClaimRequest} onGo={handleGoTask} />
                </div>
                <div className="mt-2.5 flex items-center gap-2.5 ps-[56px]">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${task.status === 'claimed' ? 'bg-white/25' : 'bg-[linear-gradient(90deg,#10b981,#34d399)]'}`}
                      style={{ width: `${progressPercent(task)}%` }}
                    />
                  </div>
                  <span className={`shrink-0 text-[11px] font-mono ${task.status === 'claimable' ? 'text-[#34d399]' : 'text-[#5a5a64]'}`}>
                    {progressText(task)}
                  </span>
                </div>
              </div>)}
          </div>
        </>}
          </>}
      </div>

      {/* 领取奖励弹窗 */}
      <ClaimRewardModal amount={claimTask ? claimTask.reward : null} onConfirm={handleClaimConfirm} onClose={() => setClaimTask(null)} />

      {/* 统一分享窗口（场景：交易进阶挑战） */}
      <ShareSheet
        open={showShare}
        onClose={() => setShowShare(false)}
        scene="challenge"
        headerText={tx("邀你一起交易赚钱")}
        title={tx("交易进阶挑战")}
        subtitle={tx("完成本月挑战，最高可得 {{amount}} 美元，奖励直接到账。", { amount: runtime.rewardPool })}
        hookText={tx("注册就能从第 1 关开始闯，奖励步步领")}
        footnote={tx("越交易越有奖 · 奖励直接到账")}
        shareText={(code, link) => `${tx("JPMTrading 交易进阶挑战奖励拿了一路。交易量越大，奖励越高。注册从第 1 关开始 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`}
        fileName={tx('JPMTrading-交易进阶挑战')}
      >
        {/* 核心视觉区：进阶挑战插画（居中展示） */}
        <div className="mt-3 flex justify-center">
          <img src="/images/task-card-art.webp" alt="" className="h-[130px] w-auto object-contain" draggable={false} />
        </div>
      </ShareSheet>
    </div>;
}
