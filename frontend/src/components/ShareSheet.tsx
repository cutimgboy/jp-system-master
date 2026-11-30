// 全局统一分享窗口（BottomSheet）：八大分享场景共用
// 结构遵循《JPMTrading分享营销方案.md》1.4 统一五区卡片规范：
// ① 头部品牌与用户信息 ② 核心视觉区（场景注入） ③ 行情详情区（可选）
// ④ 交易订单区（可选） ⑤ 底部引流区（邀请码+二维码） ⑥ 品牌脚注
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Copy, Download, Facebook, MessageCircle, MoreHorizontal, Send, Share2, X } from 'lucide-react';
import QRCode from 'qrcode';
import { toPng } from 'html-to-image';
import { ProductLogo } from './ProductLogo';
import { useAuth } from '../contexts/AuthContext';
import { fetchInviteInfo, type InviteInfo } from '../services/invite';
import { reportInteraction } from '../mock/newbieTaskData';
import { copyText } from '../utils/copyText';
import { devWarnOnce } from '../utils/devLog';
import { Toast } from './Toast';
import { tx } from '../i18n/text';

export type ShareScene = 'market' | 'order' | 'rank' | 'challenge' | 'newbie' | 'checkin' | 'invite' | 'app';

/** ③ 行情详情区数据 */
export interface ShareMarketData {
  name: string;
  code: string;
  price: string;
  changeText: string;
  up: boolean;
  /** 品种 Logo 代码（后台品种 Logo），缺省用首字母 */
  logoCode?: string;
  /** 当日近 30 分钟价格序列（面积走势图）；少于 2 个点时不渲染 */
  sparkline?: number[];
}

/** ④ 交易订单区数据 */
export interface ShareOrderData {
  assetName: string;
  assetCode: string;
  directionText: string;
  directionUp: boolean;
  investment: string;
  profitText: string;
  rateText: string;
  durationText: string;
  win: boolean;
}

export interface ShareSheetProps {
  open: boolean;
  onClose: () => void;
  scene: ShareScene;
  /** ① 头部副文案（如「邀请你一起交易」） */
  headerText: string;
  /** ② 场景主标题 */
  title: string;
  /** ② 场景副文案 */
  subtitle?: string;
  /** ② 核心视觉区场景定制内容（插画/大数字等） */
  children?: ReactNode;
  /** ③ 行情详情区（可选） */
  market?: ShareMarketData;
  /** ④ 交易订单区（可选） */
  order?: ShareOrderData;
  /** ⑤ 引导文案（邀请码下方一句转化钩子） */
  hookText: string;
  /** ⑥ 脚注附加标签（合规/信任提示） */
  footnote?: string;
  /** 分享文案（含邀请码与链接），复制与跨平台分享共用 */
  shareText: (inviteCode: string, link: string) => string;
  /** 保存图片文件名（不含扩展名） */
  fileName: string;
  /** 订单分享卡的订单号：用于晒单行为上报（新手互动任务「对外晒盈利订单」真实校验） */
  orderRef?: string;
}

// X（Twitter）品牌图标：lucide 无内置，用官方 Logo 路径
const XIcon = ({ size = 18, className = '' }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.451-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117l11.966 15.644Z" />
  </svg>
);

// 昵称缺省展示：手机号中间打码（136****3333）
const maskedPhone = (phone: string | null | undefined) => {
  const p = String(phone || '');
  return p.length >= 7 ? `${p.slice(0, 3)}****${p.slice(-4)}` : p || 'JPM Trader';
};

// 品种 Logo：统一走 ProductLogo（读取后台配置的品种 Logo，未配置显示首字母）
function SymbolLogo({ code, name, rounded = 'rounded-full' }: { code?: string; name: string; rounded?: string }) {
  return (
    <div className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden bg-white ${rounded}`}>
      {code
        ? <ProductLogo code={code} name={name} />
        : <span className="text-[16px] font-bold text-white">{name.charAt(0).toUpperCase()}</span>}
    </div>
  );
}

// ③ 行情详情区附图：当日近 30 分钟面积走势图（静态快照，红涨绿跌）
function MarketSparkline({ points, up }: { points: number[]; up: boolean }) {
  if (points.length < 2) return null;
  const W = 240;
  const H = 48;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const step = W / (points.length - 1);
  const coords = points.map((p, i) => [i * step, H - 6 - ((p - min) / range) * (H - 12)] as const);
  const line = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${W},${H} L0,${H} Z`;
  const stroke = up ? '#ef4444' : '#10b981';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2.5 h-12 w-full" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`spark-${up ? 'up' : 'down'}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.35" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#spark-${up ? 'up' : 'down'})`} />
      <path d={line} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function ShareSheet({
  open,
  onClose,
  scene: _scene,
  headerText,
  title,
  subtitle,
  children,
  market,
  order,
  hookText,
  footnote,
  shareText,
  fileName,
  orderRef,
}: ShareSheetProps) {
  const { user } = useAuth();
  const cardRef = useRef<HTMLDivElement>(null);
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  const nickname = user?.nickname || maskedPhone(user?.phone);
  const nicknameInitial = nickname.trim().charAt(0).toUpperCase();
  // 头像兼容 data URL 与裸 base64（历史数据可能缺 data: 前缀，直接作 img src 会加载失败）
  const avatarSrc = user?.avatar && !String(user.avatar).startsWith('data:')
    ? `data:image/jpeg;base64,${user.avatar}`
    : user?.avatar;
  // 分享时间（日-月 时-分，如「11-9 16:00」）：卡片生成时刻
  const now = new Date();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const shareTimeText = `${now.getDate()}-${now.getMonth() + 1} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

  // 分享动作成功后上报互动行为（新手互动任务真实校验）：
  // 订单分享卡记「晒单分享」（refId=订单号），邀请好友场景记「邀请行为」（对外邀请好友任务），
  // 其余场景记「对外分享APP」
  const reportShareAction = () => {
    if (_scene === 'order' && orderRef) {
      reportInteraction('profit_order_share', orderRef);
    } else if (_scene === 'invite') {
      reportInteraction('invite_share');
    } else {
      reportInteraction('app_share');
    }
  };

  // 打开时拉取我的邀请码（后台用户邀请码数据；失败不回退演示码）
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetchInviteInfo().then((info) => {
      if (!cancelled) setInvite(info);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // 二维码：编码专属邀请链接（落地页 + 邀请码）
  useEffect(() => {
    if (!open || !invite?.inviteLink) {
      setQrDataUrl('');
      return;
    }
    let isActive = true;
    void (async () => {
      try {
        const dataUrl = await QRCode.toDataURL(invite.inviteLink, {
          width: 192,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#09090b', light: '#ffffff' },
        });
        if (isActive) setQrDataUrl(dataUrl);
      } catch (error) {
        devWarnOnce(tx('生成二维码失败:'), error);
        if (isActive) setQrDataUrl('');
      }
    })();
    return () => {
      isActive = false;
    };
  }, [open, invite?.inviteLink]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  // 卡片截图：克隆卡片到屏外容器再合成 PNG。
  // 直接对弹层内节点截图会受底部弹窗 transform 动画与滚动容器裁剪影响，
  // 导致内容截断/错位；克隆后按卡片实际尺寸显式合成，保证完整出图。
  const captureCard = async (): Promise<string> => {
    const node = cardRef.current;
    if (!node) throw new Error(tx('分享卡片未就绪'));
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'position:fixed;left:-10000px;top:0;z-index:-1;';
    const clone = node.cloneNode(true) as HTMLElement;
    clone.style.margin = '0';
    clone.style.transform = 'none';
    clone.style.width = `${width}px`;
    wrapper.appendChild(clone);
    document.body.appendChild(wrapper);
    try {
      await document.fonts?.ready;
      // 卡内图片先手动内联为 dataURL：html-to-image 对较大 PNG 的自动内联
      // 可能静默失败，导出图上表现为图片位置空白
      const imgs = Array.from(clone.querySelectorAll('img'));
      await Promise.all(imgs.map(async (img) => {
        const src = img.getAttribute('src');
        if (!src || src.startsWith('data:')) return;
        try {
          const url = new URL(src, window.location.href).href;
          const resp = await fetch(url, { cache: 'force-cache' });
          if (!resp.ok) return;
          const blob = await resp.blob();
          img.src = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
        } catch { /* 内联失败保留原 src，交由 toPng 兜底 */ }
      }));
      // 等待位图解码完成，确保绘制时图片已就绪
      await Promise.all(imgs.map((img) => img.decode().catch(() => undefined)));
      return await toPng(clone, {
        cacheBust: true,
        pixelRatio: 3,
        width,
        height,
        backgroundColor: '#14141c',
        style: { transform: 'none', margin: '0' },
      });
    } finally {
      wrapper.remove();
    }
  };

  // 保存图片：html-to-image 本地合成 PNG（1080 宽级），文件名为卡片主题
  const handleSaveImage = async () => {
    if (!cardRef.current || saving) return;
    try {
      setSaving(true);
      const dataUrl = await captureCard();
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${fileName}.png`;
      link.click();
      reportShareAction();
      setToast({ message: tx('分享图已保存'), type: 'success' });
    } catch (error) {
      console.error(tx('保存分享图失败:'), error);
      setToast({ message: tx('保存失败，请稍后重试'), type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  // 复制链接：钩子文案 + 带邀请码链接 + 邀请码明文
  const handleCopyLink = async () => {
    if (!invite) {
      setToast({ message: tx('邀请信息未获取，请稍后重试'), type: 'error' });
      return;
    }
    const text = `${shareText(invite.inviteCode, invite.inviteLink)}\n${invite.inviteLink}\n${tx('邀请码：')}${invite.inviteCode}`;
    if (await copyText(text)) {
      reportShareAction();
      setToast({ message: tx('链接已复制，去粘贴分享吧'), type: 'success' });
    } else {
      setToast({ message: tx('复制失败，请手动复制'), type: 'error' });
    }
  };

  const shareTextEncoded = () => {
    if (!invite) return '';
    return encodeURIComponent(shareText(invite.inviteCode, invite.inviteLink));
  };

  // 跨平台 deep link 分享（仅带文案+链接；Facebook/X 受平台限制无法直接带图）
  const handleShareTo = (platform: 'telegram' | 'whatsapp' | 'facebook' | 'x') => {
    if (!invite) {
      setToast({ message: tx('邀请信息未获取，请稍后重试'), type: 'error' });
      return;
    }
    const text = shareTextEncoded();
    const link = encodeURIComponent(invite.inviteLink);
    const urls: Record<typeof platform, string> = {
      telegram: `https://t.me/share/url?url=${link}&text=${text}`,
      whatsapp: `https://wa.me/?text=${text}%0A${link}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${link}`,
      x: `https://twitter.com/intent/tweet?text=${text}&url=${link}`,
    };
    window.open(urls[platform], '_blank', 'noopener');
    reportShareAction();
  };

  // 更多分享选项：优先带图系统分享（navigator.share files），降级为链接分享
  const handleMore = async () => {
    if (!invite) {
      setToast({ message: tx('邀请信息未获取，请稍后重试'), type: 'error' });
      return;
    }
    const text = shareText(invite.inviteCode, invite.inviteLink);
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        let files: File[] | undefined;
        if (cardRef.current) {
          try {
            const dataUrl = await captureCard();
            const blob = await (await fetch(dataUrl)).blob();
            files = [new File([blob], `${fileName}.png`, { type: 'image/png' })];
          } catch {
            files = undefined;
          }
        }
        if (files && navigator.canShare?.({ files })) {
          await navigator.share({ files, text });
        } else {
          await navigator.share({ title: 'JPMTrading', text, url: invite.inviteLink });
        }
        reportShareAction();
        return;
      }
      // 环境不支持系统分享：降级为复制链接
      if (await copyText(`${text}\n${invite.inviteLink}`)) {
        setToast({ message: tx('链接已复制，去粘贴分享吧'), type: 'success' });
      }
    } catch {
      /* 用户取消分享面板不提示 */
    }
  };

  const inviteCode = invite?.inviteCode ?? '-------';

  const menuItems: Array<{ key: string; label: string; icon: ReactNode; action: () => void }> = [
    { key: 'save', label: saving ? tx('保存中...') : tx('保存图片'), icon: <Download size={20} />, action: handleSaveImage },
    { key: 'copy', label: tx('复制链接'), icon: <Copy size={20} />, action: handleCopyLink },
    { key: 'telegram', label: 'Telegram', icon: <Send size={20} />, action: () => handleShareTo('telegram') },
    { key: 'whatsapp', label: 'WhatsApp', icon: <MessageCircle size={20} />, action: () => handleShareTo('whatsapp') },
    { key: 'facebook', label: 'Facebook', icon: <Facebook size={20} />, action: () => handleShareTo('facebook') },
    { key: 'x', label: 'X', icon: <XIcon size={18} />, action: () => handleShareTo('x') },
    { key: 'more', label: tx('更多分享选项'), icon: <MoreHorizontal size={20} />, action: () => void handleMore() },
  ];

  return <>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <AnimatePresence>
        {open && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[100] flex flex-col justify-end bg-black/80 backdrop-blur-sm" onClick={onClose}>
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 30, stiffness: 300 }} className="max-h-[92vh] overflow-y-auto rounded-t-[24px] border-t border-white/10 bg-[#0d0d14] px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3" onClick={(e) => e.stopPropagation()}>
              {/* 顶部拖拽指示 + 关闭 */}
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/15" />
              <button onClick={onClose} aria-label={tx('关闭')} className="absolute end-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-[#8a8a93] transition-colors hover:bg-white/10">
                <X size={16} />
              </button>

              {/* 分享卡片实时预览（五区结构） */}
              <div ref={cardRef} className="mx-auto w-full max-w-[320px] overflow-hidden rounded-[24px] border border-[#6c48f5]/30 bg-[#111119] shadow-[0_0_40px_rgba(108,72,245,0.35)]">
                {/* ① 头部：左（品牌 Logo+名称，邀请语在名称下方居左）右（昵称+头像，头像在名称右侧；下方分享时间） */}
                <div className="flex items-start justify-between px-5 pt-5">
                  <div className="flex items-center gap-2">
                    <img src="/icons/icon-192.png" alt="JPMTrading" crossOrigin="anonymous" className="h-8 w-8 rounded-[8px] shadow-[0_0_14px_rgba(108,72,245,0.65)]" />
                    <div>
                      <div className="text-[14px] font-bold leading-tight tracking-wider text-white">JPMTrading</div>
                      <div className="pt-0.5 max-w-[130px] truncate text-[11px] leading-none text-[#8a8a93]">{headerText}</div>
                    </div>
                  </div>
                  {/* 右侧：昵称+时间纵向排列，整体与头像垂直居中 */}
                  <div className="flex items-center gap-2">
                    <div className="flex flex-col items-end gap-0.5">
                      <span className="max-w-[96px] truncate text-[12px] font-medium leading-none text-white/85">{nickname}</span>
                      <div className="whitespace-nowrap text-[11px] leading-none text-[#8a8a93]">{shareTimeText}</div>
                    </div>
                    <div className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-[#6c48f5]/30 text-[12px] font-bold text-white">
                      {avatarSrc
                        ? <img src={avatarSrc} alt={nickname} className="h-full w-full object-cover" />
                        : nicknameInitial}
                    </div>
                  </div>
                </div>

                {/* ② 核心视觉区（按场景定制） */}
                <div className="px-5 pt-4">
                  {title && <div className="text-[20px] font-bold leading-tight tracking-tight text-white">{title}</div>}
                  {subtitle && <div className="mt-1 text-[12px] leading-snug text-[#8a8a93]">{subtitle}</div>}
                  {children}
                </div>

                {/* ③ 行情详情区（可选）：品种信息行 + 当日近 30 分钟面积走势 */}
                {market && <div className="mx-5 mt-4 rounded-[16px] bg-[#1c1c24] px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <SymbolLogo code={market.logoCode} name={market.name} />
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-bold text-white">{market.name}</div>
                        <div className="truncate text-[11px] text-[#8a8a93]">{market.code}</div>
                      </div>
                      <div className="min-w-0 shrink-0 text-end">
                        <div className="font-mono text-[16px] font-bold text-white">{market.price}</div>
                        <div className={`mt-0.5 font-mono text-[12px] font-bold ${market.up ? 'text-[#ef4444]' : 'text-[#10b981]'}`}>{market.changeText}</div>
                      </div>
                    </div>
                    {market.sparkline && <MarketSparkline points={market.sparkline} up={market.up} />}
                  </div>}

                {/* ④ 交易订单区（可选） */}
                {order && <div className="mx-5 mt-4 rounded-[16px] bg-[#1c1c24] px-4 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-white`}>
                        {order.assetCode
                          ? <ProductLogo code={order.assetCode} name={order.assetName} />
                          : <span className={`text-[14px] font-bold ${order.directionUp ? 'text-[#ef4444]' : 'text-[#10b981]'}`}>{order.directionUp ? '↗' : '↘'}</span>}
                      </div>
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-bold text-white">{order.assetName}</div>
                          <div className="text-[11px] text-[#8a8a93]">{order.durationText} · {order.directionText}</div>
                        </div>
                      </div>
                      <div className="shrink-0 text-end">
                        <div className="text-[10px] text-[#8a8a93]">{tx('投资金额')}</div>
                        <div className="font-mono text-[13px] font-bold text-white">{order.investment}</div>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-end justify-between border-t border-white/5 pt-2.5">
                      <div>
                        <div className="text-[10px] text-[#8a8a93]">{tx('盈亏金额')}</div>
                        <div className={`font-mono text-[22px] font-bold leading-tight ${order.win ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>{order.profitText}</div>
                      </div>
                      <div className="text-end">
                        <div className="text-[10px] text-[#8a8a93]">{tx('收益率')}</div>
                        <div className={`font-mono text-[15px] font-bold ${order.win ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>{order.rateText}</div>
                      </div>
                    </div>
                  </div>}

                {/* ⑤ 底部引流区：邀请码 + 二维码 */}
                <div className="mx-5 mt-4 flex items-center justify-between gap-3 rounded-[14px] border border-white/10 bg-white/5 p-3">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[11px] text-[#8a8a93]">{tx('邀请码')}</span>
                      <span className="font-mono text-[18px] font-bold tracking-wide text-[#34d399]">{inviteCode}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#8a8a93]">{hookText}</div>
                  </div>
                  <div className="h-[52px] w-[52px] shrink-0 overflow-hidden rounded-[10px] border-2 border-white bg-white p-1">
                    {qrDataUrl ? <img src={qrDataUrl} alt="JPMTrading" className="h-full w-full object-cover" /> : <div className="h-full w-full rounded-[6px] bg-[#09090b]/10" />}
                  </div>
                </div>

                {/* ⑥ 品牌脚注 */}
                <div className="px-5 pb-5 pt-4 text-center">
                  <div className="text-[12px] font-medium text-white/80">JPMTrading · {tx('把全球市场装进口袋')}</div>
                  {footnote && <div className="mt-1 text-[10px] leading-snug text-[#8a8a93]">{footnote}</div>}
                </div>
              </div>

              {/* 分享菜单 */}
              <div className="mx-auto mt-5 w-full max-w-[360px]">
                <div className="grid grid-cols-4 gap-y-4">
                  {menuItems.map(item => <button key={item.key} onClick={item.action} disabled={saving && item.key === 'save'} className="flex cursor-pointer flex-col items-center gap-1.5 disabled:opacity-60">
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1a1a24] text-white transition-colors hover:bg-[#2a2a36] active:scale-95">
                        {item.icon}
                      </span>
                      <span className="max-w-[76px] truncate text-[10px] text-[#b4b4bc]">{item.label}</span>
                    </button>)}
                </div>
                <button onClick={onClose} className="mt-4 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1a1a24] text-[14px] font-medium text-white/85 transition-colors hover:bg-[#22222e] active:scale-[0.98]">
                  <Share2 size={15} />
                  {tx('取消分享')}
                </button>
              </div>
            </motion.div>
          </motion.div>}
      </AnimatePresence>
    </>;
}
