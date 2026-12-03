import {
  buildAuthorization,
  getAchievementOfTheWeek,
  getActiveClaims,
  getClaims,
  getGameInfoAndUserProgress,
  getRecentGameAwards,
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
} from '../security/credentials';
import type { ActiveEmulatorInfo } from './emulatorWatcher';
import { getTrophyTierInfo } from '../../src/shared/trophy';
import type {
  AchievementItem,
  ActiveGameState,
  ConnectAccountPayload,
  ConnectAccountResult,
  DemoScenarioKey,
  DockEdge,
  FavoriteGameItem,
  IdleSuggestionItem,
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

const RA_MEDIA_BASE = 'https://media.retroachievements.org';
const SETTING_OPACITY = 'ui_opacity';
const SETTING_DOCK_EDGE = 'ui_dock_edge';
const SETTING_ANCHOR_X = 'ui_anchor_x_ratio';

function makeRetroCoverSvg(bg1: string, bg2: string, accent: string, label: string): string {
  const safe = label.slice(0, 4).toUpperCase();
  return `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="96" height="96" rx="16" fill="url(#g)"/>
      <rect x="7" y="7" width="82" height="82" rx="11" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2"/>
      <circle cx="48" cy="38" r="15" fill="${accent}" fill-opacity="0.18"/>
      <path d="M38 38h20M48 28v20" stroke="${accent}" stroke-width="3.5" stroke-linecap="round"/>
      <text x="48" y="74" text-anchor="middle" fill="#f3f7f5" font-family="ui-monospace,Consolas,monospace" font-weight="700" font-size="15">${safe}</text>
    </svg>`
  )}`;
}

const DEMO_SOTN_COVER = makeRetroCoverSvg('#261d3a', '#131722', '#52e09d', 'PS1');
const DEMO_SNES_COVER = makeRetroCoverSvg('#232946', '#141824', '#7dd3fc', 'SNES');
const DEMO_PS2_COVER = makeRetroCoverSvg('#182848', '#0f172a', '#60a5fa', 'PS2');
const DEMO_GCN_COVER = makeRetroCoverSvg('#2e1f47', '#161324', '#a78bfa', 'GCN');
const DEMO_GBA_COVER = makeRetroCoverSvg('#1e3a34', '#111d1b', '#52e09d', 'GBA');
const DEMO_DC_COVER = makeRetroCoverSvg('#3b2318', '#1b1412', '#fb923c', 'DC');
const DEMO_NDS_COVER = makeRetroCoverSvg('#27303f', '#131820', '#cbd5e1', 'NDS');
const DEMO_AOTW_COVER = makeRetroCoverSvg('#3a2a14', '#1b1610', '#eec34e', 'AOTW');

const DEMO_BADGE_PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <rect width="64" height="64" fill="#181226"/>
    <rect x="4" y="4" width="56" height="56" fill="#231938"/>
    <circle cx="32" cy="28" r="15" fill="#166534" opacity="0.55"/>
    <circle cx="32" cy="28" r="11" fill="#22c55e"/>
    <circle cx="28" cy="24" r="4" fill="#bbf7d0"/>
    <rect x="12" y="38" width="16" height="10" rx="3" fill="none" stroke="#facc15" stroke-width="3"/>
    <rect x="36" y="38" width="16" height="10" rx="3" fill="none" stroke="#facc15" stroke-width="3"/>
    <line x1="28" y1="43" x2="36" y2="43" stroke="#facc15" stroke-width="3"/>
  </svg>`
)}`;

export class RetroHelperCoordinator {
  private readonly db: LocalDatabase;
  private readonly onSnapshotChange: (snapshot: RetroHelperSnapshot) => void;
  private readonly onEventEmit: (event: IslandEventPayload) => void;
  private readonly computePlacement: (dockEdge: DockEdge, anchorXRatio: number) => IslandPlacement;

  private emulatorInfo: ActiveEmulatorInfo | null = null;
  // Default to clean out-of-game mode so desktop startup never shows fake active game
  private demoScenario: DemoScenarioKey = 'idle_clean';
  private forceDemoMode = false;

  private lastSyncAt: number | null = null;
  private syncError: string | null = null;
  private liveActiveGame: ActiveGameState | null = null;
  private liveLastGame: LastPlayedGameSummary | null = null;
  private liveProfile: UserProfileSummary | null = null;
  private liveAwards: ProfileAwardItem[] = [];
  private liveAwardsCount = 0;
  private liveRecentAchievements: RecentAchievementItem[] = [];
  private liveIncompleteGames: IncompleteGameItem[] = [];
  private liveFavorites: FavoriteGameItem[] = [];
  private liveNews: NewsItem[] = [];
  private liveSuggestions: IdleSuggestionItem[] = [];

  private pollTimer: NodeJS.Timeout | null = null;
  private lastFeedFetchAt = 0;
  private alertedAreaKeys = new Set<string>();
  private syncInFlight = false;

  constructor(options: {
    db: LocalDatabase;
    onSnapshotChange: (snapshot: RetroHelperSnapshot) => void;
    onEventEmit: (event: IslandEventPayload) => void;
    computePlacement: (dockEdge: DockEdge, anchorXRatio: number) => IslandPlacement;
  }) {
    this.db = options.db;
    this.onSnapshotChange = options.onSnapshotChange;
    this.onEventEmit = options.onEventEmit;
    this.computePlacement = options.computePlacement;
  }

  public start(): void {
    this.scheduleNextPoll(800);
  }

  public stop(): void {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public updateEmulatorState(info: ActiveEmulatorInfo | null): void {
    const wasOpen = Boolean(this.emulatorInfo);
    const isOpen = Boolean(info);
    this.emulatorInfo = info;

    if (!isOpen) {
      this.alertedAreaKeys.clear();
    } else if (this.liveActiveGame && info) {
      this.liveActiveGame = {
        ...this.liveActiveGame,
        emulatorName: info.displayName,
        sessionMinutes: info.sessionMinutes,
      };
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

  public savePlacementSettings(dockEdge: DockEdge, anchorXRatio: number): RetroHelperSnapshot {
    const safeEdge: DockEdge = dockEdge === 'bottom' ? 'bottom' : 'top';
    const safeRatio = Math.min(1, Math.max(0, Number(anchorXRatio) || 0));
    this.db.setSetting(SETTING_DOCK_EDGE, safeEdge);
    this.db.setSetting(SETTING_ANCHOR_X, safeRatio.toFixed(4));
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

      saveCredentials(this.db, check.username, check.webApiKey);
      this.forceDemoMode = false;
      this.syncError = null;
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
    clearCredentials(this.db);
    this.forceDemoMode = false;
    this.demoScenario = 'idle_clean';
    this.liveActiveGame = null;
    this.liveLastGame = null;
    this.liveProfile = null;
    this.liveAwards = [];
    this.liveAwardsCount = 0;
    this.liveRecentAchievements = [];
    this.liveIncompleteGames = [];
    this.liveFavorites = [];
    this.lastSyncAt = null;
    this.syncError = null;
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public async syncNow(): Promise<RetroHelperSnapshot> {
    this.lastFeedFetchAt = 0;
    await this.syncLiveAccount();
    const snap = this.getSnapshot();
    this.onSnapshotChange(snap);
    return snap;
  }

  public markAllNewsRead(): RetroHelperSnapshot {
    const creds = loadCredentials(this.db);
    if (creds && !this.forceDemoMode) {
      this.db.markNewsIdsRead(this.liveNews.map((n) => n.id));
      this.liveNews = this.liveNews.map((n) => ({ ...n, unread: false }));
    } else if (this.demoScenario === 'idle_notif') {
      this.demoScenario = 'idle_clean';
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

  public triggerDemoEvent(kind: 'unlock' | 'missable', points: number): void {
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

    const payload: IslandEventPayload =
      kind === 'unlock'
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

    this.onEventEmit(payload);
  }

  public getSnapshot(): RetroHelperSnapshot {
    const creds = loadCredentials(this.db);
    const opacity = this.getOpacity();
    const dockEdge = this.getDockEdge();
    const anchorXRatio = this.getAnchorXRatio();
    const placement = this.computePlacement(dockEdge, anchorXRatio);

    if (!creds || this.forceDemoMode) {
      return this.buildDemoSnapshot(
        Boolean(creds),
        creds?.username ?? null,
        opacity,
        dockEdge,
        anchorXRatio,
        placement
      );
    }

    const isPlayingNow = Boolean(this.emulatorInfo) && Boolean(this.liveActiveGame);
    const unreadCount = this.liveNews.filter((n) => n.unread).length;

    return {
      account: {
        connected: true,
        username: creds.username,
        mode: 'live',
        lastSyncAt: this.lastSyncAt,
        syncError: this.syncError,
      },
      settings: { opacity, dockEdge, anchorXRatio },
      placement,
      isPlaying: isPlayingNow,
      unreadCount,
      activeGame: isPlayingNow ? this.liveActiveGame : null,
      lastGame: this.liveLastGame,
      profile: this.liveProfile,
      recentAchievements: this.liveRecentAchievements,
      incompleteGames: this.liveIncompleteGames,
      favorites: this.liveFavorites,
      news: this.liveNews.length > 0 ? this.liveNews : this.getDefaultCuratedNews(false),
      suggestions: this.liveSuggestions,
    };
  }

  private scheduleNextPoll(delayMs: number): void {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
    }
    this.pollTimer = setTimeout(async () => {
      await this.syncLiveAccount();
      const creds = loadCredentials(this.db);
      const isFast = Boolean(this.emulatorInfo);
      const nextDelay = !creds || this.forceDemoMode ? 45_000 : isFast ? 22_000 : 180_000;
      this.scheduleNextPoll(nextDelay);
    }, delayMs);
  }

  private async syncLiveAccount(): Promise<void> {
    if (this.syncInFlight || this.forceDemoMode) return;
    const creds = loadCredentials(this.db);
    if (!creds) return;

    this.syncInFlight = true;
    try {
      const auth: AuthObject = buildAuthorization({
        username: creds.username,
        webApiKey: creds.webApiKey,
      });

      const summary = await getUserSummary(auth, {
        username: creds.username,
        recentGamesCount: 10,
        recentAchievementsCount: 8,
      });

      // Strictly require an active local emulator process to treat the session as In-Game
      const isPlayingNow = Boolean(this.emulatorInfo);

      this.liveLastGame = this.extractLastPlayedGame(summary);
      this.liveProfile = this.extractUserProfile(creds.username, summary);
      this.liveRecentAchievements = this.extractRecentAchievements(summary);
      if (this.liveIncompleteGames.length === 0) { this.liveIncompleteGames = this.extractIncompleteGames(summary); }

      const targetGameId = summary.lastGameId || summary.recentlyPlayed?.[0]?.gameId;
      if (targetGameId && isPlayingNow) {
        const gameProgress = await getGameInfoAndUserProgress(auth, {
          gameId: targetGameId,
          username: creds.username,
        });

        this.liveActiveGame = this.processGameProgress(
          gameProgress,
          summary.richPresenceMsg,
          isPlayingNow
        );
      } else if (!isPlayingNow) {
        this.liveActiveGame = null;
      }

      // Refresh community news, awards & Want to Play list every 15 minutes
      if (Date.now() - this.lastFeedFetchAt > 15 * 60 * 1000 || this.liveNews.length === 0) {
        await this.refreshNewsAndSuggestions(auth, creds.username, summary);
        this.lastFeedFetchAt = Date.now();
      } else {
        this.liveSuggestions = this.buildSuggestionsFromSummary(summary, this.liveSuggestions);
      }

      this.lastSyncAt = Date.now();
      this.syncError = null;
      this.broadcastSnapshot();
    } catch (err) {
      this.syncError = this.sanitizeApiError(err);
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
        const days = this.daysSince(dateAwarded);
        const unlockedAtLabel =
          days === 0 ? 'Hoje' : days === 1 ? 'Ontem' : `há ${days}d`;

        const normalized = dateAwarded.includes('T')
          ? dateAwarded
          : `${dateAwarded.replace(' ', 'T')}Z`;
        const sortTs = Date.parse(normalized) || 0;

        flattened.push({
          id,
          title: String(ach.title ?? 'Conquista'),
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
      const totalAchievements = Number(award.numPossibleAchievements) || 0;
      if (earnedHardcore >= totalAchievements || earnedHardcore === 0) continue;

      const masteryPct = Math.round((earnedHardcore / totalAchievements) * 100);
      const remainingCount = totalAchievements - earnedHardcore;
      const daysIdle = this.daysSince(recent.lastPlayed);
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

    return list.slice(0, 6);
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
    const daysIdle = this.daysSince(recent?.lastPlayed);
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

    // 1. Tenta casar segmentos inteiros do Rich Presence (ex: "olrox's quarters", "black omen")
    const segments = rpNorm
      .split(/[·|\-/:()[\],]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 5 && !/^(lv|lvl|hp|mp|exp)\b/.test(s) && !/^\d+$/.test(s));

    for (const seg of segments) {
      if (!stopWords.has(seg) && targetNorm.includes(seg)) {
        return seg;
      }
    }

    // 2. Fallback por palavras-chave relevantes (>= 5 letras)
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

  private processGameProgress(
    gameProgress: Awaited<ReturnType<typeof getGameInfoAndUserProgress>>,
    richPresenceMsg: string | undefined,
    isPlayingNow: boolean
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
    const matchedTokenByAchId = new Map<number, string>();

    const mappedAchievements: AchievementItem[] = rawAchievements
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((ach) => {
        const id = Number(ach.id);
        const points = Number(ach.points) || 0;
        const tierInfo = getTrophyTierInfo(points);
        const unlockedHardcore = Boolean(ach.dateEarnedHardcore);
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
              id: `unlock-${gameId}-${id}-${Date.now()}`,
              kind: 'unlock',
              title: ach.title,
              description: ach.description,
              points,
              tier: tierInfo.tier,
              badgeUrl,
            });
          }
        } else if (isMissable) {
          missablesRemaining += 1;
          const areaToken = this.matchAchievementToArea(
            richPresenceMsg,
            ach.title,
            ach.description
          );
          if (areaToken) {
            matchesArea = true;
            areaMissablesCount += 1;
            matchedTokenByAchId.set(id, areaToken);
          }
        }

        const rarityPct =
          totalPlayers > 1
            ? Math.min(100, Math.max(1, Math.round(((ach.numAwardedHardcore ?? 0) / totalPlayers) * 100)))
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

    if (isPlayingNow && missablesRemaining > 0 && newlyUnlockedEvents.length === 0) {
      const areaMissable = unearnedSorted.find((a) => a.isMissable && a.matchesArea);
      const fallbackMissable = unearnedSorted.find((a) => a.isMissable);
      const targetMissable = areaMissable ?? fallbackMissable;

      if (targetMissable) {
        const areaToken = matchedTokenByAchId.get(targetMissable.id);
        const alertKey = areaToken ? `${gameId}:area:${areaToken}` : `${gameId}:session`;

        if (!this.alertedAreaKeys.has(alertKey)) {
          this.alertedAreaKeys.add(alertKey);
          this.onEventEmit({
            id: `missable-${gameId}-${targetMissable.id}-${Date.now()}`,
            kind: 'missable',
            title: targetMissable.title,
            description: areaToken
              ? `[Na área atual] ${targetMissable.description}`
              : targetMissable.description,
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
      emulatorName: this.emulatorInfo?.displayName ?? 'Emulador ativo',
      sessionMinutes: this.emulatorInfo?.sessionMinutes ?? 1,
      earnedHardcore,
      totalAchievements,
      masteryPct,
      pointsEarned,
      pointsTotal,
      pointsPct,
      missablesRemaining,
      areaMissablesCount,
      nextAchievements: unearnedSorted.slice(0, 12),
    };
  }

  private async refreshNewsAndSuggestions(
    auth: AuthObject,
    username: string,
    summary: Awaited<ReturnType<typeof getUserSummary>>
  ): Promise<void> {
    const newsItems: NewsItem[] = [];

    // 0. Profile Site Awards / Badges (todas, sem duplicar Beaten + Mastery do mesmo jogo)
    try {
      const awardsRes = await getUserAwards(auth, { username });
      const visible = awardsRes.visibleUserAwards ?? [];
      const dedupedByGame = new Map<string, (typeof visible)[number]>();

      for (const aw of visible) {
        const isGameAward =
          aw.awardType === 'Mastery/Completion' || aw.awardType === 'Game Beaten';
        const key = isGameAward
          ? `game-${aw.awardData}`
          : `other-${aw.awardType}-${aw.awardData}-${aw.awardDataExtra}`;

        const existing = dedupedByGame.get(key);
        if (!existing) {
          dedupedByGame.set(key, aw);
        } else if (
          aw.awardType === 'Mastery/Completion' &&
          existing.awardType !== 'Mastery/Completion'
        ) {
          dedupedByGame.set(key, aw);
        } else if (
          aw.awardType === existing.awardType &&
          Number(aw.awardDataExtra) > Number(existing.awardDataExtra)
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
        const days = this.daysSince(aw.awardedAt);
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
    } catch {
      // Optional awards endpoint
    }

    // 0.5. Todos os jogos incompletos do perfil (paginado)
    try {
      const allIncomplete: IncompleteGameItem[] = [];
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
          const earnedHardcore = Number(item.numAwardedHardcore) || 0;
          const totalAchievements = Number(item.maxPossible) || 0;
          if (totalAchievements <= 0 || earnedHardcore <= 0 || earnedHardcore >= totalAchievements) {
            continue;
          }

          const masteryPct = Math.round((earnedHardcore / totalAchievements) * 100);
          const remainingCount = totalAchievements - earnedHardcore;
          const daysIdle = this.daysSince(item.mostRecentAwardedDate ?? undefined);
          const lastPlayedLabel =
            daysIdle === 0
              ? 'Jogado hoje'
              : daysIdle === 1
                ? 'Jogado ontem'
                : `há ${daysIdle}d`;

          allIncomplete.push({
            gameId: Number(item.gameId),
            title: item.title,
            consoleName: item.consoleName,
            iconUrl: item.imageIcon ? `${RA_MEDIA_BASE}${item.imageIcon}` : DEMO_SNES_COVER,
            earnedHardcore,
            totalAchievements,
            masteryPct,
            remainingCount,
            lastPlayedLabel,
            url: `https://retroachievements.org/game/${item.gameId}`,
          });
        }

        offset += results.length;
        if (results.length < pageSize) break;
      }

      if (allIncomplete.length > 0) {
        this.liveIncompleteGames = allIncomplete.sort((a, b) => b.masteryPct - a.masteryPct);
      }
    } catch {
      // Fallback já preenchido por extractIncompleteGames(summary)
    }

    // 1. Achievement of the Week
    try {
      const aotw = await getAchievementOfTheWeek(auth);
      if (aotw?.achievement?.id && aotw?.game?.title) {
        const newsId = `aotw-${aotw.achievement.id}-${aotw.startAt ?? ''}`;
        const badgeIcon = aotw.achievement.badgeName
          ? `${RA_MEDIA_BASE}/Badge/${aotw.achievement.badgeName}.png`
          : aotw.achievement.badgeUrl || DEMO_AOTW_COVER;
        newsItems.push({
          id: newsId,
          title: `AoTW: ${aotw.game.title}`,
          consoleName: aotw.console?.title ?? 'RA',
          tag: 'Evento semanal',
          tagTone: 'amber',
          iconUrl: badgeIcon,
          url: `https://retroachievements.org/game/${aotw.game.id}`,
          summary: `Desafio "${aotw.achievement.title}" (${aotw.achievement.points} pts) — ${aotw.achievement.description} · ${aotw.unlocksCount ?? 0} jogadores já desbloquearam.`,
          unread: !this.db.isNewsRead(newsId),
        });
      }
    } catch {
      // Optional feed endpoint
    }

    // 2. Newly launched official sets & revisions (até 16)
    try {
      const completedClaims = await getClaims(auth, { claimKind: 'completed' });
      for (const claim of completedClaims.slice(0, 16)) {
        const isRevision = Number(claim.setType) === 1;
        const newsId = `claim-done-${claim.id}-${claim.updated}`;
        const iconUrl = claim.gameIcon
          ? `${RA_MEDIA_BASE}${claim.gameIcon}`
          : DEMO_SNES_COVER;
        newsItems.push({
          id: newsId,
          title: claim.gameTitle,
          consoleName: claim.consoleName,
          tag: isRevision ? 'Set revisado' : 'Novo set',
          tagTone: isRevision ? 'amber' : 'accent',
          iconUrl,
          url: `https://retroachievements.org/game/${claim.gameId}`,
          summary: isRevision
            ? `Revisão oficial publicada por ${claim.user} para ${claim.consoleName}. Confira as novas conquistas no RA.`
            : `Novo set oficial publicado por ${claim.user} para ${claim.consoleName}, já disponível no modo Hardcore.`,
          unread: !this.db.isNewsRead(newsId),
        });
      }
    } catch {
      // Optional feed endpoint
    }

    // 3. Sets currently in active development (até 10)
    try {
      const activeClaims = await getActiveClaims(auth);
      for (const claim of activeClaims.slice(0, 10)) {
        const newsId = `claim-wip-${claim.id}`;
        const iconUrl = claim.gameIcon
          ? `${RA_MEDIA_BASE}${claim.gameIcon}`
          : DEMO_PS2_COVER;
        const isRev = Number(claim.setType) === 1;
        newsItems.push({
          id: newsId,
          title: claim.gameTitle,
          consoleName: claim.consoleName,
          tag: isRev ? 'Revisão futura' : 'Em desenvolvimento',
          tagTone: 'amber',
          iconUrl,
          url: `https://retroachievements.org/game/${claim.gameId}`,
          summary: `${claim.user} está trabalhando ${isRev ? 'na revisão do set' : 'em um novo set de conquistas'} para ${claim.consoleName}.`,
          unread: false,
        });
      }
    } catch {
      // Optional feed endpoint
    }

    // 4. Recent Community Masteries (até 8)
    try {
      const recentAwards = await getRecentGameAwards(auth, {
        count: 10,
        desiredAwardKinds: ['mastered'],
      });
      for (const award of (recentAwards.results ?? []).slice(0, 8)) {
        const newsId = `award-${award.gameId}-${award.user}-${award.awardDate}`;
        newsItems.push({
          id: newsId,
          title: award.gameTitle,
          consoleName: award.consoleName,
          tag: 'Mastery RA',
          tagTone: 'accent',
          iconUrl: makeRetroCoverSvg('#1e332a', '#121a18', '#52e09d', award.consoleName),
          url: `https://retroachievements.org/game/${award.gameId}`,
          summary: `${award.user} acabou de conquistar 100% de Mastery Hardcore em ${award.gameTitle} (${award.consoleName}).`,
          unread: false,
        });
      }
    } catch {
      // Optional feed endpoint
    }

    this.liveNews = newsItems.slice(0, 35);

    // 5. Want to Play (Favoritos - puxa todos os jogos da lista com paginação) + Suggestions
    const wantSuggestions: IdleSuggestionItem[] = [];
    const favoriteItems: FavoriteGameItem[] = [];
    try {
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

          if (wantSuggestions.length < 4) {
            wantSuggestions.push({
              id: `wtp-${item.id}`,
              gameId: Number(item.id),
              title: item.title,
              consoleName: item.consoleName,
              iconUrl,
              rightLabel: `${item.achievementsPublished} conquistas`,
              rightTone: 'muted',
              url: `https://retroachievements.org/game/${item.id}`,
              detail: `Na sua lista Quero Jogar (${item.pointsTotal} pts disponíveis no modo Hardcore).`,
            });
          }
        }

        offset += pageResults.length;
        if (pageResults.length < pageSize) break;
      }
    } catch {
      // Want to Play may be empty
    }

    this.liveFavorites = favoriteItems;
    this.liveSuggestions = this.buildSuggestionsFromSummary(summary, wantSuggestions);
  }

  private buildSuggestionsFromSummary(
    summary: Awaited<ReturnType<typeof getUserSummary>>,
    backlogExtras: IdleSuggestionItem[]
  ): IdleSuggestionItem[] {
    const resumeItems: IdleSuggestionItem[] = [];

    for (const recent of summary.recentlyPlayed ?? []) {
      const award = summary.awarded?.[String(recent.gameId) as `${number}`];
      if (!award || !award.numPossibleAchievements) continue;

      const earned = Number(award.numAchievedHardcore) || 0;
      const total = Number(award.numPossibleAchievements) || 0;
      if (earned >= total || earned === 0) continue;

      const pct = Math.round((earned / total) * 100);
      const remaining = total - earned;
      const daysIdle = this.daysSince(recent.lastPlayed);
      const idleLabel =
        daysIdle > 0 ? `Parado há ${daysIdle}d.` : 'Jogado recentemente.';

      resumeItems.push({
        id: `resume-${recent.gameId}`,
        gameId: Number(recent.gameId),
        title: recent.title,
        consoleName: recent.consoleName,
        iconUrl: recent.imageIcon ? `${RA_MEDIA_BASE}${recent.imageIcon}` : DEMO_SNES_COVER,
        rightLabel: `${pct}% masterizado`,
        rightTone: 'accent',
        url: `https://retroachievements.org/game/${recent.gameId}`,
        detail: `${earned} de ${total} conquistas concluídas (faltam ${remaining} p/ Mastery). ${idleLabel}`,
      });

      if (resumeItems.length >= 4) break;
    }

    const existingIds = new Set(resumeItems.map((i) => i.gameId));
    const filteredExtras = backlogExtras.filter(
      (i) => i.id.startsWith('wtp-') && !existingIds.has(i.gameId)
    );

    return [...resumeItems, ...filteredExtras].slice(0, 6);
  }

  private getDefaultCuratedNews(hasNotif: boolean): NewsItem[] {
    return [
      {
        id: 'curated-news-1',
        title: 'Achievement of the Week — Desafio Semanal',
        consoleName: 'SNES',
        tag: 'Evento semanal',
        tagTone: 'amber',
        iconUrl: DEMO_AOTW_COVER,
        url: 'https://retroachievements.org',
        summary: 'Complete a conquista semanal em destaque no modo Hardcore para somar pontos no ranking anual do RetroAchievements.',
        unread: hasNotif,
      },
      {
        id: 'curated-news-2',
        title: 'Shadow Hearts: Covenant',
        consoleName: 'PS2',
        tag: 'Novo set',
        tagTone: 'accent',
        iconUrl: DEMO_PS2_COVER,
        url: 'https://retroachievements.org/system/21-playstation-2/games',
        summary: 'Set oficial disponível com 68 conquistas (640 pts) cobrindo chefes opcionais, Judgment Ring perfeito e Solomon Key.',
        unread: hasNotif,
      },
      {
        id: 'curated-news-3',
        title: 'Suporte GameCube & Wii via Dolphin',
        consoleName: 'GCN',
        tag: 'Ecossistema RA',
        tagTone: 'accent',
        iconUrl: DEMO_GCN_COVER,
        url: 'https://retroachievements.org/download.php',
        summary: 'Centenas de sets de GameCube já contam com Rich Presence e Leaderboards nativos diretamente nas builds recentes do Dolphin.',
        unread: false,
      },
      {
        id: 'curated-news-4',
        title: 'Metroid: Zero Mission',
        consoleName: 'GBA',
        tag: 'Set revisado',
        tagTone: 'amber',
        iconUrl: DEMO_GBA_COVER,
        url: 'https://retroachievements.org/game/669',
        summary: 'Revisão do set adicionou desafios de Low% Speedrun em Hardcore e reorganizou alertas de conquistas perdíveis.',
        unread: false,
      },
      {
        id: 'curated-news-5',
        title: 'Skies of Arcadia',
        consoleName: 'Dreamcast',
        tag: 'Novo set',
        tagTone: 'accent',
        iconUrl: DEMO_DC_COVER,
        url: 'https://retroachievements.org/system/40-dreamcast/games',
        summary: 'Set completo para Dreamcast via Flycast com conquistas para todas as descobertas do mapa, tripulação e batalhas navais.',
        unread: false,
      },
      {
        id: 'curated-news-6',
        title: 'Castlevania: Order of Ecclesia',
        consoleName: 'Nintendo DS',
        tag: 'Destaque HC',
        tagTone: 'accent',
        iconUrl: DEMO_NDS_COVER,
        url: 'https://retroachievements.org/system/18-nintendo-ds/games',
        summary: 'Medalhas de Boss Rush, Hard Mode Lv. 1 Cap e todos os glifos de Shanoa compatíveis com melonDS e RetroArch.',
        unread: false,
      },
      {
        id: 'curated-news-7',
        title: 'Chrono Trigger — Subsets & Eventos',
        consoleName: 'SNES',
        tag: 'Comunidade',
        tagTone: 'amber',
        iconUrl: DEMO_SNES_COVER,
        url: 'https://retroachievements.org/game/319',
        summary: 'Novos subsets de desafios temáticos e placares de tempo para os 13 finais clássicos do RPG no Super Nintendo.',
        unread: false,
      },
      {
        id: 'curated-news-8',
        title: 'Challenge League & Eventos Mensais RA',
        consoleName: 'RA',
        tag: 'Evento ativo',
        tagTone: 'amber',
        iconUrl: DEMO_SOTN_COVER,
        url: 'https://retroachievements.org',
        summary: 'Participe dos eventos mensais da comunidade como RA Roulette, Bounty Hunters e maratonas de consoles clássicos.',
        unread: false,
      },
    ];
  }

  private buildDemoSnapshot(
    hasSavedCreds: boolean,
    savedUsername: string | null,
    opacity: number,
    dockEdge: DockEdge,
    anchorXRatio: number,
    placement: IslandPlacement
  ): RetroHelperSnapshot {
    // Only show demo in-game state when explicitly triggered via Demo Scenario menu
    const isPlaying =
      this.forceDemoMode &&
      (this.demoScenario === 'playing_long' || this.demoScenario === 'playing_short');
    const isShort = this.demoScenario === 'playing_short';
    const hasNotif = this.forceDemoMode && this.demoScenario === 'idle_notif';

    const activeGame: ActiveGameState = isShort
      ? {
          gameId: 319,
          title: 'Chrono Trigger',
          consoleName: 'SNES',
          coverUrl: DEMO_SNES_COVER,
          richPresence: 'Black Omen · Crono Lv. 54',
          emulatorName: this.emulatorInfo?.displayName ?? 'RetroArch',
          sessionMinutes: this.emulatorInfo?.sessionMinutes ?? 75,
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
          emulatorName: this.emulatorInfo?.displayName ?? 'DuckStation',
          sessionMinutes: this.emulatorInfo?.sessionMinutes ?? 42,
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

    const news = this.getDefaultCuratedNews(hasNotif);

    const suggestions: IdleSuggestionItem[] = this.forceDemoMode
      ? [
          {
            id: 'demo-sug-1',
            gameId: 319,
            title: 'Chrono Trigger',
            consoleName: 'SNES',
            iconUrl: DEMO_SNES_COVER,
            rightLabel: '89% masterizado',
            rightTone: 'accent',
            url: 'https://retroachievements.org/game/319',
            detail: '40 de 45 conquistas concluídas (faltam só 5 p/ Mastery). Parado há 11 dias.',
          },
          {
            id: 'demo-sug-2',
            gameId: 11267,
            title: 'Parasite Eve',
            consoleName: 'PS1',
            iconUrl: DEMO_SOTN_COVER,
            rightLabel: '54% fecham · ~9h',
            rightTone: 'muted',
            url: 'https://retroachievements.org/game/11267',
            detail: 'No seu Quero Jogar. Set curto com alta taxa de Mastery (54%).',
          },
        ]
      : [];

    return {
      account: {
        connected: hasSavedCreds,
        username: savedUsername,
        mode: 'demo',
        lastSyncAt: null,
        syncError: null,
      },
      settings: { opacity, dockEdge, anchorXRatio },
      placement,
      isPlaying,
      unreadCount: !isPlaying && hasNotif ? 2 : 0,
      activeGame: isPlaying ? activeGame : null,
      lastGame: null,
      profile: null,
      recentAchievements: [],
      incompleteGames: [],
      favorites: [],
      news,
      suggestions,
    };
  }

  private broadcastSnapshot(): void {
    this.onSnapshotChange(this.getSnapshot());
  }

  private daysSince(ts: string | undefined): number {
    if (!ts) return 0;
    const normalized = ts.includes('T') ? ts : `${ts.replace(' ', 'T')}Z`;
    const parsed = Date.parse(normalized);
    if (Number.isNaN(parsed)) return 0;
    return Math.max(0, Math.floor((Date.now() - parsed) / 86_400_000));
  }

  private sanitizeApiError(err: unknown): string {
    const raw = err instanceof Error ? err.message : 'Falha na comunicação com o RetroAchievements.';
    const redacted = raw.replace(/([?&]y=)[^&\s]+/gi, '$1[REDACTED]');
    if (/401|403|unauthorized|invalid api key/i.test(redacted)) {
      return 'Usuário ou Web API Key recusados pelo RetroAchievements. Confira seus dados em Settings no site.';
    }
    if (/fetch|network|timeout|enotfound/i.test(redacted)) {
      return 'Sem conexão com o servidor do RetroAchievements no momento.';
    }
    return 'Não foi possível consultar a API do RetroAchievements. Verifique usuário e Web API Key.';
  }
}