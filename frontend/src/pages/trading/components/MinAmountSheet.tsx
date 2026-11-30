import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { tx } from '../../../i18n/text';

// 最低起投金额提示：底部弹出的半模态面板，样式与全局设计系统一致
export function MinAmountSheet({ open, message, onClose }: {
  open: boolean;
  message: string;
  onClose: () => void;
}) {
  return createPortal(
    <AnimatePresence>
      {open && <motion.div className="fixed inset-0 z-[70]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
        <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'tween', duration: 0.28, ease: 'easeOut' }} className="absolute bottom-0 start-0 end-0 bg-[#14141c] rounded-t-[24px] border-t border-white/10 px-5 pt-5 pb-8 shadow-[0_-10px_40px_rgba(0,0,0,0.6)]">
          <div className="flex items-center justify-between">
            <div className="text-[16px] font-bold text-white">{tx('提示')}</div>
            <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer">
              <X size={16} className="text-[#8a8a93]" />
            </button>
          </div>
          <p className="mt-3 text-[14px] leading-6 text-white/70">{message}</p>
          <button onClick={onClose} className="mt-6 w-full bg-[#6c48f5] hover:bg-[#5a3bd9] transition-colors text-white py-3.5 rounded-[16px] font-medium shadow-[0_4px_12px_rgba(108,72,245,0.26)]">
            {tx('确定')}
          </button>
        </motion.div>
      </motion.div>}
    </AnimatePresence>,
    document.body
  );
}
