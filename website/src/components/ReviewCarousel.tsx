'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import RatingStars from '@/components/RatingStars';

interface Review {
  date: string;
  rating: number;
  country: string;
  flag: string;
  text: string;
  author: string;
}

interface AppStoreRating {
  platform: string;
  rating: number;
}

interface ReviewCarouselProps {
  reviews: Review[];
  appStoreRatings: AppStoreRating[];
}

export default function ReviewCarousel({ reviews, appStoreRatings }: ReviewCarouselProps) {
  const t = useTranslations('home.reviews');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let animationId: number;
    let position = 0;

    const animate = () => {
      if (!isPaused) {
        position -= 0.5;
        if (Math.abs(position) >= el.scrollWidth / 2) {
          position = 0;
        }
        el.style.transform = `translateX(${position}px)`;
      }
      animationId = requestAnimationFrame(animate);
    };

    animationId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationId);
  }, [isPaused]);

  // Duplicate reviews so the marquee loops seamlessly.
  const allReviews = [...reviews, ...reviews];

  return (
    <div className="max-w-7xl mx-auto">
      {/* Review marquee */}
      <div
        className="overflow-hidden mt-10 -mx-4 px-4"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        <div ref={scrollRef} className="flex gap-5 w-max">
          {allReviews.map((review, i) => (
            <div
              key={i}
              className="group bg-white rounded-2xl shadow-card hover:shadow-hover p-6 w-[340px] flex-shrink-0 transition-all duration-300 hover:-translate-y-1 border border-gray-50"
            >
              {/* Header: country + rating */}
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-xl leading-none">{review.flag}</span>
                  <span className="text-xs text-text-secondary font-medium">
                    {review.country}
                  </span>
                </div>
                <RatingStars rating={review.rating} />
              </div>

              {/* Review text */}
              <p className="text-sm text-text-secondary leading-relaxed line-clamp-4 min-h-[80px]">
                {review.text}
              </p>

              {/* Footer: author + date */}
              <div className="flex items-center gap-2.5 mt-4 pt-3 border-t border-gray-100">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary-blue to-blue-600 flex items-center justify-center text-white text-sm font-bold shadow-sm">
                  {review.author.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-primary-dark truncate">
                    {review.author}
                  </p>
                  <p className="text-xs text-text-secondary">{review.date}</p>
                </div>
                <span className="text-xs text-green font-medium bg-green/10 px-2 py-0.5 rounded-full">
                  {t('verified')}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* App store ratings */}
      <div className="flex items-center gap-4 justify-center mt-10 flex-wrap">
        {appStoreRatings.map((item) => (
          <div
            key={item.platform}
            className="flex items-center gap-3 bg-white rounded-2xl shadow-card px-6 py-4 border border-gray-50"
          >
            <div>
              <p className="text-xs font-medium text-text-secondary">
                {item.platform}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-2xl font-bold text-primary-dark">
                  {item.rating}
                </span>
                <RatingStars rating={Math.round(item.rating)} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
