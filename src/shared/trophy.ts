import type { TrophyTier } from './types';

export interface TrophyTierInfo {
  tier: TrophyTier;
  label: string;
  shortLabel: string;
  colorHex: string;
  colorVar: string;
}

/**
 * Maps RetroAchievements point values to the 4 Trophy Tiers:
 * - 1 to 5 pts: Bronze
 * - 10 pts (6 to 24): Silver (Prata)
 * - 25 pts (25 to 49): Gold (Ouro)
 * - 50 to 100+ pts: Diamond (Diamante)
 */
export function getTrophyTierInfo(points: number): TrophyTierInfo {
  if (points >= 50) {
    return {
      tier: 'diamond',
      label: 'Troféu Diamante',
      shortLabel: 'Diamante',
      colorHex: '#7dd3fc',
      colorVar: 'var(--tier-diamond)',
    };
  }
  if (points >= 25) {
    return {
      tier: 'gold',
      label: 'Troféu Ouro',
      shortLabel: 'Ouro',
      colorHex: '#eec34e',
      colorVar: 'var(--tier-gold)',
    };
  }
  if (points >= 10) {
    return {
      tier: 'silver',
      label: 'Troféu Prata',
      shortLabel: 'Prata',
      colorHex: '#cbd5e1',
      colorVar: 'var(--tier-silver)',
    };
  }
  return {
    tier: 'bronze',
    label: 'Troféu Bronze',
    shortLabel: 'Bronze',
    colorHex: '#d4884a',
    colorVar: 'var(--tier-bronze)',
  };
}

export function getProgressTrophyTierInfo(pct: number): {
  tier: TrophyTier;
  colorVar: string;
} {
  if (pct <= 25) return { tier: 'bronze', colorVar: 'var(--tier-bronze)' };
  if (pct <= 50) return { tier: 'silver', colorVar: 'var(--tier-silver)' };
  if (pct <= 75) return { tier: 'gold', colorVar: 'var(--tier-gold)' };
  return { tier: 'diamond', colorVar: 'var(--tier-diamond)' };
}
