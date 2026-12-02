import { useEffect, useState } from 'react';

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
