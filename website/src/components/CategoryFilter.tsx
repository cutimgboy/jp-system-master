'use client';

interface Category {
  id: string;
  label: string;
  emoji?: string;
}

interface CategoryFilterProps {
  categories: Category[];
  activeId: string;
  onChange: (id: string) => void;
}

export default function CategoryFilter({
  categories,
  activeId,
  onChange,
}: CategoryFilterProps) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide">
      {categories.map((category) => {
        const isActive = category.id === activeId;

        return (
          <button
            key={category.id}
            type="button"
            onClick={() => onChange(category.id)}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors duration-200 ${
              isActive
                ? 'bg-primary-blue text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {category.emoji && <span className="mr-1">{category.emoji}</span>}
            {category.label}
          </button>
        );
      })}
    </div>
  );
}
