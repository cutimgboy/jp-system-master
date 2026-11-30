import { useEffect, useState } from 'react';
import { Check, ChevronLeft, Clock, Gift, Share2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Toast } from '../../components/Toast';
import { ClaimRewardModal } from '../../components/ClaimRewardModal';
import { ShareSheet } from '../../components/ShareSheet';
import { tx } from '../../i18n/text';
import {
  NEWBIE_CATEGORIES,
  claimNewbieTaskApi,
  fetchNewbieTaskRuntime,
  getClaimableCountByCategory,
  getNewbieTaskRuntime,
  type NewbieCategoryKey,
  type NewbieTaskDef,
  type NewbieTaskRuntime,
  type NewbieTaskStatus
} from '../../mock/newbieTaskData';

type TaskItem = NewbieTaskDef & { status: NewbieTaskStatus };

// 页面加载态：loading=加载中 / ready=服务端数据就绪 / failed=加载失败（空态+重试）
type NewbieLoadState = 'loading' | 'ready' | 'failed';

// 任务状态操作区：已入账 / 领取 / 去完成
const TaskAction = ({ task, onClaim, onGo }: {
  task: TaskItem;
  onClaim: (task: TaskItem) => void;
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
  return <button onClick={() => onGo(task.target)} className="shrink-0 h-8 px-3.5 rounded-full bg-[#f59e0b]/10 border border-[#f59e0b]/35 text-[#f59e0b] text-[12px] font-bold hover:bg-[#f59e0b]/20 active:scale-95 transition-all cursor-pointer">
      {tx("去完成")}
    </button>;
};

export function NewbieTasks() {
  const navigate = useNavigate();
  // 返回：站内有上一页则返回上一页；以新标签直接打开（无站内历史）时回退到"我的"页
  const handleBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/profile', { replace: true });
  };
  // 状态以服务端为准：初始为中性空态运行时（不伪造可领取/已入账任务）
  const [runtime, setRuntime] = useState<NewbieTaskRuntime>(getNewbieTaskRuntime);
  const [loadState, setLoadState] = useState<NewbieLoadState>('loading');
  const [activeCategory, setActiveCategory] = useState<NewbieCategoryKey>('account');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  // 待领取弹窗：展示当前任务奖励金额，确认后真正入账
  const [claimTask, setClaimTask] = useState<TaskItem | null>(null);
  // 启航计划分享（方案 v2.0 场景 5）：统一分享窗口
  const [showShare, setShowShare] = useState(false);

  const loadRuntime = () => {
    setLoadState('loading');
    void fetchNewbieTaskRuntime().then(data => {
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

  // 点击列表"领取"：先弹窗展示奖励
  const handleClaimRequest = (task: TaskItem) => {
    setClaimTask(task);
  };

  // 弹窗内确认领取：走服务端领取（赠金入账）；失败报错并保持任务未领取状态
  const handleClaimConfirm = () => {
    const task = claimTask;
    setClaimTask(null);
    if (!task) return;
    void (async () => {
      const ok = await claimNewbieTaskApi(task.id);
      if (!ok) {
        setToast({ message: tx("领取失败，请稍后重试"), type: 'error' });
        return;
      }
      // 领取成功：以服务端最新数据为准；刷新失败时仅在本地标记该任务已入账
      const data = await fetchNewbieTaskRuntime();
      if (data) {
        setRuntime(data);
      } else {
        setRuntime(prev => ({
          ...prev,
          tasks: prev.tasks.map(item => item.id === task.id ? { ...item, status: 'claimed' as NewbieTaskStatus } : item)
        }));
      }
      setToast({ message: tx("领取成功！奖励已发放到您的账户"), type: 'success' });
    })();
  };

  const handleGoTask = (target: string) => {
    navigate(target);
  };

  const categoryTasks = runtime.tasks.filter(task => task.category === activeCategory);

  return <div className="min-h-screen bg-[#09090b] text-white">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* 顶部返回栏 */}
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={handleBack} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 whitespace-nowrap text-[18px] font-medium">{tx("新手启航计划")}</h1>
        {/* 顶部右侧分享入口（方案 v2.0 场景 5） */}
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
        {/* Hero：标题 + 副标题 + 奖励视觉 */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[22px] font-bold tracking-tight">{tx("新手启航计划")}</h2>
            <p className="text-[12px] text-[#8a8a93] mt-1.5 leading-snug">{tx("完成以下新手任务，解锁")} <span className="text-[#34d399] font-bold font-mono">500 USD</span> {tx("增金")}</p>
            <div className="mt-5">
              <p className="text-[12px] text-[#8a8a93]">{tx("已入账奖励")}</p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-[26px] font-bold font-mono leading-none">{runtime.claimedTotal.toFixed(2)}</span>
                <span className="text-[13px] text-[#8a8a93] font-medium">USD</span>
              </div>
            </div>
          </div>
          <img src="/images/task-card-art.webp" alt="" className="h-[130px] w-auto shrink-0 object-contain drop-shadow-[0_10px_24px_rgba(108,72,245,0.4)]" draggable={false} />
        </div>

        {/* 里程碑进度条：数值/节点/类目名三段分离；点击节点或类目名切换下方任务列表 */}
        <div className="mt-6">
          {/* 上行：累计奖励数值 */}
          <div className="flex justify-between">
            {NEWBIE_CATEGORIES.map((category, index) => {
              const active = runtime.activeMilestones[index];
              const selected = category.key === activeCategory;
              return <button key={category.key} onClick={() => setActiveCategory(category.key)} className={`w-1/5 text-center text-[12px] font-bold font-mono cursor-pointer transition-colors ${selected ? 'text-[#34d399]' : active ? 'text-[#34d399]/80 hover:text-[#34d399]' : 'text-[#5a5a64] hover:text-[#8a8a93]'}`}>
                  +{category.cumulativeReward}
                </button>;
            })}
          </div>
          {/* 中行：轨道穿过节点中心；已点亮区间填充绿色 */}
          <div className="relative mt-2.5">
            <div className="absolute start-[10%] end-[10%] top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-[#2a2a34]" />
            <div className="absolute start-[10%] top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-[#10b981] transition-all duration-500" style={{ width: `${Math.max(0, runtime.progressPercent - 10)}%` }} />
            <div className="relative flex justify-between">
              {NEWBIE_CATEGORIES.map((category, index) => {
                const active = runtime.activeMilestones[index];
                const selected = category.key === activeCategory;
                return <button key={category.key} onClick={() => setActiveCategory(category.key)} className="flex w-1/5 cursor-pointer justify-center" title={tx(category.nameKey)}>
                    <div className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 transition-all ${selected ? 'ring-2 ring-[#34d399]/40 ring-offset-2 ring-offset-[#09090b]' : ''} ${active ? 'border-[#10b981] bg-[#10b981]' : 'border-[#3a3a44] bg-[#1a1a24] hover:border-[#5a5a64]'}`}>
                      {active && <Check size={11} strokeWidth={4} className="text-white" />}
                    </div>
                  </button>;
              })}
            </div>
          </div>
          {/* 下行：类目名（当前选中绿色高亮） */}
          <div className="mt-2.5 flex justify-between">
            {NEWBIE_CATEGORIES.map(category => {
              const selected = category.key === activeCategory;
              return <button key={category.key} onClick={() => setActiveCategory(category.key)} className={`w-1/5 cursor-pointer text-center text-[11px] transition-colors ${selected ? 'font-bold text-[#34d399]' : 'text-[#8a8a93] hover:text-white/70'}`}>
                  {tx(category.nameKey)}
                </button>;
            })}
          </div>
        </div>

        {/* 待领取 + 活动倒计时 */}
        <div className="mt-5 flex items-center justify-between bg-[#14141c] border border-white/5 rounded-[14px] px-4 py-3">
          <div className="flex items-center gap-2">
            <Gift size={15} className="text-[#f59e0b] shrink-0" />
            <span className="text-[12px] text-[#8a8a93]"><span className="text-[#f59e0b] font-bold font-mono">{runtime.remainingReward.toFixed(2)} USD</span> {tx("待领取")}</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock size={15} className="text-[#8a8a93] shrink-0" />
            <span className="text-[12px] text-[#8a8a93]"><span className="text-[#f59e0b] font-bold">{tx("活动剩余 {{count}} 天", { count: runtime.daysLeft })}</span></span>
          </div>
        </div>

        {/* 任务类目 Tabs（该类目下有待领取奖励时展示红点）
            pt-1/pe-1：为按钮右上角 -top-1/-end-1 的红点预留空间，
            overflow-x-auto 会连带裁切纵向溢出，无顶部内边距时红点上半会被裁掉 */}
        <div className="mt-4 flex gap-2 overflow-x-auto pt-1 pb-1 pe-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {NEWBIE_CATEGORIES.map(category => {
            const active = category.key === activeCategory;
            const claimableCount = getClaimableCountByCategory(runtime, category.key);
            return <button key={category.key} onClick={() => setActiveCategory(category.key)} className={`relative shrink-0 h-9 px-4 rounded-[10px] text-[13px] font-bold transition-all cursor-pointer ${active ? 'bg-[#10b981] text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)]' : 'bg-[#1a1a24] text-[#8a8a93] border border-white/5 hover:text-white/80'}`}>
                {tx(category.nameKey)}
                {claimableCount > 0 && <span className="absolute -end-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#f43f5e] shadow-[0_0_6px_rgba(244,63,94,0.6)]" aria-label={tx("有待领取奖励")} />}
              </button>;
          })}
        </div>

        {/* 当前类目任务列表 */}
        <div className="mt-3 bg-[#14141c] border border-white/5 rounded-[16px] px-4 py-1">
          {categoryTasks.map(task => <div key={task.id} className="flex items-center gap-3 py-3.5 border-b border-white/5 last:border-b-0">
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
            </div>)}
        </div>
          </>}
      </div>

      {/* 领取奖励弹窗 */}
      <ClaimRewardModal amount={claimTask ? claimTask.reward : null} onConfirm={handleClaimConfirm} onClose={() => setClaimTask(null)} />

      {/* 统一分享窗口（场景：新手启航计划） */}
      <ShareSheet
        open={showShare}
        onClose={() => setShowShare(false)}
        scene="newbie"
        headerText={tx("邀你一起交易赚钱")}
        title={tx("新手启航计划")}
        subtitle={`${tx("完成新手任务，解锁")} 500 USD ${tx("赠金")}`}
        hookText={tx("扫码领取你的启航礼包")}
        footnote={tx("注册领礼包 · 代金券开首单 · 零成本起步")}
        shareText={(code, link) => `${tx("JPMTrading 新人启航计划：注册送礼包、首充有加赠、首单零成本（代金券）。三步领完新人奖励 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`}
        fileName={tx('JPMTrading-新手启航计划')}
      >
        {/* 核心视觉区：新手计划插画（居中展示） */}
        <div className="mt-3 flex justify-center">
          <img src="/images/task-card-art.webp" alt="" className="h-[130px] w-auto object-contain" draggable={false} />
        </div>
      </ShareSheet>
    </div>;
}
