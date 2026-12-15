import type { getUserAwards, getUserSummary } from '@retroachievements/api';
import { getTrophyTierInfo } from '../../src/shared/trophy';
import type {
  IncompleteGameItem,
  LastPlayedGameSummary,
  ProfileAwardItem,
  RecentAchievementItem,
  UserProfileSummary,
} from '../../src/shared/types';
import {
  DEMO_AOTW_COVER,
  DEMO_BADGE_PHOTO,
  DEMO_SNES_COVER,
  RA_MEDIA_BASE,
  daysSinceRaTimestamp,
  parseRaTimestamp,
} from './raNewsService';

export function mapUserCompletionAwards(
  visibleUserAwards: Awaited<ReturnType<typeof getUserAwards>>['visibleUserAwards']
): {
  awards: ProfileAwardItem[];
  awardsCount: number;
  playedGameIds: Set<number>;
} {
  const visible = visibleUserAwards ?? [];
  const playedGameIds = new Set<number>();
  const dedupedByGame = new Map<string, (typeof visible)[number]>();

  for (const aw of visible) {
    const isGameAward =
      aw.awardType === 'Mastery/Completion' || aw.awardType === 'Game Beaten';
    const gameId = Number(aw.awardData) || 0;
    if (isGameAward && gameId > 0) {
      playedGameIds.add(gameId);
    }

    // Include both Hardcore Mastered (awardDataExtra === 1) and Softcore/Mixed Completed
    // (awardDataExtra === 0) awards, while excluding Game Beaten (partial completion) and site events.
    const extra = Number(aw.awardDataExtra);
    if (aw.awardType !== 'Mastery/Completion' || (extra !== 1 && extra !== 0)) {
      continue;
    }

    const key = gameId > 0 ? `game-${gameId}` : `other-${aw.awardType}-${aw.awardData}-${extra}`;
    const existing = dedupedByGame.get(key);
    if (!existing || extra > Number(existing.awardDataExtra)) {
      dedupedByGame.set(key, aw);
    }
  }

  const uniqueAwards = Array.from(dedupedByGame.values());
  const awards: ProfileAwardItem[] = uniqueAwards.map((aw, idx) => {
    const rawIcon = aw.imageIcon;
    const iconUrl = rawIcon
      ? rawIcon.startsWith('http')
        ? rawIcon
        : `${RA_MEDIA_BASE}${rawIcon}`
      : DEMO_AOTW_COVER;
    const gameId = Number(aw.awardData) || 0;
    const isHardcore = Number(aw.awardDataExtra) === 1;
    const days = daysSinceRaTimestamp(aw.awardedAt);

    return {
      id: `award-${aw.awardType}-${aw.awardData}-${aw.awardDataExtra}-${idx}`,
      title: aw.title || aw.awardType || 'Badge RA',
      awardType: isHardcore ? 'Mastered (Hardcore)' : 'Concluído (Softcore)',
      isHardcore,
      iconUrl,
      consoleName: aw.consoleName || undefined,
      awardedAtLabel: days === 0 ? 'Hoje' : `há ${days}d`,
      url: gameId > 0 ? `https://retroachievements.org/game/${gameId}` : undefined,
    };
  });

  return {
    awards,
    awardsCount: awards.length,
    playedGameIds,
  };
}

export function extractUserProfile(
  username: string,
  summary: Awaited<ReturnType<typeof getUserSummary>>,
  awardsCount: number,
  awards: ProfileAwardItem[]
): UserProfileSummary {
  const rawPic = summary.userPic;
  const avatarUrl = rawPic
    ? rawPic.startsWith('http')
      ? rawPic
      : `${RA_MEDIA_BASE}${rawPic}`
    : `${RA_MEDIA_BASE}/UserPic/${encodeURIComponent(username)}.png`;

  return {
    username,
    avatarUrl,
    totalPoints: Number(summary.totalPoints) || 0,
    totalSoftcorePoints: Number(summary.totalSoftcorePoints) || 0,
    rank: summary.rank ? Number(summary.rank) : null,
    totalRanked: summary.totalRanked ? Number(summary.totalRanked) : null,
    motto: summary.motto ? String(summary.motto).trim() || null : null,
    awardsCount,
    awards,
  };
}

export function extractRecentAchievements(
  summary: Awaited<ReturnType<typeof getUserSummary>>
): RecentAchievementItem[] {
  const rawMap = summary.recentAchievements as unknown as
    | Record<string, Record<string, Record<string, unknown>>>
    | undefined;
  if (!rawMap) return [];

  const recentGameById = new Map<number, { title: string; consoleName: string }>();
  for (const g of summary.recentlyPlayed ?? []) {
    recentGameById.set(Number(g.gameId), {
      title: g.title,
      consoleName: g.consoleName,
    });
  }

  const flattened: Array<RecentAchievementItem & { sortTs: number }> = [];

  for (const [gameIdKey, achMap] of Object.entries(rawMap)) {
    const gameId = Number(gameIdKey) || 0;
    const gameMeta = recentGameById.get(gameId);
    if (!achMap || typeof achMap !== 'object') continue;

    for (const ach of Object.values(achMap)) {
      if (!ach || typeof ach !== 'object') continue;
      const id = Number(ach.id) || 0;
      const points = Number(ach.points) || 0;
      const tierInfo = getTrophyTierInfo(points);
      const badgeName = String(ach.badgeName ?? '');
      const dateAwarded = String(ach.dateAwarded ?? '');
      const days = daysSinceRaTimestamp(dateAwarded);
      const unlockedAtLabel =
        days === 0 ? 'Hoje' : days === 1 ? 'Ontem' : `há ${days}d`;

      const sortTs = parseRaTimestamp(dateAwarded);

      flattened.push({
        id,
        title: String(ach.title ?? 'Conquista'),
        description: String(ach.description ?? '').trim(),
        gameId: Number(ach.gameId) || gameId,
        gameTitle: String(ach.gameTitle ?? gameMeta?.title ?? 'Jogo'),
        consoleName: gameMeta?.consoleName ?? 'RA',
        points,
        tier: tierInfo.tier,
        badgeUrl: badgeName
          ? `${RA_MEDIA_BASE}/Badge/${badgeName}.png`
          : DEMO_BADGE_PHOTO,
        unlockedAtLabel,
        isHardcore: Number(ach.hardcoreAchieved ?? 1) === 1,
        url: `https://retroachievements.org/achievement/${id}`,
        sortTs,
      });
    }
  }

  return flattened
    .sort((a, b) => b.sortTs - a.sortTs)
    .slice(0, 6)
    .map(({ sortTs: _sortTs, ...item }) => item);
}

export function extractIncompleteGames(
  summary: Awaited<ReturnType<typeof getUserSummary>>
): IncompleteGameItem[] {
  const list: IncompleteGameItem[] = [];

  for (const recent of summary.recentlyPlayed ?? []) {
    const award = summary.awarded?.[String(recent.gameId) as `${number}`];
    if (!award || !award.numPossibleAchievements) continue;

    const earnedHardcore = Number(award.numAchievedHardcore) || 0;
    const earnedTotal = Math.max(Number(award.numAchieved) || 0, earnedHardcore);
    const totalAchievements = Number(award.numPossibleAchievements) || 0;
    if (earnedTotal >= totalAchievements || earnedTotal === 0) continue;

    const masteryPct = Math.round((earnedHardcore / totalAchievements) * 100);
    const remainingCount = totalAchievements - earnedHardcore;
    const daysIdle = daysSinceRaTimestamp(recent.lastPlayed);
    const lastPlayedLabel =
      daysIdle === 0
        ? 'Jogado hoje'
        : daysIdle === 1
          ? 'Jogado ontem'
          : `há ${daysIdle}d`;

    list.push({
      gameId: Number(recent.gameId),
      title: recent.title,
      consoleName: recent.consoleName,
      iconUrl: recent.imageIcon ? `${RA_MEDIA_BASE}${recent.imageIcon}` : DEMO_SNES_COVER,
      earnedHardcore,
      totalAchievements,
      masteryPct,
      remainingCount,
      lastPlayedLabel,
      url: `https://retroachievements.org/game/${recent.gameId}`,
    });
  }

  return list;
}

export function extractLastPlayedGame(
  summary: Awaited<ReturnType<typeof getUserSummary>>
): LastPlayedGameSummary | null {
  const recent = summary.recentlyPlayed?.[0];
  const gameId = Number(recent?.gameId || summary.lastGameId || 0);
  if (!gameId) return null;

  const award = summary.awarded?.[String(gameId) as `${number}`];
  const earnedHardcore = Number(award?.numAchievedHardcore) || 0;
  const totalAchievements = Number(award?.numPossibleAchievements) || 0;
  const masteryPct =
    totalAchievements > 0 ? Math.round((earnedHardcore / totalAchievements) * 100) : 0;

  const rawIcon = recent?.imageIcon || summary.lastGame?.imageIcon;
  const coverUrl = rawIcon ? `${RA_MEDIA_BASE}${rawIcon}` : DEMO_SNES_COVER;
  const daysIdle = daysSinceRaTimestamp(recent?.lastPlayed);
  const lastPlayedLabel =
    daysIdle === 0
      ? 'Jogado hoje'
      : daysIdle === 1
        ? 'Jogado ontem'
        : `Última sessão há ${daysIdle} dias`;

  return {
    gameId,
    title: recent?.title || summary.lastGame?.title || 'Jogo recente',
    consoleName: recent?.consoleName || summary.lastGame?.consoleName || 'RA',
    coverUrl,
    earnedHardcore,
    totalAchievements,
    masteryPct,
    lastPlayedLabel,
  };
}
