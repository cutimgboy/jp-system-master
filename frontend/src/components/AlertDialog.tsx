import { tx } from '../i18n/text';

interface AlertDialogProps {
  isOpen: boolean;
  title?: string;
  message: string;
  onClose: () => void;
  /** 自定义操作按钮文案（默认「确定」），如「去入金」 */
  actionText?: string;
  /** 自定义操作按钮回调（默认 onClose），如跳转存入资金页 */
  onAction?: () => void;
}

export function AlertDialog({ isOpen, title, message, onClose, actionText, onAction }: AlertDialogProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* 背景遮罩 */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* 弹框内容（与应用设计系统一致：深色卡片 + 紫色主按钮） */}
      <div className="relative bg-[#1c1c24] rounded-[24px] shadow-[0_20px_60px_rgba(0,0,0,0.8)] border border-white/10 w-[320px] mx-4 animate-scale-in">
        <div className="p-6 text-center">
          {/* 标题 */}
          {title && (
            <h3 className="text-[18px] font-bold text-white mb-2">
              {title}
            </h3>
          )}

          {/* 消息内容 */}
          <p className="text-[#8a8a93] text-[14px] leading-relaxed mb-6">
            {message}
          </p>

          {/* 操作按钮 */}
          <button
            onClick={onAction ?? onClose}
            className="w-full h-[52px] rounded-full bg-[#6c48f5] hover:bg-[#5b3ad9] active:scale-[0.98] transition-all text-[16px] font-bold text-white shadow-[0_4px_15px_rgba(108,72,245,0.35)] cursor-pointer"
          >
            {actionText ?? tx('确定')}
          </button>
        </div>
      </div>
    </div>
  );
}
