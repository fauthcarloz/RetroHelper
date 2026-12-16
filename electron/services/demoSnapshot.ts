import type { ActiveEmulatorInfo } from './emulatorWatcher';
import { getTrophyTierInfo } from '../../src/shared/trophy';
import type {
  ActiveGameState,
  DemoScenarioKey,
  DockEdge,
  IslandEventPayload,
  IslandPlacement,
  PlaytimeStats,
  RetroHelperSnapshot,
} from '../../src/shared/types';
import { DEMO_AOTW_COVER, DEMO_BADGE_PHOTO, DEMO_SNES_COVER, DEMO_SOTN_COVER } from './raNewsService';

export function buildDemoEventPayload(
  kind: IslandEventPayload['kind'],
  points: number
): IslandEventPayload {
  const tierInfo = getTrophyTierInfo(points);

  const sampleByTier: Record<string, { title: string; desc: string }> = {
    diamond: {
      title: 'Inverted Ruler',
      desc: 'Derrote Dracula no Castelo Invertido sem usar itens no modo Hardcore.',
    },
    gold: {
      title: 'A Vision of Evil',
      desc: 'Destrua o orbe verde na luta contra Richter usando os Holy Glasses.',
    },
    silver: {
      title: "Master Librarian's Lift",
      desc: 'Use Gravity Boots por baixo da cadeira do bibliotecário até ganhar o Ring of Arcana.',
    },
    bronze: {
      title: 'First Alchemy',
      desc: 'Derrote Slogra e Gaibon no Laboratório de Alquimia.',
    },
  };

  const sample = sampleByTier[tierInfo.tier] ?? sampleByTier.gold;

  if (kind === 'borderless_tip') {
    return {
      id: `demo-borderless-tip-${Date.now()}`,
      kind: 'borderless_tip',
      title: 'Use Janela sem Bordas',
      description:
        'Em Tela Cheia Exclusiva o Windows oculta a ilha. Prefira Borderless Fullscreen no emulador.',
      points: 0,
      tier: 'silver',
      badgeUrl: DEMO_AOTW_COVER,
    };
  }

  if (kind === 'radar_unavailable') {
    return {
      id: `demo-radar-off-${Date.now()}`,
      kind: 'radar_unavailable',
      title: 'Aviso por área indisponível',
      description: `Fique de olho ${
        points === 1 ? 'na 1 perdível restante' : `nas ${points} perdíveis restantes`
      }.`,
      points,
      tier: 'diamond',
      badgeUrl: DEMO_SOTN_COVER,
    };
  }

  return kind === 'unlock'
    ? {
        id: `demo-unlock-${Date.now()}`,
        kind: 'unlock',
        title: sample.title,
        description: sample.desc,
        points,
        tier: tierInfo.tier,
        badgeUrl: DEMO_BADGE_PHOTO,
      }
    : {
        id: `demo-missable-${Date.now()}`,
        kind: 'missable',
        title: 'A Vision of Evil',
        description: 'Equipe os Holy Glasses antes de entrar na sala do Richter.',
        points,
        tier: tierInfo.tier,
        badgeUrl: DEMO_BADGE_PHOTO,
      };
}

export interface BuildDemoSnapshotOptions {
  forceDemoMode: boolean;
  demoScenario: DemoScenarioKey;
  emulatorInfo: ActiveEmulatorInfo | null;
  hasSavedCreds: boolean;
  savedUsername: string | null;
  opacity: number;
  dockEdge: DockEdge;
  anchorXRatio: number;
  displayId: number | null;
  placement: IslandPlacement;
  pinnedGameIds: number[];
  playStats: PlaytimeStats;
}

export function buildDemoSnapshot(opts: BuildDemoSnapshotOptions): RetroHelperSnapshot {
  const isPlaying =
    opts.forceDemoMode &&
    (opts.demoScenario === 'playing_long' || opts.demoScenario === 'playing_short');
  const isShort = opts.demoScenario === 'playing_short';
  const hasNotif = opts.forceDemoMode && opts.demoScenario === 'idle_notif';

  const activeGame: ActiveGameState = isShort
    ? {
        gameId: 319,
        title: 'Chrono Trigger',
        consoleName: 'SNES',
        coverUrl: DEMO_SNES_COVER,
        richPresence: 'Black Omen · Crono Lv. 54',
        emulatorName: opts.emulatorInfo?.displayName ?? 'RetroArch',
        isRemoteSession: false,
        sessionMinutes: opts.emulatorInfo?.sessionMinutes ?? 75,
        earnedHardcore: 40,
        totalAchievements: 45,
        masteryPct: 89,
        pointsEarned: 410,
        pointsTotal: 450,
        pointsPct: 91,
        missablesRemaining: 0,
        nextAchievements: [
          {
            id: 101,
            title: 'Beyond Time',
            description: 'Derrote a forma final de Lavos pelo balde no End of Time.',
            points: 25,
            tier: 'gold',
            badgeUrl: DEMO_BADGE_PHOTO,
            isMissable: false,
            unlockedHardcore: false,
            rarityPct: 46,
          },
          {
            id: 102,
            title: "Dream's Epilogue",
            description: 'Enfrente o Devourer of Time na versão dimensional.',
            points: 50,
            tier: 'diamond',
            badgeUrl: DEMO_BADGE_PHOTO,
            isMissable: false,
            unlockedHardcore: false,
            rarityPct: 21,
          },
        ],
      }
    : {
        gameId: 11240,
        title: 'Castlevania: Symphony of the Night',
        consoleName: 'PS1',
        coverUrl: DEMO_SOTN_COVER,
        richPresence: "Olrox's Quarters · Alucard Lv. 29",
        emulatorName: opts.emulatorInfo?.displayName ?? 'DuckStation',
        isRemoteSession: false,
        sessionMinutes: opts.emulatorInfo?.sessionMinutes ?? 42,
        earnedHardcore: 34,
        totalAchievements: 44,
        masteryPct: 77,
        pointsEarned: 310,
        pointsTotal: 455,
        pointsPct: 68,
        missablesRemaining: 2,
        nextAchievements: [
          {
            id: 1,
            title: 'A Vision of Evil',
            description:
              'Destrua o orbe verde na luta contra Richter usando os Holy Glasses.',
            points: 25,
            tier: 'gold',
            badgeUrl: DEMO_BADGE_PHOTO,
            isMissable: true,
            unlockedHardcore: false,
            rarityPct: 41,
          },
          {
            id: 2,
            title: "Master Librarian's Lift",
            description:
              'Use Gravity Boots por baixo da cadeira do bibliotecário até ganhar o Ring of Arcana.',
            points: 10,
            tier: 'silver',
            badgeUrl: DEMO_BADGE_PHOTO,
            isMissable: true,
            unlockedHardcore: false,
            rarityPct: 29,
          },
          {
            id: 3,
            title: 'Inverted Ruler',
            description: 'Derrote Dracula no Castelo Invertido no modo Hardcore.',
            points: 50,
            tier: 'diamond',
            badgeUrl: DEMO_BADGE_PHOTO,
            isMissable: false,
            unlockedHardcore: false,
            rarityPct: 18,
          },
        ],
      };

  return {
    account: {
      connected: opts.hasSavedCreds,
      username: opts.savedUsername,
      mode: 'demo',
      lastSyncAt: null,
      syncError: null,
    },
    settings: {
      opacity: opts.opacity,
      dockEdge: opts.dockEdge,
      anchorXRatio: opts.anchorXRatio,
      displayId: opts.displayId,
    },
    placement: opts.placement,
    isPlaying,
    unreadCount: !isPlaying && hasNotif ? 2 : 0,
    activeGame: isPlaying ? activeGame : null,
    lastGame: null,
    profile: null,
    recentAchievements: [],
    incompleteGames: [],
    favorites: [],
    news: [],
    pinnedGameIds: opts.pinnedGameIds,
    playStats: opts.playStats,
  };
}
