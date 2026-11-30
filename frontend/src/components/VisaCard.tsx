import type { ReactNode } from 'react';
import { tx } from '../i18n/text';

export function getCardLast4(accountNumber?: string | null) {
  const digits = String(accountNumber || '').replace(/\D/g, '');
  return digits.slice(-4).padStart(4, '0');
}

interface VisaCardProps {
  accountNumber?: string;
  /** 覆盖自动计算的尾号（用于输入实时预览） */
  previewLast4?: string;
  accountName?: string;
  /** 传 undefined 隐藏有效期列；传空字符串显示占位符 */
  expiry?: string;
  label?: string;
  onClick?: () => void;
  /** 卡片右上角附加操作（如删除按钮），需自行绝对定位 */
  action?: ReactNode;
  className?: string;
}

export function VisaCard({
  accountNumber,
  previewLast4,
  accountName,
  expiry,
  label,
  onClick,
  action,
  className = ''
}: VisaCardProps) {
  const last4 = previewLast4 ?? getCardLast4(accountNumber);
  const content = <>
      <div className="pointer-events-none absolute -end-10 -top-16 h-44 w-44 rounded-full bg-white/5" />
      <div className="pointer-events-none absolute -bottom-20 -start-8 h-40 w-40 rounded-full bg-white/5" />
      <span className="absolute end-3 top-3 text-[16px] font-black italic tracking-wider text-white">VISA</span>
      {action}
      <div className="relative z-10">
        <div className="text-[12px] font-medium text-white/80">{label ?? tx("Visa 信用卡")}</div>
        <div className="mt-5 font-mono text-[19px] font-semibold tracking-[0.12em] text-white">
          •••• •••• •••• {last4}
        </div>
        <div className="mt-4 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] text-white/60">{tx("持卡人")}</div>
            <div className="truncate text-[13px] font-medium text-white/80">{accountName?.trim() || '····'}</div>
          </div>
          {expiry !== undefined && <div className="shrink-0 text-end">
              <div className="text-[10px] text-white/60">{tx("有效期")}</div>
              <div className="font-mono text-[13px] font-medium text-white/80">{expiry || '••/••'}</div>
            </div>}
        </div>
      </div>
    </>;
  if (onClick) {
    return <button type="button" onClick={onClick} className={`relative block w-full overflow-hidden rounded-[16px] bg-gradient-to-br from-[#1a1f71] to-[#3b4bc8] p-4 text-start transition-transform active:scale-[0.98] ${className}`}>
        {content}
      </button>;
  }
  return <div className={`relative overflow-hidden rounded-[16px] bg-gradient-to-br from-[#1a1f71] to-[#3b4bc8] p-4 ${className}`}>
      {content}
    </div>;
}
