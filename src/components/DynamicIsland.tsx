import { useCallback, useEffect, useRef, useState } from 'react';
import type {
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

export function DynamicIsland({ snapshot, onRefreshSnapshot }: DynamicIslandProps) {
  const [expanded, setExpanded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [livePlacement, setLivePlacement] = useState<IslandPlacement>(snapshot.placement);
  const [isDragging, setIsDragging] = useState(false);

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

  const isPlaying = snapshot.isPlaying && Boolean(snapshot.activeGame);
  const game = snapshot.activeGame;
  const headerFeaturedIconUrl =
    game?.coverUrl ?? snapshot.lastGame?.coverUrl ?? snapshot.news[0]?.iconUrl ?? null;
  const headerFeaturedConsole =
    game?.consoleName ?? snapshot.lastGame?.consoleName ?? snapshot.news[0]?.consoleName ?? 'RA';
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
            /* VERTICAL EVENT (Width locked at 320px, Height 62px < 2x) */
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
                {/* Beat 1: Spinning RH -> Trophy/Alert + Name + Points */}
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

                {/* Beat 2: Brief Description */}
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
            /* NORMAL 34px CAPSULE */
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

        {/* LAYER 2: EXPANDED PANEL (Kept mounted at fixed 384px width for zero-reflow symmetric morph) */}
        <div
          className="island-panel-layer flex flex-col"
          aria-hidden={!expanded}
          inert={!expanded}
        >
          {/* Draggable Expanded Top Header */}
          <div
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={finishDragGesture}
            onPointerCancel={finishDragGesture}
            onLostPointerCapture={finishDragGesture}
            title="Arraste horizontalmente ou para o topo/base da tela"
            className={`flex items-center justify-between px-3.5 h-10 shrink-0 border-b select-none ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
            style={{ borderColor: 'var(--line)' }}
          >
            <div className="flex items-center gap-2 text-xs min-w-0">
              <RhLogo inactive={!isPlaying} hasGlow={hasUnreadGlow} size={18} />
              <GameIcon
                src={headerFeaturedIconUrl}
                consoleName={headerFeaturedConsole}
                size={20}
                className="rounded-md"
              />
              <span className="font-semibold tracking-tight">RetroHelper</span>
              <span className="mono text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                {isPlaying && game
                  ? `· ${game.emulatorName ?? 'Em jogo'}`
                  : '· Sem jogo'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0" data-no-drag="true">
              <button
                type="button"
                onClick={() => void handleSyncNow()}
                title="Sincronizar agora"
                aria-label="Sincronizar agora"
                className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--row)', color: 'var(--ink-2)' }}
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

              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                title="Configurações"
                aria-label="Configurações"
                aria-pressed={settingsOpen}
                className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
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

          {/* Scrollable Body */}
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
              /* EXPANDED CONTEXT 1: IN-GAME */
              <div className="p-3.5 space-y-3">
                {/* Game Identity */}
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

                {/* Descriptive Percentages Card */}
                <div
                  className="p-2.5 rounded-lg border space-y-2"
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
                      style={{ width: `${game.masteryPct}%`, background: 'var(--accent)' }}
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
                        ? `${game.missablesRemaining} perdíveis restantes`
                        : '0 perdíveis restantes'}
                    </span>
                  </div>
                </div>

                {/* Next Achievements Accordion */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span style={{ color: 'var(--ink-2)' }}>Próximas metas da campanha</span>
                    <span style={{ color: 'var(--ink-3)' }}>Clique p/ descrição</span>
                  </div>

                  {game.nextAchievements.length === 0 ? (
                    <div
                      className="p-3 rounded-lg border text-xs text-center"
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
                      className="rh-accordion rounded-lg border overflow-hidden"
                      style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
                      aria-label="Conquistas pendentes da sessão"
                    >
                      {game.nextAchievements.map((ach, idx) => {
                        const tierInfo = getTrophyTierInfo(ach.points);
                        return (
                          <details key={ach.id} open={idx === 0 && ach.isMissable}>
                            <summary className="text-xs">
                              <TrophyIcon tier={ach.tier} size={14} />
                              <span className="font-medium truncate flex-1">{ach.title}</span>
                              {ach.isMissable ? (
                                <span
                                  className="mono text-[10px] px-1.5 py-0.5 rounded shrink-0"
                                  style={{
                                    background: 'var(--amber-soft)',
                                    color: 'var(--amber)',
                                  }}
                                >
                                  Perdível · {ach.points}p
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
            ) : (
              /* EXPANDED CONTEXT 2: OUT OF GAME (Last Game + Scrollable RA News + Backlog) */
              <div className="p-3.5 space-y-3">
                {/* Last Played Game Card when account has recent history */}
                {snapshot.lastGame && (
                  <div
                    className="p-2.5 rounded-lg border flex items-center gap-2.5"
                    style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
                  >
                    <GameIcon
                      src={snapshot.lastGame.coverUrl}
                      alt={snapshot.lastGame.title}
                      consoleName={snapshot.lastGame.consoleName}
                      size={40}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold truncate">
                          {snapshot.lastGame.title}
                        </span>
                        <span
                          className="mono text-[10px] shrink-0"
                          style={{ color: 'var(--accent)' }}
                        >
                          {snapshot.lastGame.masteryPct}% HC
                        </span>
                      </div>
                      <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                        {snapshot.lastGame.consoleName} · {snapshot.lastGame.lastPlayedLabel}
                      </p>
                    </div>
                  </div>
                )}

                {/* RetroAchievements News (Scrollable) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span style={{ color: 'var(--ink-2)' }}>
                      Notícias & Destaques do RetroAchievements
                    </span>
                    <span className="mono text-[10px]" style={{ color: 'var(--accent)' }}>
                      {snapshot.news.length} destaques
                    </span>
                  </div>

                  <div
                    className="rh-accordion rounded-lg border overflow-hidden"
                    style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
                    aria-label="Notícias do RetroAchievements"
                  >
                    {snapshot.news.map((item, idx) => (
                      <details key={item.id} open={idx < 2}>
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
                              className="text-[11px] font-medium underline cursor-pointer"
                              style={{ color: 'var(--accent)' }}
                            >
                              Ver página no RetroAchievements
                            </button>
                          )}
                        </div>
                      </details>
                    ))}
                  </div>
                </div>

                {/* Unfinished Games (% Masterizado) & Backlog Ideas */}
                {snapshot.suggestions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: 'var(--ink-2)' }}>
                        Últimos jogados & Quero Jogar
                      </span>
                      <span className="mono text-[10px]" style={{ color: 'var(--ink-3)' }}>
                        Seu ritmo
                      </span>
                    </div>

                    <div
                      className="rh-accordion rounded-lg border overflow-hidden"
                      style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
                      aria-label="Últimos jogados e ideias futuras"
                    >
                      {snapshot.suggestions.map((sug, idx) => (
                        <details key={sug.id} open={idx === 0}>
                          <summary className="text-xs">
                            <GameIcon
                              src={sug.iconUrl}
                              alt={sug.title}
                              consoleName={sug.consoleName}
                              size={28}
                              className="rounded-md"
                            />
                            <span className="font-medium truncate flex-1">
                              {sug.title} ({sug.consoleName})
                            </span>
                            <span
                              className="mono text-[10px] shrink-0"
                              style={{
                                color:
                                  sug.rightTone === 'accent'
                                    ? 'var(--accent)'
                                    : 'var(--ink-2)',
                              }}
                            >
                              {sug.rightLabel}
                            </span>
                          </summary>
                          <div
                            className="px-3 pb-2.5 pl-6 text-xs leading-relaxed space-y-1.5"
                            style={{ color: 'var(--ink-2)' }}
                          >
                            <p>{sug.detail}</p>
                            {sug.url && (
                              <button
                                type="button"
                                onClick={() => window.retroHelper?.openExternalUrl(sug.url!)}
                                className="text-[11px] font-medium underline cursor-pointer"
                                style={{ color: 'var(--accent)' }}
                              >
                                Abrir set no RetroAchievements
                              </button>
                            )}
                          </div>
                        </details>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
