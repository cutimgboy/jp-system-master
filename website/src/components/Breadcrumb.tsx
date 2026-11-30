import Link from 'next/link';

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  /** Use on dark backgrounds (hero sections) for readable contrast. */
  dark?: boolean;
}

export default function Breadcrumb({ items, dark = false }: BreadcrumbProps) {
  const lastCls = dark
    ? 'text-white font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]'
    : 'text-primary-dark font-medium';
  const linkCls = dark
    ? 'text-white/95 hover:text-white font-medium drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)] transition-colors'
    : 'text-text-secondary hover:text-primary-blue transition-colors';
  const sepCls = dark ? 'text-white/70' : 'text-text-secondary';
  const sizeCls = dark ? 'text-base' : 'text-sm';

  return (
    <nav aria-label="Breadcrumb" className={`flex items-center gap-2 ${sizeCls}`}>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;

        return (
          <span key={index} className="flex items-center gap-2">
            {index > 0 && <span className={sepCls}>&gt;</span>}
            {isLast || !item.href ? (
              <span className={lastCls}>{item.label}</span>
            ) : (
              <Link href={item.href} className={linkCls}>
                {item.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
