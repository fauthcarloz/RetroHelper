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
  DpapiUnavailableError,
  loadCredentials,
  saveCredentials,
  validateCredentialsInput,
  type StoredCredentials,
} from '../security/credentials';
import {
  detectWindowsExclusiveFullscreen,
  type ActiveEmulatorInfo,
} from './emulatorWatcher';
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
  DEMO_GBA_COVER,
  DEMO_SNES_COVER,
  RA_MEDIA_BASE,
  RaNewsService,
  formatLastPlayedLabel,
} from './raNewsService';
import { buildDemoEventPayload, buildDemoSnapshot } from './demoSnapshot';
import { RaActivityTracker } from './raActivityTracker';
import { RetroArchLogWatcher } from './retroArchLogWatcher';
import { getTrophyTierInfo } from '../../src/shared/trophy';
import {
  classifyApiError,
  computeBackoffDelayMs,
  type ApiErrorCategory,
} from './raResilience';
import {
  extractIncompleteGames,
  extractLastPlayedGame,
  extractRecentAchievements,
  extractUserProfile,
  mapUserCompletionAwards,
} from './raMappers';

export { classifyApiError, computeBackoffDelayMs, type ApiErrorCategory };

export const LOCAL_PREVIEW_TIMEOUT_MS = 75_000;

const SETTING_OPACITY = 'ui_opacity';
const SETTING_DOCK_EDGE = 'ui_dock_edge';
const SETTING_ANCHOR_X = 'ui_anchor_x_ratio';
const SETTING_DISPLAY_ID = 'ui_display_id';

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timeout (${timeoutMs}ms) excedido em ${label}.`));
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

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

export class RetroHelperCoordinator {
  private readonly db: LocalDatabase;
  private readonly newsService: RaNewsService;
  private readonly activityTracker: RaActivityTracker;
  private readonly retroArchWatcher: RetroArchLogWatcher;
  private readonly onSnapshotChange: (snapshot: RetroHelperSnapshot) => void;
  private readonly onEventEmit: (event: IslandEventPayload) => void;
  private readonly onOsNotification?: (title: string, body: string) => void;
  private readonly computePlacement: (
    dockEdge: DockEdge,
    anchorXRatio: number,
    displayId: number | null
  ) => IslandPlacement;

  private cachedCreds: StoredCredentials | null = null;
  private emulatorInfo: ActiveEmulatorInfo | null = null;
  private previewKey: string | null = null;
  private previewStartedAt = 0;
  private previewTimeoutTimer: NodeJS.Timeout | null = null;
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
  private cachedPinnedGameIds: { version: number; data: number[] } | null = null;
  private cachedPlayStats: { version: number; data: RetroHelperSnapshot['playStats'] } | null = null;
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
    onOsNotification?: (title: string, body: string) => void;
    computePlacement: (
      dockEdge: DockEdge,
      anchorXRatio: number,
      displayId: number | null
    ) => IslandPlacement;
  }) {
    this.db = options.db;
    this.newsService = new RaNewsService(options.db);
    this.activityTracker = new RaActivityTracker(options.db, options.onEventEmit);
    this.retroArchWatcher = new RetroArchLogWatcher((achievementId) => {
      this.handleRetroArchUnlock(achievementId);
    });
    this.onSnapshotChange = options.onSnapshotChange;
    this.onEventEmit = options.onEventEmit;
    this.onOsNotification = options.onOsNotification;
    this.computePlacement = options.computePlacement;
  }

  public async init(): Promise<void> {
    this.cachedCreds = await loadCredentials(this.db);
    this.db.setActiveUser(this.cachedCreds?.username ?? null);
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
    if (this.previewTimeoutTimer) {
      clearTimeout(this.previewTimeoutTimer);
      this.previewTimeoutTimer = null;
    }
    this.retroArchWatcher.destroy();
    this.activityTracker.syncPlaySession(null, null);
  }

  public handleSystemSuspend(): void {
    this.activityTracker.handleSystemSuspend();
    this.liveConfirmedPlaying = false;
    this.liveIsRemoteSession = false;
    this.liveActiveGame = null;
    this.broadcastSnapshot();
  }

  public handleSystemResume(): void {
    this.scheduleNextPoll(1200);
  }

  public isKnownOfficialNewsUrl(rawUrl: string): boolean {
    const target = rawUrl.trim();
    if (!target) return false;
    return this.liveNews.some((n) => n.section === 'official' && n.url?.trim() === target);
  }

  private clearPreviewTimer(): void {
    if (this.previewTimeoutTimer) {
      clearTimeout(this.previewTimeoutTimer);
      this.previewTimeoutTimer = null;
    }
  }

  public updateEmulatorState(info: ActiveEmulatorInfo | null): void {
    const wasOpen = Boolean(this.emulatorInfo);
    const isOpen = Boolean(info);
    this.emulatorInfo = info;

    if (!info?.detectedGameTitle) {
      this.previewKey = null;
      this.previewStartedAt = 0;
      this.clearPreviewTimer();
    } else {
      const nextKey = `${info.displayName}::${info.detectedGameTitle}`;
      if (nextKey !== this.previewKey) {
        this.previewKey = nextKey;
        this.previewStartedAt = Date.now();
        this.clearPreviewTimer();
        this.previewTimeoutTimer = setTimeout(() => {
          this.previewTimeoutTimer = null;
          this.broadcastSnapshot();
        }, LOCAL_PREVIEW_TIMEOUT_MS + 100);
      }
    }

    if (!isOpen) {
      this.activityTracker.clearAreaAlerts();
      if (!this.liveIsRemoteSession) {
        if (wasOpen) {
          this.activityTracker.notifyLocalSessionClosed();
        } else {
          this.activityTracker.syncPlaySession(null, null);
        }
        this.liveConfirmedPlaying = false;
        this.liveActiveGame = null;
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

    const isRetroArch = Boolean(info && info.processName.toLowerCase().includes('retroarch'));
    this.retroArchWatcher.setRunning(isRetroArch);

    this.broadcastSnapshot();
  }

  public getOpacity(): number {
    const raw = this.db.getSetting(SETTING_OPACITY);
    const parsed = raw ? Number(raw) : 0.92;
    if (!Number.isFinite(parsed)) return 0.92;
    return Math.min(0.96, Math.max(0.45, parsed));
  }

  public setOpacity(opacity: number): RetroHelperSnapshot {
    const clamped = Math.min(0.96, Math.max(0.45, Number(opacity) || 0.92));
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
    if (raw === null) return 0.5;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 0.5;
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
      this.db.setActiveUser(check.username);
      this.cachedCreds = { username: check.username, webApiKey: check.webApiKey };
      this.forceDemoMode = false;
      this.syncError = null;
      this.consecutiveSyncFailures = 0;
      this.backoffUntil = 0;
      this.lastFeedFetchAt = 0;
      this.lastSummaryFullFetchAt = 0;
      this.cachedGameProgress = null;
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
      this.activityTracker.reset();
      this.hydrateFromCache(check.username);

      await this.syncLiveAccount();
      const snapshot = this.getSnapshot();
      this.onSnapshotChange(snapshot);
      return { ok: true, snapshot };
    } catch (err) {
      if (err instanceof DpapiUnavailableError) {
        return { ok: false, error: err.message };
      }
      return {
        ok: false,
        error: this.sanitizeApiError(err),
      };
    }
  }

  public disconnectAccount(): RetroHelperSnapshot {
    this.activityTracker.syncPlaySession(null, null);
    clearCredentials(this.db);
    this.db.setActiveUser(null);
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
    const pinsVersion = this.db.getPinsVersion();
    if (!this.cachedPinnedGameIds || this.cachedPinnedGameIds.version !== pinsVersion) {
      this.cachedPinnedGameIds = { version: pinsVersion, data: this.db.getPinnedGameIds() };
    }
    const sessionsVersion = this.db.getSessionsVersion();
    if (!this.cachedPlayStats || this.cachedPlayStats.version !== sessionsVersion) {
      this.cachedPlayStats = { version: sessionsVersion, data: this.db.getPlaytimeStats(6) };
    }
    const pinnedGameIds = this.cachedPinnedGameIds.data;
    const playStats = this.cachedPlayStats.data;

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
    const isPreviewActive =
      !isPlayingNow &&
      Boolean(this.emulatorInfo?.detectedGameTitle) &&
      this.previewStartedAt > 0 &&
      Date.now() - this.previewStartedAt < LOCAL_PREVIEW_TIMEOUT_MS;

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
        isPreviewActive && this.emulatorInfo?.detectedGameTitle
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
        isFast && this.cachedCreds && !this.forceDemoMode ? 1_500 : 45_000;
      const backoffRemaining = Math.max(0, this.backoffUntil - Date.now());
      const nextDelay = Math.max(baseDelay, backoffRemaining);
      this.scheduleNextPoll(nextDelay);
    }, delayMs);
  }

  private handleRetroArchUnlock(achievementId: number): void {
    if (this.forceDemoMode || !this.cachedCreds || !this.liveActiveGame) return;
    const gameId = this.liveActiveGame.gameId;
    const progress = this.cachedGameProgress?.gameId === gameId ? this.cachedGameProgress.data : null;

    if (progress?.achievements) {
      const ach = Object.values(progress.achievements).find((item) => Number(item.id) === achievementId);
      if (ach && this.db.isGameSeeded(gameId)) {
        const seenSet = this.db.getSeenAchievements(gameId);
        if (!seenSet.has(achievementId)) {
          this.db.markAchievementSeen(gameId, achievementId);
          const points = Number(ach.points ?? 0);
          const tierInfo = getTrophyTierInfo(points);
          const badgeUrl = ach.badgeName
            ? `${RA_MEDIA_BASE}/Badge/${ach.badgeName}.png`
            : DEMO_SNES_COVER;
          this.onEventEmit({
            id: `unlock-ra-${gameId}-${achievementId}-${Date.now()}`,
            kind: 'unlock',
            title: ach.title,
            description: ach.description || 'Conquista desbloqueada!',
            points,
            tier: tierInfo.tier,
            badgeUrl,
          });
        }
      }
    }

    if (!this.syncInFlight) {
      void this.syncLiveAccount();
    }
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

      const summary = await withTimeout(
        getUserSummary(auth, {
          username: creds.username,
          recentGamesCount: isLeanFastTick ? 1 : 10,
          recentAchievementsCount: isLeanFastTick ? 0 : 8,
        }),
        15_000,
        'getUserSummary'
      );

      if (!isLeanFastTick) {
        this.lastSummaryFullFetchAt = now;
      }

      const sessionState = this.activityTracker.evaluateSession(summary, this.emulatorInfo);
      const isPlayingNow = sessionState.isPlaying;
      this.liveConfirmedPlaying = isPlayingNow;
      this.liveIsRemoteSession = sessionState.isRemote;

      this.liveLastGame = extractLastPlayedGame(summary);
      this.liveProfile = extractUserProfile(
        creds.username,
        summary,
        this.liveAwardsCount,
        this.liveAwards
      );
      if (!isLeanFastTick) {
        this.liveRecentAchievements = extractRecentAchievements(summary);
      }
      if (this.liveIncompleteGames.length === 0) {
        this.liveIncompleteGames = extractIncompleteGames(summary);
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
          : await withTimeout(
              getGameInfoAndUserProgress(auth, {
                gameId: targetGameId,
                username: creds.username,
              }),
              15_000,
              'getGameInfoAndUserProgress'
            );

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
        await withTimeout(this.refreshFeeds(auth, creds.username, summary), 25_000, 'refreshFeeds');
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
        const lastPlayedLabel = formatLastPlayedLabel(item.mostRecentAwardedDate ?? undefined);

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
      const mapped = mapUserCompletionAwards(awardsResult.value.visibleUserAwards);
      for (const gid of mapped.playedGameIds) {
        playedGameIds.add(gid);
      }
      this.liveAwardsCount = mapped.awardsCount;
      this.liveAwards = mapped.awards;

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
    if (now - this.lastFullscreenCheckAt < 15_000) return;
    this.lastFullscreenCheckAt = now;

    const isFullscreen = await detectWindowsExclusiveFullscreen();
    const tipDescription = `Para manter a ilha sobre o ${this.emulatorInfo.displayName}, use Janela sem Bordas (Borderless).`;
    if (isFullscreen && !this.wasExclusiveFullscreen && now - this.lastFullscreenTipAt >= 60_000) {
      this.lastFullscreenTipAt = now;
      this.pendingFullscreenIslandTip = true;
      this.onOsNotification?.('Use Janela sem Bordas', tipDescription);
    } else if (!isFullscreen && this.wasExclusiveFullscreen && this.pendingFullscreenIslandTip) {
      this.pendingFullscreenIslandTip = false;
      this.onEventEmit({
        ...buildDemoEventPayload('borderless_tip', 0),
        badgeUrl: this.liveActiveGame.coverUrl,
        description: tipDescription,
      });
    }
    this.wasExclusiveFullscreen = isFullscreen;
  }

  private sanitizeApiError(err: unknown): string {
    return classifyApiError(err).message;
  }
}
