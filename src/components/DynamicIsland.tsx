import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type {
  RetroHelperSnapshot,
  TrophyTier,
} from '../shared/types';
import { getTrophyTierInfo } from '../shared/trophy';
import { getConsoleTheme } from '../shared/consoleTheme';
import { RhWordmark } from './RhLogo';
import { FALLBACK_BADGE_SVG, GameIcon } from './GameIcon';
import {
  IconSpinBox,
  MissableAlertIcon,
  MonitorTipIcon,
  RadarOffIcon,
  TrophyIcon,
} from './TrophyIcon';
import { MarqueeText } from './MarqueeText';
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

function getProgressTrophyTier(pct: number): TrophyTier {
  if (pct <= 25) return 'bronze';
  if (pct <= 50) return 'silver';
  if (pct <= 75) return 'gold';
  return 'diamond';
}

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

  const islandRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const expandedRef = useRef(false);

  const {
    activeEvent,
    eventIconSwapped,
    eventBeat,
    capsuleSpinState,
    enqueueEvent,
    resetActiveEvent,
  } = useIslandEventQueue(expandedRef);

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
          onMouseEnter={() => {
            hoveredRef.current = true;
            setIdleHovered(true);
            syncWindowInteractivity(true);
          }}
          onMouseLeave={() => {
            hoveredRef.current = false;
            setIdleHovered(false);
            syncWindowInteractivity(false);
          }}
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
          expanded || hasCapsuleWideContent
            ? () => {
                hoveredRef.current = true;
                setIdleHovered(true);
                syncWindowInteractivity(true);
              }
            : undefined
        }
        onMouseLeave={
          expanded || hasCapsuleWideContent
            ? () => {
                hoveredRef.current = false;
                setIdleHovered(false);
                syncWindowInteractivity(false);
              }
            : undefined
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
            !hasCapsuleWideContent
              ? 'justify-center px-0'
              : 'justify-between px-3 gap-2.5'
          }`}
        >
          {activeEvent ? (
            <div
              className="relative w-full flex items-center gap-2.5 min-w-0"
              role="status"
              aria-live="polite"
            >
              {(activeEvent.kind === 'radar_unavailable' || activeEvent.kind === 'borderless_tip') &&
                activeEvent.badgeUrl && (
                  <div
                    aria-hidden="true"
                    className="absolute -inset-x-4 -inset-y-3 bg-cover bg-center blur-xl opacity-45 scale-125 pointer-events-none"
                    style={{
                      backgroundImage: `url("${activeEvent.badgeUrl}")`,
                      maskImage:
                        'linear-gradient(90deg, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0.12) 100%)',
                      WebkitMaskImage:
                        'linear-gradient(90deg, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0.12) 100%)',
                    }}
                  />
                )}
              <div className="relative shrink-0">
                <div
                  key={activeEvent.id}
                  aria-hidden="true"
                  className="rh-event-badge-glow absolute -inset-2 rounded-xl blur-md pointer-events-none"
                  style={
                    (activeEvent.kind === 'radar_unavailable' ||
                      activeEvent.kind === 'borderless_tip') &&
                    activeEvent.badgeUrl
                      ? {
                          backgroundImage: `url("${activeEvent.badgeUrl}")`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : { background: eventGlowColor }
                  }
                />
                <div
                  className="relative w-[38px] h-[38px] rounded-lg overflow-hidden border"
                  style={{
                    borderColor:
                      activeEvent.kind === 'missable'
                        ? 'var(--amber-line)'
                        : activeEvent.kind === 'radar_unavailable'
                          ? 'rgba(125, 211, 252, 0.45)'
                          : 'rgba(255, 255, 255, 0.28)',
                  }}
                >
                  <img
                    src={activeEvent.badgeUrl}
                    alt=""
                    width={38}
                    height={38}
                    draggable={false}
                    onError={(e) => {
                      if (e.currentTarget.src !== FALLBACK_BADGE_SVG) {
                        e.currentTarget.src = FALLBACK_BADGE_SVG;
                      }
                    }}
                    className="w-full h-full object-cover"
                  />
                </div>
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
                  <div className="flex items-center justify-between gap-2 text-[11px] pl-[21px]">
                    <span
                      className="truncate"
                      style={{
                        color:
                          activeEvent.kind === 'missable'
                            ? 'var(--amber)'
                            : activeEvent.kind === 'radar_unavailable'
                              ? 'var(--tier-diamond)'
                              : activeEvent.kind === 'borderless_tip'
                                ? 'var(--tier-silver)'
                                : activeTierInfo?.colorVar,
                      }}
                    >
                      {activeEvent.kind === 'missable'
                        ? `Atenção: conquista perdível · ${activeEvent.points} pts`
                        : activeEvent.kind === 'radar_unavailable'
                          ? `Rich Presence genérico · ${activeEvent.points} ${
                              activeEvent.points === 1 ? 'perdível' : 'perdíveis'
                            }`
                          : activeEvent.kind === 'borderless_tip'
                            ? 'Dica de exibição · Alt+R'
                            : `${activeTierInfo?.label} · ${activeEvent.points} pts`}
                    </span>
                    {activeEvent.kind === 'unlock' && game && game.totalAchievements > 0 && (
                      <span
                        className="mono text-[10px] px-1.5 py-0.2 rounded shrink-0"
                        style={{
                          background: 'rgba(255, 255, 255, 0.08)',
                          color: 'var(--ink-2)',
                        }}
                      >
                        {game.earnedHardcore}/{game.totalAchievements}
                      </span>
                    )}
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
                isPlaying || localPreview ? 'justify-between gap-2.5' : 'justify-center'
              }`}
            >
              <span
                className={`flex items-center gap-2.5 min-w-0 ${
                  isPlaying || localPreview ? 'flex-1' : 'justify-center'
                }`}
              >
                {isPlaying && game ? (
                  <>
                    <GameIcon
                      src={game.coverUrl}
                      alt={game.title}
                      consoleName={game.consoleName}
                      size={20}
                      className="rounded"
                    />
                    <MarqueeText text={game.title} className="font-medium" />
                  </>
                ) : localPreview ? (
                  <>
                    <IconSpinBox
                      swapped={false}
                      inactiveRh={false}
                      glowRh={false}
                      altKind="unlock"
                      size={20}
                    />
                    <MarqueeText text={localPreview.gameTitle} className="font-medium" />
                  </>
                ) : useSharedRhMorph ? (
                  <span className="w-5 h-5 shrink-0" aria-hidden="true" />
                ) : (
                  <IconSpinBox
                    swapped={capsuleSpinState.swapped}
                    inactiveRh={!isPlaying}
                    glowRh={hasUnreadGlow}
                    altKind={capsuleSpinState.kind}
                    altTier={capsuleSpinState.tier}
                    size={20}
                  />
                )}
              </span>

              {isPlaying && game ? (
                <span
                  className="shrink-0 inline-flex items-center gap-1 mono text-[11px] font-medium pl-1"
                  style={{ color: 'var(--accent)' }}
                >
                  {game.masteryPct >= 100 ? (
                    '100% masterizado'
                  ) : (
                    <>
                      <TrophyIcon tier={getProgressTrophyTier(game.masteryPct)} size={12} />
                      <span>{game.masteryPct}%</span>
                    </>
                  )}
                </span>
              ) : localPreview ? (
                <span
                  className="shrink-0 mono text-[10px] font-medium pl-1"
                  style={{ color: 'var(--ink-3)' }}
                >
                  {localPreview.displayName}
                </span>
              ) : null}
            </div>
          )}
        </button>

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
          <div
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={finishDragGesture}
            onPointerCancel={finishDragGesture}
            onLostPointerCapture={finishDragGesture}
            className={`grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3.5 h-10 shrink-0 select-none ${
              settingsOpen || isPlaying
                ? dockEdge === 'bottom'
                  ? 'border-t'
                  : 'border-b'
                : ''
            } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
            style={{
              background: 'rgba(0, 0, 0, 0.16)',
              borderColor: settingsOpen || isPlaying ? 'var(--line)' : undefined,
            }}
          >
            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium min-w-0 truncate justify-self-start"
              style={{
                background: isPlaying
                  ? 'color-mix(in srgb, var(--accent) 12%, transparent)'
                  : 'rgba(255, 255, 255, 0.06)',
                borderColor: isPlaying
                  ? 'color-mix(in srgb, var(--accent) 34%, transparent)'
                  : 'rgba(255, 255, 255, 0.09)',
                color: isPlaying ? 'var(--accent)' : 'var(--ink-2)',
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{
                  background: isPlaying ? 'var(--accent)' : 'rgba(255, 255, 255, 0.28)',
                }}
              />
              <span className="truncate">
                {isPlaying && game
                  ? game.emulatorName ?? 'Em jogo'
                  : localPreview
                    ? `${localPreview.displayName} · Aguardando RA`
                    : 'Offline'}
              </span>
            </span>

            {/* Espaço reservado: a marca flutuante fica por cima daqui */}
            <div className="min-w-[96px] h-[22px] justify-self-center" aria-hidden="true" />

            <div className="flex items-center gap-1 shrink-0 justify-self-end" data-no-drag="true">
              {snapshot.account.connected && snapshot.account.mode === 'live' && (
                <button
                  type="button"
                  onClick={() => void handleSyncNow()}
                  disabled={syncing}
                  aria-label="Atualizar dados do RetroAchievements"
                  title="Atualizar agora"
                  className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-opacity hover:opacity-80 disabled:opacity-50"
                  style={{
                    background: 'transparent',
                    color: syncing ? 'var(--accent)' : 'var(--ink-2)',
                  }}
                >
                  <svg
                    width={14}
                    height={14}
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
              )}
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                aria-label="Configurações"
                aria-pressed={settingsOpen}
                className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-opacity hover:opacity-80"
                style={{
                  background: 'transparent',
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
              <img
                src={activeEvent.badgeUrl}
                alt=""
                width={28}
                height={28}
                onError={(e) => {
                  if (e.currentTarget.src !== FALLBACK_BADGE_SVG) {
                    e.currentTarget.src = FALLBACK_BADGE_SVG;
                  }
                }}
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
