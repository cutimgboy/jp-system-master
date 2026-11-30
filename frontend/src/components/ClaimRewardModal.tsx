import { type CSSProperties } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { tx } from '../i18n/text';

// 散落星芒/粒子配置：位置、尺寸、漂浮方向与节奏（独立于光束旋转）
interface GoldSpark {
  x: number;
  y: number;
  size: number;
  star: boolean;
  delay: number;
  floatDur: number;
  dx: number;
  dy: number;
}
const GOLD_SPARKS: GoldSpark[] = [
  { x: 18, y: 30, size: 11, star: true, delay: 0, floatDur: 3.2, dx: 6, dy: -8 },
  { x: 80, y: 22, size: 7, star: false, delay: 0.6, floatDur: 2.8, dx: -7, dy: 6 },
  { x: 28, y: 64, size: 6, star: false, delay: 1.2, floatDur: 3.4, dx: 8, dy: -6 },
  { x: 72, y: 56, size: 12, star: true, delay: 0.3, floatDur: 3.0, dx: -6, dy: -9 },
  { x: 50, y: 10, size: 9, star: true, delay: 0.9, floatDur: 3.6, dx: 5, dy: 7 },
  { x: 88, y: 46, size: 5, star: false, delay: 1.6, floatDur: 2.6, dx: -8, dy: 5 },
  { x: 62, y: 36, size: 5, star: false, delay: 2.1, floatDur: 3.1, dx: 7, dy: 8 }
];

// 金色体积光效：光源位于金币堆正后方底部中心（50%,80%），扇形爆发 + 羽化消散（screen 混合）
const GOLD_RAY_MASK = 'radial-gradient(circle, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.48) 26%, rgba(0,0,0,0.14) 40%, transparent 48%)';
// 导出复用：交易引导赠金弹窗与领取奖励弹窗共用同一金币堆视觉
export const GoldenRays = () => <div className="pointer-events-none absolute inset-0 overflow-hidden mix-blend-screen">
    {/* 体积放射光束：中心亮黄向边缘过渡为深琥珀，模糊软化 + 径向遮罩在边界前完全消散，极慢顺时针旋转 */}
    <div className="absolute start-1/2 top-[80%] h-[200%] w-[200%]" style={{
      background: 'repeating-conic-gradient(from 0deg, rgba(255,215,120,0) 0deg, rgba(255,228,150,0.20) 4deg, rgba(255,196,92,0.30) 8deg, rgba(255,228,150,0.20) 12deg, rgba(255,215,120,0) 16deg, rgba(255,215,120,0) 30deg)',
      maskImage: GOLD_RAY_MASK,
      WebkitMaskImage: GOLD_RAY_MASK,
      filter: 'blur(5px)',
      animation: 'gold-spin 60s linear infinite'
    }} />
    {/* 底部中心呼吸亮光：scale 1→1.1、opacity 0.8→1 */}
    <div className="absolute start-1/2 top-[80%] h-[44%] w-[72%]" style={{
      background: 'radial-gradient(ellipse at center, rgba(255,246,205,0.9) 0%, rgba(255,212,115,0.34) 42%, transparent 70%)',
      animation: 'gold-pulse 3.2s ease-in-out infinite'
    }} />
    {/* 星芒与粒子：不规则漂浮 + 闪烁，不随光束旋转 */}
    {GOLD_SPARKS.map((spark, i) => <span key={i} className="absolute" style={{
      left: `${spark.x}%`,
      top: `${spark.y}%`,
      '--float-dx': `${spark.dx}px`,
      '--float-dy': `${spark.dy}px`
    } as CSSProperties}>
        {spark.star ? <svg viewBox="0 0 12 12" width={spark.size} height={spark.size} className="block" style={{
          animation: `gold-twinkle 1.9s ease-in-out ${spark.delay + 0.4}s infinite`,
          filter: 'drop-shadow(0 0 3px rgba(255,220,120,0.9))'
        }}>
            <path d="M6 0 Q6.9 4.1 12 6 Q6.9 7.9 6 12 Q5.1 7.9 6 0 Z" fill="#ffedb0" />
          </svg> : <span className="block h-1 w-1 rounded-full bg-[#ffe9a8]" style={{
          animation: `gold-twinkle 1.9s ease-in-out ${spark.delay + 0.4}s infinite`,
          boxShadow: '0 0 6px 2px rgba(255,210,100,0.75)'
        }} />}
      </span>)}
  </div>;

// 领取奖励弹窗（新手启航计划 / 打卡签到共用）：金币堆插画溢出窗口顶部 + 金额胶囊 + 领取按钮
export function ClaimRewardModal({ amount, onConfirm, onClose }: {
  amount: number | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return <AnimatePresence>
    {amount !== null && <motion.div className="fixed inset-0 z-[70] flex items-center justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <motion.div initial={{ scale: 0.85, y: 24, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} exit={{ scale: 0.92, y: 12, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 28 }} className="relative w-[280px]">
        {/* 顶部金币堆插画（本地图片 + 金色放射光效，底部紧贴窗口上边缘） */}
        <div className="relative z-10 flex justify-center pointer-events-none">
          <div className="relative">
            <img src="/images/reward-coins.png" alt="" className="w-full" draggable={false} />
            <GoldenRays />
          </div>
        </div>
        {/* 白色窗口（顶部小圆角贴合图片，底部保持大圆角） */}
        <div className="relative bg-white rounded-t-[10px] rounded-b-[24px] pt-5 pb-5 px-5 shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
          <p className="text-center text-[17px] font-bold text-[#1c1c1e]">{tx("恭喜你获得了")}</p>
          <div className="mt-4 h-[52px] rounded-full bg-[#e9f8ef] flex items-center justify-center gap-2.5">
            <img src="/images/reward-cash-bundle.png" alt="" className="w-[34px]" draggable={false} />
            <span className="text-[22px] font-bold text-[#1c1c1e] font-mono leading-none">{amount.toFixed(2)}</span>
            <span className="text-[13px] font-semibold text-[#8a9a90]">USD</span>
          </div>
          <button onClick={onConfirm} className="mt-5 w-full h-11 rounded-full bg-[#12b76a] hover:bg-[#0ea35d] active:scale-[0.98] transition-all text-white text-[15px] font-bold cursor-pointer shadow-[0_6px_16px_rgba(18,183,106,0.35)]">
            {tx("领取")}
          </button>
        </div>
      </motion.div>
    </motion.div>}
  </AnimatePresence>;
}
