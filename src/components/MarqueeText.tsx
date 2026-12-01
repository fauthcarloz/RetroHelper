import { useEffect, useRef, useState } from 'react';

interface MarqueeTextProps {
  text: string;
  className?: string;
}

/**
 * Renders the full game title in the DOM without script truncation.
 * Stays completely static when the text fits, and smoothly glides back and forth
 * when overflowing (`scrollWidth > clientWidth`).
 */
export function MarqueeText({ text, className = '' }: MarqueeTextProps) {
  const viewportRef = useRef<HTMLSpanElement | null>(null);
  const trackRef = useRef<HTMLSpanElement | null>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;

    const measure = () => {
      const diff = Math.ceil(track.scrollWidth - viewport.clientWidth);
      setOverflowPx(diff > 2 ? diff : 0);
    };

    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(viewport);
    return () => ro.disconnect();
  }, [text]);

  const isOverflowing = overflowPx > 0;
  const durationSeconds = Math.max(4.5, overflowPx * 0.035 + 2.2).toFixed(1);

  return (
    <span
      ref={viewportRef}
      className={`title-viewport ${isOverflowing ? 'is-overflowing' : ''} ${className}`}
      style={
        isOverflowing
          ? ({
              '--overflow-px': `${overflowPx}px`,
              '--glide-duration': `${durationSeconds}s`,
            } as React.CSSProperties)
          : undefined
      }
    >
      <span ref={trackRef} className="title-track">
        {text}
      </span>
    </span>
  );
}
