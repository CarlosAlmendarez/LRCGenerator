'use client';

import { useEffect, useRef, memo } from 'react';
import type { LrcLine } from '@/utils/lrcParser';

interface Props {
  lines: LrcLine[];
  activeIndex: number;
}

const LyricsOverlay = memo(function LyricsOverlay({ lines, activeIndex }: Props) {
  const activeRef = useRef<HTMLDivElement>(null);

  // Smooth-scroll active line into view
  useEffect(() => {
    activeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeIndex]);

  if (lines.length === 0) return null;

  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none overflow-hidden"
      style={{ paddingBottom: '10%' }}
    >
      {/* Scroll container — shows a window of lines */}
      <div
        className="relative w-full max-h-full overflow-hidden"
        style={{ maskImage: 'linear-gradient(to bottom, transparent 0%, black 20%, black 80%, transparent 100%)' }}
      >
        <div className="flex flex-col items-center gap-3 py-32">
          {lines.map((line, i) => {
            const isActive = i === activeIndex;
            const isPrev = i < activeIndex;
            const dist = Math.abs(i - activeIndex);
            const opacity = isActive ? 1 : Math.max(0.08, 0.45 - dist * 0.12);
            const scale = isActive ? 1 : Math.max(0.72, 0.9 - dist * 0.06);
            const blur = isActive ? 0 : Math.min(dist * 1.5, 6);

            return (
              <div
                key={i}
                ref={isActive ? activeRef : undefined}
                style={{
                  opacity,
                  transform: `scale(${scale})`,
                  filter: blur > 0 ? `blur(${blur}px)` : undefined,
                  transition: 'all 0.5s cubic-bezier(0.4, 0, 0.2, 1)',
                  transformOrigin: 'center',
                  color: isActive ? '#ffffff' : isPrev ? '#aaaacc' : '#8888aa',
                  textShadow: isActive
                    ? '0 0 40px rgba(100,150,255,0.8), 0 0 80px rgba(100,150,255,0.4)'
                    : 'none',
                }}
                className="px-8 text-center select-none"
              >
                <span
                  style={{
                    fontSize: isActive ? 'clamp(1.4rem, 3.5vw, 2.8rem)' : 'clamp(1rem, 2.5vw, 2rem)',
                    fontWeight: isActive ? 700 : 400,
                    fontFamily: "'SF Pro Display', 'Helvetica Neue', Arial, sans-serif",
                    letterSpacing: isActive ? '-0.01em' : '0.01em',
                    lineHeight: 1.2,
                    transition: 'font-size 0.4s ease, font-weight 0.4s ease',
                  }}
                >
                  {line.text || '\u00A0'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});

export default LyricsOverlay;
