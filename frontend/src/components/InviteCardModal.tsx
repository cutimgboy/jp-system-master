import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import QRCode from 'qrcode';
import { tx } from '../i18n/text';
import { fetchInviteInfo } from '../services/invite';

/** 邀请链接：当前环境 origin + /r/{邀请码}（与落地页路由一致） */
function buildInviteLink(code: string): string {
  const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://www.jpmtrading.com';
  return `${origin}/r/${code}`;
}

// 绘制真实邀请二维码（编码邀请链接，扫码直达 /r/{code} 落地页）
async function drawQr(canvas: HTMLCanvasElement, link: string, width: number): Promise<void> {
  await QRCode.toCanvas(canvas, link, {
    width,
    margin: 0,
    color: { dark: '#101014', light: '#ffffff' },
  });
}

function drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 生成邀请卡片图片（canvas，600×900，二维码编码真实邀请链接）
async function renderInviteCard(inviteCode: string): Promise<string> {
  const cv = document.createElement('canvas');
  cv.width = 600;
  cv.height = 900;
  const ctx = cv.getContext('2d');
  if (!ctx) return '';
  const bg = ctx.createLinearGradient(0, 0, 600, 900);
  bg.addColorStop(0, '#6c48f5');
  bg.addColorStop(0.55, '#2a2350');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 600, 900);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('JPM TRADING', 300, 92);
  ctx.font = '22px sans-serif';
  ctx.globalAlpha = 0.85;
  ctx.fillText(tx('邀请好友 · 赢现金返佣'), 300, 132);
  ctx.globalAlpha = 1;
  drawRoundRect(ctx, 40, 190, 520, 560, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.fillStyle = '#101014';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(tx('邀请好友'), 300, 258);
  const qr = document.createElement('canvas');
  qr.width = 300;
  qr.height = 300;
  await drawQr(qr, buildInviteLink(inviteCode), 300);
  ctx.drawImage(qr, 150, 290, 300, 300);
  ctx.fillStyle = '#101014';
  ctx.font = 'bold 30px monospace';
  ctx.fillText(`${tx('邀请码：')}${inviteCode}`, 300, 650);
  ctx.fillStyle = '#8a8a93';
  ctx.font = '20px sans-serif';
  ctx.fillText(tx('扫码注册，领 500 USD 新人礼金'), 300, 695);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.9;
  ctx.font = '20px sans-serif';
  ctx.fillText(tx('扫描二维码 · 开启交易之旅'), 300, 812);
  ctx.globalAlpha = 1;
  return cv.toDataURL('image/png');
}

// 邀请卡片弹窗：底部弹出 QR 卡片，支持保存到本地（邀请页 / 奖励规则页共用）
export function InviteCardModal({ open, onClose, onSaved }: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);
  // 我的专属邀请码：弹窗打开时从后端获取（后台用户邀请码数据）。
  // 获取失败不回退演示码，展示占位并禁用保存，避免生成他人/假码的邀请卡
  const [inviteCode, setInviteCode] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      void fetchInviteInfo().then((info) => setInviteCode(info?.inviteCode ?? null));
    }
  }, [open]);

  useEffect(() => {
    if (open && inviteCode && qrCanvasRef.current) {
      void drawQr(qrCanvasRef.current, buildInviteLink(inviteCode), 336);
    }
  }, [open, inviteCode]);

  if (!open) return null;

  const handleSave = async () => {
    if (!inviteCode) return;
    const dataUrl = await renderInviteCard(inviteCode);
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.download = `JPM-邀请卡-${inviteCode}.png`;
    link.href = dataUrl;
    link.click();
    onSaved();
  };

  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-[420px] rounded-t-[24px] border-t-[0.5px] border-white/10 bg-[#14141c] p-5 pb-[max(24px,env(safe-area-inset-bottom))]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <span className="text-[15px] font-bold text-white">{tx("邀请卡片")}</span>
          <button onClick={onClose} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/5 transition-colors hover:bg-white/10">
            <X size={16} className="text-white/70" />
          </button>
        </div>
        <div className="mt-4 rounded-[20px] bg-gradient-to-br from-[#6c48f5] via-[#2a2350] to-[#09090b] p-5">
          <p className="text-center text-[15px] font-bold tracking-wide text-white">JPM TRADING</p>
          <p className="mt-0.5 text-center text-[11px] text-white/75">{tx("邀请好友 · 赢现金返佣")}</p>
          <div className="mx-auto mt-3 w-fit rounded-[14px] bg-white p-2.5">
            <canvas ref={qrCanvasRef} width={336} height={336} className="block h-[150px] w-[150px]" />
          </div>
          <p className="mt-3 text-center font-mono text-[18px] font-bold text-white">{inviteCode ?? '--'}</p>
          <p className="mt-1 text-center text-[11px] text-white/75">{inviteCode ? tx("扫码注册，领 500 USD 新人礼金") : tx("邀请信息未获取，请稍后重试")}</p>
        </div>
        <button onClick={handleSave} disabled={!inviteCode} className={`mt-4 flex h-12 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-[15px] font-bold text-white transition-all active:scale-[0.98] ${inviteCode ? 'bg-[#10b981] shadow-[0_6px_20px_rgba(16,185,129,0.35)] hover:bg-[#0ea35d]' : 'cursor-not-allowed bg-white/10 text-white/40'}`}>
          <Download size={16} />
          {tx("保存到本地")}
        </button>
      </div>
    </div>;
}
