import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RetroHelperSnapshot, SoundState } from '../shared/types';
import { playEventSound, preloadSoundDataUrls } from '../services/soundPlayer';
import { getTrophyTierInfo } from '../shared/trophy';
import { getConsoleTheme } from '../shared/consoleTheme';
import { RhWordmark } from './RhLogo';
import { BadgeImage } from './GameIcon';
import {
  MissableAlertIcon,
  MonitorTipIcon,
  RadarOffIcon,
  TrophyIcon,
} from './TrophyIcon';
import { CollapsedCapsule } from './CollapsedCapsule';
import { IslandHeader } from './IslandHeader';
import { AccountSetupForm } from './AccountSetupForm';
import { InGameView } from './InGameView';
import { ProfileTab } from './ProfileTab';
import { FavoritesTab } from './FavoritesTab';
import { NewsTab } from './NewsTab';
import { useIslandEventQueue } from '../hooks/useIslandEventQueue';
import { useIslandPlacement } from '../hooks/useIslandPlacement';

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
    return Array.isArray(parsed)
      ? parsed.filter((id): id is number => typeof id === 'number')
      : [];
  } catch {
    return [];
  }
}

export function DynamicIsland({ snapshot, onRefreshSnapshot }: DynamicIslandProps) {
  const [expanded, setExpanded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<IdleTab>('perfil');
  const [awardsOpen, setAwardsOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [idleHovered, setIdleHovered] = useState(false);
  const [highlightedNewsIds, setHighlightedNewsIds] = useState<Set<string>>(() => new Set());
  const [soundState, setSoundState] = useState<SoundState | null>(null);

  const islandRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const expandedRef = useRef(false);
  const soundStateRef = useRef<SoundState | null>(null);
  soundStateRef.current = soundState;

  useEffect(() => {
    let active = true;
    void window.retroHelper?.getSoundState?.().then((state) => {
      if (active && state) {
        setSoundState(state);
        preloadSoundDataUrls(state.dataUrls);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const {
    activeEvent,
    eventIconSwapped,
    eventBeat,
    capsuleSpinState,
    enqueueEvent,
    resetActiveEvent,
    pauseEventTimer,
    resumeEventTimer,
  } = useIslandEventQueue(expandedRef, (event) => {
    playEventSound(event, soundStateRef.current);
  });

  const {
    livePlacement,
    setLivePlacement,
    isDragging,
    hoveredRef,
    draggingRef,
    suppressClickRef,
    syncWindowInteractivity,
    handleDragPointerDown,
    handleDragPointerMove,
    finishDragGesture,
  } = useIslandPlacement(snapshot.placement, islandRef);

  useEffect(() => {
    expandedRef.current = expanded;
  }, [expanded]);

  // One-time migration of legacy localStorage pins into SQLite
  useEffect(() => {
    if (!window.retroHelper) return;
    const legacyPins = loadPinnedGames();
    if (legacyPins.length > 0) {
      void window.retroHelper.migratePinnedGames(legacyPins).then((next) => {
        try {
          window.localStorage.removeItem(PINNED_STORAGE_KEY);
        } catch {
          // Ignore storage cleanup error
        }
        onRefreshSnapshot(next);
      });
    }
  }, [onRefreshSnapshot]);

  const togglePinGame = useCallback(
    (gameId: number) => {
      if (!window.retroHelper) return;
      void window.retroHelper.togglePinGame(gameId).then(onRefreshSnapshot);
    },
    [onRefreshSnapshot]
  );

  const pinnedSet = useMemo(
    () => new Set(snapshot.pinnedGameIds ?? []),
    [snapshot.pinnedGameIds]
  );

  const handleHoverChange = useCallback(
    (isHovered: boolean) => {
      hoveredRef.current = isHovered;
      setIdleHovered(isHovered);
      syncWindowInteractivity(isHovered);
    },
    [hoveredRef, syncWindowInteractivity]
  );

  const collapseIsland = useCallback(() => {
    expandedRef.current = false;
    setExpanded(false);
    setSettingsOpen(false);
    setAwardsOpen(false);
    if (!hoveredRef.current) {
      setIdleHovered(false);
    }
    syncWindowInteractivity(hoveredRef.current);
  }, [hoveredRef, syncWindowInteractivity]);

  // Subscribe to IPC events from Electron Main
  useEffect(() => {
    if (!window.retroHelper) return;

    const offEvent = window.retroHelper.onIslandEvent(enqueueEvent);

    const offPlacement = window.retroHelper.onPlacementChange((nextPlacement) => {
      setLivePlacement(nextPlacement);
    });

    const offCollapse = window.retroHelper.onCollapseRequest(() => {
      if (draggingRef.current) return;
      expandedRef.current = false;
      setExpanded(false);
      setSettingsOpen(false);
      setAwardsOpen(false);
      hoveredRef.current = false;
      setIdleHovered(false);
      syncWindowInteractivity(false);
    });

    const offExpand = window.retroHelper.onExpandRequest((openCfg) => {
      resetActiveEvent();
      expandedRef.current = true;
      setExpanded(true);
      if (openCfg) setSettingsOpen(true);
      window.retroHelper.focusOverlay();
      syncWindowInteractivity(true);
    });

    const offToggle = window.retroHelper.onToggleExpandRequest(() => {
      if (draggingRef.current) return;
      if (expandedRef.current) {
        expandedRef.current = false;
        setExpanded(false);
        setSettingsOpen(false);
        setAwardsOpen(false);
        hoveredRef.current = false;
        setIdleHovered(false);
        window.retroHelper.blurOverlay();
      } else {
        resetActiveEvent();
        expandedRef.current = true;
        setExpanded(true);
        window.retroHelper.focusOverlay();
      }
    });

    return () => {
      offEvent();
      offPlacement();
      offCollapse();
      offExpand();
      offToggle();
    };
  }, [draggingRef, enqueueEvent, hoveredRef, resetActiveEvent, setLivePlacement, syncWindowInteractivity]);

  const handleOpenIsland = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (expanded) return;

    resetActiveEvent();
    expandedRef.current = true;
    setExpanded(true);
    window.retroHelper?.focusOverlay();
    syncWindowInteractivity(true);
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

  const isPlaying = snapshot.isPlaying && Boolean(snapshot.activeGame);
  const game = snapshot.activeGame;
  const localPreview = !isPlaying ? snapshot.detectedEmulator ?? null : null;
  const hasCapsuleWideContent = isPlaying || Boolean(activeEvent) || Boolean(localPreview);
  const hasUnreadGlow = !isPlaying && snapshot.unreadCount > 0;
  const useSharedRhMorph =
    !isPlaying && !activeEvent && !localPreview && !capsuleSpinState.swapped;
  const isIdlePeek = !expanded && !hasCapsuleWideContent && !idleHovered && !isDragging;
  // A marca (RH <-> RetroHelper) é um único elemento flutuante, sempre no centro da ilha
  const brandVisible = expanded || (useSharedRhMorph && !isIdlePeek);

  useLayoutEffect(() => {
    const island = islandRef.current;
    const panel = panelRef.current;
    if (!island || !panel) return;

    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = 0;
    }

    const syncHeight = () => {
      // offsetHeight is unaffected by CSS transform: scale(0.96) during expand/collapse
      const measured = Math.ceil(panel.offsetHeight);
      const clamped = Math.min(468, Math.max(120, measured));
      island.style.setProperty('--expanded-height', `${clamped}px`);
    };

    syncHeight();

    let lastSummaryClickAt = 0;
    const handleSummaryClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('summary')) {
        lastSummaryClickAt = Date.now();
      }
    };

    const handleToggleCapture = (e: Event) => {
      const target = e.target;
      const isUserToggle = Date.now() - lastSummaryClickAt < 250;
      if (isUserToggle && target instanceof HTMLDetailsElement && target.open) {
        requestAnimationFrame(() => {
          syncHeight();
          target.querySelector('summary')?.scrollIntoView({
            block: 'nearest',
            behavior: 'smooth',
          });
        });
      } else {
        requestAnimationFrame(syncHeight);
      }
    };

    panel.addEventListener('click', handleSummaryClick, true);
    panel.addEventListener('toggle', handleToggleCapture, true);

    if (typeof ResizeObserver === 'undefined') {
      return () => {
        panel.removeEventListener('click', handleSummaryClick, true);
        panel.removeEventListener('toggle', handleToggleCapture, true);
      };
    }
    const observer = new ResizeObserver(() => syncHeight());
    observer.observe(panel);
    return () => {
      panel.removeEventListener('click', handleSummaryClick, true);
      panel.removeEventListener('toggle', handleToggleCapture, true);
      observer.disconnect();
    };
  }, [expanded, activeTab, settingsOpen, isPlaying]);

  useEffect(() => {
    if (!expanded || settingsOpen || isPlaying || activeTab !== 'perfil') {
      setAwardsOpen(false);
    }
  }, [expanded, settingsOpen, isPlaying, activeTab]);

  // Mark news read only when user actually views the Novidades tab, preserving "Novo" highlight during that visit
  useEffect(() => {
    if (expanded && !settingsOpen && !isPlaying && activeTab === 'novidades') {
      if (snapshot.unreadCount > 0) {
        const unreadIds = snapshot.news.filter((n) => n.unread).map((n) => n.id);
        if (unreadIds.length > 0) {
          setHighlightedNewsIds((prev) => {
            const next = new Set(prev);
            for (const id of unreadIds) next.add(id);
            return next;
          });
        }
        void window.retroHelper?.markNewsRead().then(onRefreshSnapshot);
      }
    } else {
      setHighlightedNewsIds((prev) => (prev.size > 0 ? new Set() : prev));
    }
  }, [
    expanded,
    settingsOpen,
    isPlaying,
    activeTab,
    snapshot.unreadCount,
    snapshot.news,
    onRefreshSnapshot,
  ]);

  // Keyboard Escape and inside-window outside clicks collapse badges first or the expanded island
  useEffect(() => {
    if (!expanded) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (awardsOpen) setAwardsOpen(false);
        else collapseIsland();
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
  }, [collapseIsland, expanded, awardsOpen]);

  const dockEdge = livePlacement.dockEdge;
  const currentLocalLeft = expanded
    ? livePlacement.localLeftExpanded
    : hasCapsuleWideContent
      ? livePlacement.localLeftCollapsedPlaying
      : Math.max(0, livePlacement.localLeftCollapsedIdle - 7);

  const consoleTheme = useMemo(
    () => (isPlaying && game ? getConsoleTheme(game.consoleName) : null),
    [isPlaying, game]
  );

  const islandClasses = [
    'dynamic-island',
    dockEdge === 'bottom' ? 'dock-bottom' : 'dock-top',
    !hasCapsuleWideContent ? 'is-idle-collapsed' : '',
    isIdlePeek ? 'is-idle-peek' : '',
    isIdlePeek && hasUnreadGlow ? 'has-unread-glow' : '',
    !expanded && !hasCapsuleWideContent && !isIdlePeek ? 'is-idle-ps2-sway' : '',
    !expanded && activeEvent ? `is-vertical-event event-${activeEvent.kind}` : '',
    expanded ? 'is-expanded' : '',
    expanded && settingsOpen ? 'is-settings-open' : '',
    isDragging ? 'is-dragging' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const activeTierInfo = activeEvent ? getTrophyTierInfo(activeEvent.points) : null;
  const eventGlowColor =
    activeEvent?.kind === 'missable'
      ? 'var(--amber)'
      : activeEvent?.kind === 'radar_unavailable'
        ? 'var(--tier-diamond)'
        : activeEvent?.kind === 'borderless_tip'
          ? 'var(--tier-silver)'
          : activeTierInfo?.colorVar ?? 'var(--accent)';

  return (
    <div className="w-full h-full relative pointer-events-none">
      {!expanded && !hasCapsuleWideContent && (
        <div
          aria-hidden="true"
          className={`absolute w-[72px] pointer-events-auto z-10 ${
            isIdlePeek ? 'h-[20px]' : 'h-[34px]'
          } ${isDragging ? 'cursor-grabbing' : 'cursor-pointer'}`}
          style={{
            left: `${Math.max(0, livePlacement.localLeftCollapsedIdle - 15)}px`,
            top: dockEdge === 'top' ? 0 : undefined,
            bottom: dockEdge === 'bottom' ? 0 : undefined,
          }}
          onMouseEnter={() => handleHoverChange(true)}
          onMouseLeave={() => handleHoverChange(false)}
          onPointerDown={handleDragPointerDown}
          onPointerMove={handleDragPointerMove}
          onPointerUp={finishDragGesture}
          onPointerCancel={finishDragGesture}
          onLostPointerCapture={finishDragGesture}
          onClick={handleOpenIsland}
        />
      )}
      <div
        ref={islandRef}
        className={`${islandClasses} ${!expanded && !hasCapsuleWideContent ? 'pointer-events-none' : 'pointer-events-auto'}`}
        style={
          {
            '--island-alpha': snapshot.settings.opacity,
            ...(consoleTheme
              ? {
                  '--accent': consoleTheme.accent,
                  '--accent-soft': consoleTheme.accentSoft,
                  '--island-tint': consoleTheme.tint,
                }
              : {}),
            ...(!expanded && activeEvent?.kind === 'unlock'
              ? { '--event-tier-color': eventGlowColor }
              : {}),
            left: `${currentLocalLeft}px`,
          } as React.CSSProperties
        }
        onMouseEnter={
          expanded || hasCapsuleWideContent ? () => handleHoverChange(true) : undefined
        }
        onMouseLeave={
          expanded || hasCapsuleWideContent ? () => handleHoverChange(false) : undefined
        }
      >
        {/* MARCA: RH se expande em RetroHelper nas Configurações. Sempre no centro da ilha. */}
        <button
          type="button"
          onClick={expanded ? collapseIsland : undefined}
          tabIndex={expanded ? 0 : -1}
          aria-label={expanded ? 'Recolher RetroHelper' : 'RetroHelper'}
          data-no-drag={expanded ? 'true' : undefined}
          className={`rh-brand${expanded ? ' cursor-pointer' : ''}${brandVisible ? ' is-visible' : ''}`}
        >
          <RhWordmark inactive={!isPlaying} hasGlow={hasUnreadGlow} />
        </button>

        {/* LAYER 1: COLLAPSED CAPSULE OR VERTICAL-ONLY EVENT */}
        <CollapsedCapsule
          expanded={expanded}
          isDragging={isDragging}
          hasCapsuleWideContent={hasCapsuleWideContent}
          isPlaying={isPlaying}
          game={game}
          localPreview={localPreview}
          activeEvent={activeEvent}
          activeTierInfo={activeTierInfo}
          eventGlowColor={eventGlowColor}
          eventIconSwapped={eventIconSwapped}
          eventBeat={eventBeat}
          useSharedRhMorph={useSharedRhMorph}
          capsuleSpinState={capsuleSpinState}
          hasUnreadGlow={hasUnreadGlow}
          onPointerDown={handleDragPointerDown}
          onPointerMove={handleDragPointerMove}
          onPointerUp={finishDragGesture}
          onPointerCancel={finishDragGesture}
          onLostPointerCapture={finishDragGesture}
          onOpenIsland={handleOpenIsland}
          onEventMouseEnter={pauseEventTimer}
          onEventMouseLeave={resumeEventTimer}
        />

        {/* LAYER 2: EXPANDED PANEL */}
        <div
          ref={panelRef}
          className={`island-panel-layer relative flex ${
            dockEdge === 'bottom' ? 'flex-col-reverse' : 'flex-col'
          }`}
          aria-hidden={!expanded}
          inert={!expanded}
        >
          {/* TOP HEADER */}
          <IslandHeader
            dockEdge={dockEdge}
            settingsOpen={settingsOpen}
            isPlaying={isPlaying}
            isDragging={isDragging}
            game={game}
            localPreview={localPreview}
            connected={snapshot.account.connected}
            syncError={snapshot.account.syncError}
            canSyncNow={snapshot.account.connected && snapshot.account.mode === 'live'}
            syncing={syncing}
            onSyncNow={() => void handleSyncNow()}
            onToggleSettings={() => setSettingsOpen((prev) => !prev)}
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={finishDragGesture}
            onPointerCancel={finishDragGesture}
            onLostPointerCapture={finishDragGesture}
          />

          {/* HORIZONTAL TABS */}
          {!settingsOpen && !isPlaying && (
            <nav
              className={`grid grid-cols-3 shrink-0 px-2 ${
                dockEdge === 'bottom' ? 'border-t' : 'border-b'
              }`}
              style={{
                borderColor: 'var(--line)',
                background: 'rgba(0, 0, 0, 0.16)',
              }}
              aria-label="Seções do RetroHelper"
            >
              {(
                [
                  { id: 'perfil', label: 'Perfil' },
                  { id: 'favoritos', label: 'Favoritos' },
                  { id: 'novidades', label: 'Novidades' },
                ] as Array<{ id: IdleTab; label: string }>
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className="relative py-2 text-[11px] font-medium cursor-pointer px-1.5 transition-colors flex items-center justify-center gap-1.5 min-w-0"
                    style={{
                      color: isActive ? 'var(--ink)' : 'var(--ink-2)',
                    }}
                  >
                    {tab.id === 'perfil' && (
                      <svg
                        width={13}
                        height={13}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.9}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="shrink-0"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="7" r="3.5" />
                        <path d="M5 20.5a7 7 0 0 1 14 0" />
                        <path d="M12 13.5l-1.4 3.4L12 19.8l1.4-2.9L12 13.5z" />
                      </svg>
                    )}
                    {tab.id === 'favoritos' && (
                      <svg
                        width={13}
                        height={13}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.9}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="shrink-0"
                        aria-hidden="true"
                      >
                        <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3z" />
                      </svg>
                    )}
                    {tab.id === 'novidades' && (
                      <svg
                        width={13}
                        height={13}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.9}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="shrink-0"
                        aria-hidden="true"
                      >
                        <path d="M4 21h16a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v14a2 2 0 0 1-2 2Z" />
                        <path d="M4 21a2 2 0 0 1-2-2v-8c0-1.1.9-2 2-2h2" />
                        <path d="M10 7h8v4h-8z" />
                        <path d="M10 15h8" />
                        <path d="M10 18h5" />
                      </svg>
                    )}
                    <span className="truncate">{tab.label}</span>
                    {tab.id === 'favoritos' && snapshot.favorites.length > 0 && (
                      <span
                        className="mono text-[9.5px] leading-none px-1.5 py-0.5 rounded-full shrink-0"
                        style={{
                          background: isActive ? 'var(--accent-soft)' : 'rgba(255, 255, 255, 0.06)',
                          color: isActive ? 'var(--accent)' : 'var(--ink-3)',
                        }}
                      >
                        {snapshot.favorites.length}
                      </span>
                    )}
                    {tab.id === 'novidades' && snapshot.unreadCount > 0 && (
                      <span
                        className="mono text-[9.5px] leading-none px-1.5 py-0.5 rounded-full shrink-0 font-semibold"
                        style={{
                          background: 'var(--amber-soft)',
                          color: 'var(--amber)',
                        }}
                        aria-label={`${snapshot.unreadCount} novidades não lidas`}
                      >
                        {snapshot.unreadCount}
                      </span>
                    )}
                    {isActive && (
                      <span
                        className={`absolute ${
                          dockEdge === 'bottom' ? 'top-0' : 'bottom-0'
                        } left-3 right-3 h-[2px] rounded-full`}
                        style={{ background: 'var(--accent)' }}
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* COMPACT EVENT BANNER WHEN PANEL IS ALREADY EXPANDED */}
          {expanded && activeEvent && (
            <div
              role="status"
              aria-live="polite"
              className="mx-3 mt-1.5 px-2.5 py-2 rounded-lg border flex items-center gap-2.5 shrink-0"
              style={{
                background:
                  activeEvent.kind === 'missable'
                    ? 'var(--amber-soft)'
                    : activeEvent.kind === 'radar_unavailable'
                      ? 'rgba(125, 211, 252, 0.10)'
                      : 'var(--row-hover)',
                borderColor:
                  activeEvent.kind === 'missable'
                    ? 'var(--amber-line)'
                    : activeEvent.kind === 'radar_unavailable'
                      ? 'rgba(125, 211, 252, 0.35)'
                      : 'var(--line)',
              }}
            >
              <BadgeImage
                src={activeEvent.badgeUrl}
                size={28}
                className="w-7 h-7 rounded-md object-cover shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  {activeEvent.kind === 'missable' ? (
                    <MissableAlertIcon size={13} />
                  ) : activeEvent.kind === 'radar_unavailable' ? (
                    <RadarOffIcon size={13} />
                  ) : activeEvent.kind === 'borderless_tip' ? (
                    <MonitorTipIcon size={13} />
                  ) : (
                    <TrophyIcon tier={activeEvent.tier} size={13} />
                  )}
                  <span className="text-xs font-semibold truncate">{activeEvent.title}</span>
                  <span
                    className="mono text-[10px] shrink-0 ml-auto font-medium"
                    style={{
                      color:
                        activeEvent.kind === 'missable'
                          ? 'var(--amber)'
                          : activeEvent.kind === 'radar_unavailable'
                            ? 'var(--tier-diamond)'
                            : activeEvent.kind === 'borderless_tip'
                              ? 'var(--tier-silver)'
                              : 'var(--accent)',
                    }}
                  >
                    {activeEvent.kind === 'radar_unavailable'
                      ? `${activeEvent.points} perd.`
                      : activeEvent.kind === 'borderless_tip'
                        ? 'Dica'
                        : `+${activeEvent.points}p`}
                  </span>
                </div>
                <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                  {activeEvent.description}
                </p>
              </div>
            </div>
          )}

          {/* SCROLLABLE BODY */}
          <div ref={scrollAreaRef} className="island-scroll-area">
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
                soundState={soundState}
                onSoundStateChange={setSoundState}
                onCloseSettings={() => setSettingsOpen(false)}
              />
            ) : isPlaying && game ? (
              <InGameView game={game} />
            ) : (
              <div key={activeTab} className="rh-tab-fade">
                {activeTab === 'perfil' ? (
                  <ProfileTab
                    snapshot={snapshot}
                    pinnedSet={pinnedSet}
                    onTogglePinGame={togglePinGame}
                    awardsOpen={awardsOpen}
                    onToggleAwards={() => setAwardsOpen((prev) => !prev)}
                  />
                ) : activeTab === 'favoritos' ? (
                  <FavoritesTab
                    favorites={snapshot.favorites}
                    pinnedSet={pinnedSet}
                    onTogglePinGame={togglePinGame}
                  />
                ) : (
                  <NewsTab
                    connected={snapshot.account.connected}
                    syncError={snapshot.account.syncError}
                    syncing={syncing}
                    news={snapshot.news}
                    highlightedIds={highlightedNewsIds}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
