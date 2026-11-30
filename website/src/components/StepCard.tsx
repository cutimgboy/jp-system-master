'use client';

import { useEffect, useRef, useState } from 'react';

interface StepCardProps {
  step: number;
  title: string;
  subtitle: string;
  description: string;
  icon: React.ReactNode;
  isLast?: boolean;
}

export default function StepCard({ step, title, subtitle, description, icon, isLast = false }: StepCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const handleMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      setMousePos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    };
    el.addEventListener('mousemove', handleMove);
    return () => el.removeEventListener('mousemove', handleMove);
  }, []);

  return (
    <div className="relative">
      {/* Connection line between steps (desktop only, hidden on last card) */}
      {!isLast && (
        <div className="hidden md:block absolute top-12 left-[60%] w-[80%] h-[2px] bg-gradient-to-r from-white/30 to-transparent z-0" />
      )}

      <div
        ref={cardRef}
        className="relative z-10 group bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl p-6 transition-all duration-300 hover:bg-white/10 hover:border-white/20 hover:-translate-y-1 hover:shadow-2xl hover:shadow-blue-500/10 overflow-hidden"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Spotlight effect on hover */}
        <div
          className="pointer-events-none absolute -inset-px opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          style={{
            background: isHovered
              ? `radial-gradient(240px circle at ${mousePos.x}px ${mousePos.y}px, rgba(45, 127, 249, 0.15), transparent 70%)`
              : 'none',
          }}
        />

        <div className="relative flex items-start gap-4">
          {/* Step number + icon badge */}
          <div className="relative flex-shrink-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary-blue to-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/30 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3">
              {icon}
            </div>
            {/* Step number badge */}
            <div className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-white text-primary-dark text-xs font-bold flex items-center justify-center shadow-md border border-primary-blue/20">
              {step}
            </div>
          </div>

          {/* Text content */}
          <div className="flex-1 min-w-0">
            <h3 className="text-lg font-bold text-white mb-1">{title}</h3>
            <p className="text-sm font-medium text-primary-blue mb-2">{subtitle}</p>
            <p className="text-sm text-white/60 leading-relaxed">{description}</p>
          </div>
        </div>

        {/* Bottom progress indicator */}
        <div className="mt-5 flex items-center gap-2">
          <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-primary-blue to-cyan-400 rounded-full transition-all duration-500 group-hover:w-full"
              style={{ width: isHovered ? '100%' : '30%' }}
            />
          </div>
          <span className="text-xs text-white/40 font-medium tabular-nums">
            {String(step).padStart(2, '0')} / 03
          </span>
        </div>
      </div>
    </div>
  );
}
