import { useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Banknote, Gift, LineChart, UserPlus } from 'lucide-react';
import { tx } from '../../i18n/text';

/**
 * 邀请落地页（/r/:code，公开路由，无需登录）：
 * 邀请链接 / 二维码扫码落地 → 捕获邀请码存入 localStorage（jpm_pending_invite_code）→
 * 引导注册/登录；已登录用户引导进入开户流程，开户页「国家信息」步骤自动预填该邀请码。
 */
export default function InviteLanding() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();

  // 归一化大写；无 code 时落地到登录页兜底
  const inviteCode = useMemo(() => (code || '').trim().toUpperCase(), [code]);

  useEffect(() => {
    if (inviteCode) {
      localStorage.setItem('jpm_pending_invite_code', inviteCode);
    }
  }, [inviteCode]);

  const loggedIn = typeof window !== 'undefined' && Boolean(localStorage.getItem('token'));

  const handleStart = () => {
    if (!inviteCode) {
      navigate('/login', { replace: true });
      return;
    }
    // 已登录：直接进入开户流程（邀请码在开户页自动预填并绑定）；
    // 未登录：先注册/登录，登录后由开户流程承接
    navigate(loggedIn ? '/account-open' : '/login', { replace: true });
  };

  return <div className="flex min-h-screen flex-col bg-[#09090b]">
      {/* Header 品牌区 */}
      <div className="relative overflow-hidden px-6 pt-16 pb-10">
        <div className="pointer-events-none absolute -end-16 -top-16 h-56 w-56 rounded-full bg-[#6c48f5]/25 blur-3xl" />
        <div className="pointer-events-none absolute -start-20 top-24 h-48 w-48 rounded-full bg-[#10b981]/15 blur-3xl" />
        <p className="text-[13px] font-bold tracking-[0.3em] text-white/60">JPM TRADING</p>
        <h1 className="mt-3 text-[28px] font-bold leading-[38px] tracking-tight text-white">
          {tx('好友邀请你加入')}
          <br />
          {tx('领现金 · 赢返佣')}
        </h1>
        {inviteCode
          ? <div className="mt-5 inline-flex items-center gap-2 rounded-full border-[0.5px] border-white/10 bg-[#14141c] px-4 py-2">
              <span className="text-[12px] text-[#8a8a93]">{tx('邀请码')}</span>
              <span className="font-mono text-[16px] font-bold text-[#34d399]">{inviteCode}</span>
            </div>
          : <p className="mt-4 text-[12px] text-[#8a8a93]">{tx('邀请码缺失，请通过好友分享的链接进入')}</p>}
      </div>

      {/* 权益亮点 */}
      <div className="mt-2 space-y-3 px-6">
        {[
          { icon: Gift, title: tx('新人 500 USD 礼金'), desc: tx('注册即领模拟资金，零门槛体验真实行情') },
          { icon: LineChart, title: tx('交易返佣'), desc: tx('好友每笔交易产生返佣，周周结算自动入账') },
          { icon: Banknote, title: tx('档位现金奖励'), desc: tx('好友入金交易达标，最高可领 80 USD 现金') },
        ].map(item => <div key={item.title} className="flex items-start gap-3 rounded-[16px] border-[0.5px] border-white/5 bg-[#14141c] p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#6c48f5]/20">
              <item.icon size={17} className="text-[#a58dff]" />
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-white">{item.title}</p>
              <p className="mt-1 text-[12px] leading-snug text-[#8a8a93]">{item.desc}</p>
            </div>
          </div>)}
      </div>

      {/* CTA */}
      <div className="mt-auto px-6 pb-[max(28px,env(safe-area-inset-bottom))] pt-8">
        <button
          onClick={handleStart}
          disabled={!inviteCode}
          className="flex h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#10b981] py-3.5 text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition-all enabled:hover:bg-[#0ea35d] enabled:active:scale-[0.98] disabled:opacity-40"
        >
          <UserPlus size={17} />
          {loggedIn ? tx('去开户，绑定邀请') : tx('注册/登录，领取奖励')}
        </button>
        <p className="mt-3 text-center text-[11px] text-[#8a8a93]">
          {tx('注册即代表同意《用户协议》与《隐私政策》')}
        </p>
      </div>
    </div>;
}
