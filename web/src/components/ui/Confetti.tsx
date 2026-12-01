import { useEffect, useRef } from 'react';

/**
 * 撒花庆祝特效（与 APP 效果对齐）
 * - 开仓成功：单次撒花
 * - 结算盈利：循环撒花，直到弹窗关闭
 * 粒子从屏幕左右两侧向中间上方喷射，再受重力下落
 */
type ConfettiVariant = 'open' | 'win';

const CONFETTI_COLORS = ['#ef4444', '#ec4899', '#3b82f6', '#10b981', '#f97316', '#fbbf24'];
const CONFETTI_SHAPES = ['square', 'dot', 'strip'] as const;

interface ParticleSpec {
  id: number;
  shape: (typeof CONFETTI_SHAPES)[number];
  color: string;
  size: number;
  left: number;
  top: number;
  dx: number;
  rise: number;
  dy: number;
  rotate: number;
  duration: number;
  delay: number;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function buildParticles(count: number): ParticleSpec[] {
  const viewportW = typeof window === 'undefined' ? 1280 : window.innerWidth;
  const viewportH = typeof window === 'undefined' ? 800 : window.innerHeight;
  return Array.from({ length: count }, (_, index) => {
    // 三路喷射源：顶部 / 左侧 / 右侧，保证能铺满整个窗口
    const source = index % 3;
    const shape = CONFETTI_SHAPES[Math.floor(Math.random() * CONFETTI_SHAPES.length)];
    const size = shape === 'dot' ? rand(6, 10) : shape === 'strip' ? rand(10, 18) : rand(8, 14);
    let left: number;
    let top: number;
    let dx: number;
    let rise: number;
    if (source === 0) {
      // 顶部向下抛洒
      left = rand(0.06, 0.94) * viewportW;
      top = -24;
      dx = rand(-0.08, 0.08) * viewportW;
      rise = rand(0.02, 0.15) * viewportH;
    } else if (source === 1) {
      // 左侧向右抛出，横跨到窗口另一侧
      left = -20;
      top = rand(0.08, 0.55) * viewportH;
      dx = rand(0.55, 0.98) * viewportW;
      rise = -rand(0.1, 0.32) * viewportH;
    } else {
      // 右侧向左抛出，横跨到窗口另一侧
      left = viewportW + 20;
      top = rand(0.08, 0.55) * viewportH;
      dx = -rand(0.55, 0.98) * viewportW;
      rise = -rand(0.1, 0.32) * viewportH;
    }
    return {
      id: index,
      shape,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      size,
      left,
      top,
      dx,
      rise,
      dy: rand(0.55, 0.98) * viewportH,
      rotate: rand(180, 720) * (Math.random() > 0.5 ? 1 : -1),
      duration: rand(2200, 3600),
      delay: rand(0, 900),
    };
  });
}

export function Confetti({
  variant = 'open',
  loop = false,
  onComplete,
}: {
  variant?: ConfettiVariant;
  loop?: boolean;
  onComplete?: () => void;
}) {
  // 仅在挂载时生成一次，避免父组件倒计时重渲染导致粒子跳动
  const particlesRef = useRef<ParticleSpec[] | null>(null);
  if (!particlesRef.current) {
    particlesRef.current = buildParticles(variant === 'win' ? 84 : 56);
  }
  const particles = particlesRef.current;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (loop) return;
    const maxLife = particles.reduce((max, particle) => Math.max(max, particle.delay + particle.duration), 0);
    const timer = window.setTimeout(() => onCompleteRef.current?.(), maxLife + 200);
    return () => window.clearTimeout(timer);
  }, [loop, particles]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[95] overflow-hidden" aria-hidden>
      {particles.map((particle) => (
        <span
          key={particle.id}
          className="absolute will-change-transform"
          style={{
            left: particle.left,
            top: particle.top,
            width: particle.shape === 'strip' ? particle.size * 1.6 : particle.size,
            height: particle.shape === 'strip' ? Math.max(2, particle.size * 0.32) : particle.size,
            background: particle.color,
            borderRadius: particle.shape === 'dot' ? '9999px' : particle.shape === 'strip' ? '9999px' : '2px',
            ['--confetti-dx' as string]: `${particle.dx}px`,
            ['--confetti-rise' as string]: `${particle.rise}px`,
            ['--confetti-dy' as string]: `${particle.dy}px`,
            ['--confetti-rot' as string]: `${particle.rotate}deg`,
            animation: `confetti-burst ${particle.duration}ms linear ${particle.delay}ms ${loop ? 'infinite' : '1'} both`,
          }}
        />
      ))}
    </div>
  );
}
