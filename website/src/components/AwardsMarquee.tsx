'use client';

import { useEffect, useRef, useState } from 'react';
import { Award, Star, ChevronLeft, ChevronRight } from 'lucide-react';

interface AwardItem {
  title: string;
  organization: string;
  year: string;
}

interface AwardsMarqueeProps {
  awards: AwardItem[];
}

export default function AwardsMarquee({ awards }: AwardsMarqueeProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const offsetRef = useRef(0);

  // Auto-scroll loop — translates the track by ~0.5px per frame.
  useEffect(() => {
    let rafId = 0;
    const track = trackRef.current;
    if (!track) return;

    const tick = () => {
      if (!paused && !manualMode && track) {
        offsetRef.current -= 0.4;
        const half = track.scrollWidth / 2;
        // Loop when the first set of cards scrolls past.
        if (Math.abs(offsetRef.current) >= half) {
          offsetRef.current = 0;
        }
        track.style.transform = `translateX(${offsetRef.current}px)`;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [paused, manualMode]);

  const jumpBy = (delta: number) => {
    setManualMode(true);
    offsetRef.current += delta;
    const track = trackRef.current;
    if (track) {
      const half = track.scrollWidth / 2;
      if (offsetRef.current > 0) offsetRef.current -= half;
      if (Math.abs(offsetRef.current) >= half) offsetRef.current = 0;
      track.style.transform = `translateX(${offsetRef.current}px)`;
    }
    // Resume auto-scroll after a short delay.
    setTimeout(() => setManualMode(false), 1500);
  };

  // Duplicate the awards list so the marquee can loop seamlessly.
  const looped = [...awards, ...awards];

  return (
    <div
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Edge fades */}
      <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-24 bg-gradient-to-r from-white to-transparent z-10" />
      <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-24 bg-gradient-to-l from-white to-transparent z-10" />

      <div className="overflow-hidden py-4">
        <div
          ref={trackRef}
          className="flex gap-6 will-change-transform"
          style={{ transform: 'translateX(0px)' }}
        >
          {looped.map((award, i) => (
            <div
              key={i}
              className="group bg-white rounded-2xl border border-gray-100 shadow-card hover:shadow-hover p-8 min-w-72 text-center shrink-0 transition-all duration-300 hover:-translate-y-1 hover:border-amber-300/40"
            >
              {/* Trophy / star icon */}
              <div className="flex justify-center mb-5">
                <div className="relative">
                  <div className="absolute inset-0 bg-amber-400/20 blur-2xl rounded-full" />
                  <div className="relative w-16 h-16 rounded-full bg-gradient-to-br from-amber-400 to-yellow-500 flex items-center justify-center shadow-lg shadow-amber-500/30 group-hover:scale-110 transition-transform duration-300">
                    {i % 2 === 0 ? (
                      <Star className="w-8 h-8 text-white" fill="white" />
                    ) : (
                      <Award className="w-8 h-8 text-white" />
                    )}
                  </div>
                </div>
              </div>
              {/* Year badge */}
              <span className="inline-block px-3 py-1 text-xs font-semibold text-amber-700 bg-amber-50 rounded-full mb-3">
                {award.year}
              </span>
              <h3 className="text-base font-bold text-text-primary mb-2 leading-snug">
                {award.title}
              </h3>
              <p className="text-sm text-text-secondary">{award.organization}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Manual controls */}
      <div className="flex justify-center gap-3 mt-8">
        <button
          type="button"
          onClick={() => jumpBy(288)}
          className="w-11 h-11 rounded-full bg-white border border-gray-200 shadow-card flex items-center justify-center text-text-secondary hover:text-primary-blue hover:border-primary-blue/30 hover:shadow-hover transition-all"
          aria-label="Previous"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => jumpBy(-288)}
          className="w-11 h-11 rounded-full bg-white border border-gray-200 shadow-card flex items-center justify-center text-text-secondary hover:text-primary-blue hover:border-primary-blue/30 hover:shadow-hover transition-all"
          aria-label="Next"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
