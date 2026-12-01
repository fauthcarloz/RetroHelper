import {
  buildAuthorization,
  getAchievementOfTheWeek,
  getClaims,
  getGameInfoAndUserProgress,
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
  IdleSuggestionItem,
  IslandEventPayload,
  NewsItem,
  RetroHelperSnapshot,
} from '../../src/shared/types';

const RA_MEDIA_BASE = 'https://media.retroachievements.org';
const SETTING_OPACITY = 'ui_opacity';

const DEMO_SOTN_COVER = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <rect width="120" height="120" fill="#252030"/>
    <circle cx="82" cy="34" r="16" fill="#eceee9" opacity="0.9"/>
    <path d="M10 120 L10 68 L24 50 L32 68 L44 38 L56 62 L68 34 L78 64 L92 56 L110 76 L110 120 Z" fill="#141817"/>
  </svg>`
)}`;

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

  private emulatorInfo: ActiveEmulatorInfo | null = null;
  private demoScenario: DemoScenarioKey = 'playing_long';
  private forceDemoMode = false;

  private lastSyncAt: number | null = null;
  private syncError: string | null = null;
  private liveIsPlaying = false;
  private liveActiveGame: ActiveGameState | null = null;
  private liveNews: NewsItem[] = [];
  private liveSuggestions: IdleSuggestionItem[] = [];

  private pollTimer: NodeJS.Timeout | null = null;
  private lastFeedFetchAt = 0;
  private alertedSessionGameIds = new Set<number>();
  private syncInFlight = false;

  constructor(options: {
    db: LocalDatabase;
    onSnapshotChange: (snapshot: RetroHelperSnapshot) => void;
    onEventEmit: (event: IslandEventPayload) => void;
  }) {
    this.db = options.db;
    this.onSnapshotChange = options.onSnapshotChange;
    this.onEventEmit = options.onEventEmit;
  }

  public start(): void {
    this.scheduleNextPoll(1500);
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
      this.alertedSessionGameIds.clear();
    }

    if (this.liveActiveGame && info) {
      this.liveActiveGame = {
        ...this.liveActiveGame,
        emulatorName: info.displayName,
        sessionMinutes: info.sessionMinutes,
      };
    }

    if (wasOpen !== isOpen) {
      this.scheduleNextPoll(800);
    }

    this.broadcastSnapshot();
  }

  public getOpacity(): number {
    const raw = this.db.getSetting(SETTING_OPACITY);
    const parsed = raw ? Number(raw) : 0.84;
    if (!Number.isFinite(parsed)) return 0.84;
    return Math.min(0.96, Math.max(0.45, parsed));
  }

  public setOpacity(opacity: number): RetroHelperSnapshot {
    const clamped = Math.min(0.96, Math.max(0.45, Number(opacity) || 0.84));
    this.db.setSetting(SETTING_OPACITY, clamped.toFixed(2));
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

      // Verify credentials with a lightweight summary call before saving
      await getUserSummary(auth, {
        username: check.username,
        recentGamesCount: 3,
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
    this.liveActiveGame = null;
    this.liveIsPlaying = false;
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

    if (!creds || this.forceDemoMode) {
      return this.buildDemoSnapshot(Boolean(creds), creds?.username ?? null, opacity);
    }

    const unreadCount = this.liveNews.filter((n) => n.unread).length;

    return {
      account: {
        connected: true,
        username: creds.username,
        mode: 'live',
        lastSyncAt: this.lastSyncAt,
        syncError: this.syncError,
      },
      settings: { opacity },
      isPlaying: this.liveIsPlaying,
      unreadCount,
      activeGame: this.liveIsPlaying ? this.liveActiveGame : null,
      news: this.liveNews,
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
      const isFast = Boolean(this.emulatorInfo) || this.liveIsPlaying;
      const nextDelay = !creds || this.forceDemoMode ? 30_000 : isFast ? 25_000 : 180_000;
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
        recentGamesCount: 5,
        recentAchievementsCount: 8,
      });

      const recentActivityActive = this.isRecentTimestamp(
        summary.lastActivity?.lastupdate,
        8 * 60 * 1000
      );
      const isPlayingNow = Boolean(this.emulatorInfo) || recentActivityActive;
      this.liveIsPlaying = isPlayingNow;

      const targetGameId = summary.lastGameId || summary.recentlyPlayed?.[0]?.gameId;
      if (targetGameId) {
        const gameProgress = await getGameInfoAndUserProgress(auth, {
          gameId: targetGameId,
          username: creds.username,
        });

        this.liveActiveGame = this.processGameProgress(
          gameProgress,
          summary.richPresenceMsg,
          isPlayingNow
        );
      }

      // Refresh community news & Want to Play list every 15 minutes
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

    const alreadySeeded = this.db.isGameSeeded(gameId);
    const seenIds = this.db.getSeenAchievements(gameId);
    const newlyUnlockedEvents: IslandEventPayload[] = [];

    const mappedAchievements: AchievementItem[] = rawAchievements
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((ach) => {
        const id = Number(ach.id);
        const points = Number(ach.points) || 0;
        const tierInfo = getTrophyTierInfo(points);
        const unlockedHardcore = Boolean(ach.dateEarnedHardcore);
        const isMissable = ach.type === 'missable';
        const badgeUrl = `${RA_MEDIA_BASE}/Badge/${ach.badgeName}.png`;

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
        if (a.isMissable !== b.isMissable) return a.isMissable ? -1 : 1;
        return 0;
      });

    // Preventive Missable Alert once per active game session
    if (
      isPlayingNow &&
      missablesRemaining > 0 &&
      !this.alertedSessionGameIds.has(gameId) &&
      newlyUnlockedEvents.length === 0
    ) {
      const firstMissable = unearnedSorted.find((a) => a.isMissable);
      if (firstMissable) {
        this.alertedSessionGameIds.add(gameId);
        this.onEventEmit({
          id: `missable-${gameId}-${firstMissable.id}-${Date.now()}`,
          kind: 'missable',
          title: firstMissable.title,
          description: firstMissable.description,
          points: firstMissable.points,
          tier: firstMissable.tier,
          badgeUrl: firstMissable.badgeUrl,
        });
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
      emulatorName: this.emulatorInfo?.displayName ?? 'Via API RA',
      sessionMinutes: this.emulatorInfo?.sessionMinutes ?? 1,
      earnedHardcore,
      totalAchievements,
      masteryPct,
      pointsEarned,
      pointsTotal,
      pointsPct,
      missablesRemaining,
      nextAchievements: unearnedSorted.slice(0, 6),
    };
  }

  private async refreshNewsAndSuggestions(
    auth: AuthObject,
    username: string,
    summary: Awaited<ReturnType<typeof getUserSummary>>
  ): Promise<void> {
    const newsItems: NewsItem[] = [];

    // 1. Achievement of the Week
    try {
      const aotw = await getAchievementOfTheWeek(auth);
      if (aotw?.achievement?.id && aotw?.game?.title) {
        const newsId = `aotw-${aotw.achievement.id}-${aotw.startAt ?? ''}`;
        newsItems.push({
          id: newsId,
          title: `AoTW: ${aotw.game.title} (${aotw.console?.title ?? 'RA'})`,
          tag: 'Evento ativo',
          tagTone: 'amber',
          summary: `${aotw.achievement.title} — ${aotw.achievement.description} (${aotw.achievement.points} pts).`,
          unread: !this.db.isNewsRead(newsId),
        });
      }
    } catch {
      // Optional feed endpoint
    }

    // 2. Recently completed official sets / revisions
    try {
      const completedClaims = await getClaims(auth, { claimKind: 'completed' });
      for (const claim of completedClaims.slice(0, 3)) {
        const isRevision = Number(claim.setType) === 1;
        const newsId = `claim-${claim.id}-${claim.updated}`;
        newsItems.push({
          id: newsId,
          title: `${claim.gameTitle} (${claim.consoleName})`,
          tag: isRevision ? 'Revisão' : 'Novo set',
          tagTone: isRevision ? 'amber' : 'accent',
          summary: isRevision
            ? `Set revisado recentemente por ${claim.user} para ${claim.consoleName}.`
            : `Novo set oficial publicado por ${claim.user} para ${claim.consoleName}.`,
          unread: !this.db.isNewsRead(newsId),
        });
      }
    } catch {
      // Optional feed endpoint
    }

    this.liveNews = newsItems.slice(0, 4);

    // 3. Suggestions: Unfinished recent games + Want to Play backlog
    const wantSuggestions: IdleSuggestionItem[] = [];
    try {
      const wantList = await getUserWantToPlayList(auth, {
        username,
        count: 6,
      });
      for (const item of wantList.results ?? []) {
        if (wantSuggestions.length >= 2) break;
        wantSuggestions.push({
          id: `wtp-${item.id}`,
          gameId: Number(item.id),
          title: item.title,
          consoleName: item.consoleName,
          rightLabel: `${item.achievementsPublished} conquistas`,
          rightTone: 'muted',
          detail: `Na sua lista Quero Jogar (${item.pointsTotal} pts disponíveis no modo Hardcore).`,
        });
      }
    } catch {
      // Want to Play may be empty
    }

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
        rightLabel: `${pct}% masterizado`,
        rightTone: 'accent',
        detail: `${earned} de ${total} conquistas concluídas (faltam ${remaining} p/ Mastery). ${idleLabel}`,
      });

      if (resumeItems.length >= 2) break;
    }

    const existingIds = new Set(resumeItems.map((i) => i.gameId));
    const filteredExtras = backlogExtras.filter(
      (i) => i.id.startsWith('wtp-') && !existingIds.has(i.gameId)
    );

    return [...resumeItems, ...filteredExtras].slice(0, 4);
  }

  private buildDemoSnapshot(
    hasSavedCreds: boolean,
    savedUsername: string | null,
    opacity: number
  ): RetroHelperSnapshot {
    const isPlaying =
      this.demoScenario === 'playing_long' || this.demoScenario === 'playing_short';
    const isShort = this.demoScenario === 'playing_short';
    const hasNotif = this.demoScenario === 'idle_notif';

    const activeGame: ActiveGameState = isShort
      ? {
          gameId: 319,
          title: 'Chrono Trigger',
          consoleName: 'SNES',
          coverUrl: DEMO_SOTN_COVER,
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

    const news: NewsItem[] = [
      {
        id: 'demo-news-1',
        title: 'Shadow Hearts: Covenant (PS2)',
        tag: 'Novo set',
        tagTone: 'accent',
        summary: 'Set oficial lançado hoje com 68 conquistas (640 pts) para PlayStation 2.',
        unread: hasNotif,
      },
      {
        id: 'demo-news-2',
        title: 'Achievement of the Week',
        tag: 'Evento ativo',
        tagTone: 'amber',
        summary: 'Desafio semanal em Super Mario World (SNES) disponível até domingo.',
        unread: hasNotif,
      },
    ];

    const suggestions: IdleSuggestionItem[] = [
      {
        id: 'demo-sug-1',
        gameId: 319,
        title: 'Chrono Trigger',
        consoleName: 'SNES',
        rightLabel: '89% masterizado',
        rightTone: 'accent',
        detail: '40 de 45 conquistas concluídas (faltam só 5 p/ Mastery). Parado há 11 dias.',
      },
      {
        id: 'demo-sug-2',
        gameId: 11267,
        title: 'Parasite Eve',
        consoleName: 'PS1',
        rightLabel: '54% fecham · ~9h',
        rightTone: 'muted',
        detail: 'No seu Quero Jogar (0% iniciado). Set curto com alta taxa de Mastery (54%).',
      },
    ];

    return {
      account: {
        connected: hasSavedCreds,
        username: savedUsername,
        mode: 'demo',
        lastSyncAt: null,
        syncError: null,
      },
      settings: { opacity },
      isPlaying,
      unreadCount: !isPlaying && hasNotif ? 2 : 0,
      activeGame: isPlaying ? activeGame : null,
      news,
      suggestions,
    };
  }

  private broadcastSnapshot(): void {
    this.onSnapshotChange(this.getSnapshot());
  }

  private isRecentTimestamp(ts: string | undefined, maxAgeMs: number): boolean {
    if (!ts) return false;
    const normalized = ts.includes('T') ? ts : `${ts.replace(' ', 'T')}Z`;
    const parsed = Date.parse(normalized);
    if (Number.isNaN(parsed)) return false;
    return Math.abs(Date.now() - parsed) <= maxAgeMs;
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
    // Redact any query string parameters like y=<webApiKey>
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
