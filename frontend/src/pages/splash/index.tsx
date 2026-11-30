import React, { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { tx } from "../../i18n/text";
import { ensureAutoLanguage } from "../../utils/autoLanguage";
export default function Splash() {
  const navigate = useNavigate();
  // 首次访问（未选择过语言）时按 IP 所在国家/地区自动切换语言，定位失败或国家未匹配时用英文兜底
  useEffect(() => {
    void ensureAutoLanguage();
  }, []);
  const handleStartTrading = () => {
    localStorage.setItem('hasSeenSplash', 'true');
    navigate('/login');
  };
  return <div className="relative w-full h-dvh bg-black overflow-hidden">
      {/* Background Image */}
      <img alt="Background" className="absolute inset-0 w-full h-full object-cover" src="/bg.jpg" />

      {/* 巴菲特署名（多语言文案跟随 IP 自动语言；背景图中原烧录的文案已抹除，改为 DOM 渲染） */}
      <div className="absolute bottom-[112px] start-0 end-0 px-6 flex items-center gap-3">
        <img alt={tx("巴菲特")} className="w-[52px] h-[52px] rounded-full object-cover shrink-0" src="/splash-avatar.png" />
        <div className="min-w-0">
          <div className="text-[15px] font-semibold text-white leading-tight">{tx("巴菲特")}</div>
          <div className="text-[13px] text-white/80 leading-snug mt-1">{tx("世界上最成功的投资者")}</div>
        </div>
      </div>

      {/* CTA Button */}
      <div className="absolute bottom-8 start-0 end-0 px-6">
        <button onClick={handleStartTrading} style={{
        backgroundColor: '#ffffff',
        color: '#000000'
      }} className="w-full h-[60px] rounded-[30px] font-bold text-[18px] flex items-center justify-center shadow-[0_0_40px_rgba(255,255,255,0.15)] hover:shadow-[0_0_50px_rgba(255,255,255,0.25)] transition-shadow duration-300 cursor-pointer">{tx("开始交易")}</button>
      </div>

      {/* Bottom Indicator */}
      <div className="absolute bottom-2 start-1/2 -translate-x-1/2 rtl:translate-x-1/2 w-[130px] h-[5px] bg-white opacity-80 rounded-full" />
    </div>;
}
