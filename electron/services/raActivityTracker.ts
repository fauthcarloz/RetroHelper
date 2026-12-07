import type { getGameInfoAndUserProgress, getUserSummary } from '@retroachievements/api';
import type { LocalDatabase } from '../db/database';
import type { ActiveEmulatorInfo } from './emulatorWatcher';
import { getTrophyTierInfo } from '../../src/shared/trophy';
import type {
  AchievementItem,
  ActiveGameState,
  IslandEventPayload,
} from '../../src/shared/types';
import { DEMO_SOTN_COVER, parseRaTimestamp, RA_MEDIA_BASE } from './raNewsService';

const SESSION_ACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;
const MIN_PERSISTED_SESSION_MINUTES = 2;

interface ActiveSessionRecord {
  dbSessionId: number | null;
  gameId: number;
  gameTitle: string;
  consoleName: string;
  source: 'local' | 'remote';
  startedAt: number;
  earnedAtStart: number;
  lastEarnedDelta: number;
}

export class RaActivityTracker {
  private readonly db: LocalDatabase;
  private readonly onEventEmit: (event: IslandEventPayload) => void;

  private alertedAreaKeys = new Set<string>();
  private activeSession: ActiveSessionRecord | null = null;

  // Hybrid session confirmation (local emulator + remote devices)
  private lastObservedGameId: number | null = null;
  private lastObservedRichPresence: string | null = null;
  private lastObservedLastPlayedTs = 0;
  private sessionActiveUntil = 0;
  private sessionStartedAt: number | null = null;

  constructor(db: LocalDatabase, onEventEmit: (event: IslandEventPayload) => void) {
    this.db = db;
    this.onEventEmit = onEventEmit;
  }

  public reset(): void {
    this.alertedAreaKeys.clear();
    this.activeSession = null;
    this.lastObservedGameId = null;
    this.lastObservedRichPresence = null;
    this.lastObservedLastPlayedTs = 0;
    this.sessionActiveUntil = 0;
    this.sessionStartedAt = null;
  }

  public clearAreaAlerts(): void {
    this.alertedAreaKeys.clear();
  }

  public evaluateSession(
    summary: Awaited<ReturnType<typeof getUserSummary>>,
    localEmulator: ActiveEmulatorInfo | null
  ): { isPlaying: boolean; isRemote: boolean; sessionMinutes: number } {
    const now = Date.now();
    const recent = summary.recentlyPlayed?.[0];
    const currentGameId = Number(summary.lastGameId || recent?.gameId || 0);
    const currentRp = String(summary.richPresenceMsg ?? '').trim();
    const recentPlayedTs = parseRaTimestamp(recent?.lastPlayed);
    const lastActivityTs = Math.max(
      parseRaTimestamp(summary.lastActivity?.lastupdate),
      parseRaTimestamp(summary.lastActivity?.timestamp)
    );
    const latestApiTs = Math.max(recentPlayedTs, lastActivityTs);
    const isStatusInGame = String(summary.status ?? '').trim().toLowerCase() === 'ingame';

    const hasRecentApiActivity =
      isStatusInGame ||
      (latestApiTs > 0 && now - latestApiTs <= SESSION_ACTIVITY_TIMEOUT_MS);

    const changedWhileRunning =
      this.lastObservedGameId !== null &&
      currentGameId > 0 &&
      ((currentRp.length > 0 && currentRp !== this.lastObservedRichPresence) ||
        currentGameId !== this.lastObservedGameId ||
        (latestApiTs > 0 && latestApiTs > this.lastObservedLastPlayedTs));

    if (currentGameId > 0) {
      this.lastObservedGameId = currentGameId;
      this.lastObservedRichPresence = currentRp;
      if (latestApiTs > 0) {
        this.lastObservedLastPlayedTs = latestApiTs;
      }
    }

    if (hasRecentApiActivity || changedWhileRunning) {
      this.sessionActiveUntil = now + SESSION_ACTIVITY_TIMEOUT_MS;
      if (this.sessionStartedAt === null) {
        this.sessionStartedAt =
          latestApiTs > 0 && now - latestApiTs <= SESSION_ACTIVITY_TIMEOUT_MS
            ? Math.min(now, latestApiTs)
            : now;
      }
    }

    const isConfirmedActive = currentGameId > 0 && now <= this.sessionActiveUntil;
    if (!isConfirmedActive) {
      this.sessionStartedAt = null;
      return { isPlaying: false, isRemote: false, sessionMinutes: 0 };
    }

    const startedAt = this.sessionStartedAt ?? now;
    const apiMinutes = Math.max(1, Math.floor((now - startedAt) / 60_000));

    if (localEmulator) {
      return {
        isPlaying: true,
        isRemote: false,
        sessionMinutes: Math.min(localEmulator.sessionMinutes, apiMinutes),
      };
    }

    return { isPlaying: true, isRemote: true, sessionMinutes: apiMinutes };
  }

  private flushActiveSessionToDb(session: ActiveSessionRecord, now: number): void {
    const mins = Math.floor((now - session.startedAt) / 60_000);
    if (mins < MIN_PERSISTED_SESSION_MINUTES) {
      return;
    }

    if (session.dbSessionId === null) {
      session.dbSessionId = this.db.createPlaySession({
        gameId: session.gameId,
        gameTitle: session.gameTitle,
        consoleName: session.consoleName,
        source: session.source,
        startedAt: session.startedAt,
      });
    }

    this.db.updatePlaySession(session.dbSessionId, now, mins, session.lastEarnedDelta);
  }

  public syncPlaySession(
    game: ActiveGameState | null,
    source: 'local' | 'remote' | null
  ): void {
    const now = Date.now();
    if (!game || !source) {
      if (this.activeSession) {
        this.flushActiveSessionToDb(this.activeSession, now);
        this.activeSession = null;
      }
      return;
    }

    if (
      !this.activeSession ||
      this.activeSession.gameId !== game.gameId ||
      this.activeSession.source !== source
    ) {
      if (this.activeSession) {
        this.flushActiveSessionToDb(this.activeSession, now);
      }
      this.activeSession = {
        dbSessionId: null,
        gameId: game.gameId,
        gameTitle: game.title,
        consoleName: game.consoleName,
        source,
        startedAt: now,
        earnedAtStart: game.earnedHardcore,
        lastEarnedDelta: 0,
      };
      return;
    }

    this.activeSession.lastEarnedDelta = Math.max(
      0,
      game.earnedHardcore - this.activeSession.earnedAtStart
    );
    this.flushActiveSessionToDb(this.activeSession, now);
  }

  private matchAchievementToArea(
    richPresence: string | undefined,
    title: string,
    description: string
  ): string | null {
    if (!richPresence) return null;

    const normalize = (str: string) =>
      str
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

    const rpNorm = normalize(richPresence);
    const targetNorm = `${normalize(title)} ${normalize(description)}`;

    const stopWords = new Set([
      'playing',
      'jogando',
      'stage',
      'level',
      'chapter',
      'capitulo',
      'world',
      'mundo',
      'zone',
      'area',
      'mode',
      'modo',
      'hardcore',
      'casual',
      'score',
      'points',
      'pontos',
      'time',
      'tempo',
      'sessao',
      'ativa',
      'retroachievements',
      'with',
      'from',
      'into',
      'that',
      'this',
      'para',
      'com',
      'sem',
      'por',
      'dos',
      'das',
      'nos',
      'nas',
    ]);

    const segments = rpNorm
      .split(/[·|\-/:()[\],]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 5 && !/^(lv|lvl|hp|mp|exp)\b/.test(s) && !/^\d+$/.test(s));

    for (const seg of segments) {
      if (!stopWords.has(seg) && targetNorm.includes(seg)) {
        return seg;
      }
    }

    const words = rpNorm
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 5 && !stopWords.has(w) && !/^(lv|lvl|hp|mp)\d+$/.test(w));

    for (const word of words) {
      if (targetNorm.includes(word)) {
        return word;
      }
    }

    return null;
  }

  public processGameProgress(
    gameProgress: Awaited<ReturnType<typeof getGameInfoAndUserProgress>>,
    richPresenceMsg: string | undefined,
    isPlayingNow: boolean,
    sessionMeta: {
      emulatorName: string;
      isRemoteSession: boolean;
      sessionMinutes: number;
    }
  ): ActiveGameState {
    const gameId = Number(gameProgress.id);
    const rawAchievements = Object.values(gameProgress.achievements ?? {});
    const totalAchievements = Number(gameProgress.numAchievements) || rawAchievements.length;
    const totalPlayers = Math.max(
      1,
      Number(gameProgress.numDistinctPlayersCasual) ||
        Number(gameProgress.numDistinctPlayersHardcore) ||
        1
    );

    let earnedHardcore = 0;
    let pointsTotal = 0;
    let pointsEarned = 0;
    let missablesRemaining = 0;
    let areaMissablesCount = 0;

    const alreadySeeded = this.db.isGameSeeded(gameId);
    const seenIds = this.db.getSeenAchievements(gameId);
    const newlyUnlockedEvents: IslandEventPayload[] = [];

    const mappedAchievements: AchievementItem[] = rawAchievements
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((ach) => {
        const id = Number(ach.id);
        const softcoreSeenKey = -id;
        const points = Number(ach.points) || 0;
        const tierInfo = getTrophyTierInfo(points);
        const unlockedHardcore = Boolean(ach.dateEarnedHardcore);
        const unlockedSoftcoreOnly = !unlockedHardcore && Boolean(ach.dateEarned);
        const isMissable = ach.type === 'missable';
        const badgeUrl = `${RA_MEDIA_BASE}/Badge/${ach.badgeName}.png`;

        let matchesArea = false;

        pointsTotal += points;
        if (unlockedHardcore) {
          earnedHardcore += 1;
          pointsEarned += points;

          if (!alreadySeeded) {
            this.db.markAchievementSeen(gameId, id);
          } else if (!seenIds.has(id)) {
            this.db.markAchievementSeen(gameId, id);
            newlyUnlockedEvents.push({
              id: `unlock-hc-${gameId}-${id}-${Date.now()}`,
              kind: 'unlock',
              title: ach.title,
              description: ach.description,
              points,
              tier: tierInfo.tier,
              badgeUrl,
            });
          }
        } else {
          if (unlockedSoftcoreOnly) {
            if (!alreadySeeded) {
              this.db.markAchievementSeen(gameId, softcoreSeenKey);
            } else if (!seenIds.has(softcoreSeenKey) && !seenIds.has(id)) {
              this.db.markAchievementSeen(gameId, softcoreSeenKey);
              newlyUnlockedEvents.push({
                id: `unlock-sc-${gameId}-${id}-${Date.now()}`,
                kind: 'unlock',
                title: `${ach.title} (Softcore)`,
                description: ach.description,
                points,
                tier: tierInfo.tier,
                badgeUrl,
              });
            }
          }

          if (isMissable) {
            missablesRemaining += 1;
            const areaToken = this.matchAchievementToArea(
              richPresenceMsg,
              ach.title,
              ach.description
            );
            if (areaToken) {
              matchesArea = true;
              areaMissablesCount += 1;
            }
          }
        }

        const rarityPct =
          totalPlayers > 1
            ? Math.min(
                100,
                Math.max(1, Math.round(((ach.numAwardedHardcore ?? 0) / totalPlayers) * 100))
              )
            : null;

        return {
          id,
          title: ach.title,
          description: ach.description,
          points,
          tier: tierInfo.tier,
          badgeUrl,
          isMissable,
          matchesArea,
          unlockedHardcore,
          unlockedSoftcoreOnly,
          rarityPct,
        };
      });

    if (!alreadySeeded) {
      this.db.markGameSeeded(gameId);
    }

    for (const ev of newlyUnlockedEvents) {
      this.onEventEmit(ev);
    }

    const unearnedSorted = mappedAchievements
      .filter((a) => !a.unlockedHardcore)
      .sort((a, b) => {
        const aAreaMissable = a.isMissable && a.matchesArea ? 1 : 0;
        const bAreaMissable = b.isMissable && b.matchesArea ? 1 : 0;
        if (aAreaMissable !== bAreaMissable) return bAreaMissable - aAreaMissable;
        if (a.isMissable !== b.isMissable) return a.isMissable ? -1 : 1;
        return 0;
      });

    if (isPlayingNow && areaMissablesCount > 0) {
      const areaMissables = unearnedSorted.filter((a) => a.isMissable && a.matchesArea);

      for (const targetMissable of areaMissables) {
        const alertKey = `${gameId}:area:${targetMissable.id}`;
        if (!this.alertedAreaKeys.has(alertKey)) {
          this.alertedAreaKeys.add(alertKey);
          this.onEventEmit({
            id: `missable-${gameId}-${targetMissable.id}-${Date.now()}`,
            kind: 'missable',
            title: targetMissable.title,
            description: `[Na área atual] ${targetMissable.description}`,
            points: targetMissable.points,
            tier: targetMissable.tier,
            badgeUrl: targetMissable.badgeUrl,
          });
        }
      }
    }

    const masteryPct =
      totalAchievements > 0 ? Math.round((earnedHardcore / totalAchievements) * 100) : 0;
    const pointsPct =
      pointsTotal > 0 ? Math.round((pointsEarned / pointsTotal) * 100) : 0;

    return {
      gameId,
      title: gameProgress.title,
      consoleName: gameProgress.consoleName,
      coverUrl: gameProgress.imageIcon
        ? `${RA_MEDIA_BASE}${gameProgress.imageIcon}`
        : DEMO_SOTN_COVER,
      richPresence: richPresenceMsg || 'Sessão ativa no RetroAchievements',
      emulatorName: sessionMeta.emulatorName,
      isRemoteSession: sessionMeta.isRemoteSession,
      sessionMinutes: sessionMeta.sessionMinutes,
      earnedHardcore,
      totalAchievements,
      masteryPct,
      pointsEarned,
      pointsTotal,
      pointsPct,
      missablesRemaining,
      areaMissablesCount,
      nextAchievements: unearnedSorted,
    };
  }
}
