import { useState } from 'react';
import { ChevronLeft, ChevronRight, Globe, Lock, LogOut, SlidersHorizontal } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { tx } from '../../i18n/text';

/**
 * 设置详情页：收纳我的页低频功能入口（修改密码 / 切换语言 / 图表设置 / 退出登录），
 * 使「我的」页保持简洁
 */
export function Settings() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const itemCls = 'flex items-center justify-between py-4 cursor-pointer hover:bg-white/[0.02] -mx-4 px-4 transition-colors border-b border-white/5 last:border-b-0';

  const handleLogout = () => {
    setConfirmOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-white">
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button
          onClick={() => navigate(-1)}
          className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10"
        >
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx('设置')}</h1>
        <div className="w-10" />
      </div>

      <div className="px-5 pb-28 pt-4">
        <div className="rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-2 shadow-sm">
          <div onClick={() => navigate('/change-password')} className={itemCls}>
            <div className="flex items-center gap-3">
              <Lock size={18} className="text-[#8a8a93]" strokeWidth={1.5} />
              <span className="text-[14px] font-medium text-white/90">{tx('修改密码')}</span>
            </div>
            <ChevronRight size={16} className="rtl:rotate-180 text-[#8a8a93]"  />
          </div>
          <div onClick={() => navigate('/change-language')} className={itemCls}>
            <div className="flex items-center gap-3">
              <Globe size={18} className="text-[#8a8a93]" strokeWidth={1.5} />
              <span className="text-[14px] font-medium text-white/90">{tx('切换语言')}</span>
            </div>
            <ChevronRight size={16} className="rtl:rotate-180 text-[#8a8a93]"  />
          </div>
          {/* 图表设置：跳转 /chart-settings 设置页（涨跌颜色 + 图表类型，与交易页弹窗同状态） */}
          <div onClick={() => navigate('/chart-settings')} className={itemCls}>
            <div className="flex items-center gap-3">
              <SlidersHorizontal size={18} className="text-[#8a8a93]" strokeWidth={1.5} />
              <span className="text-[14px] font-medium text-white/90">{tx('图表设置')}</span>
            </div>
            <ChevronRight size={16} className="rtl:rotate-180 text-[#8a8a93]"  />
          </div>
        </div>

        {/* 退出登录：独立卡片 + 二次确认弹窗 */}
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-[20px] border border-white/5 bg-[#14141c] py-3.5 text-[15px] font-medium text-[#f87171] shadow-sm transition-colors hover:bg-[#1a1a24]"
        >
          <LogOut size={16} strokeWidth={1.5} />
          {tx('退出登录')}
        </button>
      </div>

      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-8" onClick={() => setConfirmOpen(false)}>
          <div
            className="w-full max-w-[320px] rounded-[24px] border border-white/8 bg-[#14141c] p-6 shadow-[0_12px_40px_rgba(0,0,0,0.5)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-center text-[17px] font-semibold text-white">{tx('确认退出登录？')}</h2>
            <p className="mt-2.5 text-center text-[13px] leading-relaxed text-[#8a8a93]">
              {tx('退出后将返回登录界面，再次使用需重新登录')}
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="flex-1 rounded-full border border-white/10 bg-white/5 py-3 text-[14px] font-medium text-white/80 transition-colors hover:bg-white/10"
              >
                {tx('取消')}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex-1 rounded-full bg-[#f87171] py-3 text-[14px] font-medium text-white shadow-[0_4px_16px_rgba(248,113,113,0.35)] transition-opacity hover:opacity-90"
              >
                {tx('确认退出')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
