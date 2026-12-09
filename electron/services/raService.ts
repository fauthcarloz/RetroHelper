import {
  buildAuthorization,
  getGameInfoAndUserProgress,
  getUserAwards,
  getUserCompletionProgress,
  getUserSummary,
  getUserWantToPlayList,
  type AuthObject,
} from '@retroachievements/api';
import type { LocalDatabase } from '../db/database';
import {
  clearCredentials,
  loadCredentials,
  saveCredentials,
  validateCredentialsInput,
  type StoredCredentials,
} from '../security/credentials';
import {
  detectWindowsExclusiveFullscreen,
  type ActiveEmulatorInfo,
} from './emulatorWatcher';
import { getTrophyTierInfo } from '../../src/shared/trophy';
import type {
  ActiveGameState,
  ConnectAccountPayload,
  ConnectAccountResult,
  DemoScenarioKey,
  DockEdge,
  FavoriteGameItem,
  IncompleteGameItem,
  IslandEventPayload,
  IslandPlacement,
  LastPlayedGameSummary,
  NewsItem,
  ProfileAwardItem,
  RecentAchievementItem,
  RetroHelperSnapshot,
  UserProfileSummary,
} from '../../src/shared/types';
import {
  DEMO_AOTW_COVER,
  DEMO_BADGE_PHOTO,
  DEMO_GBA_COVER,
  DEMO_SNES_COVER,
  RA_MEDIA_BASE,
  RaNewsService,
  daysSinceRaTimestamp,
  parseRaTimestamp,
} from './raNewsService';
import { buildDemoEventPayload, buildDemoSnapshot } from './demoSnapshot';
import { RaActivityTracker } from './raActivityTracker';

const SETTING_OPACITY = 'ui_opacity';
const SETTING_DOCK_EDGE = 'ui_dock_edge';
const SETTING_ANCHOR_X = 'ui_anchor_x_ratio';
const SETTING_DISPLAY_ID = 'ui_display_id';

interface CachedSnapshotPayload {
  lastSyncAt: number | null;
  lastGame: LastPlayedGameSummary | null;
  profile: UserProfileSummary | null;
  awards: ProfileAwardItem[];
  awardsCount: number;
  recentAchievements: RecentAchievementItem[];
  incompleteGames: IncompleteGameItem[];
  favorites: FavoriteGameItem[];
  news: NewsItem[];
}

export type ApiErrorCategory = 'rate_limit' | 'auth' | 'transient' | 'unknown';

export function classifyApiError(err: unknown): {
  category: ApiErrorCategory;
  message: string;
} {
  const raw =
    err instanceof Error ? err.message : 'Falha na comunicação com o RetroAchievements.';
  const redacted = raw.replace(/([?&]y=)[^&\s]+/gi, '$1[REDACTED]');

  if (/429|too many requests|rate\s*limit/i.test(redacted)) {
    return {
      category: 'rate_limit',
      message: 'Limite de requisições da API do RetroAchievements atingido.',
    };
  }
  if (/401|403|unauthorized|invalid api key/i.test(redacted)) {
    return {
      category: 'auth',
      message:
        'Usuário ou Web API Key recusados pelo RetroAchievements. Confira seus dados em Settings no site.',
    };
  }
  if (/500|502|503|504|fetch|network|timeout|enotfound|econnreset|econnrefused/i.test(redacted)) {
    return {
      category: 'transient',
      message: 'Sem conexão com o servidor do RetroAchievements no momento.',
    };
  }
  return {
    category: 'unknown',
    message: 'Não foi possível consultar a API do RetroAchievements. Verifique usuário e Web API Key.',
  };
}

export function computeBackoffDelayMs(
  consecutiveFailures: number,
  category: ApiErrorCategory
): number {
  const attempt = Math.max(1, consecutiveFailures);
  if (category === 'rate_limit') {
    return Math.min(300_000, 30_000 * 2 ** (attempt - 1));
  }
  if (category === 'auth') {
    return Math.min(300_000, 60_000 * 2 ** (attempt - 1));
  }
  return Math.min(180_000, 15_000 * 2 ** (attempt - 1));
}

export class RetroHelperCoordinator {
  private readonly db: LocalDatabase;
  private readonly newsService: RaNewsService;
  private readonly activityTracker: RaActivityTracker;
  private readonly onSnapshotChange: (snapshot: RetroHelperSnapshot) => void;
  private readonly onEventEmit: (event: IslandEventPayload) => void;
  private readonly computePlacement: (
    dockEdge: DockEdge,
    anchorXRatio: number,
    displayId: number | null
  ) => IslandPlacement;

  private cachedCreds: StoredCredentials | null = null;
  private emulatorInfo: ActiveEmulatorInfo | null = null;
  private demoScenario: DemoScenarioKey = 'idle_clean';
  private forceDemoMode = false;

  private lastSyncAt: number | null = null;
  private syncError: string | null = null;
  private liveActiveGame: ActiveGameState | null = null;
  private liveConfirmedPlaying = false;
  private liveIsRemoteSession = false;
  private liveLastGame: LastPlayedGameSummary | null = null;
  private liveProfile: UserProfileSummary | null = null;
  private liveAwards: ProfileAwardItem[] = [];
  private liveAwardsCount = 0;
  private liveRecentAchievements: RecentAchievementItem[] = [];
  private liveIncompleteGames: IncompleteGameItem[] = [];
  private liveFavorites: FavoriteGameItem[] = [];
  private liveNews: NewsItem[] = [];

  private pollTimer: NodeJS.Timeout | null = null;
  private lastFeedFetchAt = 0;
  private lastSummaryFullFetchAt = 0;
  private lastCachePersistAt = 0;
  private cachedGameProgress: {
    gameId: number;
    data: Awaited<ReturnType<typeof getGameInfoAndUserProgress>>;
    fetchedAt: number;
    lastAchievedCount: number;
    lastAchievedHardcoreCount: number;
  } | null = null;
  private syncInFlight = false;
  private consecutiveSyncFailures = 0;
  private backoffUntil = 0;
  private lastFullscreenCheckAt = 0;
  private wasExclusiveFullscreen = false;
  private lastFullscreenTipAt = 0;
  private pendingFullscreenIslandTip = false;

  constructor(options: {
    db: LocalDatabase;
    onSnapshotChange: (snapshot: RetroHelperSnapshot) => void;
    onEventEmit: (event: IslandEventPayload) => void;
    computePlacement: (
      dockEdge: DockEdge,
      anchorXRatio: number,
      displayId: number | null
    ) => IslandPlacement;
  }) {
    this.db = options.db;
    this.newsService = new RaNewsService(options.db);
    this.activityTracker = new RaActivityTracker(options.db, options.onEventEmit);
    this.onSnapshotChange = options.onSnapshotChange;
    this.onEventEmit = options.onEventEmit;
    this.computePlacement = options.computePlacement;
  }

  public async init(): Promise<void> {
    this.cachedCreds = await loadCredentials(this.db);
    if (this.cachedCreds) {
      this.hydrateFromCache(this.cachedCreds.username);
    }
  }

  public start(): void {
    this.scheduleNextPoll(800);
  }

  public stop(): void {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    this.activityTracker.syncPlaySession(null, null);
  }

  public updateEmulatorState(info: ActiveEmulatorInfo | null): void {
    const wasOpen = Boolean(this.emulatorInfo);
    const isOpen = Boolean(info);
    this.emulatorInfo = info;

    if (!isOpen) {
      this.activityTracker.clearAreaAlerts();
      if (!this.liveIsRemoteSession) {
        this.liveConfirmedPlaying = false;
        this.liveActiveGame = null;
        this.activityTracker.syncPlaySession(null, null);
      }
    } else if (this.liveActiveGame && this.liveConfirmedPlaying && info) {
      this.liveIsRemoteSession = false;
      this.liveActiveGame = {
        ...this.liveActiveGame,
        emulatorName: info.displayName,
        isRemoteSession: false,
        sessionMinutes: info.sessionMinutes,
      };
      this.activityTracker.syncPlaySession(this.liveActiveGame, 'local');
    }

    if (wasOpen !== isOpen) {
      this.scheduleNextPoll(400);
    }

    this.broadcastSnapshot();
  }

  public getOpacity(): number {
    const raw = this.db.getSetting(SETTING_OPACITY);
    const parsed = raw ? Number(raw) : 0.86;
    if (!Number.isFinite(parsed)) return 0.86;
    return Math.min(0.96, Math.max(0.45, parsed));
  }

  public setOpacity(opacity: number): RetroHelperSnapshot {
    const clamped = Math.min(0.96, Math.max(0.45, Number(opacity) || 0.86));
    this.db.setSetting(SETTING_OPACITY, clamped.toFixed(2));
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public getDockEdge(): DockEdge {
    const raw = this.db.getSetting(SETTING_DOCK_EDGE);
    return raw === 'bottom' ? 'bottom' : 'top';
  }

  public getAnchorXRatio(): number {
    const raw = this.db.getSetting(SETTING_ANCHOR_X);
    if (raw === null) return 1;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 1;
    return Math.min(1, Math.max(0, parsed));
  }

  public getDisplayId(): number | null {
    const raw = this.db.getSetting(SETTING_DISPLAY_ID);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }

  public savePlacementSettings(
    dockEdge: DockEdge,
    anchorXRatio: number,
    displayId?: number | null
  ): RetroHelperSnapshot {
    const safeEdge: DockEdge = dockEdge === 'bottom' ? 'bottom' : 'top';
    const safeRatio = Math.min(1, Math.max(0, Number(anchorXRatio) || 0));
    this.db.setSetting(SETTING_DOCK_EDGE, safeEdge);
    this.db.setSetting(SETTING_ANCHOR_X, safeRatio.toFixed(4));
    if (displayId === null) {
      this.db.deleteSetting(SETTING_DISPLAY_ID);
    } else if (typeof displayId === 'number' && Number.isFinite(displayId)) {
      this.db.setSetting(SETTING_DISPLAY_ID, String(displayId));
    }
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public async connectAccount(payload: ConnectAccountPayload): Promise<ConnectAccountResult> {
    const check = validateCredentialsInput(payload.username, payload.webApiKey);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }

    try {
      const auth = buildAuthorization({
        username: check.username,
        webApiKey: check.webApiKey,
      });

      await getUserSummary(auth, {
        username: check.username,
        recentGamesCount: 5,
        recentAchievementsCount: 5,
      });

      await saveCredentials(this.db, check.username, check.webApiKey);
      this.cachedCreds = { username: check.username, webApiKey: check.webApiKey };
      this.forceDemoMode = false;
      this.syncError = null;
      this.consecutiveSyncFailures = 0;
      this.backoffUntil = 0;
      this.lastFeedFetchAt = 0;

      await this.syncLiveAccount();
      const snapshot = this.getSnapshot();
      this.onSnapshotChange(snapshot);
      return { ok: true, snapshot };
    } catch (err) {
      return {
        ok: false,
        error: this.sanitizeApiError(err),
      };
    }
  }

  public disconnectAccount(): RetroHelperSnapshot {
    if (this.cachedCreds) {
      this.db.clearSnapshotCache(this.cachedCreds.username);
    }
    clearCredentials(this.db);
    this.cachedCreds = null;
    this.forceDemoMode = false;
    this.demoScenario = 'idle_clean';
    this.liveActiveGame = null;
    this.liveConfirmedPlaying = false;
    this.liveIsRemoteSession = false;
    this.liveLastGame = null;
    this.liveProfile = null;
    this.liveAwards = [];
    this.liveAwardsCount = 0;
    this.liveRecentAchievements = [];
    this.liveIncompleteGames = [];
    this.liveFavorites = [];
    this.liveNews = [];
    this.lastFeedFetchAt = 0;
    this.lastSummaryFullFetchAt = 0;
    this.lastCachePersistAt = 0;
    this.cachedGameProgress = null;
    this.lastSyncAt = null;
    this.syncError = null;
    this.consecutiveSyncFailures = 0;
    this.backoffUntil = 0;
    this.activityTracker.reset();
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public async syncNow(): Promise<RetroHelperSnapshot> {
    this.lastFeedFetchAt = 0;
    this.lastSummaryFullFetchAt = 0;
    this.cachedGameProgress = null;
    this.consecutiveSyncFailures = 0;
    this.backoffUntil = 0;
    await this.syncLiveAccount();
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public requestQuickSync(): void {
    if (this.forceDemoMode || this.syncInFlight || !this.cachedCreds) return;
    if (Date.now() < this.backoffUntil) return;
    if (this.lastSyncAt && Date.now() - this.lastSyncAt < 15_000) return;
    void this.syncLiveAccount();
  }

  public markAllNewsRead(): RetroHelperSnapshot {
    if (this.cachedCreds && !this.forceDemoMode) {
      this.db.markNewsIdsRead(this.liveNews.map((n) => n.id));
      this.liveNews = this.liveNews.map((n) => ({ ...n, unread: false }));
      this.persistCache(this.cachedCreds.username);
    } else if (this.demoScenario === 'idle_notif') {
      this.demoScenario = 'idle_clean';
    }
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public togglePinGame(gameId: number): RetroHelperSnapshot {
    this.db.togglePinnedGame(gameId);
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public migratePinnedGames(gameIds: number[]): RetroHelperSnapshot {
    if (gameIds.length > 0) {
      this.db.seedPinnedGames(gameIds);
    }
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public setDemoScenario(scenario: DemoScenarioKey): RetroHelperSnapshot {
    this.forceDemoMode = true;
    this.demoScenario = scenario;
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public resumeLiveModeIfConnected(): RetroHelperSnapshot {
    this.forceDemoMode = false;
    this.demoScenario = 'idle_clean';
    void this.syncLiveAccount();
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public triggerDemoEvent(
    kind: IslandEventPayload['kind'],
    points: number
  ): void {
    this.onEventEmit(buildDemoEventPayload(kind, points));
  }

  public getSnapshot(): RetroHelperSnapshot {
    const creds = this.cachedCreds;
    const opacity = this.getOpacity();
    const dockEdge = this.getDockEdge();
    const anchorXRatio = this.getAnchorXRatio();
    const displayId = this.getDisplayId();
    const placement = this.computePlacement(dockEdge, anchorXRatio, displayId);
    const pinnedGameIds = this.db.getPinnedGameIds();
    const playStats = this.db.getPlaytimeStats(6);

    if (!creds || this.forceDemoMode) {
      return buildDemoSnapshot({
        forceDemoMode: this.forceDemoMode,
        demoScenario: this.demoScenario,
        emulatorInfo: this.emulatorInfo,
        hasSavedCreds: Boolean(creds),
        savedUsername: creds?.username ?? null,
        opacity,
        dockEdge,
        anchorXRatio,
        displayId,
        placement,
        pinnedGameIds,
        playStats,
      });
    }

    const isPlayingNow = this.liveConfirmedPlaying && Boolean(this.liveActiveGame);
    const unreadCount = this.liveNews.filter((n) => n.unread).length;

    return {
      account: {
        connected: true,
        username: creds.username,
        mode: 'live',
        lastSyncAt: this.lastSyncAt,
        syncError: this.syncError,
      },
      settings: { opacity, dockEdge, anchorXRatio, displayId },
      placement,
      isPlaying: isPlayingNow,
      detectedEmulator:
        !isPlayingNow && this.emulatorInfo?.detectedGameTitle
          ? {
              displayName: this.emulatorInfo.displayName,
              gameTitle: this.emulatorInfo.detectedGameTitle,
            }
          : null,
      unreadCount,
      activeGame: isPlayingNow ? this.liveActiveGame : null,
      lastGame: this.liveLastGame,
      profile: this.liveProfile,
      recentAchievements: this.liveRecentAchievements,
      incompleteGames: this.liveIncompleteGames,
      favorites: this.liveFavorites,
      news: this.liveNews,
      pinnedGameIds,
      playStats,
    };
  }

  private hydrateFromCache(username: string): void {
    try {
      const cached = this.db.loadSnapshotCache(username);
      if (!cached) return;
      const parsed = JSON.parse(cached.payload) as Partial<CachedSnapshotPayload>;
      this.lastSyncAt = parsed.lastSyncAt ?? cached.updatedAt;
      this.liveLastGame = parsed.lastGame ?? null;
      this.liveProfile = parsed.profile ?? null;
      this.liveAwards = Array.isArray(parsed.awards) ? parsed.awards : [];
      this.liveAwardsCount = Number(parsed.awardsCount) || this.liveAwards.length;
      this.liveRecentAchievements = Array.isArray(parsed.recentAchievements)
        ? parsed.recentAchievements
        : [];
      this.liveIncompleteGames = Array.isArray(parsed.incompleteGames)
        ? parsed.incompleteGames
        : [];
      this.liveFavorites = Array.isArray(parsed.favorites) ? parsed.favorites : [];
      this.liveNews = Array.isArray(parsed.news)
        ? parsed.news.map((n) => ({ ...n, unread: !this.db.isNewsRead(n.id) }))
        : [];
    } catch {
      // Ignore corrupt cache and refresh normally
    }
  }

  private persistCache(username: string): void {
    try {
      const payload: CachedSnapshotPayload = {
        lastSyncAt: this.lastSyncAt,
        lastGame: this.liveLastGame,
        profile: this.liveProfile,
        awards: this.liveAwards,
        awardsCount: this.liveAwardsCount,
        recentAchievements: this.liveRecentAchievements,
        incompleteGames: this.liveIncompleteGames,
        favorites: this.liveFavorites,
        news: this.liveNews,
      };
      this.db.saveSnapshotCache(username, JSON.stringify(payload));
    } catch {
      // Non-critical cache write failure
    }
  }

  private scheduleNextPoll(delayMs: number): void {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
    }
    this.pollTimer = setTimeout(async () => {
      await this.syncLiveAccount();
      const isFast = Boolean(this.emulatorInfo) || this.liveConfirmedPlaying;
      const baseDelay =
        isFast && this.cachedCreds && !this.forceDemoMode ? 3_000 : 45_000;
      const backoffRemaining = Math.max(0, this.backoffUntil - Date.now());
      const nextDelay = Math.max(baseDelay, backoffRemaining);
      this.scheduleNextPoll(nextDelay);
    }, delayMs);
  }

  private async syncLiveAccount(): Promise<void> {
    if (this.syncInFlight || this.forceDemoMode) return;
    const creds = this.cachedCreds ?? (await loadCredentials(this.db));
    if (!creds) return;
    this.cachedCreds = creds;

    this.syncInFlight = true;
    try {
      const auth: AuthObject = buildAuthorization({
        username: creds.username,
        webApiKey: creds.webApiKey,
      });

      const now = Date.now();
      const isLeanFastTick =
        (Boolean(this.emulatorInfo) || this.liveConfirmedPlaying) &&
        this.cachedGameProgress !== null &&
        now - this.lastSummaryFullFetchAt < 60_000;

      const summary = await getUserSummary(auth, {
        username: creds.username,
        recentGamesCount: isLeanFastTick ? 1 : 10,
        recentAchievementsCount: isLeanFastTick ? 0 : 8,
      });

      if (!isLeanFastTick) {
        this.lastSummaryFullFetchAt = now;
      }

      const sessionState = this.activityTracker.evaluateSession(summary, this.emulatorInfo);
      const isPlayingNow = sessionState.isPlaying;
      this.liveConfirmedPlaying = isPlayingNow;
      this.liveIsRemoteSession = sessionState.isRemote;

      this.liveLastGame = this.extractLastPlayedGame(summary);
      this.liveProfile = this.extractUserProfile(creds.username, summary);
      if (!isLeanFastTick) {
        this.liveRecentAchievements = this.extractRecentAchievements(summary);
      }
      if (this.liveIncompleteGames.length === 0) {
        this.liveIncompleteGames = this.extractIncompleteGames(summary);
      }

      const recent0 = summary.recentlyPlayed?.[0];
      const targetGameId = Number(summary.lastGameId || recent0?.gameId || 0);
      let gameProgressChanged = false;

      if (targetGameId && isPlayingNow) {
        const award = summary.awarded?.[String(targetGameId) as `${number}`];
        const recentAchieved = Number(award?.numAchieved ?? -1);
        const recentAchievedHc = Number(award?.numAchievedHardcore ?? -1);
        const canReuseGameProgress =
          this.cachedGameProgress !== null &&
          this.cachedGameProgress.gameId === targetGameId &&
          now - this.cachedGameProgress.fetchedAt < 60_000 &&
          recentAchieved >= 0 &&
          recentAchieved === this.cachedGameProgress.lastAchievedCount &&
          recentAchievedHc === this.cachedGameProgress.lastAchievedHardcoreCount;

        const gameProgress = canReuseGameProgress
          ? this.cachedGameProgress!.data
          : await getGameInfoAndUserProgress(auth, {
              gameId: targetGameId,
              username: creds.username,
            });

        if (!canReuseGameProgress) {
          gameProgressChanged = true;
          this.cachedGameProgress = {
            gameId: targetGameId,
            data: gameProgress,
            fetchedAt: now,
            lastAchievedCount: recentAchieved,
            lastAchievedHardcoreCount: recentAchievedHc,
          };
        }

        this.liveActiveGame = this.activityTracker.processGameProgress(
          gameProgress,
          summary.richPresenceMsg,
          isPlayingNow,
          {
            emulatorName: !sessionState.isRemote && this.emulatorInfo
              ? this.emulatorInfo.displayName
              : 'Sessão Remota',
            isRemoteSession: sessionState.isRemote,
            sessionMinutes: sessionState.sessionMinutes,
          }
        );
        await this.maybeNotifyExclusiveFullscreen(now, sessionState.isRemote);
        this.activityTracker.syncPlaySession(
          this.liveActiveGame,
          sessionState.isRemote ? 'remote' : 'local'
        );
      } else {
        this.liveActiveGame = null;
        this.wasExclusiveFullscreen = false;
        this.pendingFullscreenIslandTip = false;
        this.cachedGameProgress = null;
        this.activityTracker.syncPlaySession(null, null);
      }

      // Refresh news, awards & Want to Play list every 15 minutes
      if (now - this.lastFeedFetchAt > 15 * 60 * 1000) {
        await this.refreshFeeds(auth, creds.username, summary);
        this.lastFeedFetchAt = now;
      }

      this.lastSyncAt = now;
      this.syncError = null;
      this.consecutiveSyncFailures = 0;
      this.backoffUntil = 0;
      if (gameProgressChanged || !isLeanFastTick || now - this.lastCachePersistAt >= 30_000) {
        this.persistCache(creds.username);
        this.lastCachePersistAt = now;
      }
      this.broadcastSnapshot();
    } catch (err) {
      this.consecutiveSyncFailures += 1;
      const classified = classifyApiError(err);
      const backoffMs = computeBackoffDelayMs(
        this.consecutiveSyncFailures,
        classified.category
      );
      this.backoffUntil = Date.now() + backoffMs;
      const retrySec = Math.ceil(backoffMs / 1000);
      this.syncError = `${classified.message} Nova tentativa em ${retrySec}s.`;
      this.broadcastSnapshot();
    } finally {
      this.syncInFlight = false;
    }
  }

  private extractUserProfile(
    username: string,
    summary: Awaited<ReturnType<typeof getUserSummary>>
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
      awardsCount: this.liveAwardsCount,
      awards: this.liveAwards,
    };
  }

  private extractRecentAchievements(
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

  private extractIncompleteGames(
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

  private extractLastPlayedGame(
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

  private async fetchAllIncompleteGames(
    auth: AuthObject,
    username: string
  ): Promise<{ incompleteGames: IncompleteGameItem[]; playedGameIds: Set<number> }> {
    const allIncomplete: IncompleteGameItem[] = [];
    const playedGameIds = new Set<number>();
    const pageSize = 500;
    let offset = 0;
    let total = Infinity;

    while (offset < total) {
      const prog = await getUserCompletionProgress(auth, {
        username,
        count: pageSize,
        offset,
      });
      const results = prog.results ?? [];
      if (typeof prog.total === 'number') {
        total = prog.total;
      }
      if (results.length === 0) break;

      for (const item of results) {
        const gameId = Number(item.gameId);
        const earnedHardcore = Number(item.numAwardedHardcore) || 0;
        const earnedTotal = Math.max(Number(item.numAwarded) || 0, earnedHardcore);
        const totalAchievements = Number(item.maxPossible) || 0;

        if (gameId > 0 && earnedTotal > 0) {
          playedGameIds.add(gameId);
        }

        if (totalAchievements <= 0 || earnedTotal <= 0 || earnedTotal >= totalAchievements) {
          continue;
        }

        const masteryPct = Math.round((earnedHardcore / totalAchievements) * 100);
        const remainingCount = totalAchievements - earnedHardcore;
        const daysIdle = daysSinceRaTimestamp(item.mostRecentAwardedDate ?? undefined);
        const lastPlayedLabel =
          daysIdle === 0
            ? 'Jogado hoje'
            : daysIdle === 1
              ? 'Jogado ontem'
              : `há ${daysIdle}d`;

        allIncomplete.push({
          gameId,
          title: item.title,
          consoleName: item.consoleName,
          iconUrl: item.imageIcon ? `${RA_MEDIA_BASE}${item.imageIcon}` : DEMO_SNES_COVER,
          earnedHardcore,
          totalAchievements,
          masteryPct,
          remainingCount,
          lastPlayedLabel,
          url: `https://retroachievements.org/game/${gameId}`,
        });
      }

      offset += results.length;
      if (results.length < pageSize) break;
    }

    return {
      incompleteGames: allIncomplete.sort((a, b) => b.masteryPct - a.masteryPct),
      playedGameIds,
    };
  }

  private async fetchAllFavorites(
    auth: AuthObject,
    username: string
  ): Promise<FavoriteGameItem[]> {
    const favoriteItems: FavoriteGameItem[] = [];
    const pageSize = 500;
    let offset = 0;
    let total = Infinity;

    while (offset < total) {
      const wantList = await getUserWantToPlayList(auth, {
        username,
        count: pageSize,
        offset,
      });

      const pageResults = wantList.results ?? [];
      if (typeof wantList.total === 'number') {
        total = wantList.total;
      }
      if (pageResults.length === 0) break;

      for (const item of pageResults) {
        const iconUrl = item.imageIcon ? `${RA_MEDIA_BASE}${item.imageIcon}` : DEMO_GBA_COVER;
        favoriteItems.push({
          gameId: Number(item.id),
          title: item.title,
          consoleName: item.consoleName,
          iconUrl,
          totalAchievements: Number(item.achievementsPublished) || 0,
          pointsTotal: Number(item.pointsTotal) || 0,
          url: `https://retroachievements.org/game/${item.id}`,
        });
      }

      offset += pageResults.length;
      if (pageResults.length < pageSize) break;
    }

    return favoriteItems;
  }

  private async refreshFeeds(
    auth: AuthObject,
    username: string,
    summary: Awaited<ReturnType<typeof getUserSummary>>
  ): Promise<void> {
    const [
      awardsResult,
      incompleteResult,
      favoritesResult,
      officialNewsResult,
      completedClaimsResult,
      activeClaimsResult,
    ] = await Promise.allSettled([
      getUserAwards(auth, { username }),
      this.fetchAllIncompleteGames(auth, username),
      this.fetchAllFavorites(auth, username),
      this.newsService.fetchOfficialRaNews(),
      this.newsService.fetchCompletedClaimsAndNewSets(auth, username),
      this.newsService.fetchActiveClaims(auth),
    ]);

    const playedGameIds = new Set<number>();
    for (const recent of summary.recentlyPlayed ?? []) {
      const gid = Number(recent.gameId);
      if (gid > 0) playedGameIds.add(gid);
    }

    if (awardsResult.status === 'fulfilled') {
      const visible = awardsResult.value.visibleUserAwards ?? [];
      const dedupedByGame = new Map<string, (typeof visible)[number]>();

      for (const aw of visible) {
        const isGameAward =
          aw.awardType === 'Mastery/Completion' || aw.awardType === 'Game Beaten';
        if (isGameAward && Number(aw.awardData) > 0) {
          playedGameIds.add(Number(aw.awardData));
        }

        // Only show Hardcore Mastered awards (100% Mastery/Completion) in Profile Badges,
        // excluding Game Beaten, Softcore awards, and Site/Event milestone awards.
        if (aw.awardType !== 'Mastery/Completion' || Number(aw.awardDataExtra) !== 1) {
          continue;
        }

        const key = isGameAward
          ? `game-${aw.awardData}`
          : `other-${aw.awardType}-${aw.awardData}-${aw.awardDataExtra}`;

        const existing = dedupedByGame.get(key);
        if (
          !existing ||
          (aw.awardType === 'Mastery/Completion' &&
            existing.awardType !== 'Mastery/Completion') ||
          (aw.awardType === existing.awardType &&
            Number(aw.awardDataExtra) > Number(existing.awardDataExtra))
        ) {
          dedupedByGame.set(key, aw);
        }
      }

      const uniqueAwards = Array.from(dedupedByGame.values());
      this.liveAwardsCount = uniqueAwards.length;
      this.liveAwards = uniqueAwards.map((aw, idx) => {
        const rawIcon = aw.imageIcon;
        const iconUrl = rawIcon
          ? rawIcon.startsWith('http')
            ? rawIcon
            : `${RA_MEDIA_BASE}${rawIcon}`
          : DEMO_AOTW_COVER;
        const gameId = Number(aw.awardData) || 0;
        const days = daysSinceRaTimestamp(aw.awardedAt);
        return {
          id: `award-${aw.awardType}-${aw.awardData}-${idx}`,
          title: aw.title || aw.awardType || 'Badge RA',
          awardType: aw.awardType || 'Award',
          iconUrl,
          consoleName: aw.consoleName || undefined,
          awardedAtLabel: days === 0 ? 'Hoje' : `há ${days}d`,
          url: gameId > 0 ? `https://retroachievements.org/game/${gameId}` : undefined,
        };
      });

      if (this.liveProfile) {
        this.liveProfile = {
          ...this.liveProfile,
          awardsCount: this.liveAwardsCount,
          awards: this.liveAwards,
        };
      }
    } else {
      this.warnFeed('getUserAwards', awardsResult.reason);
    }

    if (incompleteResult.status === 'fulfilled') {
      this.liveIncompleteGames = incompleteResult.value.incompleteGames;
      for (const gid of incompleteResult.value.playedGameIds) {
        playedGameIds.add(gid);
      }
    } else {
      this.warnFeed('getUserCompletionProgress', incompleteResult.reason);
    }

    if (favoritesResult.status === 'fulfilled') {
      this.liveFavorites = favoritesResult.value;
    } else {
      this.warnFeed('getUserWantToPlayList', favoritesResult.reason);
    }

    const newsItems: NewsItem[] = [];
    const seenNewsIds = new Set<string>();
    let anyNewsFeedSucceeded = false;

    const pushNews = (item: NewsItem) => {
      if (seenNewsIds.has(item.id)) return;
      seenNewsIds.add(item.id);
      newsItems.push(item);
    };

    if (officialNewsResult.status === 'fulfilled') {
      if (officialNewsResult.value.length > 0) {
        anyNewsFeedSucceeded = true;
        officialNewsResult.value.forEach(pushNews);
      } else {
        this.liveNews.filter((n) => n.section === 'official').forEach(pushNews);
      }
    } else {
      this.warnFeed('officialRssNews', officialNewsResult.reason);
      this.liveNews.filter((n) => n.section === 'official').forEach(pushNews);
    }

    if (completedClaimsResult.status === 'fulfilled') {
      anyNewsFeedSucceeded = true;
      completedClaimsResult.value.newSets.forEach(pushNews);
    } else {
      this.warnFeed('getClaims(completed)', completedClaimsResult.reason);
      this.liveNews.filter((n) => n.section === 'new_sets').forEach(pushNews);
    }

    if (
      completedClaimsResult.status === 'fulfilled' ||
      activeClaimsResult.status === 'fulfilled'
    ) {
      const completedClaims =
        completedClaimsResult.status === 'fulfilled'
          ? completedClaimsResult.value.completedClaims
          : [];
      const activeClaims =
        activeClaimsResult.status === 'fulfilled' ? activeClaimsResult.value : [];

      const playedRevs = this.newsService.mapPlayedRevisionNews(
        completedClaims,
        activeClaims,
        playedGameIds
      );
      playedRevs.forEach(pushNews);

      if (activeClaimsResult.status === 'rejected') {
        this.liveNews
          .filter((n) => n.section === 'played_revisions' && n.id.startsWith('played-rev-wip-'))
          .forEach(pushNews);
      }
      if (completedClaimsResult.status === 'rejected') {
        this.liveNews
          .filter((n) => n.section === 'played_revisions' && n.id.startsWith('played-rev-done-'))
          .forEach(pushNews);
      }
    } else {
      this.liveNews.filter((n) => n.section === 'played_revisions').forEach(pushNews);
    }

    if (activeClaimsResult.status === 'fulfilled') {
      anyNewsFeedSucceeded = true;
      const favoritesById = new Map(this.liveFavorites.map((f) => [f.gameId, f]));
      const favWipItems = this.newsService.mapFavoriteWipNews(
        activeClaimsResult.value,
        favoritesById
      );
      favWipItems.forEach(pushNews);
    } else {
      this.warnFeed('getActiveClaims', activeClaimsResult.reason);
      this.liveNews.filter((n) => n.section === 'favorite_wip').forEach(pushNews);
    }

    if (anyNewsFeedSucceeded) {
      this.liveNews = newsItems;
    }
  }

  private broadcastSnapshot(): void {
    this.onSnapshotChange(this.getSnapshot());
  }

  private warnFeed(label: string, err: unknown): void {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(
      `[RetroHelper] feed "${label}" falhou:`,
      msg.replace(/([?&]y=)[^&\s]+/gi, '$1[REDACTED]')
    );
  }

  private async maybeNotifyExclusiveFullscreen(now: number, isRemote: boolean): Promise<void> {
    if (isRemote || !this.emulatorInfo || !this.liveActiveGame) return;
    if (now - this.lastFullscreenCheckAt < 10_000) return;
    this.lastFullscreenCheckAt = now;

    const isFullscreen = await detectWindowsExclusiveFullscreen();
    if (isFullscreen && !this.wasExclusiveFullscreen && now - this.lastFullscreenTipAt >= 60_000) {
      this.lastFullscreenTipAt = now;
      this.pendingFullscreenIslandTip = true;
      this.onEventEmit({
        ...buildDemoEventPayload('borderless_tip', 0),
        badgeUrl: this.liveActiveGame.coverUrl,
        description: `Para manter a ilha sobre o ${this.emulatorInfo.displayName}, use Janela sem Bordas (Borderless).`,
      });
    } else if (!isFullscreen && this.wasExclusiveFullscreen && this.pendingFullscreenIslandTip) {
      this.pendingFullscreenIslandTip = false;
      this.onEventEmit({
        ...buildDemoEventPayload('borderless_tip', 0),
        badgeUrl: this.liveActiveGame.coverUrl,
        description: `Para manter a ilha sobre o ${this.emulatorInfo.displayName}, use Janela sem Bordas (Borderless).`,
      });
    }
    this.wasExclusiveFullscreen = isFullscreen;
  }

  private sanitizeApiError(err: unknown): string {
    return classifyApiError(err).message;
  }
}
