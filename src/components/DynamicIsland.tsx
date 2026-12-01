import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  IslandEventPayload,
  RetroHelperSnapshot,
  TrophyTier,
} from '../shared/types';
import { getTrophyTierInfo } from '../shared/trophy';
import { RhLogo } from './RhLogo';
import { IconSpinBox, TrophyIcon } from './TrophyIcon';
import { MarqueeText } from './MarqueeText';
import { AccountSetupForm } from './AccountSetupForm';

interface DynamicIslandProps {
  snapshot: RetroHelperSnapshot;
  onRefreshSnapshot: (next: RetroHelperSnapshot) => void;
}

export function DynamicIsland({ snapshot, onRefreshSnapshot }: DynamicIslandProps) {
  const [expanded, setExpanded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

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

  const eventQueueRef = useRef<IslandEventPayload[]>([]);
  const playingEventRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const hoveredRef = useRef(false);

  const clearEventTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const syncWindowInteractivity = useCallback((isHover: boolean, isExp: boolean) => {
    window.retroHelper?.setOverlayInteractive(isHover || isExp);
  }, []);

  const playNextQueuedEvent = useCallback(() => {
    if (playingEventRef.current) return;
    const next = eventQueueRef.current.shift();
    if (!next) return;

    playingEventRef.current = true;
    clearEventTimers();

    // Collapse panel if open so the vertical 34px -> 62px Dynamic Island choreography plays cleanly
    setExpanded(false);
    setSettingsOpen(false);
    syncWindowInteractivity(hoveredRef.current, false);

    setEventIconSwapped(false);
    setEventBeat(1);
    setActiveEvent(next);

    // Spin RH -> Trophy / Missable Symbol
    const tSpin = window.setTimeout(() => {
      setEventIconSwapped(true);
    }, 35);

    // Beat 2 (after 2.4s): Slide Name -> Brief Description
    const tBeat2 = window.setTimeout(() => {
      setEventBeat(2);
    }, 2400);

    // Collapse back to 34px (after 5.3s) while spinning back into RH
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

    const offCollapse = window.retroHelper.onCollapseRequest(() => {
      setExpanded(false);
      setSettingsOpen(false);
      hoveredRef.current = false;
      syncWindowInteractivity(false, false);
    });

    const offExpand = window.retroHelper.onExpandRequest((openCfg) => {
      clearEventTimers();
      playingEventRef.current = false;
      setActiveEvent(null);
      setExpanded(true);
      if (openCfg) setSettingsOpen(true);
      syncWindowInteractivity(true, true);
      if (!snapshot.isPlaying && snapshot.unreadCount > 0) {
        void window.retroHelper.markNewsRead().then(onRefreshSnapshot);
      }
    });

    return () => {
      offEvent();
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

  // Keyboard Escape closes the expanded island
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && expanded) {
        setExpanded(false);
        setSettingsOpen(false);
        syncWindowInteractivity(hoveredRef.current, false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded, syncWindowInteractivity]);

  const handleOpenIsland = () => {
    if (expanded) return;
    clearEventTimers();
    playingEventRef.current = false;
    setActiveEvent(null);
    setExpanded(true);
    syncWindowInteractivity(true, true);

    if (!snapshot.isPlaying && snapshot.unreadCount > 0) {
      void window.retroHelper.markNewsRead().then(onRefreshSnapshot);
    }
  };

  const handleCloseIsland = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setExpanded(false);
    setSettingsOpen(false);
    syncWindowInteractivity(hoveredRef.current, false);
  };

  const isPlaying = snapshot.isPlaying && Boolean(snapshot.activeGame);
  const game = snapshot.activeGame;
  const hasUnreadGlow = !isPlaying && snapshot.unreadCount > 0;

  const islandClasses = [
    'dynamic-island',
    !isPlaying ? 'is-idle-collapsed' : '',
    hasUnreadGlow ? 'has-notif-glow' : '',
    activeEvent ? `is-vertical-event event-${activeEvent.kind}` : '',
    expanded ? 'is-expanded' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const activeTierInfo = activeEvent ? getTrophyTierInfo(activeEvent.points) : null;

  return (
    <div className="w-full h-full flex justify-end items-start pt-2 pr-3 pointer-events-none">
      <div
        className={`${islandClasses} pointer-events-auto`}
        style={{ '--island-alpha': snapshot.settings.opacity } as React.CSSProperties}
        onMouseEnter={() => {
          hoveredRef.current = true;
          syncWindowInteractivity(true, expanded);
        }}
        onMouseLeave={() => {
          hoveredRef.current = false;
          syncWindowInteractivity(false, expanded);
        }}
      >
        {/* COLLAPSED CAPSULE OR VERTICAL-ONLY EVENT */}
        {!expanded && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label="Abrir RetroHelper"
            onClick={handleOpenIsland}
            className={`w-full h-full flex items-center text-xs text-left cursor-pointer select-none ${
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
        )}

        {/* CLICK-EXPANDED PANEL */}
        {expanded && (
          <div className="w-full">
            {/* Expanded Top Header */}
            <div
              className="flex items-center justify-between px-3.5 h-10 border-b select-none"
              style={{ borderColor: 'var(--line)' }}
            >
              <div className="flex items-center gap-2 text-xs min-w-0">
                <RhLogo inactive={!isPlaying} hasGlow={hasUnreadGlow} size={20} />
                <span className="font-semibold tracking-tight">RetroHelper</span>
                <span className="mono text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                  {isPlaying && game
                    ? `· ${game.emulatorName ?? 'Em jogo'}`
                    : snapshot.account.mode === 'demo'
                      ? '· Demo'
                      : '· Fora do jogo'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void window.retroHelper.syncNow().then(onRefreshSnapshot)}
                  title="Sincronizar agora"
                  aria-label="Sincronizar agora"
                  className="px-2 py-0.5 rounded text-[11px] cursor-pointer"
                  style={{ background: 'var(--row)', color: 'var(--ink-2)' }}
                >
                  ↻
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen((prev) => !prev)}
                  className="px-2 py-0.5 rounded text-[11px] cursor-pointer"
                  style={{
                    background: settingsOpen ? 'var(--accent-soft)' : 'var(--row)',
                    color: settingsOpen ? 'var(--accent)' : 'var(--ink-2)',
                  }}
                >
                  Config
                </button>
                <button
                  type="button"
                  onClick={handleCloseIsland}
                  className="px-2 py-0.5 rounded text-[11px] cursor-pointer"
                  style={{ background: 'var(--row)', color: 'var(--ink-2)' }}
                >
                  Recolher
                </button>
              </div>
            </div>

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
                  onCloseSettings={() => setSettingsOpen(false)}
                />
              ) : isPlaying && game ? (
                /* EXPANDED CONTEXT 1: IN-GAME */
                <div className="p-3.5 space-y-3">
                  {/* Account Setup Prompt Banner when running in Demo without account */}
                  {!snapshot.account.connected && (
                    <div
                      className="px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-[11px]"
                      style={{
                        background: 'var(--accent-soft)',
                        borderColor: 'rgba(82, 224, 157, 0.28)',
                      }}
                    >
                      <span style={{ color: 'var(--ink)' }}>
                        Modo demonstração ativo
                      </span>
                      <button
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        className="font-semibold underline cursor-pointer shrink-0"
                        style={{ color: 'var(--accent)' }}
                      >
                        Conectar conta RA
                      </button>
                    </div>
                  )}

                  {/* Game Identity */}
                  <div className="flex items-center gap-3">
                    <div
                      className="w-12 h-12 shrink-0 rounded-lg overflow-hidden border"
                      style={{ borderColor: 'var(--line)' }}
                    >
                      <img
                        src={game.coverUrl}
                        alt=""
                        width={48}
                        height={48}
                        className="w-full h-full object-cover"
                      />
                    </div>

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
                /* EXPANDED CONTEXT 2: OUT OF GAME (News + Last Played % + Ideas) */
                <div className="p-3.5 space-y-3">
                  {!snapshot.account.connected && (
                    <div
                      className="px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-[11px]"
                      style={{
                        background: 'var(--accent-soft)',
                        borderColor: 'rgba(82, 224, 157, 0.28)',
                      }}
                    >
                      <span style={{ color: 'var(--ink)' }}>
                        Conecte sua conta para dados reais
                      </span>
                      <button
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        className="font-semibold underline cursor-pointer shrink-0"
                        style={{ color: 'var(--accent)' }}
                      >
                        Conectar agora
                      </button>
                    </div>
                  )}

                  {/* Site News */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: 'var(--ink-2)' }}>
                        Notícias do RetroAchievements
                      </span>
                      <span className="mono text-[10px]" style={{ color: 'var(--accent)' }}>
                        {snapshot.news.length} itens
                      </span>
                    </div>

                    <div
                      className="rh-accordion rounded-lg border overflow-hidden"
                      style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
                      aria-label="Notícias do RetroAchievements"
                    >
                      {snapshot.news.map((item, idx) => (
                        <details key={item.id} open={idx === 0}>
                          <summary className="text-xs">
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
                            className="px-3 pb-2.5 pl-6 text-xs leading-relaxed"
                            style={{ color: 'var(--ink-2)' }}
                          >
                            {item.summary}
                          </div>
                        </details>
                      ))}
                    </div>
                  </div>

                  {/* Unfinished Games (% Masterizado) & Backlog Ideas */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: 'var(--ink-2)' }}>
                        Últimos jogados & Ideias futuras
                      </span>
                      <span className="mono text-[10px]" style={{ color: 'var(--ink-3)' }}>
                        Seu ritmo
                      </span>
                    </div>

                    {snapshot.suggestions.length === 0 ? (
                      <div
                        className="p-3 rounded-lg border text-xs"
                        style={{
                          background: 'var(--row)',
                          borderColor: 'var(--line)',
                          color: 'var(--ink-2)',
                        }}
                      >
                        Jogue ou adicione jogos ao Quero Jogar no RetroAchievements para ver sugestões aqui.
                      </div>
                    ) : (
                      <div
                        className="rh-accordion rounded-lg border overflow-hidden"
                        style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
                        aria-label="Últimos jogados e ideias futuras"
                      >
                        {snapshot.suggestions.map((sug, idx) => (
                          <details key={sug.id} open={idx === 0}>
                            <summary className="text-xs">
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
                              className="px-3 pb-2.5 pl-6 text-xs leading-relaxed"
                              style={{ color: 'var(--ink-2)' }}
                            >
                              {sug.detail}
                            </div>
                          </details>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
