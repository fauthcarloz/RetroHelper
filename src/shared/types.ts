export type TrophyTier = 'bronze' | 'silver' | 'gold' | 'diamond';

export interface AchievementItem {
  id: number;
  title: string;
  description: string;
  points: number;
  tier: TrophyTier;
  badgeUrl: string;
  isMissable: boolean;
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
  nextAchievements: AchievementItem[];
}

export interface NewsItem {
  id: string;
  title: string;
  tag: string;
  tagTone: 'accent' | 'amber';
  summary: string;
  unread: boolean;
}

export interface IdleSuggestionItem {
  id: string;
  gameId: number;
  title: string;
  consoleName: string;
  rightLabel: string;
  rightTone: 'accent' | 'muted';
  detail: string;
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

export interface AppSettings {
  opacity: number;
}

export interface RetroHelperSnapshot {
  account: AccountStatus;
  settings: AppSettings;
  isPlaying: boolean;
  unreadCount: number;
  activeGame: ActiveGameState | null;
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

export interface RetroHelperBridge {
  getSnapshot: () => Promise<RetroHelperSnapshot>;
  connectAccount: (payload: ConnectAccountPayload) => Promise<ConnectAccountResult>;
  disconnectAccount: () => Promise<RetroHelperSnapshot>;
  syncNow: () => Promise<RetroHelperSnapshot>;
  markNewsRead: () => Promise<RetroHelperSnapshot>;
  updateOpacity: (opacity: number) => Promise<RetroHelperSnapshot>;
  setDemoScenario: (scenario: DemoScenarioKey) => Promise<RetroHelperSnapshot>;
  triggerDemoEvent: (kind: 'unlock' | 'missable', points: number) => Promise<void>;
  setOverlayInteractive: (interactive: boolean) => void;
  onSnapshot: (callback: (snapshot: RetroHelperSnapshot) => void) => () => void;
  onIslandEvent: (callback: (event: IslandEventPayload) => void) => () => void;
  onCollapseRequest: (callback: () => void) => () => void;
  onExpandRequest: (callback: (openSettings?: boolean) => void) => () => void;
}

declare global {
  interface Window {
    retroHelper: RetroHelperBridge;
  }
}
