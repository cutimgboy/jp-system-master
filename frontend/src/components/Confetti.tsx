import { useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';

// 撒花庆祝特效
// - 形状：星星 / 方形纸片 / 圆点 / 波浪线
// - 颜色：红 / 粉 / 蓝 / 绿 / 橙
// - 运动：从屏幕顶部与左右两侧抛物线喷射，随机 3D 旋转，重力下落 + 轻微左右摇摆
const CONFETTI_COLORS = ['#ef4444', '#ec4899', '#3b82f6', '#10b981', '#f97316'];
const CONFETTI_SHAPES: Array<'star' | 'square' | 'dot' | 'wave'> = ['star', 'square', 'dot', 'wave'];

type ConfettiVariant = 'open' | 'win';

interface ParticleSpec {
  id: number;
  shape: 'star' | 'square' | 'dot' | 'wave';
  color: string;
  width: number;
  height: number;
  left: number; // 初始水平位置（px）
  top: number; // 初始垂直位置（px）
  x: number[]; // 水平位移关键帧（抛物线水平分量 + 正弦摇摆）
  y: number[]; // 垂直位移关键帧（上抛 + 重力下落）
  rotateX: number[];
  rotateY: number[];
  rotateZ: number[];
  opacity: number[];
  duration: number;
  delay: number;
}

// 每个粒子的运动按等时间步采样为关键帧，交给 framer-motion 线性插值
const KEYFRAME_STEPS = 26;

const buildParticles = (count: number): ParticleSpec[] => {
  if (typeof window === 'undefined') {
    return [];
  }
  const screenWidth = window.innerWidth;
  const screenHeight = window.innerHeight;
  const rand = (min: number, max: number) => min + Math.random() * (max - min);
  const particles: ParticleSpec[] = [];
  for (let i = 0; i < count; i += 1) {
    // 三路喷射源：顶部 / 左侧 / 右侧
    const source = i % 3;
    let left: number;
    let top: number;
    let vx: number;
    let vy: number;
    if (source === 0) {
      left = rand(0.08, 0.92) * screenWidth;
      top = -28;
      vx = rand(-150, 150);
      vy = -rand(260, 520);
    } else if (source === 1) {
      left = -28;
      top = rand(0.06, 0.52) * screenHeight;
      vx = rand(200, 470);
      vy = -rand(150, 430);
    } else {
      left = screenWidth + 28;
      top = rand(0.06, 0.52) * screenHeight;
      vx = -rand(200, 470);
      vy = -rand(150, 430);
    }
    const gravity = rand(850, 1350);
    const swayAmplitude = rand(6, 20);
    const swayFrequency = rand(2, 5.5);
    const swayPhase = rand(0, Math.PI * 2);
    const duration = rand(1.9, 3.1);
    const x: number[] = [];
    const y: number[] = [];
    for (let step = 0; step < KEYFRAME_STEPS; step += 1) {
      const t = (duration * step) / (KEYFRAME_STEPS - 1);
      x.push(vx * t + swayAmplitude * Math.sin(swayFrequency * t + swayPhase));
      y.push(vy * t + 0.5 * gravity * t * t);
    }
    const spin = rand(240, 760) * (Math.random() > 0.5 ? 1 : -1);
    const shape = CONFETTI_SHAPES[Math.floor(Math.random() * CONFETTI_SHAPES.length)];
    const size = shape === 'wave' ? rand(14, 22) : shape === 'dot' ? rand(7, 12) : rand(9, 16);
    particles.push({
      id: i,
      shape,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      width: shape === 'wave' ? size * 1.9 : size,
      height: shape === 'wave' ? size * 0.7 : size,
      left,
      top,
      x,
      y,
      rotateX: [0, rand(140, 320), rand(-260, -80), rand(60, 240)],
      rotateY: [0, rand(-300, -120), rand(90, 280), rand(-220, -60)],
      rotateZ: [0, spin],
      opacity: [1, 1, 1, 0],
      duration,
      delay: rand(0, 0.28)
    });
  }
  return particles;
};

const ParticleView = ({ particle, loop }: {
  particle: ParticleSpec;
  loop: boolean;
}) => <motion.div
  className="absolute will-change-transform"
  style={{
    left: particle.left,
    top: particle.top,
    width: particle.width,
    height: particle.height
  }}
  initial={{ x: 0, y: 0, opacity: 1 }}
  animate={{
    x: particle.x,
    y: particle.y,
    rotateX: particle.rotateX,
    rotateY: particle.rotateY,
    rotateZ: particle.rotateZ,
    opacity: particle.opacity,
    transformPerspective: 600
  }}
  // 循环模式下每颗粒子独立无限重复：一轮结束时粒子已飞出屏幕/淡出，
  // 仅间隔 repeatDelay 即重新喷射，庆祝场面几乎无缝衔接
  transition={{
    duration: particle.duration,
    delay: particle.delay,
    ease: 'linear',
    repeat: loop ? Infinity : 0,
    repeatDelay: loop ? 0.15 : 0
  }}>
  {particle.shape === 'dot' && <div className="h-full w-full rounded-full" style={{ backgroundColor: particle.color }} />}
  {particle.shape === 'square' && <div className="h-full w-full rounded-[2px]" style={{ backgroundColor: particle.color }} />}
  {particle.shape === 'star' && <svg className="h-full w-full" viewBox="0 0 24 24" fill="none">
    <path d="M12 2l2.95 6.36 6.96.84-5.13 4.77 1.36 6.88L12 17.45l-6.14 3.4 1.36-6.88L2.09 9.2l6.96-.84z" fill={particle.color} />
  </svg>}
  {particle.shape === 'wave' && <svg className="h-full w-full overflow-visible" viewBox="0 0 36 14" fill="none">
    <path d="M1 7 Q 5 1 9 7 T 17 7 T 25 7 T 33 7" stroke={particle.color} strokeWidth="3" strokeLinecap="round" />
  </svg>}
</motion.div>;

export function Confetti({ variant = 'open', loop = false, onComplete }: {
  variant?: ConfettiVariant;
  loop?: boolean; // 循环播放：用于盈利庆祝，持续展示直到外部卸载
  onComplete?: () => void;
}) {
  // 盈利结算的庆祝场面更大
  const particleCount = variant === 'win' ? 84 : 60;
  const particles = useMemo(() => buildParticles(particleCount), [particleCount]);
  const maxDuration = useMemo(() => particles.reduce((max, p) => Math.max(max, p.delay + p.duration), 0), [particles]);
  // 用 ref 持有回调，避免父组件高频重渲染（倒计时）导致完成定时器反复重置
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  useEffect(() => {
    if (loop) {
      // 循环模式：粒子各自无限重复，组件持续挂载直到外部卸载
      return;
    }
    const timer = window.setTimeout(() => onCompleteRef.current?.(), maxDuration * 1000 + 160);
    return () => window.clearTimeout(timer);
  }, [maxDuration, loop]);
  return <div className="pointer-events-none fixed inset-0 z-[95] overflow-hidden">
      {particles.map(particle => <ParticleView key={particle.id} particle={particle} loop={loop} />)}
    </div>;
}
