import { ChevronRight, Crown, ShieldCheck, Zap, Globe, FileText, Landmark, User, Smartphone, Info, TrendingUp, CircleDollarSign, Settings, MessageSquareText, Share2 } from 'lucide-react';
import { BottomNav } from '../../components/BottomNav';
import { PageHeader } from '../../components/PageHeader';
import { HeaderActions } from '../../components/HeaderActions';
import { ShareSheet } from '../../components/ShareSheet';
import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { tx } from "../../i18n/text";
import {
  COMPLETED_STORAGE_KEY,
  currentDraftUid,
  draftStorageKeyFor,
  type AccountOpenStep,
} from '../account-open/types';
import {
  accountOpenStepPath,
  fetchAccountOpen,
  resolveEntryStepRejection,
  resolveFirstIncompleteStep,
} from '../account-open/service';
import {
  fetchNewbieTaskRuntime,
  hasClaimableReward,
  type NewbieTaskRuntime,
} from '../../mock/newbieTaskData';
import { fetchChallengeRuntime } from '../../mock/challengeData';
const IconWrapper = ({
  children
}: {
  children: React.ReactNode;
}) => <div className="relative w-[48px] h-[48px] shrink-0 rounded-[14px] bg-gradient-to-br from-[#6c48f5]/20 via-[#6c48f5]/10 to-[#14141c] border border-[#6c48f5]/30 flex items-center justify-center shadow-[0_4px_16px_rgba(108,72,245,0.15)] group-hover:shadow-[0_4px_20px_rgba(108,72,245,0.25)] transition-shadow duration-300">
    <div className="absolute inset-0 bg-[#6c48f5] opacity-[0.15] blur-xl rounded-full" />
    <div className="relative z-10 text-[#a58dff]">
      {children}
    </div>
  </div>;

// 出入金图标：钞票 + 箭头（存入 = 资金入钞票，提取 = 资金出钞票），带资金元素更契合出入金语义
const FundsIcon = ({ direction, size = 20, className = 'text-white', strokeWidth = 1.5 }: { direction: 'in' | 'out'; size?: number; className?: string; strokeWidth?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    {/* 钞票主体 */}
    <rect x="3.5" y="10.5" width="17" height="9" rx="2.5" />
    {/* 票面金额标识 */}
    <circle cx="12" cy="15" r="2.2" />
    <path d="M6.5 15h.01" />
    <path d="M17.5 15h.01" />
    {/* 资金流向箭头：存入向下注入，提取向上提出 */}
    {direction === 'in' ? <>
        <path d="M12 3v5.5" />
        <path d="m9.5 6 2.5 2.5L14.5 6" />
      </> : <>
        <path d="M12 9V3.5" />
        <path d="m9.5 5.5 2.5-2.5 2.5 2.5" />
      </>}
  </svg>
);
const DepositIcon = (props: { size?: number; className?: string; strokeWidth?: number }) => <FundsIcon direction="in" {...props} />;
const WithdrawIcon = (props: { size?: number; className?: string; strokeWidth?: number }) => <FundsIcon direction="out" {...props} />;

// 开户入口：按开户草稿进度显示当前节点文案，点击直达对应节点；全部节点完成后隐藏该栏目
const ACCOUNT_OPEN_ENTRY_LABELS: Record<AccountOpenStep, string> = {
  country: '开户',
  personal: '完善个人信息',
  employment: '完成就业信息',
  suitability: '完成适用性评估',
  knowledge: '完成知识评估',
  identity: '完成身份验证',
  address: '完成地址验证',
  done: '开户',
};

// 身份/地址验证被审核拒绝时，入口文案切换为被拒绝提示并展示拒绝标识
const ACCOUNT_OPEN_ENTRY_REJECTED_LABELS: Partial<Record<AccountOpenStep, string>> = {
  identity: '身份认证被拒绝',
  address: '地址验证被拒绝',
};

// 开户入口状态：rejected=true 时在入口行展示红色「已拒绝」标识
interface AccountOpenEntry {
  label: string;
  path: string;
  rejected?: boolean;
}

// 本地兜底解析：服务端不可用时按本地草稿/完成标记，按流程顺序推算第一个未完成节点
// （本地草稿不含审核状态，无法识别被拒绝，兜底场景恒无拒绝标识）
function resolveAccountOpenEntry(): AccountOpenEntry | null {
  try {
    if (localStorage.getItem(COMPLETED_STORAGE_KEY) === '1') return null;
    // 草稿按用户 ID 隔离读取（旧版共享 key 不再读取），避免看到其他账号的填写进度
    const draftKey = draftStorageKeyFor(currentDraftUid());
    const raw = draftKey ? localStorage.getItem(draftKey) : null;
    const parsed = raw ? JSON.parse(raw) : null;
    const draftData = parsed?.data ?? {};
    const step = resolveFirstIncompleteStep({
      country: typeof draftData.country === 'string'
        ? draftData.country
        : draftData.country?.zh,
      fullName: draftData.fullName,
      birthDate: draftData.birthDate,
      employmentStatus: draftData.employmentStatus,
      investAnswers: draftData.investAnswers ?? null,
      knowledgeAnswers: draftData.knowledgeAnswers ?? null,
    }, { skipCountsAsDone: false });
    if (step === 'done') return null;
    return {
      label: ACCOUNT_OPEN_ENTRY_LABELS[step],
      path: accountOpenStepPath(step),
    };
  } catch {
    return { label: ACCOUNT_OPEN_ENTRY_LABELS.country, path: '/account-open' };
  }
}

const highlights = [{
  titleKey: "全网最高收益率 +92.00%",
  descKey: "作为行业领先的二元期权平台，为您提供全网极具竞争力92.%收益，让您的决策更具价值。",
  icon: () => <IconWrapper>
        <TrendingUp size={24} strokeWidth={2} />
        <div className="absolute -top-1 -end-1 w-2 h-2 bg-[#a58dff] rounded-full shadow-[0_0_8px_#a58dff] animate-pulse" />
      </IconWrapper>
}, {
  titleKey: "0交易手续费用",
  descKey: "平台不收取任何交易手续费，无论交易品种与频次，您的成本始终为零。",
  icon: () => <IconWrapper>
        <CircleDollarSign size={24} strokeWidth={2} />
      </IconWrapper>
}, {
  titleKey: "资金安全，全球合规",
  descKey: "您的资金享有高标准托管机制，遵循全球多重监管要求，层层防护，确保交易环境安全可靠。",
  icon: () => <IconWrapper>
        <ShieldCheck size={24} strokeWidth={2} />
      </IconWrapper>
}, {
  titleKey: "0延迟下单，抓住每一秒波动",
  descKey: "依托毫秒级撮合系统与实时数据对接，订单执行近乎无延迟，助您精准捕捉瞬息万变的市场波动。",
  icon: () => <IconWrapper>
        <Zap size={24} strokeWidth={2} />
      </IconWrapper>
}, {
  titleKey: "全球热门资产，一键交易",
  descKey: "汇聚全球热门资产，一屏尽览投资机会。无论黄金、比特币还是纳指，都在你掌控之中。",
  icon: () => <IconWrapper>
        <Globe size={24} strokeWidth={2} />
      </IconWrapper>
}];
export default function ProfilePage() {
  const navigate = useNavigate();
  const [currentSlide, setCurrentSlide] = useState(0);
  // 开户入口（按开户进度动态文案与跳转节点，流程完成后为 null 隐藏）
  const [accountOpenEntry, setAccountOpenEntry] = useState(resolveAccountOpenEntry);
  // 新手任务运行时（仅采用服务端数据；加载失败/无数据时保持 null，默认无红点提示）
  const [newbieRuntime, setNewbieRuntime] = useState<NewbieTaskRuntime | null>(null);
  // 分享APP（方案 v2.0 场景 8）：统一分享窗口
  const [showShare, setShowShare] = useState(false);
  // 新手任务「对外分享APP」跳转：/profile?share=app 时自动唤起分享窗口
  const location = useLocation();
  useEffect(() => {
    if (new URLSearchParams(location.search).get('share') === 'app') {
      setShowShare(true);
    }
  }, [location.search]);

  // 开户进度以服务端记录为真源：X 关闭/换设备后本地草稿可能缺失或被标记完成，
  // 只要开户流程未走完就展示入口；文案与跳转节点按流程顺序取第一个未完成节点
  // （服务端 currentStep 只是用户停留页，用户可能深链跳步，不能直接采用）。
  // skipCountsAsDone=false + pendingCountsAsDone=false：身份/地址验证只有审核通过
  // 才算完成——点过"跳过"、审核中、审核不通过都停留在该节点入口，引导用户处理；
  // 审核被拒绝时入口文案切换为「身份认证被拒绝/地址验证被拒绝」并带拒绝标识
  useEffect(() => {
    let cancelled = false;
    void fetchAccountOpen().then(record => {
      if (cancelled || !record) return;
      const step = resolveFirstIncompleteStep(record, { skipCountsAsDone: false, pendingCountsAsDone: false });
      if (step === 'done') {
        setAccountOpenEntry(null);
        return;
      }
      const rejected = resolveEntryStepRejection(record) === step;
      setAccountOpenEntry({
        label: rejected
          ? (ACCOUNT_OPEN_ENTRY_REJECTED_LABELS[step] ?? ACCOUNT_OPEN_ENTRY_LABELS[step])
          : ACCOUNT_OPEN_ENTRY_LABELS[step],
        path: accountOpenStepPath(step),
        rejected,
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 新手任务状态加载（服务端可用时以服务端为准；失败保持无红点）
  useEffect(() => {
    let cancelled = false;
    void fetchNewbieTaskRuntime().then(data => {
      if (data && !cancelled) setNewbieRuntime(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  // 仅在成功取到服务端数据后才可能展示"待领取奖励"提示
  const hasNewbieClaimable = newbieRuntime ? hasClaimableReward(newbieRuntime) : false;
  // 交易进阶挑战入口状态：新手任务完成后替换左侧活动卡（接口不可用时不替换）
  const [challengeUnlocked, setChallengeUnlocked] = useState(false);
  const [challengePool, setChallengePool] = useState(600);
  useEffect(() => {
    let cancelled = false;
    void fetchChallengeRuntime().then(data => {
      if (data && !cancelled && data.enabled && data.unlocked) {
        setChallengeUnlocked(true);
        setChallengePool(data.rewardPool);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const showPreviousSlide = () => {
    setCurrentSlide(prev => (prev - 1 + highlights.length) % highlights.length);
  };
  const showNextSlide = () => {
    setCurrentSlide(prev => (prev + 1) % highlights.length);
  };

  // Auto-play carousel
  useEffect(() => {
    const timer = setInterval(() => {
      showNextSlide();
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  // 活动卡轮播（Module 3 左卡）：新手任务/交易进阶挑战 ↔ 专属客服入口，固定 5s 自动轮播 + 左右滑动切换
  const ACTIVITY_SLIDE_COUNT = 2;
  const [activitySlide, setActivitySlide] = useState(0);
  // 记录最近一次拖拽位移：拖拽结束后的 click 事件不应触发跳转
  const activityDragOffsetRef = useRef(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setActivitySlide(prev => (prev + 1) % ACTIVITY_SLIDE_COUNT);
    }, 5000);
    return () => clearInterval(timer);
  }, []);
  const handleActivityClick = () => {
    // 滑动切换后的点击不触发跳转（避免拖拽结束时误触）
    if (Math.abs(activityDragOffsetRef.current) > 10) {
      activityDragOffsetRef.current = 0;
      return;
    }
    if (activitySlide === 1) {
      navigate('/customer-service');
    } else {
      navigate(challengeUnlocked ? '/challenge' : '/newbie-tasks');
    }
  };
  return <div className="min-h-screen bg-[#09090b] pb-28">
      {/* Header - Fixed */}
      <PageHeader className="pt-6 pb-4" rightSlot={<HeaderActions showServiceEntry />} />

      {/* Content with top padding to account for fixed header */}
      <div className="pt-[92px]">
        <div className="px-4 flex flex-col gap-4 mt-2">

          {/* Module 1: Highlights Carousel */}
          <div className="bg-[#14141c] rounded-[24px] px-5 py-3.5 relative overflow-hidden border-[0.5px] border-white/5 shadow-md">
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-2 text-[#8a8a93] text-[13px] font-medium">
                <div className="bg-white/5 p-1 rounded-md border border-white/10 flex items-center justify-center shadow-sm">
                  <Crown size={14} className="text-[#8a8a93]" />
                </div>{tx("尊享特权")}</div>
              <span className="text-[#8a8a93] text-[12px]">{tx("3048723人已获得")}</span>
            </div>

            <div className="relative h-[76px]">
              <AnimatePresence mode="wait">
                <motion.div key={currentSlide} initial={{
                opacity: 0,
                x: 10
              }} animate={{
                opacity: 1,
                x: 0
              }} exit={{
                opacity: 0,
                x: -10
              }} transition={{
                duration: 0.3
              }} drag="x" dragConstraints={{
                left: 0,
                right: 0
              }} dragElastic={0.18} onDragEnd={(_, info) => {
                if (info.offset.x > 45) {
                  showPreviousSlide();
                } else if (info.offset.x < -45) {
                  showNextSlide();
                }
              }} className="absolute inset-0 flex gap-5 items-center group">
                  {(() => {
                  const Icon = highlights[currentSlide].icon;
                  return <div className="scale-100 shrink-0"><Icon /></div>;
                })()}
                  <div className="flex flex-col justify-center flex-1 pe-1">
                    <h3 className="text-[15px] font-bold mb-1 tracking-tight text-white">{tx(highlights[currentSlide].titleKey)}</h3>
                    <p className="text-[#8a8a93] text-[12px] leading-snug line-clamp-2">
                      {tx(highlights[currentSlide].descKey)}
                    </p>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Pagination Dots */}
            <div className="flex justify-center gap-2 mt-2.5">
              {highlights.map((_, idx) => <button key={idx} type="button" aria-label={`${tx('切换到第')}${idx + 1}${tx('个尊享特权')}`} onClick={() => setCurrentSlide(idx)} className={`h-1.5 rounded-full transition-all duration-300 ${idx === currentSlide ? 'w-5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.4)]' : 'w-1.5 bg-white/20'}`} />)}
            </div>
          </div>

          {/* Module 2: 4 Functional Entry Points */}
          <div className="bg-[#14141c] rounded-[20px] p-5 border-[0.5px] border-white/5 shadow-sm flex justify-between items-center">
            {[{
            icon: DepositIcon,
            label: tx("存入资金"),
            path: '/deposit',
            size: 22
          }, {
            icon: WithdrawIcon,
            label: tx("提取资金"),
            path: '/withdraw',
            size: 22
          }, {
            icon: FileText,
            label: tx("资金记录"),
            path: '/fund-records',
            size: 19
          }, {
            icon: Landmark,
            label: tx("我的银行"),
            path: '/my-bank',
            size: 19
          }].map((item, idx) => <div key={idx} onClick={() => navigate(item.path)} className="flex flex-col items-center gap-2 cursor-pointer group">
                <div className="w-[40px] h-[40px] rounded-[14px] bg-[#1a1a24] border border-white/5 flex items-center justify-center group-hover:bg-[#2a2a36] transition-colors shadow-sm">
                  <item.icon size={item.size} className="text-white" strokeWidth={1.5} />
                </div>
                <span className="text-[12px] font-medium text-white/90">{item.label}</span>
              </div>)}
          </div>

          {/* Module 3: Activity Card Group */}
          <div className="flex gap-3 h-[240px]">
            {/* Left: 活动轮播卡（5s 自动轮播 + 左右滑动切换）：
                Slide 1 = 新手任务/交易进阶挑战入口；Slide 2 = 专属客服 VIP 入口 */}
            <div
              onClick={handleActivityClick}
              className="w-[48%] shrink-0 bg-[#14141c] rounded-[20px] border-[0.5px] border-white/5 shadow-md overflow-hidden cursor-pointer group hover:bg-[#181822] active:scale-[0.98] transition-all relative"
            >
              <div className="absolute inset-0 px-4 pt-4 pb-7">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activitySlide}
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -24 }}
                    transition={{ duration: 0.3 }}
                    drag="x"
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.18}
                    onDragEnd={(_, info) => {
                      activityDragOffsetRef.current = info.offset.x;
                      if (info.offset.x > 45) {
                        setActivitySlide(prev => (prev - 1 + ACTIVITY_SLIDE_COUNT) % ACTIVITY_SLIDE_COUNT);
                      } else if (info.offset.x < -45) {
                        setActivitySlide(prev => (prev + 1) % ACTIVITY_SLIDE_COUNT);
                      }
                    }}
                    className="flex h-full flex-col"
                  >
                    {activitySlide === 0 ? <>
                        <h3 className="text-[15px] font-bold tracking-tight text-white truncate">{challengeUnlocked ? tx("交易进阶挑战") : tx("新手启航计划")}</h3>
                        <p className="text-[11px] text-[#8a8a93] mt-1 leading-snug truncate">
                          {challengeUnlocked
                            ? tx("完成交易挑战，每月可得{{amount}}美元", { amount: challengePool })
                            : hasNewbieClaimable
                              ? <span className="font-bold text-[#f59e0b]">{tx("您有一笔奖励未领取")}</span>
                              : <>{tx("完成新手任务，可得")} <span className="text-[#10b981] font-bold">500USD</span>{tx("现金")}</>}
                        </p>
                        <div className="flex-1 relative mt-2 min-h-0">
                          <img src="/images/task-card-art.webp" alt="" className="absolute inset-0 m-auto max-h-full max-w-full object-contain drop-shadow-[0_10px_24px_rgba(108,72,245,0.4)] transition-transform duration-500 group-hover:scale-105" draggable={false} />
                        </div>
                      </> : <>
                        <h3 className="text-[15px] font-bold tracking-tight text-white truncate">{tx("VIP专属客服")}</h3>
                        <p className="text-[11px] text-[#8a8a93] mt-1 leading-snug truncate">{tx("1V1通道，7×24小时全天候响应")}</p>
                        <div className="flex-1 relative mt-2 min-h-0">
                          {/* 本地 WebP 素材：frontend/public/images/customer-service-art.webp */}
                          <img src="/images/customer-service-art.webp" alt="" className="absolute inset-0 m-auto max-h-full max-w-full object-contain drop-shadow-[0_10px_24px_rgba(108,72,245,0.4)] transition-transform duration-500 group-hover:scale-105" draggable={false} />
                        </div>
                      </>}
                  </motion.div>
                </AnimatePresence>
              </div>
              {/* 轮播指示点 */}
              <div className="absolute bottom-2 start-1/2 flex -translate-x-1/2 rtl:translate-x-1/2 gap-1.5">
                {Array.from({ length: ACTIVITY_SLIDE_COUNT }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`${tx('切换到第')}${idx + 1}${tx('个活动')}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      setActivitySlide(idx);
                    }}
                    className={`h-1.5 rounded-full transition-all duration-300 ${idx === activitySlide ? 'w-4 bg-white shadow-[0_0_6px_rgba(255,255,255,0.4)]' : 'w-1.5 bg-white/25'}`}
                  />
                ))}
              </div>
            </div>
            {/* Right column（min-w-0：防止内部 truncate 文本撑大 min-content，把左卡挤压变形） */}
            <div className="flex-1 min-w-0 flex flex-col gap-3">
              {/* 邀请好友 */}
              <div onClick={() => navigate('/invite')} className="flex-1 bg-[#14141c] rounded-[20px] border-[0.5px] border-white/5 shadow-md px-4 pt-4 pb-3 cursor-pointer group hover:bg-[#181822] active:scale-[0.98] transition-all">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-bold tracking-tight text-white truncate">{tx("邀请好友")}</h3>
                    <p className="text-[11px] text-[#8a8a93] mt-1 leading-snug truncate">{tx("邀好友，领赠金")}</p>
                  </div>
                  <img src="/images/icon-invite.webp" alt="" className="w-[64px] h-[64px] shrink-0 object-contain drop-shadow-[0_4px_14px_rgba(245,158,11,0.35)] transition-transform duration-500 group-hover:scale-105" draggable={false} />
                </div>
                <div className="flex items-center gap-0.5 mt-1.5 text-[12px] font-medium text-[#a58dff] whitespace-nowrap">
                  {tx("立即参与")}
                  <ChevronRight size={13} className="rtl:rotate-180 transition-transform duration-300 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 shrink-0"  />
                </div>
              </div>
              {/* 打卡签到 */}
              <div onClick={() => navigate('/checkin')} className="flex-1 bg-[#14141c] rounded-[20px] border-[0.5px] border-white/5 shadow-md px-4 pt-4 pb-3 cursor-pointer group hover:bg-[#181822] active:scale-[0.98] transition-all">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-bold tracking-tight text-white truncate">{tx("打卡签到")}</h3>
                    <p className="text-[11px] text-[#8a8a93] mt-1 leading-snug truncate">{tx("天天领赠金")}</p>
                  </div>
                  <img src="/images/icon-checkin.webp" alt="" className="w-[64px] h-[64px] shrink-0 object-contain drop-shadow-[0_4px_14px_rgba(16,185,129,0.35)] transition-transform duration-500 group-hover:scale-105" draggable={false} />
                </div>
                <div className="flex items-center gap-0.5 mt-1.5 text-[12px] font-medium text-[#a58dff] whitespace-nowrap">
                  {tx("立即参与")}
                  <ChevronRight size={13} className="rtl:rotate-180 transition-transform duration-300 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 shrink-0"  />
                </div>
              </div>
            </div>
          </div>

          {/* Module 4: Other Entry Points List */}
          <div className="bg-[#14141c] rounded-[20px] px-4 py-2 border-[0.5px] border-white/5 shadow-sm">
            {[{
            icon: User,
            label: tx("个人资料"),
            path: '/personal-info'
          }, ...(accountOpenEntry ? [{
            icon: FileText,
            label: tx(accountOpenEntry.label),
            path: accountOpenEntry.path,
            rejected: accountOpenEntry.rejected === true,
          }] : []), {
            icon: MessageSquareText,
            label: tx("意见反馈"),
            path: '/feedback'
          }, {
            icon: Smartphone,
            label: tx("安装APP"),
            path: '/install-app'
          }, {
            icon: Share2,
            label: tx("分享APP"),
            path: '__share_app__'
          }, {
            icon: Settings,
            label: tx("设置"),
            path: '/settings'
          }].map((item, idx) => <div key={idx} onClick={() => {
                // 分享APP：唤起统一分享窗口（方案 v2.0 场景 8）
                if (item.path === '__share_app__') {
                  setShowShare(true);
                  return;
                }
                navigate(item.path);
              }} className="flex items-center justify-between py-4 cursor-pointer hover:bg-white/[0.02] -mx-4 px-4 transition-colors border-b border-white/5">
                <div className="flex items-center gap-3">
                  <item.icon size={18} className="text-[#8a8a93]" strokeWidth={1.5} />
                  <span className="text-[14px] font-medium text-white/90">
                    {item.label}
                  </span>
                  {/* 身份/地址验证审核被拒绝的红色标识 */}
                  {item.rejected && <span className="rounded-full bg-[#ef4444]/15 px-2 py-0.5 text-[10px] font-bold text-[#ef4444]">
                      {tx("已拒绝")}
                    </span>}
                </div>
                <ChevronRight size={16} className="rtl:rotate-180 text-[#8a8a93]"  />
              </div>)}
            <div onClick={() => navigate('/about-us')} className="flex items-center justify-between py-4 cursor-pointer hover:bg-white/[0.02] -mx-4 px-4 transition-colors">
              <div className="flex items-center gap-3">
                <Info size={18} className="text-[#8a8a93]" strokeWidth={1.5} />
                <span className="text-[14px] font-medium text-white/90">{tx("关于我们")}</span>
              </div>
              <ChevronRight size={16} className="rtl:rotate-180 text-[#8a8a93]"  />
            </div>
          </div>

        </div>
      </div>

      <ShareSheet
        open={showShare}
        onClose={() => setShowShare(false)}
        scene="app"
        headerText={tx("邀你一起交易赚钱")}
        title=""
        hookText={tx("扫码注册，领新人500美元奖励")}
        footnote={tx("真实行情 · 收益实时结算 · 实时出入金")}
        shareText={(code, link) => `${tx("我最近在用 JPMTrading 玩全球品种短线：15 秒起投，看涨看跌两秒下单，行情实时免费看。新人注册还有启航礼包，填我的邀请码 ")}${code}${tx(" → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`}
        fileName={tx('JPMTrading-APP分享')}
      >
        {/* 核心视觉区：APP 主视觉插画（全卡宽，居中展示）+ 副文案居中排布在插画下方
            图片路径 public/images/app-hero.webp，由设计侧替换 */}
        <div className="mt-3">
          <div className="flex justify-center">
            <img src="/images/app-hero.webp" alt="JPMTrading" crossOrigin="anonymous" className="w-full object-contain" draggable={false} />
          </div>
          <p className="mt-2 text-center text-[12px] leading-snug text-[#8a8a93]">{tx("全球行情免费看、15 秒起投、实时结算、实时出入金，新人还有500美元启航礼包")}</p>
        </div>
      </ShareSheet>
      <BottomNav />
    </div>;
}
