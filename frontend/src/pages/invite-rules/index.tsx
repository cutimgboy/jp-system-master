import { useEffect, useState } from 'react';
import { ChevronLeft, Gift, Link2, MessageCircle, Facebook, Share2, UserPlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Toast } from '../../components/Toast';
import { ShareSheet } from '../../components/ShareSheet';
import { copyText } from '../../utils/copyText';
import { tx } from '../../i18n/text';
import { fetchInviteInfo, type InviteInfo } from '../../services/invite';

// 获奖三步骤
const STEPS = [
  { icon: Share2, label: '分享链接' },
  { icon: UserPlus, label: '好友注册并交易' },
  { icon: Gift, label: '获得奖励' },
];

// 层级奖励表
const LEVEL_ROWS = [
  { level: 'L1', req: '单笔入金≥50 USD，有效交易≥5笔', reward: '5 USD' },
  { level: 'L2', req: '单笔入金≥200 USD，有效交易≥30笔', reward: '25 USD' },
  { level: 'L3', req: '单笔入金≥500 USD，有效交易≥100笔', reward: '80 USD' },
];

// 条款&细则（默认收起，展开查看全部）
const TERMS_SECTIONS: { title: string; blocks: { heading?: string; bullets: string[] }[] }[] = [
  {
    title: '活动规则',
    blocks: [{ bullets: [
      '若客户接受了好友的邀请（即在本平台注册交易账户），视为该客户同意本平台将其部分个人信息提供给其邀请人，比如交易状态等信息。更多详细内容可参阅我们的法律文件。',
      '邀请好友活动仅在特定的国家/地区开放，邀请人必须具备在所开放活动的国家/地区开设本平台交易账户的资格才能参与活动，否则邀请将被视为无效。适用的国家/地区受本平台的内部政策约束，可能会不定时更改。参加活动之前，建议您先与客户服务团队进行了解。',
      '邀请人在活动页面获取专属邀请链接或邀请码，并通过分享链接或邀请码邀请好友。',
      '好友通过专属邀请链接完成注册，或注册时在"完善信息-选择国家"页面填写邀请码，即视为成功绑定邀请关系。',
      '在交易有效期内，受邀好友完成对应任务可获得邀请奖励；受邀好友完成交易任务，邀请人可再获得交易奖励。',
    ] }],
  },
  {
    title: '交易有效期',
    blocks: [{ bullets: [
      '本期活动奖励名额有限，仅前 3000 名成功绑定邀请关系并完成交易的受邀好友可计入活动奖励范围，相关奖励将发放至对应邀请人账户。',
    ] }],
  },
  {
    title: '奖励设置',
    blocks: [
      { heading: '1. 交易奖励', bullets: [
        '被邀请人在本周内产生的交易贡献返佣，返佣基于受邀人产生的有效交易量或净点差贡献计算，与受邀人的交易盈亏无关。',
        '每名受邀好友累计可贡献的返佣奖励上限为 USD 1000 且本年内有效。若达到上限后或超过期限，该好友后续产生的交易不再计算返佣奖励。',
      ] },
      { heading: '2. 邀请奖励', bullets: [
        '成功邀请的好友达到 L1/L2/L3 层级，奖励 5/25/80 USD 现金',
        'L1 等级是指：单笔入金≥50 USD，有效交易≥5笔',
        'L2 等级是指：单笔入金≥200 USD，有效交易≥30笔',
        'L3 等级是指：单笔入金≥500 USD，有效交易≥100笔',
        '邀请奖励无好友上线限制，多邀多得',
      ] },
    ],
  },
  {
    title: '奖励发放规则',
    blocks: [{ bullets: [
      '邀请奖励，每日结算到账',
      '交易奖励将在 T+7 个工作日内进行审核发放',
      '审核通过后，现金奖励将发放至邀请人的账户余额，可用于交易或直接提现',
    ] }],
  },
  {
    title: '法律声明',
    blocks: [{ bullets: [
      '任何由于此活动导致的交易损失，均为客户自主的交易决定，本平台概不负责。',
      '本平台是该活动的唯一仲裁方。本规则未涵盖的纠纷或状况，将由本平台管理层以其认为对所有利益相关方最公平的方式解决，并且此决定对所有相关方均为最终决定。',
      '活动期间如发现客户滥用、违规交易或操作，使用本平台活动的任何漏洞、错误、故障、缺陷等来骗取，或通过假冒身份、自动化手段或其他非法手段获取任何奖励、优惠或其他权益（若有），以及获取任何超过正常交易范围内的利益，或者任何违反客户协议、产品披露声明或其他法律披露文件的行为，本平台有绝对裁决权撤销或停止交易，以及依据本规则判定客户丧失活动资格，追讨已付的奖金，本平台在该活动中的任何义务将撤销。',
      '如果在某时间，根据某司法管辖区的法律，本规则内某规定的全部或某部分在某方面是非法的、无效或不可执行的，则此规定不应影响或损害本规则的其他规定在该司法管辖区内的合法性、有效性或可执行性，且也不影响或损害此规定在其他司法管辖区内的合法性、有效性或可执行性。',
      '本规则受开曼群岛法律管辖并根据其解释，并受开曼群岛法院的管辖。',
    ] }],
  },
];

// 规则步骤（橙色编号圆点，同原型）
const RuleStep = ({ no, title, desc }: { no: number; title: string; desc?: string }) => <div className="flex items-start gap-2.5">
    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#f59e0b] text-[11px] font-bold text-[#09090b]">{no}</span>
    <div className="min-w-0">
      <p className="text-[13px] font-bold text-white">{tx(title)}</p>
      {desc && <p className="mt-0.5 text-[12px] leading-[18px] text-[#8a8a93]">{tx(desc)}</p>}
    </div>
  </div>;

export default function InviteRulesPage() {
  const navigate = useNavigate();
  const handleBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/invite', { replace: true });
  };

  const [termsOpen, setTermsOpen] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  // 我的专属邀请码：登录后从后端获取（后台用户邀请码数据）。
  // 获取失败不回退演示码，展示占位并禁止复制/分享，避免误用他人/假码
  const [invite, setInvite] = useState<InviteInfo | null>(null);

  useEffect(() => {
    void fetchInviteInfo().then(setInvite);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleCopyCode = async () => {
    if (!invite) { setToast({ message: tx('邀请信息未获取，请稍后重试'), type: 'error' }); return; }
    if (await copyText(invite.inviteCode)) setToast({ message: tx('邀请码已复制'), type: 'success' });
  };

  const handleCopyLink = async () => {
    if (!invite) { setToast({ message: tx('邀请信息未获取，请稍后重试'), type: 'error' }); return; }
    if (await copyText(invite.inviteLink)) setToast({ message: tx('邀请链接已复制'), type: 'success' });
  };

  const handleShare = (network: 'facebook' | 'whatsapp') => {
    if (!invite) { setToast({ message: tx('邀请信息未获取，请稍后重试'), type: 'error' }); return; }
    const text = encodeURIComponent(`${tx('邀请好友 · 赢现金返佣')} ${invite.inviteLink}`);
    const url = network === 'facebook'
      ? `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(invite.inviteLink)}`
      : `https://wa.me/?text=${text}`;
    window.open(url, '_blank');
  };

  return <div className="min-h-screen bg-[#09090b] pb-[110px]">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Header */}
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={handleBack} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft size={24} className="rtl:rotate-180 text-white"  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[16px] font-bold text-white">{tx("奖励规则说明")}</h1>
        <div className="w-10" />
      </div>

      <div className="px-5 pt-5">
        {/* 顶部文案 + 插画 */}
        <div className="relative">
          <div className="pt-1 pe-28">
            <h2 className="text-[22px] font-bold leading-[30px] tracking-tight text-white">{tx("奖励规则说明")}</h2>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[#8a8a93]">{tx("邀请好友，获取高额现金与交易返佣")}</p>
          </div>
          <img src="/images/invite-rules-hero.webp" alt="" className="pointer-events-none absolute end-3 top-0 h-[110px] w-auto object-contain drop-shadow-[0_8px_20px_rgba(245,158,11,0.3)]" draggable={false} />
        </div>

        {/* 如何获得奖励：三步骤 */}
        <div className="mt-4 rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] p-4 shadow-md">
          <p className="text-[14px] font-bold text-white">{tx("如何获得奖励")}</p>
          <div className="relative mt-4 flex items-start justify-between px-1">
            <div className="absolute start-[16.6%] end-[16.6%] top-[22px] border-t border-dashed border-white/15" />
            {STEPS.map((step, i) => <div key={step.label} className="relative z-10 flex w-1/3 flex-col items-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1a1a24] ring-1 ring-white/10">
                  <step.icon size={18} className={i === 2 ? 'text-[#34d399]' : 'text-[#a58dff]'} />
                </div>
                <p className="mt-2 text-center text-[11px] font-medium leading-[15px] text-white/85">{tx(step.label)}</p>
              </div>)}
          </div>
        </div>

        {/* 邀请奖励 */}
        <div className="mt-3 rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] p-4 shadow-md">
          <p className="text-[14px] font-bold text-white">{tx("邀请奖励")}</p>
          <div className="mt-3 space-y-3">
            <RuleStep no={1} title="好友注册" desc="好友通过您的专属链接或邀请码注册" />
            <RuleStep no={2} title="好友交易，您将获得邀请奖励" desc="成功邀请的好友达到 L1/L2/L3 层级，奖励 5/25/80 USD 现金" />
          </div>
          {/* 层级表 */}
          <div className="mt-3.5 overflow-hidden rounded-[12px] border-[0.5px] border-white/8">
            <div className="grid grid-cols-[64px_1fr_64px] bg-[#1a1a24] px-3 py-2 text-[11px] font-bold text-white/70">
              <span>{tx("账户等级")}</span>
              <span>{tx("等级要求")}</span>
              <span className="text-end">{tx("邀请奖励")}</span>
            </div>
            {LEVEL_ROWS.map(row => <div key={row.level} className="grid grid-cols-[64px_1fr_64px] items-center border-t border-white/5 bg-[#14141c] px-3 py-2.5 text-[11px]">
                <span className="font-bold text-[#a58dff]">{row.level}</span>
                <span className="pe-2 leading-[16px] text-[#8a8a93]">{tx(row.req)}</span>
                <span className="text-end font-mono font-bold text-[#34d399]">{row.reward}</span>
              </div>)}
          </div>
        </div>

        {/* 交易奖励 */}
        <div className="mt-3 rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] p-4 shadow-md">
          <p className="text-[14px] font-bold text-white">{tx("交易奖励")}</p>
          <div className="mt-3 space-y-3">
            <RuleStep no={1} title="好友注册" desc="好友通过您的专属链接或邀请码注册" />
            <RuleStep no={2} title="好友交易，您将获得交易返佣" desc="被邀请人在本周内产生的交易贡献返佣，返佣基于受邀人产生的有效交易量或净点差贡献计算，与受邀人的交易盈亏无关。" />
          </div>
        </div>

        {/* 奖励发放 */}
        <div className="mt-3 rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] p-4 shadow-md">
          <p className="text-[14px] font-bold text-white">{tx("奖励发放")}</p>
          <div className="mt-2 space-y-1.5">
            <p className="text-[12px] leading-[18px] text-[#8a8a93]">* {tx("邀请奖励，每日结算到账")}</p>
            <p className="text-[12px] leading-[18px] text-[#8a8a93]">* {tx("交易奖励将在 T+7 个工作日内进行审核发放")}</p>
          </div>
        </div>

        {/* 条款&细则（默认收起） */}
        <div className="mt-3 rounded-[20px] border-[0.5px] border-white/5 bg-[#14141c] p-4 shadow-md">
          <p className="text-[14px] font-bold text-white">{tx("条款&细则")}</p>
          <p className="mt-2 text-[12px] leading-[18px] text-[#8a8a93]">* {tx(TERMS_SECTIONS[0].blocks[0].bullets[0])}</p>
          {!termsOpen && <button onClick={() => setTermsOpen(true)} className="mx-auto mt-3 flex cursor-pointer items-center text-[11px] font-medium text-[#4d9bff]/85 transition-opacity active:opacity-70">
              {tx("查看更多规则")}
            </button>}
          {termsOpen && <>
            <div className="mt-3 space-y-4">
              {TERMS_SECTIONS.map(section => <div key={section.title}>
                  <p className="text-[12px] font-bold text-white/85">{tx(section.title)}</p>
                  {section.blocks.map((block, bi) => <div key={bi} className="mt-1.5 space-y-1.5">
                      {block.heading && <p className="text-[12px] font-bold text-white/70">{tx(block.heading)}</p>}
                      {block.bullets.map((b, i) => <p key={i} className="text-[11px] leading-[17px] text-[#8a8a93]">* {tx(b)}</p>)}
                    </div>)}
                </div>)}
            </div>
            <button onClick={() => setTermsOpen(false)} className="mx-auto mt-3 flex cursor-pointer items-center text-[11px] font-medium text-[#4d9bff]/85 transition-opacity active:opacity-70">
              {tx("收起")}
            </button>
          </>}
        </div>
      </div>

      {/* 底部操作栏：邀请码 + 保存邀请卡 + 分享 */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/5 bg-[#09090b]/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-md">
        <button onClick={handleCopyCode} className="mx-auto flex cursor-pointer items-center gap-1.5 text-[12px] text-white/60 transition-opacity active:opacity-70">
          {tx("我的邀请码")}
          <span className="font-mono text-[13px] font-bold text-[#34d399]">{invite?.inviteCode ?? '--'}</span>
        </button>
        <div className="mt-2 flex items-center gap-2.5">
          <button onClick={() => setShowCard(true)} className="h-11 flex-1 cursor-pointer rounded-full bg-[#10b981] text-[14px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition-all hover:bg-[#0ea35d] active:scale-[0.98]">
            {tx("保存邀请卡")}
          </button>
          <button onClick={handleCopyLink} aria-label={tx("复制链接")} className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-[0.5px] border-white/8 bg-[#1a1a24] transition-colors hover:bg-[#22222e] active:scale-[0.97]">
            <Link2 size={17} className="text-white/85" />
          </button>
          <button onClick={() => handleShare('facebook')} aria-label="Facebook" className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-[0.5px] border-white/8 bg-[#1a1a24] transition-colors hover:bg-[#22222e] active:scale-[0.97]">
            <Facebook size={17} className="text-white/85" />
          </button>
          <button onClick={() => handleShare('whatsapp')} aria-label="WhatsApp" className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-[0.5px] border-white/8 bg-[#1a1a24] transition-colors hover:bg-[#22222e] active:scale-[0.97]">
            <MessageCircle size={17} className="text-white/85" />
          </button>
        </div>
      </div>

      {/* 统一分享窗口（场景：邀请好友，底部「保存邀请卡」唤起） */}
      <ShareSheet
        open={showCard}
        onClose={() => setShowCard(false)}
        scene="invite"
        headerText={tx("邀你一起交易赚钱")}
        title={tx("邀请好友 · 赢现金返佣")}
        subtitle={tx("通过我的邀请码注册，直接获得丰厚现金奖励")}
        hookText={tx("扫码填码，你我都得奖励")}
        shareText={(code, link) => `${tx("我推荐的好友每交易一单，我都有 15% 返佣，实时到账。注册填我的邀请码 ")}${code}${tx("，你的新人礼包一分不少 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`}
        fileName={tx('JPMTrading-邀请好友')}
      >
        {/* 核心视觉区：邀请插画（与邀请好友页二维码分享卡保持一致） */}
        <div className="mt-3 flex justify-center">
          <img src="/images/icon-invite.webp" alt="" className="h-[130px] w-auto object-contain" draggable={false} />
        </div>
      </ShareSheet>
    </div>;
}
