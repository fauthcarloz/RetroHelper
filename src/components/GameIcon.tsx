import { useEffect, useState } from 'react';

export const FALLBACK_BADGE_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <rect width="64" height="64" rx="12" fill="#121817"/>
    <rect x="4" y="4" width="56" height="56" rx="9" fill="none" stroke="#52e09d" stroke-opacity="0.35" stroke-width="2"/>
    <text x="32" y="38" text-anchor="middle" fill="#52e09d" font-family="ui-monospace,Consolas,monospace" font-weight="700" font-size="18">RA</text>
  </svg>`
)}`;

export function BadgeImage({
  src,
  alt = '',
  size,
  className = '',
}: {
  src?: string | null;
  alt?: string;
  size: number;
  className?: string;
}) {
  const [imgSrc, setImgSrc] = useState(src || FALLBACK_BADGE_SVG);

  useEffect(() => {
    setImgSrc(src || FALLBACK_BADGE_SVG);
  }, [src]);

  return (
    <img
      src={imgSrc}
      alt={alt}
      width={size}
      height={size}
      draggable={false}
      onError={() => {
        if (imgSrc !== FALLBACK_BADGE_SVG) {
          setImgSrc(FALLBACK_BADGE_SVG);
        }
      }}
      className={className}
    />
  );
}

interface GameIconProps {
  src?: string | null;
  alt?: string;
  consoleName?: string;
  size?: number;
  className?: string;
}

export function GameIcon({
  src,
  alt = '',
  consoleName,
  size = 32,
  className = '',
}: GameIconProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const badgeLabel = (consoleName || 'RA').slice(0, 4).toUpperCase();

  return (
    <div
      className={`rounded-lg overflow-hidden shrink-0 border flex items-center justify-center ${className}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderColor: 'var(--line)',
        background: 'rgba(18, 24, 23, 0.85)',
      }}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          width={size}
          height={size}
          loading="eager"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className="w-full h-full object-cover select-none"
        />
      ) : (
        <span
          className="mono font-bold tracking-tighter select-none"
          style={{
            fontSize: size <= 24 ? '8px' : '10px',
            color: 'var(--accent)',
          }}
        >
          {badgeLabel}
        </span>
      )}
    </div>
  );
}
