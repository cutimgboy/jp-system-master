import { useEffect, useState, type ReactNode } from 'react';
import { Banknote, ChevronLeft, Info, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Toast } from '../../components/Toast';
import { ClaimRewardModal } from '../../components/ClaimRewardModal';
import { ShareSheet } from '../../components/ShareSheet';
import { copyText } from '../../utils/copyText';
import { reportInteraction } from '../../mock/newbieTaskData';
import { tx } from '../../i18n/text';
import {
  type InviteFriendView,
  type InviteRuntime,
} from '../../mock/inviteData';
import { fetchInviteInfo, fetchInviteRewards, claimInviteRewardApi, type InviteInfo } from '../../services/invite';

type TabKey = 'invite' | 'rebate';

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

export default function InvitePage() {
  const navigate = useNavigate();
  const handleBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/profile', { replace: true });
  };

  // 邀请奖励运行时：登录后从后端获取（GET /user/invite/rewards）；
  // 未登录/接口异常时保持 null → 各统计与列表显示空态，绝不回退演示数据
  const [runtime, setRuntime] = useState<InviteRuntime | null>(null);
  const [tab, setTab] = useState<TabKey>('invite');
  const [claimFriend, setClaimFriend] = useState<InviteFriendView | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  // 「已发放到交易账户」字段说明弹窗
  const [issuedInfoOpen, setIssuedInfoOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  // 我的专属邀请码：登录后从后端获取（GET /user/invite/info，取自后台用户邀请码数据）。
  // 获取失败不回退演示码，展示占位并禁止复制，避免误用他人/假码
  const [invite, setInvite] = useState<InviteInfo | null>(null);

  useEffect(() => {
    void fetchInviteInfo().then(setInvite);
  }, []);

  useEffect(() => {
    // 邀请奖励运行时：登录后从后端获取（GET /user/invite/rewards），未登录/异常回退演示数据
    void fetchInviteRewards().then(setRuntime);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadRuntime = () => {
    void fetchInviteRewards().then(setRuntime);
  };

  const handleCopyLink = async () => {
    if (!invite) { setToast({ message: tx('邀请信息未获取，请稍后重试'), type: 'error' }); return; }
    if (await copyText(invite.inviteLink)) {
      // 复制邀请链接 = 「对外邀请好友」任务完成依据（invite_share）
      reportInteraction('invite_share');
      setToast({ message: tx('邀请链接已复制'), type: 'success' });
    }
  };

  const handleCopyCode = async () => {
    if (!invite) { setToast({ message: tx('邀请信息未获取，请稍后重试'), type: 'error' }); return; }
    if (await copyText(invite.inviteCode)) setToast({ message: tx('邀请码已复制'), type: 'success' });
  };

  const handleClaimConfirm = async () => {
    if (claimFriend && claimFriend.claimableLevel > 0 && !claiming) {
      setClaiming(true);
      const reward = await claimInviteRewardApi(claimFriend.id, claimFriend.claimableLevel);
      setClaiming(false);
      if (reward !== null) {
        loadRuntime();
        setToast({ message: tx('领取成功！奖励已发放到您的账户'), type: 'success' });
      } else {
        setToast({ message: tx('领取失败，请稍后重试或联系客服'), type: 'error' });
      }
    }
    setClaimFriend(null);
  };

  const claimableCount = runtime?.friends.filter(f => f.status === 'claimable').length ?? 0;

  /** 好友昵称匿名展示：保留前3位与后2位，中间打码（如 用户800***13），不暴露完整用户ID */
  const maskNickname = (nickname: string) =>
    nickname.length > 5 ? `${nickname.slice(0, 3)}***${nickname.slice(-2)}` : nickname;

  return <div className="min-h-screen bg-[#09090b] pb-[60px]">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Header */}
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={handleBack} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft size={24} className="rtl:rotate-180 text-white"  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[16px] font-bold text-white">{tx("邀请好友")}</h1>
        <div className="w-10" />
      </div>

      <div className="px-5 pt-5">
        {/* 顶部文案 + 插画（绝对定位不占布局，避免撑开与统计区的间距） */}
        <div className="relative">
          {/* 文案限宽：右侧插画绝对定位，预留 pe 避免长文案被遮住 */}
          <div className="pt-1 pe-28">
            <h2 className="text-[22px] font-bold leading-[30px] tracking-tight text-white">{tx("邀请好友")}</h2>
            <p className="mt-1.5 text-[12px] text-[#8a8a93]">{tx("邀请好友，获取高额现金与交易返佣")}</p>
          </div>
          <img src="/images/icon-invite.webp" alt="" className="pointer-events-none absolute end-0 top-0 h-[130px] w-auto object-contain drop-shadow-[0_8px_20px_rgba(245,158,11,0.3)]" draggable={false} />
        </div>

        {/* 奖励统计 */}
        <div className="relative z-10 mt-3">
          <div className="flex items-center gap-1 text-[12px] font-medium text-white/80">
            {tx("已发放到交易账户")}
            <span onClick={() => setIssuedInfoOpen(true)} className="cursor-pointer opacity-70 hover:opacity-100 transition-opacity">
              <Info size={12} className="text-[#8a8a93]" />
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-[30px] font-bold leading-none text-white">{runtime ? runtime.summary.issuedTotal.toFixed(2) : '--'}</span>
            <span className="text-[13px] font-medium text-[#8a8a93]">USD</span>
          </div>
          <div className="mt-5 grid grid-cols-4 gap-2">
            {[
              { label: '总累计奖励', value: runtime?.summary.grandTotal },
              { label: '累计邀请奖励', value: runtime?.summary.inviteTotal },
              { label: '累计返佣奖励', value: runtime?.summary.rebateTotal },
              { label: '待结算金额', value: runtime?.summary.pendingTotal },
            ].map(item => <div key={item.label} className="min-w-0">
                <p className="truncate text-[10px] text-[#8a8a93]">{tx(item.label)}</p>
                <p className="mt-0.5 truncate font-mono text-[13px] font-bold text-white">{item.value != null ? item.value.toFixed(2) : '--'}</p>
              </div>)}
          </div>
        </div>

        {/* 邀请组件 */}
        <div className="mt-4 rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] p-3.5 shadow-md">
          <div className="flex h-11 items-center gap-2 rounded-full bg-[#1a1a24] px-4">
            <span className="flex-1 truncate text-[13px] text-white/85">{invite?.inviteLink ?? '--'}</span>
            <button onClick={handleCopyLink} className="shrink-0 cursor-pointer text-[13px] font-bold text-[#4d9bff] transition-opacity active:opacity-70">
              {tx("复制链接")}
            </button>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            <button onClick={handleCopyCode} className="flex h-11 cursor-pointer items-center justify-center rounded-full bg-[#1a1a24] text-[13px] font-semibold text-white transition-colors hover:bg-[#22222e] active:scale-[0.98]">
              {tx("邀请码：")}<span className="ms-1 font-mono font-bold text-[#34d399]">{invite?.inviteCode ?? '--'}</span>
            </button>
            <button onClick={() => setShowQrModal(true)} className="flex h-11 cursor-pointer items-center justify-center rounded-full bg-[#1a1a24] text-[13px] font-semibold text-white transition-colors hover:bg-[#22222e] active:scale-[0.98]">
              {tx("二维码")}
            </button>
          </div>
          <button onClick={() => navigate('/invite-rules')} className="mx-auto mt-3 flex cursor-pointer items-center text-[11px] font-medium text-[#4d9bff]/85 transition-opacity active:opacity-70">
            {tx("查看奖励规则")} &gt;&gt;&gt;
          </button>
        </div>

        {/* Tab 切换 */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button onClick={() => setTab('invite')} className={`h-11 cursor-pointer rounded-[14px] text-[14px] font-bold transition-all active:scale-[0.98] ${tab === 'invite' ? 'bg-[#10b981] text-white shadow-[0_4px_16px_rgba(16,185,129,0.3)]' : 'border-[0.5px] border-white/5 bg-[#14141c] text-white/55'}`}>
            {tx("邀请奖励")} ({runtime?.friends.length ?? 0})
          </button>
          <button onClick={() => setTab('rebate')} className={`h-11 cursor-pointer rounded-[14px] text-[14px] font-bold transition-all active:scale-[0.98] ${tab === 'rebate' ? 'bg-[#10b981] text-white shadow-[0_4px_16px_rgba(16,185,129,0.3)]' : 'border-[0.5px] border-white/5 bg-[#14141c] text-white/55'}`}>
            {tx("交易奖励")}
          </button>
        </div>

        {tab === 'invite' ? <>
            {/* 好友层级卡片列表 */}
            <div className="mt-3 space-y-2.5">
              {(runtime?.friends ?? []).map(f => <div key={f.id} className="rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] p-4 shadow-md">
                  <div className="flex items-center gap-2.5">
                    {/* 好友昵称匿名展示，不暴露完整用户ID */}
                    <span className="truncate text-[14px] font-bold text-white">{maskNickname(f.nickname)}</span>
                    <span className="shrink-0 rounded-full bg-[#f59e0b]/15 px-1.5 text-[10px] font-bold leading-[16px] text-[#f59e0b]">LV{f.displayLevel}</span>
                    <div className="ms-auto flex shrink-0 items-center gap-2">
                      {f.status === 'claimable' && <button onClick={() => setClaimFriend(f)} className="flex h-8 cursor-pointer items-center gap-1 rounded-full bg-[#10b981] px-3 text-[12px] font-bold text-white shadow-[0_2px_10px_rgba(16,185,129,0.35)] transition-all hover:bg-[#0ea35d] active:scale-[0.97]">
                          <Banknote size={13} />
                          ${f.claimableReward}
                        </button>}
                      <span className={`text-[12px] font-bold ${f.status === 'in_progress' ? 'text-[#f59e0b]' : 'text-[#34d399]'}`}>
                        {f.status === 'in_progress' ? tx("进行中") : f.status === 'claimable' ? tx("待领取") : tx("全部达成")}
                      </span>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5 text-[13px]">
                    <div className="flex items-center justify-between">
                      {/* 口径为单笔最大入金（MAX(d.amount)），不是累计入金：文案明确「单笔」，避免累计超 50 却不解锁的误解 */}
                      <span className="text-[#8a8a93]">{tx("单笔入金")}</span>
                      <span className={`font-mono font-semibold ${f.depositCurrent >= f.depositTarget ? 'text-[#34d399]' : 'text-white'}`}>
                        {f.depositCurrent} / {f.depositTarget} USD
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#8a8a93]">{tx("交易进度")}</span>
                      <span className={`font-mono font-semibold ${f.tradeCurrent >= f.tradeTarget ? 'text-[#34d399]' : 'text-white'}`}>
                        {f.tradeCurrent} / {f.tradeTarget} {tx("笔", { count: f.tradeTarget })}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#8a8a93]">{tx("累计获得")}</span>
                      <span className="font-mono font-semibold text-[#34d399]">{f.totalEarned.toFixed(2)} USD</span>
                    </div>
                  </div>
                </div>)}
              {(runtime?.friends ?? []).length === 0 && <div className="py-10 text-center text-[#8a8a93] text-[13px]">{tx("暂无邀请数据")}</div>}
            </div>
          </> : <>
            {/* 返佣卡片列表 */}
            <div className="mt-3 space-y-2.5">
              {(runtime?.tradeFriends ?? []).map(f => <div key={f.id} className="rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] p-4 shadow-md">
                  <div className="flex items-center gap-2.5">
                    {/* 好友昵称匿名展示，不暴露完整用户ID */}
                    <span className="truncate text-[14px] font-bold text-white">{maskNickname(f.nickname)}</span>
                  </div>
                  <div className="mt-3 space-y-2 text-[13px]">
                    <div className="flex items-center justify-between">
                      <span className="text-[#8a8a93]">{tx("累计奖励")}</span>
                      <span className="font-mono font-semibold text-white">{f.totalRebate.toFixed(2)} USD</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#8a8a93]">{tx("本周贡献返佣")}</span>
                      <span className="font-mono font-semibold text-[#34d399]">{f.weekRebate.toFixed(2)} USD</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#8a8a93]">{tx("本月贡献返佣")}</span>
                      <span className="font-mono font-semibold text-[#34d399]">{f.monthRebate.toFixed(2)} USD</span>
                    </div>
                  </div>
                </div>)}
              {(runtime?.tradeFriends ?? []).length === 0 && <div className="py-10 text-center text-[#8a8a93] text-[13px]">{tx("暂无返佣数据")}</div>}
            </div>
          </>}

        {/* 待领取角标提示 */}
        {claimableCount > 0 && tab === 'invite' && <p className="mt-3 text-center text-[11px] text-[#8a8a93]">
            {claimableCount} {tx("位好友的邀请奖励待领取")}
          </p>}
      </div>

      {/* 统一分享窗口（场景：邀请好友，二维码入口唤起） */}
      <ShareSheet
        open={showQrModal}
        onClose={() => setShowQrModal(false)}
        scene="invite"
        headerText={tx("邀你一起交易赚钱")}
        title={tx("邀请好友 · 赢现金返佣")}
        subtitle={tx("通过我的邀请码注册，直接获得丰厚现金奖励")}
        hookText={tx("扫码填码，你我都得奖励")}
        shareText={(code, link) => `${tx("我推荐的好友每交易一单，我都有 15% 返佣，实时到账。注册填我的邀请码 ")}${code}${tx("，你的新人礼包一分不少 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`}
        fileName={tx('JPMTrading-邀请好友')}
      >
        {/* 核心视觉区：邀请插画（居中展示） */}
        <div className="mt-3 flex justify-center">
          <img src="/images/icon-invite.webp" alt="" className="h-[130px] w-auto object-contain" draggable={false} />
        </div>
      </ShareSheet>

      {/* 领取层级奖励弹窗（同新手启航计划） */}
      <ClaimRewardModal
        amount={claimFriend ? claimFriend.claimableReward : null}
        onConfirm={handleClaimConfirm}
        onClose={() => setClaimFriend(null)}
      />

      {/* 「已发放到交易账户」字段说明弹窗 */}
      <BottomSheet open={issuedInfoOpen} onClose={() => setIssuedInfoOpen(false)} title={tx("关于已发放到交易账户")}>
        <div className="pb-2">
          <p className="text-[13px] leading-[21px] text-[#8a8a93]">{tx("已发放到交易账户的邀请与返佣奖励总额。邀请奖励与返佣奖励均为真实余额，领取后可直接用于交易或提现。")}</p>
          <p className="mt-2 text-[13px] leading-[21px] text-[#8a8a93]">{tx("新手启航计划、每日打卡挑战、交易进阶挑战等任务奖励以待解锁赠金形式发放：赠金可用于交易但不能直接提现；赠金参与交易产生的利润，可100%全额提取。")}</p>
          <button onClick={() => setIssuedInfoOpen(false)} className="mt-4 w-full py-3 rounded-full text-[14px] font-bold text-white bg-[#6c48f5] hover:bg-[#5a3bd9] active:scale-[0.98] transition-all cursor-pointer">
            {tx("知道了")}
          </button>
        </div>
      </BottomSheet>
    </div>;
}
