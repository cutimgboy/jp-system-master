interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  align?: 'left' | 'center';
  variant?: 'default' | 'highlight';
}

export default function SectionHeader({
  title,
  subtitle,
  align = 'left',
  variant = 'default',
}: SectionHeaderProps) {
  const alignment = align === 'center' ? 'text-center' : 'text-left';
  const titleClass = variant === 'highlight'
    ? 'text-3xl font-bold bg-gradient-to-r from-[#3DAEFF] via-[#7BC8FF] to-[#A78BFA] bg-clip-text text-transparent drop-shadow-[0_2px_8px_rgba(125,211,252,0.35)]'
    : 'text-3xl font-bold text-primary-dark';

  return (
    <div className={alignment}>
      <h2 className={titleClass}>{title}</h2>
      {subtitle && <p className="text-text-secondary mt-2">{subtitle}</p>}
    </div>
  );
}
