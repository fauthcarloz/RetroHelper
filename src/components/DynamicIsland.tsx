import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  FavoriteGameItem,
  IslandEventPayload,
  IslandPlacement,
  RetroHelperSnapshot,
  TrophyTier,
} from '../shared/types';
import { getTrophyTierInfo } from '../shared/trophy';
import { RhLogo } from './RhLogo';
import { IconSpinBox, TrophyIcon } from './TrophyIcon';
import { MarqueeText } from './MarqueeText';
import { AccountSetupForm } from './AccountSetupForm';
import { GameIcon } from './GameIcon';

interface DynamicIslandProps {
  snapshot: RetroHelperSnapshot;
  onRefreshSnapshot: (next: RetroHelperSnapshot) => void;
}

type IdleTab = 'perfil' | 'favoritos' | 'novidades';

const PINNED_STORAGE_KEY = 'retrohelper_pinned_games';

function loadPinnedGames(): number[] {
  try {
    const raw = window.localStorage.getItem(PINNED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === 'number') : [];
  } catch {
    return [];
  }
}

function PinIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-0' : '-rotate-90'}`}
      style={{ color: open ? 'var(--accent)' : 'var(--ink-3)' }}
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

interface FilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  placeholder: string;
  selectedConsole: string;
  consoles: string[];
  onConsoleChange: (value: string) => void;
}

function FilterBar({
  search,
  onSearchChange,
  placeholder,
  selectedConsole,
  consoles,
  onConsoleChange,
}: FilterBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className="mt-2 flex items-center gap-1.5">
      {/* Campo de busca sem borda e sem outline verde */}
      <div
        className="flex-1 min-w-0 flex items-center gap-1.5 px-2.5 h-7 rounded-lg"
        style={{ background: 'rgba(15, 19, 18, 0.55)' }}
      >
        <svg
          width={11}
          height={11}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="shrink-0"
          style={{ color: 'var(--ink-3)' }}
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-0 bg-transparent text-[11px] outline-none focus:outline-none focus-visible:outline-none"
          style={{ color: 'var(--ink)', outline: 'none', boxShadow: 'none' }}
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Limpar busca"
            className="text-[11px] leading-none px-0.5 cursor-pointer hover:opacity-80"
            style={{ color: 'var(--ink-3)' }}
          >
            ×
          </button>
        )}
      </div>

      {/* Dropdown de consoles sem borda */}
      {consoles.length > 1 && (
        <div ref={dropdownRef} className="relative shrink-0">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] cursor-pointer transition-colors hover:opacity-90"
            style={{
              background:
                selectedConsole !== 'ALL' ? 'var(--accent-soft)' : 'rgba(15, 19, 18, 0.55)',
              color: selectedConsole !== 'ALL' ? 'var(--accent)' : 'var(--ink-2)',
              maxWidth: '126px',
              outline: 'none',
            }}
          >
            <span className="truncate">
              {selectedConsole === 'ALL' ? 'Consoles' : selectedConsole}
            </span>
            <svg
              width={10}
              height={10}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`shrink-0 transition-transform duration-150 ${
                menuOpen ? 'rotate-180' : 'rotate-0'
              }`}
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {menuOpen && (
            <div
              role="listbox"
              aria-label="Filtrar por console"
              className="absolute right-0 mt-1 w-44 max-h-44 overflow-y-auto rounded-lg py-1 z-30 shadow-xl"
              style={{ background: '#161c1a' }}
            >
              <button
                type="button"
                role="option"
                aria-selected={selectedConsole === 'ALL'}
                onClick={() => {
                  onConsoleChange('ALL');
                  setMenuOpen(false);
                }}
                className="w-full px-2.5 py-1.5 text-left text-[11px] flex items-center justify-between cursor-pointer hover:bg-white/5"
                style={{
                  color: selectedConsole === 'ALL' ? 'var(--accent)' : 'var(--ink)',
                  fontWeight: selectedConsole === 'ALL' ? 600 : 400,
                }}
              >
                <span>Todos os consoles</span>
                {selectedConsole === 'ALL' && (
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: 'var(--accent)' }}
                  />
                )}
              </button>

              <div className="my-1 border-t" style={{ borderColor: 'var(--line)' }} />

              {consoles.map((consoleName) => {
                const isSelected = selectedConsole === consoleName;
                return (
                  <button
                    key={consoleName}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onConsoleChange(consoleName);
                      setMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-left text-[11px] flex items-center justify-between gap-2 cursor-pointer hover:bg-white/5"
                    style={{
                      color: isSelected ? 'var(--accent)' : 'var(--ink-2)',
                      fontWeight: isSelected ? 600 : 400,
                    }}
                  >
                    <span className="truncate">{consoleName}</span>
                    {isSelected && (
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ background: 'var(--accent)' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function getFavoriteSetMetrics(fav: FavoriteGameItem): {
  sizeLabel: string;
  avgPts: number;
} {
  if (fav.totalAchievements <= 0) {
    return { sizeLabel: 'Sem set', avgPts: 0 };
  }
  const sizeLabel =
    fav.totalAchievements <= 30
      ? 'Set curto'
      : fav.totalAchievements <= 70
        ? 'Set médio'
        : 'Set longo';
  const avgPts = Math.max(1, Math.round(fav.pointsTotal / fav.totalAchievements));
  return { sizeLabel, avgPts };
}

export function DynamicIsland({ snapshot, onRefreshSnapshot }: DynamicIslandProps) {
  const [expanded, setExpanded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<IdleTab>('perfil');
  const [awardsOpen, setAwardsOpen] = useState(false);
  const [suggestedFavIndex, setSuggestedFavIndex] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [livePlacement, setLivePlacement] = useState<IslandPlacement>(snapshot.placement);
  const [isDragging, setIsDragging] = useState(false);

  // Pinned games, subtle list filters, expanded game items & real synopsis cache
  const [pinnedGameIds, setPinnedGameIds] = useState<number[]>(loadPinnedGames);
  const [incSearch, setIncSearch] = useState('');
  const [incConsole, setIncConsole] = useState('ALL');
  const [favSearch, setFavSearch] = useState('');
  const [favConsole, setFavConsole] = useState('ALL');
  const [expandedIncompleteId, setExpandedIncompleteId] = useState<number | null>(null);
  const [expandedFavoriteId, setExpandedFavoriteId] = useState<number | null>(null);
  const [synopsisByGameId, setSynopsisByGameId] = useState<Record<number, string>>({});
  const [loadingSynopsisId, setLoadingSynopsisId] = useState<number | null>(null);
  const [onlyMissablesInGame, setOnlyMissablesInGame] = useState(false);

  // Sequential Vertical Event Queue (Achievement Unlock / Missable Alert)
  const [activeEvent, setActiveEvent] = useState<IslandEventPayload | null>(null);
  const [eventIconSwapped, setEventIconSwapped] = useState(false);
  const [eventBeat, setEventBeat] = useState<1 | 2>(1);

  // Reverse spin on the normal 34px capsule right when closing an event
  const [capsuleSpinState, setCapsuleSpinState] = useState<{
    swapped: boolean;
    kind: 'unlock' | 'missable';
    tier: TrophyTier;
  }>({ swapped: false, kind: 'unlock', tier: 'gold' });

  const islandRef = useRef<HTMLDivElement | null>(null);
  const eventQueueRef = useRef<IslandEventPayload[]>([]);
  const playingEventRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const hoveredRef = useRef(false);

  // Pointer drag tracking refs
  const pointerDownRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    pointerOffsetX: number;
    islandWidth: number;
  } | null>(null);
  const draggingRef = useRef(false);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    setLivePlacement(snapshot.placement);
  }, [snapshot.placement]);

  useEffect(() => {
    setOnlyMissablesInGame(false);
  }, [snapshot.activeGame?.gameId]);

  // Keep suggested favorite index valid if list changes
  useEffect(() => {
    if (snapshot.favorites.length === 0) {
      setSuggestedFavIndex(0);
    } else if (suggestedFavIndex >= snapshot.favorites.length) {
      setSuggestedFavIndex(0);
    }
  }, [snapshot.favorites.length, suggestedFavIndex]);

  const handleToggleFavoriteDetails = useCallback(
    async (fav: FavoriteGameItem) => {
      if (expandedFavoriteId === fav.gameId) {
        setExpandedFavoriteId(null);
        return;
      }
      setExpandedFavoriteId(fav.gameId);

      if (synopsisByGameId[fav.gameId]) return;
      if (!window.retroHelper?.getGameSynopsis) return;

      setLoadingSynopsisId(fav.gameId);
      try {
        const text = await window.retroHelper.getGameSynopsis(fav.title, fav.consoleName);
        if (text) {
          setSynopsisByGameId((prev) => ({ ...prev, [fav.gameId]: text }));
        } else {
          setSynopsisByGameId((prev) => ({
            ...prev,
            [fav.gameId]:
              'Sinopse não encontrada na enciclopédia para este título. Abra o set no RetroAchievements para detalhes.',
          }));
        }
      } finally {
        setLoadingSynopsisId((cur) => (cur === fav.gameId ? null : cur));
      }
    },
    [expandedFavoriteId, synopsisByGameId]
  );

  const togglePinGame = useCallback((gameId: number) => {
    setPinnedGameIds((prev) => {
      const next = prev.includes(gameId)
        ? prev.filter((id) => id !== gameId)
        : [gameId, ...prev];
      try {
        window.localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const pinnedSet = useMemo(() => new Set(pinnedGameIds), [pinnedGameIds]);

  const incompleteConsoles = useMemo(() => {
    const set = new Set(snapshot.incompleteGames.map((g) => g.consoleName));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [snapshot.incompleteGames]);

const filteredIncompleteGames = useMemo(() => {
    const q = incSearch.trim().toLowerCase();
    const lastGameId = snapshot.lastGame?.gameId;
    const lastPlayedOverride = snapshot.lastGame?.lastPlayedLabel;

    return snapshot.incompleteGames
      .filter((g) => {
        if (lastGameId && g.gameId === lastGameId) return false;
        if (incConsole !== 'ALL' && g.consoleName !== incConsole) return false;
        if (q && !g.title.toLowerCase().includes(q) && !g.consoleName.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .map((g) =>
        lastGameId && g.gameId === lastGameId && lastPlayedOverride
          ? { ...g, lastPlayedLabel: lastPlayedOverride }
          : g
      )
      .sort((a, b) => {
        const aPinned = pinnedSet.has(a.gameId) ? 1 : 0;
        const bPinned = pinnedSet.has(b.gameId) ? 1 : 0;
        return bPinned - aPinned;
      });
  }, [snapshot.incompleteGames, snapshot.lastGame, incConsole, incSearch, pinnedSet]);

  const favoriteConsoles = useMemo(() => {
    const set = new Set(snapshot.favorites.map((g) => g.consoleName));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [snapshot.favorites]);

  const filteredFavorites = useMemo(() => {
    const q = favSearch.trim().toLowerCase();
    return snapshot.favorites
      .filter((g) => {
        if (favConsole !== 'ALL' && g.consoleName !== favConsole) return false;
        if (q && !g.title.toLowerCase().includes(q) && !g.consoleName.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aPinned = pinnedSet.has(a.gameId) ? 1 : 0;
        const bPinned = pinnedSet.has(b.gameId) ? 1 : 0;
        return bPinned - aPinned;
      });
  }, [snapshot.favorites, favConsole, favSearch, pinnedSet]);

  const clearEventTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const syncWindowInteractivity = useCallback((isHover: boolean) => {
    window.retroHelper?.setOverlayInteractive(isHover || draggingRef.current);
  }, []);

  const collapseIsland = useCallback(() => {
    setExpanded(false);
    setSettingsOpen(false);
    syncWindowInteractivity(hoveredRef.current);
  }, [syncWindowInteractivity]);

  const playNextQueuedEvent = useCallback(() => {
    if (playingEventRef.current) return;
    const next = eventQueueRef.current.shift();
    if (!next) return;

    playingEventRef.current = true;
    clearEventTimers();

    setExpanded(false);
    setSettingsOpen(false);
    syncWindowInteractivity(hoveredRef.current);

    setEventIconSwapped(false);
    setEventBeat(1);
    setActiveEvent(next);

    const tSpin = window.setTimeout(() => {
      setEventIconSwapped(true);
    }, 35);

    const tBeat2 = window.setTimeout(() => {
      setEventBeat(2);
    }, 2400);

    const tDone = window.setTimeout(() => {
      setCapsuleSpinState({
        swapped: true,
        kind: next.kind,
        tier: next.tier,
      });
      setActiveEvent(null);
      setEventIconSwapped(false);

      const tReverse = window.setTimeout(() => {
        setCapsuleSpinState((prev) => ({ ...prev, swapped: false }));
        playingEventRef.current = false;
        playNextQueuedEvent();
      }, 40);
      timersRef.current.push(tReverse);
    }, 5300);

    timersRef.current.push(tSpin, tBeat2, tDone);
  }, [clearEventTimers, syncWindowInteractivity]);

  // Subscribe to IPC events from Electron Main
  useEffect(() => {
    if (!window.retroHelper) return;

    const offEvent = window.retroHelper.onIslandEvent((payload) => {
      eventQueueRef.current.push(payload);
      playNextQueuedEvent();
    });

    const offPlacement = window.retroHelper.onPlacementChange((nextPlacement) => {
      setLivePlacement(nextPlacement);
    });

    const offCollapse = window.retroHelper.onCollapseRequest(() => {
      if (draggingRef.current) return;
      setExpanded(false);
      setSettingsOpen(false);
      hoveredRef.current = false;
      syncWindowInteractivity(false);
    });

    const offExpand = window.retroHelper.onExpandRequest((openCfg) => {
      clearEventTimers();
      playingEventRef.current = false;
      setActiveEvent(null);
      setExpanded(true);
      if (openCfg) setSettingsOpen(true);
      window.retroHelper.focusOverlay();
      syncWindowInteractivity(hoveredRef.current);
      if (!snapshot.isPlaying && snapshot.unreadCount > 0) {
        void window.retroHelper.markNewsRead().then(onRefreshSnapshot);
      }
    });

    return () => {
      offEvent();
      offPlacement();
      offCollapse();
      offExpand();
    };
  }, [
    clearEventTimers,
    onRefreshSnapshot,
    playNextQueuedEvent,
    snapshot.isPlaying,
    snapshot.unreadCount,
    syncWindowInteractivity,
  ]);

  // Keyboard Escape and inside-window outside clicks collapse the expanded island
  useEffect(() => {
    if (!expanded) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        collapseIsland();
      }
    };

    const onDocPointerDown = (e: PointerEvent) => {
      const el = islandRef.current;
      if (el && !el.contains(e.target as Node)) {
        collapseIsland();
      }
    };

    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDocPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDocPointerDown);
    };
  }, [collapseIsland, expanded]);

  const handleOpenIsland = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (expanded) return;

    clearEventTimers();
    playingEventRef.current = false;
    setActiveEvent(null);
    setExpanded(true);
    window.retroHelper?.focusOverlay();
    syncWindowInteractivity(true);

    if (!snapshot.isPlaying && snapshot.unreadCount > 0) {
      void window.retroHelper?.markNewsRead().then(onRefreshSnapshot);
    }
  };

  const handleDragPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-no-drag="true"]')) return;

    const islandEl = islandRef.current;
    if (!islandEl) return;

    const rect = islandEl.getBoundingClientRect();
    const islandScreenCenterX = window.screenX + rect.left + rect.width / 2;
    const pointerOffsetX = e.screenX - islandScreenCenterX;

    pointerDownRef.current = {
      pointerId: e.pointerId,
      startX: e.screenX,
      startY: e.screenY,
      pointerOffsetX,
      islandWidth: rect.width,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const down = pointerDownRef.current;
    if (!down || down.pointerId !== e.pointerId) return;

    if (!draggingRef.current) {
      const dist = Math.hypot(e.screenX - down.startX, e.screenY - down.startY);
      if (dist >= 5) {
        draggingRef.current = true;
        suppressClickRef.current = true;
        setIsDragging(true);
        window.retroHelper?.startWindowDrag(down.pointerOffsetX, down.islandWidth);
      }
    }
  };

  const finishDragGesture = (e: React.PointerEvent<HTMLElement>) => {
    const down = pointerDownRef.current;
    if (!down || down.pointerId !== e.pointerId) return;
    pointerDownRef.current = null;

    if (draggingRef.current) {
      draggingRef.current = false;
      setIsDragging(false);
      window.retroHelper?.endWindowDrag();
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
    }
  };

  const handleSyncNow = async () => {
    if (syncing || !window.retroHelper) return;
    setSyncing(true);
    try {
      const next = await window.retroHelper.syncNow();
      onRefreshSnapshot(next);
    } finally {
      setSyncing(false);
    }
  };

  const handlePickAnotherFavorite = () => {
    const total = snapshot.favorites.length;
    if (total <= 1) return;
    let nextIdx = suggestedFavIndex;
    for (let tries = 0; tries < 6 && nextIdx === suggestedFavIndex; tries++) {
      nextIdx = Math.floor(Math.random() * total);
    }
    if (nextIdx === suggestedFavIndex) {
      nextIdx = (suggestedFavIndex + 1) % total;
    }
    setSuggestedFavIndex(nextIdx);
  };

  const isPlaying = snapshot.isPlaying && Boolean(snapshot.activeGame);
  const game = snapshot.activeGame;
  const hasUnreadGlow = !isPlaying && snapshot.unreadCount > 0;

  const dockEdge = livePlacement.dockEdge;
  const currentLocalLeft = expanded
    ? livePlacement.localLeftExpanded
    : isPlaying || activeEvent
      ? livePlacement.localLeftCollapsedPlaying
      : livePlacement.localLeftCollapsedIdle;

  const panelHorizontalAlign =
    livePlacement.anchorXRatio > 0.66
      ? 'align-panel-right'
      : livePlacement.anchorXRatio < 0.34
        ? 'align-panel-left'
        : 'align-panel-center';

  const islandClasses = [
    'dynamic-island',
    dockEdge === 'bottom' ? 'dock-bottom' : 'dock-top',
    panelHorizontalAlign,
    !isPlaying ? 'is-idle-collapsed' : '',
    hasUnreadGlow ? 'has-notif-glow' : '',
    activeEvent ? `is-vertical-event event-${activeEvent.kind}` : '',
    expanded ? 'is-expanded' : '',
    isDragging ? 'is-dragging' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const activeTierInfo = activeEvent ? getTrophyTierInfo(activeEvent.points) : null;
  const lastGamePct = snapshot.lastGame
    ? Math.min(100, Math.max(0, Number(snapshot.lastGame.masteryPct) || 0))
    : 0;

  const suggestedFavorite = useMemo(() => {
    if (snapshot.favorites.length === 0) return null;
    return snapshot.favorites[suggestedFavIndex] ?? snapshot.favorites[0];
  }, [snapshot.favorites, suggestedFavIndex]);

  return (
    <div className="w-full h-full relative pointer-events-none">
      <div
        ref={islandRef}
        className={`${islandClasses} pointer-events-auto`}
        style={
          {
            '--island-alpha': snapshot.settings.opacity,
            left: `${currentLocalLeft}px`,
          } as React.CSSProperties
        }
        onMouseEnter={() => {
          hoveredRef.current = true;
          syncWindowInteractivity(true);
        }}
        onMouseLeave={() => {
          hoveredRef.current = false;
          syncWindowInteractivity(false);
        }}
      >
        {/* LAYER 1: COLLAPSED CAPSULE OR VERTICAL-ONLY EVENT */}
        <button
          type="button"
          aria-expanded={expanded}
          aria-hidden={expanded}
          tabIndex={expanded ? -1 : 0}
          aria-label="Abrir RetroHelper"
          onPointerDown={handleDragPointerDown}
          onPointerMove={handleDragPointerMove}
          onPointerUp={finishDragGesture}
          onPointerCancel={finishDragGesture}
          onLostPointerCapture={finishDragGesture}
          onClick={handleOpenIsland}
          className={`island-capsule-layer w-full flex items-center text-xs text-left select-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-pointer'
          } ${
            !isPlaying && !activeEvent
              ? 'justify-center px-0'
              : 'justify-between px-3 gap-2.5'
          }`}
        >
          {activeEvent ? (
            <div
              className="w-full flex items-center gap-2.5 min-w-0"
              role="status"
              aria-live="polite"
            >
              <div
                className="w-[38px] h-[38px] rounded-lg overflow-hidden shrink-0 border"
                style={{
                  borderColor:
                    activeEvent.kind === 'missable'
                      ? 'rgba(229, 154, 70, 0.45)'
                      : 'rgba(255, 255, 255, 0.22)',
                }}
              >
                <img
                  src={activeEvent.badgeUrl}
                  alt=""
                  width={38}
                  height={38}
                  draggable={false}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 min-w-0 relative h-[40px] flex items-center overflow-hidden">
                <div
                  className={`beat-layer ${
                    eventBeat === 1 ? 'beat-in' : 'beat-out'
                  } absolute inset-0 flex flex-col justify-center gap-0.5 min-w-0`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <IconSpinBox
                      swapped={eventIconSwapped}
                      altKind={activeEvent.kind}
                      altTier={activeEvent.tier}
                      size={15}
                    />
                    <span className="text-xs font-semibold truncate">
                      {activeEvent.title}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] pl-[21px]">
                    <span
                      style={{
                        color:
                          activeEvent.kind === 'missable'
                            ? 'var(--amber)'
                            : activeTierInfo?.colorVar,
                      }}
                    >
                      {activeEvent.kind === 'missable'
                        ? `Atenção: conquista perdível · ${activeEvent.points} pts`
                        : `${activeTierInfo?.label} · ${activeEvent.points} pts`}
                    </span>
                  </div>
                </div>

                <div
                  className={`beat-layer ${
                    eventBeat === 2 ? 'beat-in' : 'beat-wait'
                  } absolute inset-0 flex items-center min-w-0`}
                >
                  <p
                    className="text-[11px] leading-snug line-clamp-2"
                    style={{ color: 'var(--ink-2)' }}
                  >
                    {activeEvent.description}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div
              className={`w-full flex items-center min-w-0 ${
                isPlaying ? 'justify-between gap-2.5' : 'justify-center'
              }`}
            >
              <span
                className={`flex items-center gap-2.5 min-w-0 ${
                  isPlaying ? 'flex-1' : 'justify-center'
                }`}
              >
                <IconSpinBox
                  swapped={capsuleSpinState.swapped}
                  inactiveRh={!isPlaying}
                  glowRh={hasUnreadGlow}
                  altKind={capsuleSpinState.kind}
                  altTier={capsuleSpinState.tier}
                  size={20}
                />
                {isPlaying && game && (
                  <MarqueeText text={game.title} className="font-medium" />
                )}
              </span>

              {isPlaying && game && (
                <span
                  className="shrink-0 mono text-[11px] font-medium pl-1"
                  style={{ color: 'var(--accent)' }}
                >
                  {game.masteryPct}% masterizado
                </span>
              )}
            </div>
          )}
        </button>

        {/* LAYER 2: EXPANDED PANEL */}
        <div
          className="island-panel-layer flex flex-col"
          aria-hidden={!expanded}
          inert={!expanded}
        >
          {/* TOP HEADER */}
          <div
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={finishDragGesture}
            onPointerCancel={finishDragGesture}
            onLostPointerCapture={finishDragGesture}
            title="Arraste horizontalmente ou para o topo/base da tela"
            className={`flex items-center justify-between px-3.5 h-10 shrink-0 select-none ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <div className="flex items-center gap-2 text-xs min-w-0">
              <RhLogo inactive={!isPlaying} hasGlow={hasUnreadGlow} size={18} />
              <span className="font-semibold tracking-tight truncate">RetroHelper</span>
              <span
                className="inline-flex items-center gap-1.5 mono text-[11px] shrink-0"
                style={{
                  color: isPlaying ? 'var(--accent)' : 'var(--ink-2)',
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    background: isPlaying ? 'var(--accent)' : 'var(--ink-3)',
                  }}
                />
                {isPlaying && game ? game.emulatorName ?? 'Em jogo' : 'Sem jogo'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0" data-no-drag="true">
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                title="Configurações"
                aria-label="Configurações"
                aria-pressed={settingsOpen}
                className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-opacity hover:opacity-90"
                style={{
                  background: settingsOpen ? 'var(--accent-soft)' : 'var(--row)',
                  color: settingsOpen ? 'var(--accent)' : 'var(--ink-2)',
                }}
              >
                <svg
                  width={15}
                  height={15}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
            </div>
          </div>

          {/* HORIZONTAL TABS */}
          {!settingsOpen && !isPlaying && (
            <nav
              className="grid grid-cols-3 shrink-0 px-2 pt-1"
              style={{
                background: 'rgba(15, 19, 18, 0.35)',
                borderBottom: '1px solid var(--line)',
              }}
              aria-label="Seções do RetroHelper"
            >
              {(
                [
                  { id: 'perfil', label: 'Perfil' },
                  {
                    id: 'favoritos',
                    label:
                      snapshot.favorites.length > 0
                        ? `Favoritos (${snapshot.favorites.length})`
                        : 'Favoritos',
                  },
                  {
                    id: 'novidades',
                    label:
                      snapshot.news.length > 0
                        ? `Novidades (${snapshot.news.length})`
                        : 'Novidades',
                  },
                ] as Array<{ id: IdleTab; label: string }>
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className="relative py-2 text-[11px] font-medium cursor-pointer truncate px-2 transition-colors"
                    style={{
                      color: isActive ? 'var(--ink)' : 'var(--ink-2)',
                      background: isActive ? 'var(--panel, #252c2a)' : 'transparent',
                      borderTopLeftRadius: isActive ? '10px' : undefined,
                      borderTopRightRadius: isActive ? '10px' : undefined,
                      borderTop: isActive ? '1px solid var(--line)' : '1px solid transparent',
                      borderLeft: isActive ? '1px solid var(--line)' : '1px solid transparent',
                      borderRight: isActive ? '1px solid var(--line)' : '1px solid transparent',
                      marginBottom: isActive ? '-1px' : undefined,
                      zIndex: isActive ? 2 : 1,
                    }}
                  >
                    {tab.label}
                    {isActive && (
                      <span
                        className="absolute bottom-0 left-2 right-2 h-[2px] rounded-full"
                        style={{ background: 'var(--accent)' }}
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* SCROLLABLE BODY */}
          <div className="island-scroll-area">
            {settingsOpen ? (
              <AccountSetupForm
                account={snapshot.account}
                opacity={snapshot.settings.opacity}
                onConnect={async (u, k) => {
                  const res = await window.retroHelper.connectAccount({
                    username: u,
                    webApiKey: k,
                  });
                  if (res.ok && res.snapshot) {
                    onRefreshSnapshot(res.snapshot);
                  }
                  return { ok: res.ok, error: res.error };
                }}
                onDisconnect={async () => {
                  const next = await window.retroHelper.disconnectAccount();
                  onRefreshSnapshot(next);
                }}
                onOpacityChange={async (val) => {
                  const next = await window.retroHelper.updateOpacity(val);
                  onRefreshSnapshot(next);
                }}
                onLaunchExeGenerator={async () => {
                  return window.retroHelper.launchExeGenerator();
                }}
                onCloseSettings={() => setSettingsOpen(false)}
              />
            ) : isPlaying && game ? (
              /* CONTEXTO 1: EM JOGO */
              <div className="p-3.5 space-y-3">
                <div className="flex items-center gap-3">
                  <GameIcon
                    src={game.coverUrl}
                    alt={game.title}
                    consoleName={game.consoleName}
                    size={48}
                  />

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <MarqueeText text={game.title} className="text-xs font-semibold" />
                      <span
                        className="mono text-[10px] px-1.5 py-0.5 rounded shrink-0"
                        style={{ background: 'var(--row)', color: 'var(--ink-2)' }}
                      >
                        {game.consoleName} · HC
                      </span>
                    </div>
                    <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                      {game.richPresence} · {game.sessionMinutes} min de sessão
                    </p>
                  </div>
                </div>

                <div
                  className="p-2.5 rounded-xl border space-y-2"
                  style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium" style={{ color: 'var(--accent)' }}>
                      {game.masteryPct}% do Mastery concluído
                    </span>
                    <span className="mono text-[11px]" style={{ color: 'var(--ink-2)' }}>
                      {game.earnedHardcore} de {game.totalAchievements} conquistas
                    </span>
                  </div>

                  <div
                    className="w-full h-1.5 rounded-full overflow-hidden"
                    style={{ background: 'rgba(255,255,255,0.1)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, Math.max(0, Number(game.masteryPct) || 0))}%`,
                        background: 'var(--accent)',
                      }}
                    />
                  </div>

                  <div
                    className="flex items-center justify-between text-[11px]"
                    style={{ color: 'var(--ink-2)' }}
                  >
                    <span>
                      {game.pointsPct}% dos pontos ({game.pointsEarned} de {game.pointsTotal}{' '}
                      pts)
                    </span>
                    <span
                      className="font-medium"
                      style={{
                        color:
                          game.missablesRemaining > 0 ? 'var(--amber)' : 'var(--ink-3)',
                      }}
                    >
                      {game.missablesRemaining > 0
                        ? (game.areaMissablesCount ?? 0) > 0
                          ? `${game.missablesRemaining} perdíveis (${game.areaMissablesCount} na área)`
                          : `${game.missablesRemaining} perdíveis restantes`
                        : '0 perdíveis restantes'}
                    </span>
                  </div>
                </div>

                <div
                  className="pt-2.5 border-t space-y-1.5"
                  style={{ borderColor: 'var(--line)' }}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium" style={{ color: 'var(--ink-2)' }}>
                      Próximas metas da campanha
                    </span>
                    {game.missablesRemaining > 0 ? (
                      <button
                        type="button"
                        onClick={() => setOnlyMissablesInGame((prev) => !prev)}
                        className="px-2 py-0.5 rounded-md text-[10px] font-medium cursor-pointer border transition-colors"
                        style={{
                          background: onlyMissablesInGame ? 'var(--amber-soft)' : 'var(--row)',
                          borderColor: onlyMissablesInGame ? 'var(--amber)' : 'var(--line)',
                          color: onlyMissablesInGame ? 'var(--amber)' : 'var(--ink-2)',
                        }}
                      >
                        Só perdíveis ({game.missablesRemaining})
                      </button>
                    ) : (
                      <span style={{ color: 'var(--ink-3)' }}>Clique p/ descrição</span>
                    )}
                  </div>

                  {game.nextAchievements.length === 0 ? (
                    <div
                      className="p-3 rounded-xl border text-xs text-center"
                      style={{
                        background: 'var(--row)',
                        borderColor: 'var(--line)',
                        color: 'var(--accent)',
                      }}
                    >
                      Jogo 100% Masterizado no modo Hardcore!
                    </div>
                  ) : (
                    <div
                      className="rh-accordion rounded-xl border overflow-hidden"
                      style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
                      aria-label="Conquistas pendentes da sessão"
                    >
                      {(onlyMissablesInGame
                        ? game.nextAchievements.filter((a) => a.isMissable)
                        : game.nextAchievements
                      ).map((ach, idx) => {
                        const tierInfo = getTrophyTierInfo(ach.points);
                        const isAreaAlert = Boolean(ach.isMissable && ach.matchesArea);
                        return (
                          <details
                            key={ach.id}
                            open={isAreaAlert || (idx === 0 && ach.isMissable)}
                          >
                            <summary className="text-xs">
                              <TrophyIcon tier={ach.tier} size={14} />
                              <span className="font-medium truncate flex-1">{ach.title}</span>
                              {ach.isMissable ? (
                                <span
                                  className="mono text-[10px] px-1.5 py-0.5 rounded shrink-0"
                                  style={{
                                    background: 'var(--amber-soft)',
                                    color: 'var(--amber)',
                                    border: isAreaAlert
                                      ? '1px solid rgba(229, 154, 70, 0.5)'
                                      : 'none',
                                  }}
                                >
                                  {isAreaAlert
                                    ? `Na área · ${ach.points}p`
                                    : `Perdível · ${ach.points}p`}
                                </span>
                              ) : (
                                <span
                                  className="mono text-[10px] shrink-0"
                                  style={{ color: 'var(--ink-2)' }}
                                >
                                  {ach.points}p
                                  {ach.rarityPct !== null ? ` · ${ach.rarityPct}% têm` : ''}
                                </span>
                              )}
                            </summary>
                            <div
                              className="px-3 pb-2.5 pl-6 text-xs leading-relaxed"
                              style={{ color: 'var(--ink-2)' }}
                            >
                              {ach.description} ({tierInfo.shortLabel}
                              {ach.rarityPct !== null ? ` · ${ach.rarityPct}% têm` : ''})
                            </div>
                          </details>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : activeTab === 'perfil' ? (
              /* ABA 1: PERFIL */
              <div className="p-3.5 space-y-3.5">
                {/* PERFIL */}
                {snapshot.profile && (
                  <section className="space-y-2.5" aria-label="Perfil RetroAchievements">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={snapshot.profile.avatarUrl}
                        alt={snapshot.profile.username}
                        width={42}
                        height={42}
                        className="w-[42px] h-[42px] rounded-lg object-cover shrink-0 border"
                        style={{ borderColor: 'var(--line)' }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold truncate">
                            {snapshot.profile.username}
                          </span>
                          {snapshot.profile.rank && (
                            <span
                              className="mono text-[10px] shrink-0"
                              style={{ color: 'var(--ink-3)' }}
                            >
                              #{snapshot.profile.rank.toLocaleString('pt-BR')}
                            </span>
                          )}
                        </div>
                        <p className="mono text-[11px] truncate" style={{ color: 'var(--accent)' }}>
                          {snapshot.profile.totalPoints.toLocaleString('pt-BR')} pts
                          {snapshot.profile.totalSoftcorePoints > 0 && (
                            <span style={{ color: 'var(--ink-3)' }}>
                              {' '}
                              · {snapshot.profile.totalSoftcorePoints.toLocaleString('pt-BR')} SC
                            </span>
                          )}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setAwardsOpen((prev) => !prev)}
                        title="Ver todas as badges do perfil"
                        aria-expanded={awardsOpen}
                        className="inline-flex items-center gap-1 px-1 py-1 text-[11px] font-medium cursor-pointer shrink-0 hover:opacity-85"
                        style={{
                          color: awardsOpen ? 'var(--accent)' : 'var(--ink-2)',
                        }}
                      >
                        <svg
                          width={13}
                          height={13}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <circle cx="12" cy="8" r="6" />
                          <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
                        </svg>
                        <span className="mono">{snapshot.profile.awardsCount}</span>
                      </button>
                    </div>

                    {/* DRAWER COM TODAS AS BADGES */}
                    {awardsOpen && (
                      <div
                        className="pt-2 border-t space-y-2"
                        style={{ borderColor: 'var(--line)' }}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium" style={{ color: 'var(--ink-2)' }}>
                            Badges do Perfil
                          </span>
                          <span className="mono text-[10px]" style={{ color: 'var(--ink-3)' }}>
                            {snapshot.profile.awards.length} no total
                          </span>
                        </div>

                        {snapshot.profile.awards.length === 0 ? (
                          <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
                            Nenhuma badge visível ainda.
                          </p>
                        ) : (
                          <div className="grid grid-cols-4 gap-2.5 max-h-56 overflow-y-auto pr-1">
                            {snapshot.profile.awards.map((aw) => (
                              <button
                                key={aw.id}
                                type="button"
                                onClick={() => aw.url && window.retroHelper?.openExternalUrl(aw.url)}
                                title={`${aw.title} (${aw.awardType})`}
                                className="flex flex-col items-center gap-1 p-1 cursor-pointer hover:opacity-85"
                              >
                                <img
                                  src={aw.iconUrl}
                                  alt={aw.title}
                                  width={36}
                                  height={36}
                                  className="w-9 h-9 rounded object-cover"
                                />
                                <span className="text-[10px] leading-tight truncate w-full text-center">
                                  {aw.title}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                )}

                {/* ÚLTIMO JOGO */}
                {snapshot.lastGame && (
                  <section
                    className={`${snapshot.profile ? 'pt-3 border-t' : ''} space-y-2`}
                    style={{ borderColor: 'var(--line)' }}
                    aria-label="Último jogo"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium" style={{ color: 'var(--ink-2)' }}>
                        Último jogo
                      </span>
                      <span
                        className="inline-flex items-center gap-1 mono text-[11px] font-medium"
                        style={{ color: 'var(--accent)' }}
                      >
                        <TrophyIcon tier="gold" size={12} />
                        <span>
                          {snapshot.lastGame.earnedHardcore}/{snapshot.lastGame.totalAchievements}
                        </span>
                        <span style={{ color: 'var(--ink-3)' }}>·</span>
                        <span>{lastGamePct}%</span>
                      </span>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5">
                        <GameIcon
                          src={snapshot.lastGame.coverUrl}
                          alt={snapshot.lastGame.title}
                          consoleName={snapshot.lastGame.consoleName}
                          size={40}
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <span className="block text-xs font-semibold truncate">
                            {snapshot.lastGame.title}
                          </span>
                          <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                            {snapshot.lastGame.consoleName} · {snapshot.lastGame.lastPlayedLabel}
                          </p>
                        </div>
                      </div>

                      <div
                        className="w-full h-1 rounded-full overflow-hidden"
                        style={{ background: 'rgba(255,255,255,0.08)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${lastGamePct}%`,
                            background: 'var(--accent)',
                          }}
                        />
                      </div>
                    </div>
                  </section>
                )}

                {/* ÚLTIMAS CONQUISTAS */}
                {snapshot.recentAchievements.length > 0 && (
                  <details
                    open
                    className="group pt-3 border-t space-y-1.5"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
                      <span
                        className="inline-flex items-center gap-1.5 font-medium"
                        style={{ color: 'var(--ink-2)' }}
                      >
                        <svg
                          width={12}
                          height={12}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2.2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="transition-transform duration-200 -rotate-90 group-open:rotate-0"
                          aria-hidden="true"
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                        <span>Últimas conquistas</span>
                      </span>
                      <span className="mono text-[10px]" style={{ color: 'var(--ink-3)' }}>
                        {snapshot.recentAchievements.length}
                      </span>
                    </summary>

                    <div className="mt-1">
                      {snapshot.recentAchievements.map((ach, idx) => (
                        <button
                          key={`${ach.gameId}-${ach.id}`}
                          type="button"
                          onClick={() => ach.url && window.retroHelper?.openExternalUrl(ach.url)}
                          className="w-full flex items-center gap-2.5 py-2 text-left cursor-pointer hover:opacity-85"
                          style={{
                            borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                          }}
                        >
                          <img
                            src={ach.badgeUrl}
                            alt={ach.title}
                            width={30}
                            height={30}
                            className="w-[30px] h-[30px] rounded-md object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <TrophyIcon tier={ach.tier} size={12} />
                              <span className="text-xs font-medium truncate">{ach.title}</span>
                            </div>
                            <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                              {ach.gameTitle} · {ach.unlockedAtLabel}
                            </p>
                          </div>
                          <span
                            className="mono text-[10px] shrink-0 font-medium"
                            style={{ color: 'var(--accent)' }}
                          >
                            +{ach.points}p
                          </span>
                        </button>
                      ))}
                    </div>
                  </details>
                )}

                {/* TODOS OS JOGOS INCOMPLETOS */}
                {snapshot.incompleteGames.length > 0 && (
                  <details
                    open
                    className="group pt-3 border-t space-y-1.5"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
                      <span
                        className="inline-flex items-center gap-1.5 font-medium"
                        style={{ color: 'var(--ink-2)' }}
                      >
                        <svg
                          width={12}
                          height={12}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2.2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="transition-transform duration-200 -rotate-90 group-open:rotate-0"
                          aria-hidden="true"
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                        <span>Incompletos para finalizar</span>
                      </span>
                      <span className="mono text-[10px]" style={{ color: 'var(--amber)' }}>
                        {filteredIncompleteGames.length}
                        {filteredIncompleteGames.length !== snapshot.incompleteGames.length
                          ? `/${snapshot.incompleteGames.length}`
                          : ''}{' '}
                        jogos
                      </span>
                    </summary>

                    {snapshot.incompleteGames.length > 4 && (
                      <FilterBar
                        search={incSearch}
                        onSearchChange={setIncSearch}
                        placeholder="Filtrar jogo..."
                        selectedConsole={incConsole}
                        consoles={incompleteConsoles}
                        onConsoleChange={setIncConsole}
                      />
                    )}

                    <div className="mt-1.5">
                      {filteredIncompleteGames.length === 0 ? (
                        <p className="text-[11px] py-2 text-center" style={{ color: 'var(--ink-3)' }}>
                          Nenhum jogo encontrado com esse filtro.
                        </p>
                      ) : (
                        filteredIncompleteGames.map((inc, idx) => {
                          const isPinned = pinnedSet.has(inc.gameId);
                          const isItemOpen = expandedIncompleteId === inc.gameId;
                          return (
                            <div
                              key={inc.gameId}
                              className="py-2 space-y-1.5"
                              style={{
                                borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                              }}
                            >
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-expanded={isItemOpen}
                                  onClick={() =>
                                    setExpandedIncompleteId((prev) =>
                                      prev === inc.gameId ? null : inc.gameId
                                    )
                                  }
                                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-85"
                                >
                                  <ChevronIcon open={isItemOpen} />
                                  <GameIcon
                                    src={inc.iconUrl}
                                    alt={inc.title}
                                    consoleName={inc.consoleName}
                                    size={30}
                                    className="rounded-md"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-medium truncate">
                                        {inc.title}
                                      </span>
                                      <span
                                        className="inline-flex items-center gap-1 mono text-[10px] shrink-0"
                                        style={{ color: 'var(--accent)' }}
                                      >
                                        <TrophyIcon tier="gold" size={11} />
                                        {inc.earnedHardcore}/{inc.totalAchievements} ·{' '}
                                        {inc.masteryPct}%
                                      </span>
                                    </div>
                                    <p
                                      className="text-[11px] truncate"
                                      style={{ color: 'var(--ink-2)' }}
                                    >
                                      {inc.consoleName} · faltam {inc.remainingCount} ·{' '}
                                      {inc.lastPlayedLabel}
                                    </p>
                                  </div>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => togglePinGame(inc.gameId)}
                                  title={isPinned ? 'Desafixar jogo' : 'Fixar no topo'}
                                  aria-label={isPinned ? 'Desafixar jogo' : 'Fixar no topo'}
                                  className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 cursor-pointer hover:opacity-85"
                                  style={{
                                    color: isPinned ? 'var(--accent)' : 'var(--ink-3)',
                                  }}
                                >
                                  <PinIcon filled={isPinned} />
                                </button>
                              </div>

                              <div
                                className="w-full h-1 rounded-full overflow-hidden"
                                style={{ background: 'rgba(255,255,255,0.08)' }}
                              >
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${inc.masteryPct}%`,
                                    background: 'var(--accent)',
                                  }}
                                />
                              </div>

                              {isItemOpen && (
                                <div className="pl-5 pt-1 space-y-2">
                                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                                    <div>
                                      <span
                                        className="block text-[10px]"
                                        style={{ color: 'var(--ink-3)' }}
                                      >
                                        Faltam
                                      </span>
                                      <span
                                        className="mono font-medium"
                                        style={{ color: 'var(--amber)' }}
                                      >
                                        {inc.remainingCount}{' '}
                                        {inc.remainingCount === 1 ? 'conquista' : 'conquistas'}
                                      </span>
                                    </div>
                                    <div>
                                      <span
                                        className="block text-[10px]"
                                        style={{ color: 'var(--ink-3)' }}
                                      >
                                        Concluídas
                                      </span>
                                      <span
                                        className="mono font-medium"
                                        style={{ color: 'var(--accent)' }}
                                      >
                                        {inc.earnedHardcore}/{inc.totalAchievements} ({inc.masteryPct}
                                        %)
                                      </span>
                                    </div>
                                    <div>
                                      <span
                                        className="block text-[10px]"
                                        style={{ color: 'var(--ink-3)' }}
                                      >
                                        Última sessão
                                      </span>
                                      <span className="font-medium" style={{ color: 'var(--ink)' }}>
                                        {inc.lastPlayedLabel}
                                      </span>
                                    </div>
                                  </div>

                                  {inc.url && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        window.retroHelper?.openExternalUrl(inc.url!)
                                      }
                                      className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer hover:opacity-80"
                                      style={{ color: 'var(--accent)' }}
                                    >
                                      <span>Ver conquistas restantes no RA</span>
                                      <span aria-hidden="true">↗</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </details>
                )}

                {!snapshot.profile && !snapshot.lastGame && (
                  <div
                    className="p-4 rounded-xl border text-center space-y-1.5"
                    style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
                  >
                    <p className="text-xs font-medium">Conecte sua conta do RetroAchievements</p>
                    <p className="text-[11px]" style={{ color: 'var(--ink-2)' }}>
                      Clique na engrenagem acima para vincular seu usuário e Web API Key.
                    </p>
                  </div>
                )}
              </div>
            ) : activeTab === 'favoritos' ? (
              /* ABA 2: FAVORITOS */
              <div className="p-3.5 space-y-3.5">
                {snapshot.favorites.length === 0 ? (
                  <div
                    className="p-4 rounded-xl border text-center space-y-1.5"
                    style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
                  >
                    <p className="text-xs font-medium">Nenhum favorito encontrado</p>
                    <p className="text-[11px]" style={{ color: 'var(--ink-2)' }}>
                      Adicione jogos na sua lista "Want to Play" no RetroAchievements para vê-los
                      aqui.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* SUGESTÃO RÁPIDA */}
                    {suggestedFavorite && (
                      <section className="space-y-2" aria-label="Sugestão para começar agora">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium" style={{ color: 'var(--accent)' }}>
                            Para começar agora
                          </span>
                          {snapshot.favorites.length > 1 && (
                            <button
                              type="button"
                              onClick={handlePickAnotherFavorite}
                              className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer hover:opacity-80"
                              style={{ color: 'var(--ink-2)' }}
                            >
                              <span aria-hidden="true">🎲</span>
                              <span>Outra sugestão</span>
                            </button>
                          )}
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center gap-2.5">
                            <GameIcon
                              src={suggestedFavorite.iconUrl}
                              alt={suggestedFavorite.title}
                              consoleName={suggestedFavorite.consoleName}
                              size={42}
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <span className="block text-xs font-semibold truncate">
                                {suggestedFavorite.title}
                              </span>
                              <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                                {suggestedFavorite.consoleName} ·{' '}
                                {suggestedFavorite.totalAchievements} conquistas ·{' '}
                                {suggestedFavorite.pointsTotal} pts
                              </p>
                            </div>
                          </div>

                          {suggestedFavorite.url && (
                            <button
                              type="button"
                              onClick={() =>
                                window.retroHelper?.openExternalUrl(suggestedFavorite.url!)
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer hover:opacity-80"
                              style={{ color: 'var(--accent)' }}
                            >
                              <span>Abrir set no RetroAchievements</span>
                              <span aria-hidden="true">↗</span>
                            </button>
                          )}
                        </div>
                      </section>
                    )}

                    {/* TODOS OS FAVORITOS */}
                    <details
                      open
                      className="group pt-3 border-t space-y-1.5"
                      style={{ borderColor: 'var(--line)' }}
                    >
                      <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
                        <span
                          className="inline-flex items-center gap-1.5 font-medium"
                          style={{ color: 'var(--ink-2)' }}
                        >
                          <svg
                            width={12}
                            height={12}
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2.2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="transition-transform duration-200 -rotate-90 group-open:rotate-0"
                            aria-hidden="true"
                          >
                            <polyline points="6 9 12 15 18 9" />
                          </svg>
                          <span>Todos os favoritos</span>
                        </span>
                        <span className="mono text-[10px]" style={{ color: 'var(--ink-3)' }}>
                          {filteredFavorites.length}
                          {filteredFavorites.length !== snapshot.favorites.length
                            ? `/${snapshot.favorites.length}`
                            : ''}{' '}
                          jogos
                        </span>
                      </summary>

                      {snapshot.favorites.length > 4 && (
                        <FilterBar
                          search={favSearch}
                          onSearchChange={setFavSearch}
                          placeholder="Filtrar favorito..."
                          selectedConsole={favConsole}
                          consoles={favoriteConsoles}
                          onConsoleChange={setFavConsole}
                        />
                      )}

                      <div className="mt-1.5">
                        {filteredFavorites.length === 0 ? (
                          <p
                            className="text-[11px] py-3 text-center"
                            style={{ color: 'var(--ink-3)' }}
                          >
                            Nenhum favorito encontrado com esse filtro.
                          </p>
                        ) : (
                          filteredFavorites.map((fav, idx) => {
                            const isPinned = pinnedSet.has(fav.gameId);
                            const isItemOpen = expandedFavoriteId === fav.gameId;
                            const favMetrics = isItemOpen ? getFavoriteSetMetrics(fav) : null;
                            const synopsisText = synopsisByGameId[fav.gameId];
                            const isLoadingSyn = loadingSynopsisId === fav.gameId;

                            return (
                              <div
                                key={fav.gameId}
                                className="py-2 space-y-1.5"
                                style={{
                                  borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                                }}
                              >
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-expanded={isItemOpen}
                                    onClick={() => void handleToggleFavoriteDetails(fav)}
                                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-85"
                                  >
                                    <ChevronIcon open={isItemOpen} />
                                    <GameIcon
                                      src={fav.iconUrl}
                                      alt={fav.title}
                                      consoleName={fav.consoleName}
                                      size={30}
                                      className="rounded-md"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <span className="block text-xs font-medium truncate">
                                        {fav.title}
                                      </span>
                                      <p
                                        className="text-[11px] truncate"
                                        style={{ color: 'var(--ink-2)' }}
                                      >
                                        {fav.consoleName} · {fav.totalAchievements} conquistas
                                      </p>
                                    </div>
                                    <span
                                      className="mono text-[10px] shrink-0"
                                      style={{ color: 'var(--ink-2)' }}
                                    >
                                      {fav.pointsTotal} pts
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => togglePinGame(fav.gameId)}
                                    title={isPinned ? 'Desafixar jogo' : 'Fixar no topo'}
                                    aria-label={isPinned ? 'Desafixar jogo' : 'Fixar no topo'}
                                    className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 cursor-pointer hover:opacity-85"
                                    style={{
                                      color: isPinned ? 'var(--accent)' : 'var(--ink-3)',
                                    }}
                                  >
                                    <PinIcon filled={isPinned} />
                                  </button>
                                </div>

                                {isItemOpen && favMetrics && (
                                  <div className="pl-5 pt-1 space-y-2">
                                    <p
                                      className="text-[11px] leading-relaxed"
                                      style={{ color: 'var(--ink-2)' }}
                                    >
                                      {isLoadingSyn
                                        ? 'Buscando resumo do jogo...'
                                        : synopsisText}
                                    </p>

                                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                                      <div>
                                        <span
                                          className="block text-[10px]"
                                          style={{ color: 'var(--ink-3)' }}
                                        >
                                          Pontos HC
                                        </span>
                                        <span
                                          className="mono font-medium"
                                          style={{ color: 'var(--accent)' }}
                                        >
                                          {fav.pointsTotal} pts
                                        </span>
                                      </div>
                                      <div>
                                        <span
                                          className="block text-[10px]"
                                          style={{ color: 'var(--ink-3)' }}
                                        >
                                          Conquistas
                                        </span>
                                        <span
                                          className="mono font-medium"
                                          style={{ color: 'var(--ink)' }}
                                        >
                                          {fav.totalAchievements}
                                        </span>
                                      </div>
                                      <div>
                                        <span
                                          className="block text-[10px]"
                                          style={{ color: 'var(--ink-3)' }}
                                        >
                                          {favMetrics.sizeLabel}
                                        </span>
                                        <span
                                          className="mono font-medium"
                                          style={{ color: 'var(--ink-2)' }}
                                        >
                                          {favMetrics.avgPts > 0
                                            ? `~${favMetrics.avgPts} pts/conq`
                                            : '—'}
                                        </span>
                                      </div>
                                    </div>

                                    {fav.url && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          window.retroHelper?.openExternalUrl(fav.url!)
                                        }
                                        className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer hover:opacity-80"
                                        style={{ color: 'var(--accent)' }}
                                      >
                                        <span>Abrir set no RetroAchievements</span>
                                        <span aria-hidden="true">↗</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </details>
                  </>
                )}
              </div>
            ) : (
              /* ABA 3: NOVIDADES */
              <div className="p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium" style={{ color: 'var(--ink-2)' }}>
                    Notícias &amp; Destaques ({snapshot.news.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSyncNow()}
                    disabled={syncing}
                    title="Atualizar novidades"
                    aria-label="Atualizar novidades"
                    className="p-1 flex items-center justify-center cursor-pointer hover:opacity-80 disabled:opacity-50"
                    style={{ color: 'var(--ink-2)' }}
                  >
                    <svg
                      width={13}
                      height={13}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={syncing ? 'animate-spin' : ''}
                      aria-hidden="true"
                    >
                      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                      <path d="M3 3v5h5" />
                      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                      <path d="M16 16h5v5" />
                    </svg>
                  </button>
                </div>

                <div
                  className="rh-accordion"
                  aria-label="Notícias do RetroAchievements"
                >
                  {snapshot.news.map((item, idx) => (
                    <details key={item.id} open={idx === 0}>
                      <summary className="text-xs">
                        <GameIcon
                          src={item.iconUrl}
                          alt={item.title}
                          consoleName={item.consoleName}
                          size={28}
                          className="rounded-md"
                        />
                        <span className="font-medium truncate flex-1">{item.title}</span>
                        <span
                          className="mono text-[10px] px-1.5 py-0.5 rounded shrink-0"
                          style={{
                            background:
                              item.tagTone === 'accent'
                                ? 'var(--accent-soft)'
                                : 'var(--amber-soft)',
                            color:
                              item.tagTone === 'accent'
                                ? 'var(--accent)'
                                : 'var(--amber)',
                          }}
                        >
                          {item.tag}
                        </span>
                      </summary>
                      <div
                        className="px-3 pb-2.5 pl-6 text-xs leading-relaxed space-y-1.5"
                        style={{ color: 'var(--ink-2)' }}
                      >
                        <p>{item.summary}</p>
                        {item.url && (
                          <button
                            type="button"
                            onClick={() => window.retroHelper?.openExternalUrl(item.url!)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer hover:opacity-80"
                            style={{ color: 'var(--accent)' }}
                          >
                            <span>Abrir no RetroAchievements</span>
                            <span aria-hidden="true">↗</span>
                          </button>
                        )}
                      </div>
                    </details>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}