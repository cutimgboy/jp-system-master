import Link from 'next/link';
import { type LucideIcon, ChevronRight } from 'lucide-react';

interface FeatureCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  highlight?: string;
  linkText?: string;
  linkHref?: string;
}

export default function FeatureCard({
  icon: Icon,
  title,
  description,
  highlight,
  linkText,
  linkHref,
}: FeatureCardProps) {
  return (
    <div className="bg-white rounded-card shadow-card p-6 transition-shadow duration-200 hover:shadow-hover">
      <div className="w-12 h-12 rounded-full bg-primary-blue/10 flex items-center justify-center mb-4">
        {highlight ? (
          <span className="text-sm font-bold text-blue-700">{highlight}</span>
        ) : Icon ? (
          <Icon className="w-6 h-6 text-primary-blue" />
        ) : null}
      </div>
      <h3 className="text-lg font-semibold text-primary-dark mb-2">{title}</h3>
      <p className="text-text-secondary text-sm leading-relaxed">{description}</p>
      {linkText && linkHref && (
        <Link
          href={linkHref}
          className="inline-flex items-center gap-1 mt-4 text-sm font-medium text-primary-blue hover:underline"
        >
          {linkText}
          <ChevronRight className="w-4 h-4" />
        </Link>
      )}
    </div>
  );
}
