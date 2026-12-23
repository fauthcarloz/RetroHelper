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
const POST_CLOSE_CLOCK_SKEW_MS = 15_000;
const MIN_PERSISTED_SESSION_MINUTES = 2;

const AREA_STOP_WORDS = new Set([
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
  'act',
  'ato',
  'floor',
  'basement',
  'room',
  'map',
  'mission',
  'quest',
  'day',
  'dia',
  'disc',
  'disco',
  'phase',
  'fase',
  'round',
  'boss',
  'chefe',
  'fighting',
  'mode',
  'modo',
  'hardcore',
  'casual',
  'softcore',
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
  'near',
  'inside',
  'outside',
  'para',
  'com',
  'sem',
  'por',
  'dos',
  'das',
  'nos',
  'nas',
  'the',
  'and',
  'exploring',
  'battle',
  'combat',
  'overworld',
  'dark',
  'light',
  'gold',
  'silver',
  'bronze',
  'great',
  'grand',
  'small',
  'little',
  'long',
  'short',
  'high',
  'low',
  'true',
  'false',
  'good',
  'evil',
  'secret',
  'hidden',
  'bonus',
  'final',
  'last',
  'first',
  'next',
  'back',
  'left',
  'right',
  'north',
  'south',
  'east',
  'west',
  'upper',
  'lower',
  'inner',
  'outer',
  'defeat',
  'collect',
  'find',
  'open',
  'reach',
  'enter',
  'leave',
  'before',
  'after',
  'without',
  'using',
  'only',
  'clear',
  'cleared',
  'complete',
  'completed',
]);

const ROMAN_NUMERALS: Record<string, string> = {
  xii: '12',
  xi: '11',
  x: '10',
  ix: '9',
  viii: '8',
  vii: '7',
  vi: '6',
  v: '5',
  iv: '4',
  iii: '3',
  ii: '2',
  i: '1',
};

export function normalizeAreaText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\bmt\.?\s+/g, 'mount ')
    .replace(/\bst\.?\s+/g, 'saint ')
    .replace(/\bft\.?\s+/g, 'fort ')
    .replace(/\bpt\.?\s+/g, 'part ')
    .replace(/\bch\.?\s+/g, 'chapter ')
    .replace(/\bep\.?\s+/g, 'episode ')
    .replace(/\b(\d+)(?:st|nd|rd|th)?\s+floor\b/g, 'floor $1')
    .replace(/\bb(\d+)f\b/g, 'basement $1')
    .replace(/\bbasement\s+(\d+)\b/g, 'basement $1')
    .replace(/\b(\d+)f\b/g, 'floor $1')
    .replace(
      /\b(stage|level|world|zone|area|act|ato|chapter|capitulo|floor|basement|room|map|mission|quest|day|dia|disc|disco|phase|fase|round|part|episode)\s+(xii|xi|x|ix|viii|vii|vi|v|iv|iii|ii|i)\b/g,
      (_m, prefix: string, roman: string) => `${prefix} ${ROMAN_NUMERALS[roman] ?? roman}`
    );
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const GENERIC_RP_WORDS = new Set([
  ...AREA_STOP_WORDS,
  'title',
  'screen',
  'main',
  'menu',
  'pause',
  'paused',
  'loading',
  'options',
  'option',
  'demo',
  'intro',
  'credits',
  'select',
  'start',
  'continue',
  'game',
  'over',
  'lives',
  'life',
  'coins',
  'coin',
  'rings',
  'ring',
  'gold',
  'money',
  'cash',
  'combo',
  'rank',
  'difficulty',
  'easy',
  'normal',
  'hard',
]);

export function hasAreaContextInRichPresence(
  richPresence: string | undefined,
  gameTitle?: string
): boolean {
  if (!richPresence) return false;
  const trimmed = richPresence.trim();
  if (!trimmed || trimmed === 'Sessão ativa no RetroAchievements') return false;

  const rpNorm = normalizeAreaText(trimmed);
  const titleWords = new Set(
    normalizeAreaText(gameTitle ?? '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3)
  );

  // Explicit stage/floor/world/act/chapter/day/boss codes always count as area context
  if (
    /\b(?:(?:stage|level|world|zone|area|act|ato|chapter|capitulo|floor|basement|room|map|mission|quest|day|dia|disc|disco|phase|fase|round)\s+[a-z0-9-]+|(?:boss|chefe|fighting|vs\.?)\s+[a-z0-9-]{3,}|\d+-\d+|[bf]\d+[bf]?|\d+[f])\b/.test(
      rpNorm
    )
  ) {
    return true;
  }

  const words = rpNorm
    .split(/[^a-z0-9]+/)
    .filter(
      (w) =>
        w.length >= 4 &&
        !GENERIC_RP_WORDS.has(w) &&
        !titleWords.has(w) &&
        !/^(lv|lvl|hp|mp|exp|pt|pts)\d*$/.test(w) &&
        !/^\d+$/.test(w)
    );

  return words.length > 0;
}

export function findAreaMatch(
  richPresence: string | undefined,
  normalizedTarget: string,
  gameTitle?: string
): string | null {
  if (!richPresence) return null;

  const rpNorm = normalizeAreaText(richPresence);
  const titleWords = new Set(
    normalizeAreaText(gameTitle ?? '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3)
  );

  // 1. Full segments split by common Rich Presence delimiters (preserving "World 1-1", "Mt. Moon", "Dark Cave")
  const segments = rpNorm
    .split(/[·|/:()[\],]+|\s+-\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3 && !/^(lv|lvl|hp|mp|exp)\b/.test(s) && !/^\d+$/.test(s));

  for (const seg of segments) {
    if (!AREA_STOP_WORDS.has(seg) && normalizedTarget.includes(seg)) {
      return seg;
    }
  }

  // 1b. Adjacent 2-word phrases from segments (e.g. "Exploring Dark Cave" -> "dark cave")
  for (const seg of segments) {
    const segTokens = seg.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
    for (let i = 0; i < segTokens.length - 1; i++) {
      const a = segTokens[i];
      const b = segTokens[i + 1];
      if (a === 'in' || a === 'at' || a === 'on' || a === 'the' || a === 'exploring') continue;
      if (titleWords.has(a) && titleWords.has(b)) continue;
      const bigram = `${a} ${b}`;
      if (bigram.length >= 6 && new RegExp(`\\b${escapeRegex(bigram)}\\b`).test(normalizedTarget)) {
        return bigram;
      }
    }
  }

  // 2. Explicit stage/floor/world/act/chapter/day phrases and numeric stage codes
  const codeMatches = rpNorm.match(
    /\b(?:(?:stage|level|world|zone|area|act|ato|chapter|capitulo|floor|basement|room|map|mission|quest|day|dia|disc|disco|phase|fase|round)\s+[a-z0-9-]+|\d+-\d+|[bf]\d+[bf]?|\d+[f])\b/g
  );
  if (codeMatches) {
    for (const code of codeMatches) {
      const re = new RegExp(`\\b${escapeRegex(code)}\\b`);
      if (re.test(normalizedTarget)) {
        return code;
      }
    }
  }

  // 3. Individual meaningful words (>= 4 chars, exact word or safe plural boundary to avoid "port"->"portal" noise)
  const words = rpNorm
    .split(/[^a-z0-9]+/)
    .filter(
      (w) =>
        w.length >= 4 &&
        !AREA_STOP_WORDS.has(w) &&
        !GENERIC_RP_WORDS.has(w) &&
        !titleWords.has(w) &&
        !/^(lv|lvl|hp|mp|exp|pt|pts)\d*$/.test(w) &&
        !/^\d+$/.test(w)
    );

  for (const word of words) {
    const re = new RegExp(`\\b${escapeRegex(word)}(?:s|es)?\\b`);
    if (re.test(normalizedTarget)) {
      return word;
    }
  }

  return null;
}

interface ActiveSessionRecord {
  dbSessionId: number | null;
  gameId: number;
  gameTitle: string;
  consoleName: string;
  source: 'local' | 'remote';
  startedAt: number;
  lastActiveAt: number;
  earnedAtStart: number;
  lastEarnedDelta: number;
}

export class RaActivityTracker {
  private readonly db: LocalDatabase;
  private readonly onEventEmit: (event: IslandEventPayload) => void;

  private alertedAreaKeys = new Set<string>();
  private areaAbsenceTicks = new Map<string, number>();
  private notifiedNoAreaGames = new Set<number>();
  private notifiedSessionMissableGames = new Set<number>();
  private noAreaTicksByGame = new Map<number, number>();
  private normalizedTargetCache = new Map<number, { count: number; targets: Map<number, string> }>();
  private lastProcessedRef: {
    gameProgress: unknown;
    richPresenceMsg: string | undefined;
    isPlayingNow: boolean;
    emulatorName: string;
    isRemoteSession: boolean;
    sessionMinutes: number;
    result: ActiveGameState;
  } | null = null;
  private activeSession: ActiveSessionRecord | null = null;

  // Hybrid session confirmation (local emulator + remote devices)
  private lastObservedGameId: number | null = null;
  private lastObservedRichPresence: string | null = null;
  private lastObservedLastPlayedTs = 0;
  private sessionActiveUntil = 0;
  private sessionStartedAt: number | null = null;
  private lastActiveSignalAt = 0;

  // Prevents closed local sessions from resurrecting as fake "Remote Sessions" on the next poll
  private localCloseCutoffTs = 0;
  private localCloseGameId: number | null = null;
  private localCloseRpSnapshot: string | null = null;

  constructor(db: LocalDatabase, onEventEmit: (event: IslandEventPayload) => void) {
    this.db = db;
    this.onEventEmit = onEventEmit;
  }

  public reset(): void {
    this.alertedAreaKeys.clear();
    this.areaAbsenceTicks.clear();
    this.notifiedNoAreaGames.clear();
    this.notifiedSessionMissableGames.clear();
    this.noAreaTicksByGame.clear();
    this.normalizedTargetCache.clear();
    this.lastProcessedRef = null;
    this.activeSession = null;
    this.lastObservedGameId = null;
    this.lastObservedRichPresence = null;
    this.lastObservedLastPlayedTs = 0;
    this.sessionActiveUntil = 0;
    this.sessionStartedAt = null;
    this.lastActiveSignalAt = 0;
    this.localCloseCutoffTs = 0;
    this.localCloseGameId = null;
    this.localCloseRpSnapshot = null;
  }

  public clearAreaAlerts(): void {
    this.alertedAreaKeys.clear();
    this.areaAbsenceTicks.clear();
    this.notifiedSessionMissableGames.clear();
    this.noAreaTicksByGame.clear();
  }

  /**
   * Called immediately when a local emulator closes while a local session was running.
   * Flushes the session right away and requires fresh API activity newer than the close
   * moment before activating a Remote Session.
   */
  public notifyLocalSessionClosed(now = Date.now()): void {
    this.clearAreaAlerts();
    if (this.activeSession && this.activeSession.source === 'local') {
      this.activeSession.lastActiveAt = Math.max(this.activeSession.lastActiveAt, now);
      this.flushActiveSessionToDb(this.activeSession, now);
      this.activeSession = null;
    }
    this.localCloseCutoffTs = Math.max(now, this.lastObservedLastPlayedTs);
    this.localCloseGameId = this.lastObservedGameId;
    this.localCloseRpSnapshot = this.lastObservedRichPresence;
    this.sessionActiveUntil = 0;
    this.sessionStartedAt = null;
    this.lastActiveSignalAt = 0;
  }

  /**
   * Called when Windows enters sleep / hibernate (`powerMonitor.on('suspend')`),
   * ensuring sleep hours are never counted in play_sessions.
   */
  public handleSystemSuspend(now = Date.now()): void {
    if (this.activeSession) {
      const effectiveEnd =
        this.activeSession.source === 'local'
          ? now
          : Math.min(now, Math.max(this.activeSession.startedAt, this.activeSession.lastActiveAt));
      this.flushActiveSessionToDb(this.activeSession, effectiveEnd);
      this.activeSession = null;
    }
    this.sessionActiveUntil = 0;
    this.sessionStartedAt = null;
    this.lastActiveSignalAt = 0;
  }

  public evaluateSession(
    summary: Awaited<ReturnType<typeof getUserSummary>>,
    localEmulator: ActiveEmulatorInfo | null,
    now = Date.now()
  ): { isPlaying: boolean; isRemote: boolean; sessionMinutes: number } {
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

    if (localEmulator) {
      // Local emulator reopened: lift any previous local-close suppression
      this.localCloseCutoffTs = 0;
      this.localCloseGameId = null;
      this.localCloseRpSnapshot = null;
    } else if (this.localCloseCutoffTs > 0) {
      const hasPostCloseNewActivity =
        currentGameId > 0 &&
        ((latestApiTs > 0 && latestApiTs > this.localCloseCutoffTs + POST_CLOSE_CLOCK_SKEW_MS) ||
          (this.localCloseGameId !== null && currentGameId !== this.localCloseGameId) ||
          (currentRp.length > 0 &&
            this.localCloseRpSnapshot !== null &&
            currentRp !== this.localCloseRpSnapshot));

      if (!hasPostCloseNewActivity) {
        if (currentGameId > 0) {
          this.lastObservedGameId = currentGameId;
          this.lastObservedRichPresence = currentRp;
          if (latestApiTs > 0) {
            this.lastObservedLastPlayedTs = latestApiTs;
          }
        }
        this.sessionStartedAt = null;
        this.sessionActiveUntil = 0;
        return { isPlaying: false, isRemote: false, sessionMinutes: 0 };
      }

      // Genuine remote activity observed after local emulator closed
      this.localCloseCutoffTs = 0;
      this.localCloseGameId = null;
      this.localCloseRpSnapshot = null;
    }

    const withinRecentWindow =
      latestApiTs > 0 && now - latestApiTs <= SESSION_ACTIVITY_TIMEOUT_MS;
    const hasRecentApiActivity = isStatusInGame || withinRecentWindow;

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

    const isStartingNewSession = this.sessionStartedAt === null;

    if (hasRecentApiActivity || changedWhileRunning) {
      if (isStartingNewSession) {
        const initialTs = withinRecentWindow ? Math.min(now, latestApiTs) : now;
        this.sessionStartedAt = initialTs;
        this.lastActiveSignalAt = isStatusInGame || localEmulator ? now : initialTs;
      }

      const hasLivePulse = isStatusInGame || changedWhileRunning;
      if (hasLivePulse) {
        this.lastActiveSignalAt = now;
        this.sessionActiveUntil = now + SESSION_ACTIVITY_TIMEOUT_MS;
      } else if (withinRecentWindow) {
        this.lastActiveSignalAt = Math.max(this.lastActiveSignalAt, latestApiTs);
        this.sessionActiveUntil = Math.max(
          this.sessionActiveUntil,
          latestApiTs + SESSION_ACTIVITY_TIMEOUT_MS
        );
      }
    }

    const isConfirmedActive = currentGameId > 0 && now <= this.sessionActiveUntil;
    if (!isConfirmedActive) {
      this.sessionStartedAt = null;
      this.lastActiveSignalAt = 0;
      return { isPlaying: false, isRemote: false, sessionMinutes: 0 };
    }

    const startedAt = this.sessionStartedAt ?? now;
    const effectiveEnd = Math.max(startedAt, this.lastActiveSignalAt || now);
    const apiMinutes = Math.max(1, Math.floor((effectiveEnd - startedAt) / 60_000));

    if (localEmulator) {
      return {
        isPlaying: true,
        isRemote: false,
        sessionMinutes: Math.min(localEmulator.sessionMinutes, apiMinutes),
      };
    }

    return { isPlaying: true, isRemote: true, sessionMinutes: apiMinutes };
  }

  private flushActiveSessionToDb(session: ActiveSessionRecord, endedAt: number): void {
    const safeEnd = Math.max(session.startedAt, endedAt);
    const mins = Math.floor((safeEnd - session.startedAt) / 60_000);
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

    this.db.updatePlaySession(session.dbSessionId, safeEnd, mins, session.lastEarnedDelta);
  }

  public syncPlaySession(
    game: ActiveGameState | null,
    source: 'local' | 'remote' | null,
    now = Date.now()
  ): void {
    if (!game || !source) {
      if (this.activeSession) {
        const effectiveEnd = Math.min(
          now,
          Math.max(this.activeSession.startedAt, this.activeSession.lastActiveAt)
        );
        this.flushActiveSessionToDb(this.activeSession, effectiveEnd);
        this.activeSession = null;
      }
      return;
    }

    const signalTs =
      this.lastActiveSignalAt >= now - SESSION_ACTIVITY_TIMEOUT_MS && this.lastActiveSignalAt > 0
        ? Math.min(now, this.lastActiveSignalAt)
        : now;

    if (
      !this.activeSession ||
      this.activeSession.gameId !== game.gameId ||
      this.activeSession.source !== source
    ) {
      if (this.activeSession) {
        const prevEnd = Math.min(
          now,
          Math.max(this.activeSession.startedAt, this.activeSession.lastActiveAt)
        );
        this.flushActiveSessionToDb(this.activeSession, prevEnd);
      }
      this.activeSession = {
        dbSessionId: null,
        gameId: game.gameId,
        gameTitle: game.title,
        consoleName: game.consoleName,
        source,
        startedAt: now,
        lastActiveAt: Math.max(now, signalTs),
        earnedAtStart: game.earnedHardcore,
        lastEarnedDelta: 0,
      };
      return;
    }

    if (source === 'local') {
      this.activeSession.lastActiveAt = now;
    } else if (signalTs > this.activeSession.lastActiveAt) {
      this.activeSession.lastActiveAt = signalTs;
    }

    this.activeSession.lastEarnedDelta = Math.max(
      0,
      game.earnedHardcore - this.activeSession.earnedAtStart
    );
    this.flushActiveSessionToDb(this.activeSession, this.activeSession.lastActiveAt);
  }

  private getNormalizedTarget(
    gameId: number,
    rawAchievements: Array<{ id?: number | string; title?: string; description?: string }>
  ): Map<number, string> {
    const cached = this.normalizedTargetCache.get(gameId);
    if (cached && cached.count === rawAchievements.length) {
      return cached.targets;
    }
    const targets = new Map<number, string>();
    for (const ach of rawAchievements) {
      const id = Number(ach.id);
      targets.set(id, `${normalizeAreaText(ach.title ?? '')} ${normalizeAreaText(ach.description ?? '')}`);
    }
    this.normalizedTargetCache.set(gameId, { count: rawAchievements.length, targets });
    return targets;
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
    if (
      this.lastProcessedRef &&
      this.lastProcessedRef.gameProgress === gameProgress &&
      this.lastProcessedRef.richPresenceMsg === richPresenceMsg &&
      this.lastProcessedRef.isPlayingNow === isPlayingNow &&
      this.lastProcessedRef.emulatorName === sessionMeta.emulatorName &&
      this.lastProcessedRef.isRemoteSession === sessionMeta.isRemoteSession &&
      this.lastProcessedRef.sessionMinutes === sessionMeta.sessionMinutes
    ) {
      return this.lastProcessedRef.result;
    }

    const gameId = Number(gameProgress.id);
    const rawAchievements = Object.values(gameProgress.achievements ?? {});
    const normalizedTargets = this.getNormalizedTarget(gameId, rawAchievements);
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
            const normalizedTarget = normalizedTargets.get(id) ?? '';
            const areaToken = findAreaMatch(richPresenceMsg, normalizedTarget, gameProgress.title);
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

    const currentAreaKeys = new Set<string>();

    if (isPlayingNow && areaMissablesCount > 0) {
      this.notifiedSessionMissableGames.add(gameId);
      const areaMissables = unearnedSorted.filter((a) => a.isMissable && a.matchesArea);

      for (const targetMissable of areaMissables) {
        const alertKey = `${gameId}:area:${targetMissable.id}`;
        currentAreaKeys.add(alertKey);
        this.areaAbsenceTicks.delete(alertKey);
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

    if (isPlayingNow && richPresenceMsg && richPresenceMsg.trim().length > 0) {
      for (const key of this.alertedAreaKeys) {
        if (!currentAreaKeys.has(key)) {
          const misses = (this.areaAbsenceTicks.get(key) ?? 0) + 1;
          if (misses >= 2) {
            this.alertedAreaKeys.delete(key);
            this.areaAbsenceTicks.delete(key);
          } else {
            this.areaAbsenceTicks.set(key, misses);
          }
        }
      }
    }

    if (isPlayingNow && missablesRemaining > 0) {
      if (
        areaMissablesCount > 0 ||
        hasAreaContextInRichPresence(richPresenceMsg, gameProgress.title)
      ) {
        this.noAreaTicksByGame.set(gameId, 0);
        if (areaMissablesCount === 0 && !this.notifiedSessionMissableGames.has(gameId)) {
          this.notifiedSessionMissableGames.add(gameId);
          this.onEventEmit({
            id: `missable-session-${gameId}-${Date.now()}`,
            kind: 'missable',
            title:
              missablesRemaining === 1
                ? '1 conquista perdível neste jogo'
                : `${missablesRemaining} conquistas perdíveis neste jogo`,
            description: 'Fique atento: o radar avisará se detectar a área correspondente.',
            points: missablesRemaining,
            tier: 'gold',
            badgeUrl: gameProgress.imageIcon
              ? `${RA_MEDIA_BASE}${gameProgress.imageIcon}`
              : DEMO_SOTN_COVER,
          });
        }
      } else if (!this.notifiedNoAreaGames.has(gameId)) {
        const noAreaTicks = (this.noAreaTicksByGame.get(gameId) ?? 0) + 1;
        this.noAreaTicksByGame.set(gameId, noAreaTicks);
        if (noAreaTicks >= 2) {
          this.notifiedNoAreaGames.add(gameId);
          this.onEventEmit({
            id: `radar-off-${gameId}-${Date.now()}`,
            kind: 'radar_unavailable',
            title: 'Aviso por área indisponível',
            description: `Fique de olho ${
              missablesRemaining === 1
                ? 'na 1 perdível restante'
                : `nas ${missablesRemaining} perdíveis restantes`
            }.`,
            points: missablesRemaining,
            tier: 'diamond',
            badgeUrl: gameProgress.imageIcon
              ? `${RA_MEDIA_BASE}${gameProgress.imageIcon}`
              : DEMO_SOTN_COVER,
          });
        }
      }
    }

    const masteryPct =
      totalAchievements > 0 ? Math.round((earnedHardcore / totalAchievements) * 100) : 0;
    const pointsPct =
      pointsTotal > 0 ? Math.round((pointsEarned / pointsTotal) * 100) : 0;

    const result: ActiveGameState = {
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

    this.lastProcessedRef = {
      gameProgress,
      richPresenceMsg,
      isPlayingNow,
      emulatorName: sessionMeta.emulatorName,
      isRemoteSession: sessionMeta.isRemoteSession,
      sessionMinutes: sessionMeta.sessionMinutes,
      result,
    };

    return result;
  }
}
