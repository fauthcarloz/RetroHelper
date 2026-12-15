import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { RetroHelperSnapshot } from '../shared/types';
import { getProgressTrophyTierInfo } from '../shared/trophy';
import { FALLBACK_BADGE_SVG, GameIcon } from './GameIcon';
import { TrophyIcon } from './TrophyIcon';
import {
  ChevronIcon,
  EmptyState,
  FilterBar,
  PinIcon,
  SectionChevron,
  formatDurationMinutes,
  usePersistedOpen,
} from './FilterBar';

const RECENT_DESC_MAX_LEN = 140;

function truncateDescription(
  text: string | undefined,
  maxLen = RECENT_DESC_MAX_LEN
): { text: string; truncated: boolean } {
  const clean = (text ?? '').trim();
  if (clean.length <= maxLen) {
    return { text: clean, truncated: false };
  }
  const slice =
    clean.slice(0, maxLen).replace(/\s+\S*$/, '').trimEnd() ||
    clean.slice(0, maxLen).trimEnd();
  return { text: `${slice}...`, truncated: true };
}

interface HoveredAwardState {
  title: string;
  anchorCenterX: number;
  anchorTop: number;
  anchorBottom: number;
  boundsLeft: number;
  boundsRight: number;
}

function BadgeTooltip({ award }: { award: HoveredAwardState }) {
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({
    left: award.anchorCenterX,
    top: award.anchorTop - 6,
  });

  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el) return;
    const tipWidth = el.offsetWidth;
    const tipHeight = el.offsetHeight;
    const margin = 8;

    const minLeft = award.boundsLeft + margin;
    const maxLeft = Math.max(minLeft, award.boundsRight - tipWidth - margin);
    const idealLeft = award.anchorCenterX - tipWidth / 2;
    const clampedLeft = Math.min(Math.max(idealLeft, minLeft), maxLeft);

    const aboveTop = award.anchorTop - tipHeight - 6;
    const top = aboveTop < 6 ? award.anchorBottom + 6 : aboveTop;

    setPos({ left: clampedLeft, top });
  }, [award]);

  return createPortal(
    <div
      ref={tipRef}
      role="tooltip"
      className="rh-badge-tooltip"
      style={{
        left: pos.left,
        top: pos.top,
      }}
    >
      {award.title}
    </div>,
    document.body
  );
}

interface ProfileTabProps {
  snapshot: RetroHelperSnapshot;
  pinnedSet: Set<number>;
  onTogglePinGame: (gameId: number) => void;
  awardsOpen: boolean;
  onToggleAwards: () => void;
}

export function ProfileTab({
  snapshot,
  pinnedSet,
  onTogglePinGame,
  awardsOpen,
  onToggleAwards,
}: ProfileTabProps) {
  const [incSearch, setIncSearch] = useState('');
  const [incConsole, setIncConsole] = useState('ALL');
  const [expandedRecentKey, setExpandedRecentKey] = useState<string | null>(null);
  const [expandedIncompleteId, setExpandedIncompleteId] = useState<number | null>(null);
  const [playStatsOpen, setPlayStatsOpen] = usePersistedOpen('rh.sec.profile.playStats', false);
  const [recentAchOpen, setRecentAchOpen] = usePersistedOpen('rh.sec.profile.recentAch', true);
  const [incompleteOpen, setIncompleteOpen] = usePersistedOpen('rh.sec.profile.incomplete', true);
  const [hoveredAward, setHoveredAward] = useState<HoveredAwardState | null>(null);

  const lastGamePct = snapshot.lastGame
    ? Math.min(100, Math.max(0, Number(snapshot.lastGame.masteryPct) || 0))
    : 0;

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

  return (
    <div className="px-3.5 py-2.5 space-y-2.5">
      {snapshot.profile && (
        <section className="space-y-2.5" aria-label="Perfil RetroAchievements">
          <div
            className="relative overflow-hidden rounded-xl border"
            style={{
              background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.07) 0%, var(--row) 65%)',
              borderColor: 'var(--line)',
            }}
          >
            {snapshot.profile.avatarUrl && (
              <div
                aria-hidden="true"
                className="absolute -inset-x-4 -top-4 h-24 bg-cover bg-center blur-xl opacity-25 scale-115 pointer-events-none"
                style={{
                  backgroundImage: `url("${snapshot.profile.avatarUrl}")`,
                  maskImage: 'linear-gradient(135deg, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.15) 85%)',
                  WebkitMaskImage:
                    'linear-gradient(135deg, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.15) 85%)',
                }}
              />
            )}
            <div className="relative flex items-center gap-2.5 p-2">
              <div
                className="relative rounded-lg p-0.5 shrink-0"
                style={{
                  background: 'linear-gradient(145deg, rgba(255,255,255,0.22), rgba(255,255,255,0.05))',
                }}
              >
                <img
                  src={snapshot.profile.avatarUrl}
                  alt={snapshot.profile.username}
                  width={42}
                  height={42}
                  onError={(e) => {
                    if (e.currentTarget.src !== FALLBACK_BADGE_SVG) {
                      e.currentTarget.src = FALLBACK_BADGE_SVG;
                    }
                  }}
                  className="w-[42px] h-[42px] rounded-md object-cover block"
                />
              </div>
              <div className="relative min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold tracking-tight truncate">
                    {snapshot.profile.username}
                  </span>
                  {snapshot.profile.rank && (
                    <span
                      className="mono text-[10px] px-1.5 py-0.2 rounded shrink-0"
                      style={{
                        background: 'rgba(255, 255, 255, 0.08)',
                        color: 'var(--ink-2)',
                      }}
                    >
                      #{snapshot.profile.rank.toLocaleString('pt-BR')}
                    </span>
                  )}
                </div>
                <p className="mono text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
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
                data-awards-toggle="true"
                onClick={onToggleAwards}
                aria-label="Ver todas as badges do perfil"
                aria-expanded={awardsOpen}
                className="inline-flex items-center justify-center px-1.5 py-1 text-[11px] cursor-pointer shrink-0"
                style={{
                  color: awardsOpen ? 'var(--ink)' : 'var(--ink-2)',
                }}
              >
                <span
                  className={`inline-flex items-center gap-1 transition-all duration-150 ${
                    awardsOpen ? 'font-semibold scale-[1.12] -translate-y-0.5' : 'font-medium'
                  }`}
                  style={{
                    filter: awardsOpen
                      ? 'drop-shadow(0 2px 6px rgba(255, 255, 255, 0.28))'
                      : undefined,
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
                </span>
              </button>
            </div>

            <div
              role="region"
              aria-label="Badges do perfil"
              aria-hidden={!awardsOpen}
              inert={!awardsOpen}
              className={`rh-awards-collapse ${awardsOpen ? 'is-open' : ''}`}
            >
              <div className="rh-awards-collapse-inner">
                <div className="px-2.5 pt-1.5 pb-1.5 space-y-2">
                  <div className="flex items-center justify-center text-[11px]">
                    <span className="font-medium text-center" style={{ color: 'var(--ink-2)' }}>
                      Badges do Perfil
                    </span>
                  </div>

                  {snapshot.profile.awards.length === 0 ? (
                    <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
                      Nenhuma badge visível ainda.
                    </p>
                  ) : (
                    <div
                      className="rh-awards-scroll rh-awards-grid grid grid-cols-4 gap-2 max-h-[252px] overflow-y-auto pt-3 pb-3 px-1.5"
                      onScroll={() => setHoveredAward(null)}
                    >
                      {snapshot.profile.awards.map((aw, idx) => {
                        const isSoftcoreAward = aw.isHardcore === false;
                        const tooltipLabel = isSoftcoreAward
                          ? `${aw.title} · Concluído (SC)`
                          : aw.title;
                        const showTooltip = (el: HTMLElement) => {
                          const rect = el.getBoundingClientRect();
                          const islandEl = el.closest('.dynamic-island');
                          const bounds = islandEl?.getBoundingClientRect();
                          setHoveredAward({
                            title: tooltipLabel,
                            anchorCenterX: rect.left + rect.width / 2,
                            anchorTop: rect.top,
                            anchorBottom: rect.bottom,
                            boundsLeft: bounds ? bounds.left : 0,
                            boundsRight: bounds ? bounds.right : window.innerWidth,
                          });
                        };

                        return (
                          <button
                            key={aw.id}
                            type="button"
                            onClick={() => aw.url && window.retroHelper?.openExternalUrl(aw.url)}
                            onMouseEnter={(e) => showTooltip(e.currentTarget)}
                            onMouseLeave={() => setHoveredAward(null)}
                            onFocus={(e) => showTooltip(e.currentTarget)}
                            onBlur={() => setHoveredAward(null)}
                            aria-label={tooltipLabel}
                            style={
                              {
                                '--badge-delay': `${Math.min(idx, 15) * 18}ms`,
                              } as React.CSSProperties
                            }
                            className="rh-badge-item group/badge relative overflow-hidden rounded-lg flex flex-col items-center justify-center p-1.5 cursor-pointer hover:bg-white/[0.08] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
                          >
                            {aw.iconUrl && (
                              <div
                                aria-hidden="true"
                                className="absolute inset-0 bg-cover bg-center blur-md scale-125 opacity-0 group-hover/badge:opacity-55 transition-opacity duration-200 pointer-events-none"
                                style={{ backgroundImage: `url("${aw.iconUrl}")` }}
                              />
                            )}
                            <div className="relative">
                              <img
                                src={aw.iconUrl}
                                alt={tooltipLabel}
                                width={40}
                                height={40}
                                onError={(e) => {
                                  if (e.currentTarget.src !== FALLBACK_BADGE_SVG) {
                                    e.currentTarget.src = FALLBACK_BADGE_SVG;
                                  }
                                }}
                                className={`rh-badge-icon relative w-10 h-10 rounded-md object-cover ${
                                  isSoftcoreAward
                                    ? 'ring-1 ring-slate-300/45'
                                    : 'ring-1 ring-[#eec34e]/35'
                                }`}
                              />
                              {isSoftcoreAward && (
                                <span
                                  aria-hidden="true"
                                  className="mono absolute -bottom-0.5 -right-0.5 px-1 py-px text-[8px] leading-none font-bold rounded bg-slate-900/90 text-slate-200 border border-slate-300/40"
                                >
                                  SC
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {awardsOpen && hoveredAward && <BadgeTooltip award={hoveredAward} />}
                </div>
              </div>
            </div>
          </div>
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
            <span className="font-semibold" style={{ color: 'var(--ink)' }}>
              Último jogo
            </span>
          </div>

          <button
            type="button"
            onClick={() =>
              snapshot.lastGame?.gameId &&
              window.retroHelper?.openExternalUrl(
                `https://retroachievements.org/game/${snapshot.lastGame.gameId}`
              )
            }
            aria-label={`Abrir ${snapshot.lastGame.title} no RetroAchievements`}
            className="rh-list-row group/row relative overflow-hidden w-full px-2 py-2 space-y-2 text-left cursor-pointer"
          >
            {snapshot.lastGame.coverUrl && (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-cover bg-center blur-xl opacity-0 group-hover/row:opacity-30 transition-opacity duration-200 pointer-events-none"
                style={{ backgroundImage: `url("${snapshot.lastGame.coverUrl}")` }}
              />
            )}
            <div className="relative flex items-center gap-2.5">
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
                  <span className="inline-flex items-center gap-1 mono text-[11px] font-medium shrink-0">
                    <TrophyIcon tier={getProgressTrophyTierInfo(lastGamePct).tier} size={12} />
                    <span style={{ color: 'var(--ink-3)' }}>
                      {snapshot.lastGame.earnedHardcore}/{snapshot.lastGame.totalAchievements}
                    </span>
                    <span style={{ color: 'var(--ink-3)' }}>·</span>
                    <span
                      className="font-semibold"
                      style={{ color: getProgressTrophyTierInfo(lastGamePct).colorVar }}
                    >
                      {lastGamePct}%
                    </span>
                  </span>
                </div>
                <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                  {snapshot.lastGame.consoleName} · {snapshot.lastGame.lastPlayedLabel}
                </p>
              </div>
            </div>

            <div
              className="relative w-full h-1 rounded-full overflow-hidden"
              style={{ background: 'rgba(255,255,255,0.08)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${lastGamePct}%`,
                  background:
                    lastGamePct >= 100
                      ? 'linear-gradient(90deg, var(--accent) 0%, #6ee7b7 100%)'
                      : 'var(--accent)',
                  boxShadow:
                    lastGamePct >= 100
                      ? '0 0 8px color-mix(in srgb, var(--accent) 45%, transparent)'
                      : undefined,
                }}
              />
            </div>
          </button>
        </section>
      )}

      {/* HISTÓRICO DE SESSÕES E TEMPO JOGADO */}
      {snapshot.playStats.sessionsCount > 0 && (
        <details
          open={playStatsOpen}
          onToggle={(e) => setPlayStatsOpen(e.currentTarget.open)}
          className="group pt-2.5 border-t"
          style={{ borderColor: 'var(--line)' }}
        >
          <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
            <span
              className="inline-flex items-center gap-1.5 font-semibold"
              style={{ color: 'var(--ink)' }}
            >
              <SectionChevron />
              <span>Tempo jogado</span>
            </span>
            <span className="mono text-[10px]" style={{ color: 'var(--ink-2)' }}>
              {formatDurationMinutes(snapshot.playStats.weekMinutes)} na semana ·{' '}
              {formatDurationMinutes(snapshot.playStats.totalMinutes)} total
            </span>
          </summary>

          <div className="mt-1 space-y-1">
            {snapshot.playStats.recentSessions.map((sess, idx) => (
              <div
                key={sess.id}
                className="flex items-center justify-between gap-2 py-1.5 text-[11px]"
                style={{
                  borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium truncate">{sess.gameTitle}</span>
                    {sess.source === 'remote' && (
                      <span
                        className="mono text-[9px] px-1 rounded shrink-0"
                        style={{
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }}
                      >
                        Remoto
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] truncate" style={{ color: 'var(--ink-3)' }}>
                    {sess.consoleName} ·{' '}
                    {new Date(sess.startedAt).toLocaleDateString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                    })}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="mono text-[11px] font-medium" style={{ color: 'var(--ink)' }}>
                    {formatDurationMinutes(sess.durationMinutes)}
                  </span>
                  {sess.achievementsEarned > 0 && (
                    <span
                      className="block mono text-[10px]"
                      style={{ color: 'var(--ink-2)' }}
                    >
                      +{sess.achievementsEarned} conq
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </details>
      )}

      {/* ÚLTIMAS CONQUISTAS */}
      {snapshot.recentAchievements.length > 0 && (
        <details
          open={recentAchOpen}
          onToggle={(e) => setRecentAchOpen(e.currentTarget.open)}
          className="group pt-2.5 border-t"
          style={{ borderColor: 'var(--line)' }}
        >
          <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
            <span
              className="inline-flex items-center gap-1.5 font-semibold"
              style={{ color: 'var(--ink)' }}
            >
              <SectionChevron />
              <span>Últimas conquistas</span>
            </span>
          </summary>

          <div className="mt-1.5 rh-row-list">
            {snapshot.recentAchievements.map((ach) => {
              const itemKey = `${ach.gameId}-${ach.id}`;
              const isItemOpen = expandedRecentKey === itemKey;
              const { text: descText, truncated: isTruncated } = truncateDescription(
                ach.description
              );

              return (
                <div
                  key={itemKey}
                  className={`rh-list-row group/row relative overflow-hidden ${
                    isItemOpen ? 'is-open' : ''
                  }`}
                >
                  {ach.badgeUrl && (
                    <div
                      aria-hidden="true"
                      className={`absolute inset-0 bg-cover bg-center blur-xl transition-opacity duration-200 pointer-events-none ${
                        isItemOpen
                          ? 'opacity-22 group-hover/row:opacity-30'
                          : 'opacity-0 group-hover/row:opacity-30'
                      }`}
                      style={{ backgroundImage: `url("${ach.badgeUrl}")` }}
                    />
                  )}
                  <button
                    type="button"
                    aria-expanded={isItemOpen}
                    onClick={() =>
                      setExpandedRecentKey((prev) => (prev === itemKey ? null : itemKey))
                    }
                    className="relative w-full flex items-center gap-2 px-1.5 py-2 text-left cursor-pointer"
                  >
                    <ChevronIcon open={isItemOpen} />
                    <img
                      src={ach.badgeUrl}
                      alt={ach.title}
                      width={30}
                      height={30}
                      onError={(e) => {
                        if (e.currentTarget.src !== FALLBACK_BADGE_SVG) {
                          e.currentTarget.src = FALLBACK_BADGE_SVG;
                        }
                      }}
                      className="relative w-[30px] h-[30px] rounded-md object-cover shrink-0"
                    />
                    <div className="relative min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <TrophyIcon tier={ach.tier} size={12} />
                        <span className="text-xs font-medium truncate">{ach.title}</span>
                      </div>
                      <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                        {ach.gameTitle} · {ach.unlockedAtLabel}
                      </p>
                    </div>
                    <span
                      className="relative mono text-[10px] shrink-0 font-medium px-1.5 py-0.5 rounded-md border"
                      style={{
                        color: 'var(--ink-2)',
                        background: 'rgba(255, 255, 255, 0.06)',
                        borderColor: 'rgba(255, 255, 255, 0.08)',
                      }}
                    >
                      +{ach.points}p
                    </span>
                  </button>

                  {isItemOpen && (
                    <div className="relative px-1.5 pb-2">
                      <div className="pl-5 flex items-start justify-between gap-2">
                        <p
                          className="text-[11px] leading-relaxed"
                          style={{ color: 'var(--ink-2)' }}
                        >
                          {descText || 'Sem descrição disponível.'}
                        </p>
                        {isTruncated && ach.url && (
                          <button
                            type="button"
                            onClick={() => window.retroHelper?.openExternalUrl(ach.url!)}
                            aria-label="Ver conquista completa no RetroAchievements"
                            className="shrink-0 w-5 h-5 rounded flex items-center justify-center text-[11px] font-medium cursor-pointer hover:opacity-80"
                            style={{ color: 'var(--accent)' }}
                          >
                            <span aria-hidden="true">↗</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </details>
      )}

      {/* TODOS OS JOGOS INCOMPLETOS */}
      {snapshot.incompleteGames.length > 0 && (
        <details
          open={incompleteOpen}
          onToggle={(e) => setIncompleteOpen(e.currentTarget.open)}
          className="group pt-2.5 border-t"
          style={{ borderColor: 'var(--line)' }}
        >
          <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
            <span
              className="inline-flex items-center gap-1.5 font-semibold"
              style={{ color: 'var(--ink)' }}
            >
              <SectionChevron />
              <span>Incompletos para finalizar</span>
            </span>
            <span className="mono text-[10px]" style={{ color: 'var(--ink-2)' }}>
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

          <div className="mt-1.5 rh-row-list">
            {filteredIncompleteGames.length === 0 ? (
              <p className="text-[11px] py-2 text-center" style={{ color: 'var(--ink-3)' }}>
                Nenhum jogo encontrado com esse filtro.
              </p>
            ) : (
              filteredIncompleteGames.map((inc) => {
                const isPinned = pinnedSet.has(inc.gameId);
                const isItemOpen = expandedIncompleteId === inc.gameId;
                return (
                  <div
                    key={inc.gameId}
                    className={`rh-list-row group/row relative overflow-hidden -mx-1.5 ${
                      isItemOpen ? 'is-open' : ''
                    }`}
                  >
                    {inc.iconUrl && (
                      <div
                        aria-hidden="true"
                        className={`absolute inset-0 bg-cover bg-center blur-xl transition-opacity duration-200 pointer-events-none ${
                          isItemOpen
                            ? 'opacity-22 group-hover/row:opacity-30'
                            : 'opacity-0 group-hover/row:opacity-30'
                        }`}
                        style={{ backgroundImage: `url("${inc.iconUrl}")` }}
                      />
                    )}
                    <div className="relative flex items-center gap-1.5 px-1.5 py-2">
                      <button
                        type="button"
                        aria-expanded={isItemOpen}
                        onClick={() =>
                          setExpandedIncompleteId((prev) =>
                            prev === inc.gameId ? null : inc.gameId
                          )
                        }
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer after:content-[''] after:absolute after:inset-0"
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
                            <span className="inline-flex items-center gap-1 mono text-[10px] shrink-0">
                              <TrophyIcon
                                tier={getProgressTrophyTierInfo(inc.masteryPct).tier}
                                size={11}
                              />
                              <span style={{ color: 'var(--ink-3)' }}>
                                {inc.earnedHardcore}/{inc.totalAchievements} ·
                              </span>
                              <span
                                className="font-semibold"
                                style={{
                                  color: getProgressTrophyTierInfo(inc.masteryPct).colorVar,
                                }}
                              >
                                {inc.masteryPct}%
                              </span>
                            </span>
                          </div>
                          <p
                            className="text-[11px] truncate"
                            style={{ color: 'var(--ink-3)' }}
                          >
                            {inc.consoleName} · faltam {inc.remainingCount} ·{' '}
                            {inc.lastPlayedLabel}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onTogglePinGame(inc.gameId)}
                        aria-label={isPinned ? 'Desafixar jogo' : 'Fixar no topo'}
                        className={`rh-btn-icon relative z-10 shrink-0 ${isPinned ? 'is-active' : ''}`}
                      >
                        <PinIcon filled={isPinned} />
                      </button>
                    </div>

                    {isItemOpen && (
                      <div className="relative px-1.5 pb-2">
                        <div className="pl-5 space-y-2">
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
                                style={{ color: 'var(--ink-2)' }}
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
                              className="rh-btn-link"
                            >
                              <span>Ver conquistas restantes no RA</span>
                              <span aria-hidden="true">↗</span>
                            </button>
                          )}
                        </div>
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
        <EmptyState
          title="Conecte sua conta do RetroAchievements"
          description="Clique na engrenagem acima para vincular seu usuário e Web API Key."
        />
      )}
    </div>
  );
}
