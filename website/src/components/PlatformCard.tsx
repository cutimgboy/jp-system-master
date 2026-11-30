'use client';

import { useState } from 'react';
import { Monitor, Smartphone, LucideIcon } from 'lucide-react';
import { useAuthAction, QrModal } from './useAuthAction';

type PlatformType = 'web' | 'mobile';

interface PlatformCardProps {
  type: PlatformType;
  title: string;
  description: string;
  linkText: string;
  comingSoonText?: string;
}

const ICON_MAP: Record<PlatformType, LucideIcon> = {
  web: Monitor,
  mobile: Smartphone,
};

/**
 * Platform card used in the trading page "跨平台交易" section.
 * - Web: clicking the CTA shows a "coming soon" tooltip.
 * - Mobile: clicking the CTA triggers the same auth flow as the header
 *   "模拟交易" button (PC QR modal / mobile external redirect).
 */
export default function PlatformCard({
  type,
  title,
  description,
  linkText,
  comingSoonText,
}: PlatformCardProps) {
  const Icon = ICON_MAP[type];
  const [showTooltip, setShowTooltip] = useState(false);
  const auth = useAuthAction();

  const handleClick = () => {
    if (type === 'web') {
      setShowTooltip(true);
      setTimeout(() => setShowTooltip(false), 2200);
    } else {
      auth.trigger();
    }
  };

  return (
    <>
      <div className="group relative bg-white rounded-card shadow-card p-8 transition-all duration-200 hover:shadow-hover hover:-translate-y-1">
        <div className="w-12 h-12 rounded-full bg-primary-blue/10 flex items-center justify-center mb-4 group-hover:bg-primary-blue/15 transition-colors">
          <Icon className="w-6 h-6 text-primary-blue" />
        </div>
        <h3 className="text-xl font-semibold text-primary-dark mb-2">{title}</h3>
        <p className="text-text-secondary text-sm leading-relaxed mb-4">
          {description}
        </p>
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1 text-sm font-medium text-primary-blue hover:gap-2 hover:text-[#1A6AD9] transition-all"
        >
          {linkText}
          <span aria-hidden>→</span>
        </button>

        {/* Coming-soon tooltip (web only) */}
        {showTooltip && comingSoonText && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-lg bg-primary-dark px-3 py-2 text-xs font-medium text-white shadow-lg animate-[fadeIn_0.15s_ease-in-out]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              {comingSoonText}
            </span>
            {/* Arrow */}
            <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-primary-dark rotate-45" />
          </div>
        )}
      </div>

      {/* QR modal for mobile-platform CTA */}
      {type === 'mobile' && (
        <QrModal
          isOpen={auth.isQrModalOpen}
          onClose={() => auth.setIsQrModalOpen(false)}
        />
      )}
    </>
  );
}
