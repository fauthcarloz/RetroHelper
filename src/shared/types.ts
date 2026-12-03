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
  rarityPct: number | null;
}

export interface ActiveGameState {
  gameId: number;
  title: string;
  consoleName: string;
  coverUrl: string;
  richPresence: string;
  emulatorName: string | null;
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

export interface NewsItem {
  id: string;
  title: string;
  tag: string;
  tagTone: 'accent' | 'amber';
  summary: string;
  iconUrl: string;
  consoleName?: string;
  url?: string;
  unread: boolean;
}

export interface IdleSuggestionItem {
  id: string;
  gameId: number;
  title: string;
  consoleName: string;
  iconUrl: string;
  rightLabel: string;
  rightTone: 'accent' | 'muted';
  detail: string;
  url?: string;
}

export interface IslandEventPayload {
  id: string;
  kind: 'unlock' | 'missable';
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

export interface IslandPlacement {
  dockEdge: DockEdge;
  anchorXRatio: number;
  localLeftCollapsedIdle: number;
  localLeftCollapsedPlaying: number;
  localLeftExpanded: number;
}

export interface AppSettings {
  opacity: number;
  dockEdge: DockEdge;
  anchorXRatio: number;
}

export interface RetroHelperSnapshot {
  account: AccountStatus;
  settings: AppSettings;
  placement: IslandPlacement;
  isPlaying: boolean;
  unreadCount: number;
  activeGame: ActiveGameState | null;
  lastGame: LastPlayedGameSummary | null;
  profile: UserProfileSummary | null;
  recentAchievements: RecentAchievementItem[];
  incompleteGames: IncompleteGameItem[];
  favorites: FavoriteGameItem[];
  news: NewsItem[];
  suggestions: IdleSuggestionItem[];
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
  updateOpacity: (opacity: number) => Promise<RetroHelperSnapshot>;
  getOpenAtLogin: () => Promise<boolean>;
  setOpenAtLogin: (enabled: boolean) => Promise<boolean>;
  getGameSynopsis: (title: string, consoleName?: string) => Promise<string | null>;
  launchExeGenerator: () => Promise<ExeGeneratorResult>;
  setDemoScenario: (scenario: DemoScenarioKey) => Promise<RetroHelperSnapshot>;
  triggerDemoEvent: (kind: 'unlock' | 'missable', points: number) => Promise<void>;
  setOverlayInteractive: (interactive: boolean) => void;
  focusOverlay: () => void;
  startWindowDrag: (pointerOffsetFromIslandCenterX: number, currentIslandWidth: number) => void;
  endWindowDrag: () => void;
  openExternalUrl: (url: string) => void;
  onSnapshot: (callback: (snapshot: RetroHelperSnapshot) => void) => () => void;
  onPlacementChange: (callback: (placement: IslandPlacement) => void) => () => void;
  onIslandEvent: (callback: (event: IslandEventPayload) => void) => () => void;
  onCollapseRequest: (callback: () => void) => () => void;
  onExpandRequest: (callback: (openSettings?: boolean) => void) => () => void;
}

declare global {
  interface Window {
    retroHelper: RetroHelperBridge;
  }
}