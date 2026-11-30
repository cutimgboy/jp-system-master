import Link from 'next/link';

interface ArticleCardProps {
  emoji: string;
  category: string;
  title: string;
  description: string;
  readMore?: string;
  href?: string;
}

export default function ArticleCard({
  emoji,
  category,
  title,
  description,
  readMore = 'Read More',
  href = '#',
}: ArticleCardProps) {
  return (
    <div className="bg-white rounded-card shadow-card p-6 transition-shadow duration-200 hover:shadow-hover">
      <div className="flex items-center gap-3 mb-3">
        <span className="text-2xl">{emoji}</span>
        <span className="text-xs font-medium text-blue-800 bg-primary-blue/10 px-2 py-0.5 rounded-full">
          {category}
        </span>
      </div>
      <h3 className="text-lg font-semibold text-primary-dark mb-2">{title}</h3>
      <p className="text-sm text-text-secondary leading-relaxed mb-4">
        {description}
      </p>
      <Link
        href={href}
        className="text-sm font-medium text-primary-blue hover:underline"
      >
        {readMore}
      </Link>
    </div>
  );
}
