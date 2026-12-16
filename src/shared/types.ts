export type TrophyTier = 'bronze' | 'silver' | 'gold' | 'diamond';

export type DockEdge = 'top' | 'bottom';

export interface AchievementItem {
  id: number;
  title: string;
  description: string;
  points: number;
  tier: TrophyTier;
  badgeUrl: string;
  isMissable: boolean;
  matchesArea?: boolean;
  unlockedHardcore: boolean;
  unlockedSoftcoreOnly?: boolean;
  rarityPct: number | null;
}

export interface ActiveGameState {
  gameId: number;
  title: string;
  consoleName: string;
  coverUrl: string;
  richPresence: string;
  emulatorName: string | null;
  isRemoteSession?: boolean;
  sessionMinutes: number;
  earnedHardcore: number;
  totalAchievements: number;
  masteryPct: number;
  pointsEarned: number;
  pointsTotal: number;
  pointsPct: number;
  missablesRemaining: number;
  areaMissablesCount?: number;
  nextAchievements: AchievementItem[];
}

export interface LastPlayedGameSummary {
  gameId: number;
  title: string;
  consoleName: string;
  coverUrl: string;
  earnedHardcore: number;
  totalAchievements: number;
  masteryPct: number;
  lastPlayedLabel: string;
}

export interface ProfileAwardItem {
  id: string;
  title: string;
  awardType: string;
  isHardcore?: boolean;
  iconUrl: string;
  consoleName?: string;
  awardedAtLabel?: string;
  url?: string;
}

export interface UserProfileSummary {
  username: string;
  avatarUrl: string;
  totalPoints: number;
  totalSoftcorePoints: number;
  rank: number | null;
  totalRanked: number | null;
  motto: string | null;
  awardsCount: number;
  awards: ProfileAwardItem[];
}

export interface RecentAchievementItem {
  id: number;
  title: string;
  description?: string;
  gameId: number;
  gameTitle: string;
  consoleName: string;
  points: number;
  tier: TrophyTier;
  badgeUrl: string;
  unlockedAtLabel: string;
  isHardcore: boolean;
  url?: string;
}

export interface IncompleteGameItem {
  gameId: number;
  title: string;
  consoleName: string;
  iconUrl: string;
  earnedHardcore: number;
  totalAchievements: number;
  masteryPct: number;
  remainingCount: number;
  lastPlayedLabel: string;
  url?: string;
}

export interface FavoriteGameItem {
  gameId: number;
  title: string;
  consoleName: string;
  iconUrl: string;
  totalAchievements: number;
  pointsTotal: number;
  url?: string;
}

export type NewsSection = 'official' | 'new_sets' | 'played_revisions' | 'favorite_wip';

export interface NewsItem {
  id: string;
  title: string;
  consoleName: string;
  tag: string;
  tagTone: 'accent' | 'amber';
  iconUrl: string;
  summary: string;
  unread: boolean;
  url?: string;
  // Novos campos estruturados da aba Novidades
  section?: NewsSection;
  developer?: string;
  dateLabel?: string;
  sortTs?: number;
  achievementsCount?: number | null;
  pointsTotal?: number | null;
  statusLabel?: string;
  isRevision?: boolean;
}

export interface IslandEventPayload {
  id: string;
  kind: 'unlock' | 'missable' | 'radar_unavailable' | 'borderless_tip';
  title: string;
  description: string;
  points: number;
  tier: TrophyTier;
  badgeUrl: string;
}

export interface AccountStatus {
  connected: boolean;
  username: string | null;
  mode: 'live' | 'demo';
  lastSyncAt: number | null;
  syncError: string | null;
}

export interface PlaySessionItem {
  id: number;
  gameId: number;
  gameTitle: string;
  consoleName: string;
  source: 'local' | 'remote';
  startedAt: number;
  endedAt: number;
  durationMinutes: number;
  achievementsEarned: number;
}

export interface PlaytimeStats {
  totalMinutes: number;
  weekMinutes: number;
  sessionsCount: number;
  recentSessions: PlaySessionItem[];
}

export interface IslandPlacement {
  dockEdge: DockEdge;
  anchorXRatio: number;
  displayId: number | null;
  localLeftCollapsedIdle: number;
  localLeftCollapsedPlaying: number;
  localLeftExpanded: number;
}

export interface AppSettings {
  opacity: number;
  dockEdge: DockEdge;
  anchorXRatio: number;
  displayId: number | null;
}

export type SoundSlot = 'unlockCommon' | 'unlockDiamond' | 'missable';

export interface SoundSettings {
  enabled: boolean;
  volume: number;
  fileNames: Record<SoundSlot, string | null>;
}

export interface SoundState {
  settings: SoundSettings;
  dataUrls: Partial<Record<SoundSlot, string>>;
}

export interface RetroHelperSnapshot {
  account: AccountStatus;
  settings: AppSettings;
  placement: IslandPlacement;
  isPlaying: boolean;
  detectedEmulator?: {
    displayName: string;
    gameTitle: string;
  } | null;
  unreadCount: number;
  activeGame: ActiveGameState | null;
  lastGame: LastPlayedGameSummary | null;
  profile: UserProfileSummary | null;
  recentAchievements: RecentAchievementItem[];
  incompleteGames: IncompleteGameItem[];
  favorites: FavoriteGameItem[];
  news: NewsItem[];
  pinnedGameIds: number[];
  playStats: PlaytimeStats;
}

export type DemoScenarioKey = 'playing_long' | 'playing_short' | 'idle_notif' | 'idle_clean';

export interface ConnectAccountPayload {
  username: string;
  webApiKey: string;
}

export interface ConnectAccountResult {
  ok: boolean;
  error?: string;
  snapshot?: RetroHelperSnapshot;
}

export interface ExeGeneratorResult {
  ok: boolean;
  error?: string;
}

export interface RetroHelperBridge {
  getSnapshot: () => Promise<RetroHelperSnapshot>;
  connectAccount: (payload: ConnectAccountPayload) => Promise<ConnectAccountResult>;
  disconnectAccount: () => Promise<RetroHelperSnapshot>;
  syncNow: () => Promise<RetroHelperSnapshot>;
  markNewsRead: () => Promise<RetroHelperSnapshot>;
  togglePinGame: (gameId: number) => Promise<RetroHelperSnapshot>;
  migratePinnedGames: (gameIds: number[]) => Promise<RetroHelperSnapshot>;
  updateOpacity: (opacity: number) => Promise<RetroHelperSnapshot>;
  getOpenAtLogin: () => Promise<boolean>;
  setOpenAtLogin: (enabled: boolean) => Promise<boolean>;
  getSoundState: () => Promise<SoundState>;
  pickSoundFile: (slot: SoundSlot) => Promise<SoundState>;
  clearSoundFile: (slot: SoundSlot) => Promise<SoundState>;
  setSoundEnabled: (enabled: boolean) => Promise<SoundState>;
  setSoundVolume: (volume: number) => Promise<SoundState>;
  getGameSynopsis: (title: string, consoleName?: string) => Promise<string | null>;
  launchExeGenerator: () => Promise<ExeGeneratorResult>;
  setDemoScenario: (scenario: DemoScenarioKey) => Promise<RetroHelperSnapshot>;
  triggerDemoEvent: (
    kind: IslandEventPayload['kind'],
    points: number
  ) => Promise<void>;
  setOverlayInteractive: (interactive: boolean) => void;
  focusOverlay: () => void;
  blurOverlay: () => void;
  startWindowDrag: (pointerOffsetFromIslandCenterX: number) => void;
  endWindowDrag: () => void;
  openExternalUrl: (url: string) => void;
  onSnapshot: (callback: (snapshot: RetroHelperSnapshot) => void) => () => void;
  onPlacementChange: (callback: (placement: IslandPlacement) => void) => () => void;
  onIslandEvent: (callback: (event: IslandEventPayload) => void) => () => void;
  onCollapseRequest: (callback: () => void) => () => void;
  onExpandRequest: (callback: (openSettings?: boolean) => void) => () => void;
  onToggleExpandRequest: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    retroHelper: RetroHelperBridge;
  }
}