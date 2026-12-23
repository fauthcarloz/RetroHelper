import type { PointerEventHandler } from 'react';
import type { ActiveGameState, IslandEventPayload } from '../shared/types';
import { getProgressTrophyTierInfo, type TrophyTierInfo } from '../shared/trophy';
import type { CapsuleSpinState } from '../hooks/useIslandEventQueue';
import { BadgeImage, GameIcon } from './GameIcon';
import { MarqueeText } from './MarqueeText';
import { IconSpinBox, TrophyIcon } from './TrophyIcon';

interface CollapsedCapsuleProps {
  expanded: boolean;
  isDragging: boolean;
  hasCapsuleWideContent: boolean;
  isPlaying: boolean;
  game: ActiveGameState | null;
  localPreview: { displayName: string; gameTitle: string } | null;
  activeEvent: IslandEventPayload | null;
  activeTierInfo: TrophyTierInfo | null;
  eventGlowColor: string;
  eventIconSwapped: boolean;
  eventBeat: 1 | 2;
  useSharedRhMorph: boolean;
  capsuleSpinState: CapsuleSpinState;
  hasUnreadGlow: boolean;
  onPointerDown: PointerEventHandler<HTMLElement>;
  onPointerMove: PointerEventHandler<HTMLElement>;
  onPointerUp: PointerEventHandler<HTMLElement>;
  onPointerCancel: PointerEventHandler<HTMLElement>;
  onLostPointerCapture: PointerEventHandler<HTMLElement>;
  onOpenIsland: () => void;
  onEventMouseEnter?: () => void;
  onEventMouseLeave?: () => void;
}

export function CollapsedCapsule({
  expanded,
  isDragging,
  hasCapsuleWideContent,
  isPlaying,
  game,
  localPreview,
  activeEvent,
  activeTierInfo,
  eventGlowColor,
  eventIconSwapped,
  eventBeat,
  useSharedRhMorph,
  capsuleSpinState,
  hasUnreadGlow,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onLostPointerCapture,
  onOpenIsland,
  onEventMouseEnter,
  onEventMouseLeave,
}: CollapsedCapsuleProps) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-hidden={expanded}
      tabIndex={expanded ? -1 : 0}
      aria-label="Abrir RetroHelper"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onLostPointerCapture}
      onMouseEnter={activeEvent ? onEventMouseEnter : undefined}
      onMouseLeave={activeEvent ? onEventMouseLeave : undefined}
      onClick={onOpenIsland}
      className={`island-capsule-layer w-full flex items-center text-xs text-left select-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-pointer'
      } ${!hasCapsuleWideContent ? 'justify-center px-0' : 'justify-between px-3 gap-2.5'}`}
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
              <BadgeImage
                src={activeEvent.badgeUrl}
                size={38}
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
                <span className="text-xs font-semibold truncate">{activeEvent.title}</span>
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
                      ? `Local não informado pelo jogo · ${activeEvent.points} ${
                          activeEvent.points === 1 ? 'perdível' : 'perdíveis'
                        }`
                      : activeEvent.kind === 'borderless_tip'
                        ? 'Dica de exibição · Alt+X'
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
              <p className="text-[11px] leading-snug line-clamp-2" style={{ color: 'var(--ink-2)' }}>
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
            (() => {
              const progressTier = getProgressTrophyTierInfo(game.masteryPct);
              return (
                <span
                  className="shrink-0 inline-flex items-center gap-1 mono text-[11px] font-medium pl-1"
                  style={{ color: progressTier.colorVar }}
                >
                  {game.masteryPct >= 100 ? (
                    '100% masterizado'
                  ) : (
                    <>
                      <TrophyIcon tier={progressTier.tier} size={12} />
                      <span>{game.masteryPct}%</span>
                    </>
                  )}
                </span>
              );
            })()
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
  );
}
