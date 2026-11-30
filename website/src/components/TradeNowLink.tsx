'use client';

import { type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useAuthAction, QrModal } from './useAuthAction';

interface TradeNowLinkProps {
  children: ReactNode;
}

/**
 * "立即交易" 链接 - 视觉样式为普通链接，点击触发与导航页"模拟交易"一致的交互：
 * PC 端弹出二维码弹窗，移动端跳转外部交易 URL。
 */
export default function TradeNowLink({ children }: TradeNowLinkProps) {
  const auth = useAuthAction();
  return (
    <>
      <button
        type="button"
        onClick={auth.trigger}
        className="inline-flex items-center gap-1 text-sm font-medium text-cyan-300 hover:text-cyan-200 transition-colors"
      >
        {children}
        <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
      </button>
      <QrModal
        isOpen={auth.isQrModalOpen}
        onClose={() => auth.setIsQrModalOpen(false)}
      />
    </>
  );
}
