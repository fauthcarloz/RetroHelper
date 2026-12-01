import type { TrophyTier } from '../shared/types';
import { getTrophyTierInfo } from '../shared/trophy';
import { RhLogo } from './RhLogo';

interface TrophyIconProps {
  tier?: TrophyTier;
  points?: number;
  size?: number;
  className?: string;
}

export function TrophyIcon({ tier, points = 10, size = 15, className = '' }: TrophyIconProps) {
  const info = getTrophyTierInfo(points);
  const colorMap: Record<TrophyTier, string> = {
    bronze: 'var(--tier-bronze)',
    silver: 'var(--tier-silver)',
    gold: 'var(--tier-gold)',
    diamond: 'var(--tier-diamond)',
  };
  const resolvedColor = tier ? colorMap[tier] : info.colorVar;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{ color: resolvedColor }}
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        d="M18 2H6v2H2v4.5C2 11 4 13 6.4 13c.7 2.2 2.4 3.8 4.6 4.3V20H7.5v2h9v-2H13v-2.7c2.2-.5 3.9-2.1 4.6-4.3C20 13 22 11 22 8.5V4h-4V2Zm-14 6.5V6h2v4.8c-1.2-.3-2-1.2-2-2.3Zm16 0c0 1.1-.8 2-2 2.3V6h2v2.5Z"
      />
    </svg>
  );
}

export function MissableAlertIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0" aria-hidden="true">
      <path
        fill="#e59a46"
        d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
      />
      <path fill="#1c2120" d="M11 9h2v5h-2V9Zm0 6.5h2v2h-2v-2Z" />
    </svg>
  );
}

interface IconSpinBoxProps {
  swapped: boolean;
  inactiveRh?: boolean;
  glowRh?: boolean;
  altKind: 'unlock' | 'missable';
  altTier?: TrophyTier;
  size?: number;
}

export function IconSpinBox({
  swapped,
  inactiveRh = false,
  glowRh = false,
  altKind,
  altTier = 'gold',
  size = 20,
}: IconSpinBoxProps) {
  return (
    <span
      className={`icon-spin-box ${swapped ? 'is-icon-swapped' : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="spin-layer spin-rh">
        <RhLogo inactive={inactiveRh} hasGlow={glowRh} size={size} />
      </span>
      <span className="spin-layer spin-alt">
        {altKind === 'unlock' ? (
          <TrophyIcon tier={altTier} size={Math.max(14, size - 2)} />
        ) : (
          <MissableAlertIcon size={Math.max(14, size - 2)} />
        )}
      </span>
    </span>
  );
}
