'use client';

import {
  TrendingUp,
  Monitor,
  GraduationCap,
  LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useAuthAction, QrModal } from './useAuthAction';

const ICONS: Record<string, LucideIcon> = {
  trending: TrendingUp,
  platform: Monitor,
  education: GraduationCap,
};

interface ProductCardProps {
  iconName: string;
  title: string;
  description: string;
  linkText: string;
  linkHref: string;
  /** If true, the CTA behaves like the header "Login" button (PC QR modal / mobile redirect). */
  qrAuth?: boolean;
}

export default function ProductCard({
  iconName,
  title,
  description,
  linkText,
  linkHref,
  qrAuth = false,
}: ProductCardProps) {
  const auth = useAuthAction();
  const Icon = ICONS[iconName] ?? TrendingUp;

  return (
    <>
      <div className="group bg-white rounded-2xl border border-gray-100 shadow-card hover:shadow-hover p-8 transition-all duration-300 hover:-translate-y-1 hover:border-primary-blue/20 flex flex-col">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-primary-blue/15 to-primary-blue/5 flex items-center justify-center mb-5 group-hover:from-primary-blue/25 group-hover:to-primary-blue/10 transition-all">
          <Icon className="w-7 h-7 text-primary-blue" />
        </div>
        <h3 className="text-lg font-bold text-text-primary mb-2">{title}</h3>
        <p className="text-sm text-text-secondary leading-relaxed flex-1">
          {description}
        </p>
        {qrAuth ? (
          <button
            type="button"
            onClick={auth.trigger}
            className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-primary-blue hover:gap-2 transition-all self-start"
          >
            {linkText}
            <span aria-hidden>→</span>
          </button>
        ) : (
          <Link
            href={linkHref}
            className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-primary-blue hover:gap-2 transition-all self-start"
          >
            {linkText}
            <span aria-hidden>→</span>
          </Link>
        )}
      </div>

      <QrModal
        isOpen={auth.isQrModalOpen}
        onClose={() => auth.setIsQrModalOpen(false)}
      />
    </>
  );
}
