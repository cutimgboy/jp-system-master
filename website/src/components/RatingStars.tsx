import { Star } from 'lucide-react';

interface RatingStarsProps {
  rating: number;
  maxRating?: number;
}

export default function RatingStars({ rating, maxRating = 5 }: RatingStarsProps) {
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: maxRating }, (_, i) => {
        const filled = i < rating;
        return (
          <Star
            key={i}
            className={`w-4 h-4 ${filled ? 'fill-gold text-gold' : 'text-gray-300'}`}
          />
        );
      })}
    </div>
  );
}
