import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { RetroHelperSnapshot } from '../shared/types';
import { GameIcon } from './GameIcon';
import { TrophyIcon } from './TrophyIcon';
import {
  ChevronIcon,
  EmptyState,
  FilterBar,
  PinIcon,
  SectionChevron,
  formatDurationMinutes,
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
    <div className="p-3.5 space-y-3.5">
      {snapshot.profile && (
        <section className="space-y-2.5" aria-label="Perfil RetroAchievements">
          <div
            className="flex items-center gap-2.5 p-2 rounded-xl border"
            style={{
              background: 'linear-gradient(135deg, var(--accent-soft) 0%, var(--row) 65%)',
              borderColor: 'var(--line)',
            }}
          >
            <div
              className="rounded-lg p-0.5 shrink-0"
              style={{
                background: 'linear-gradient(145deg, rgba(255,255,255,0.22), rgba(255,255,255,0.05))',
              }}
            >
              <img
                src={snapshot.profile.avatarUrl}
                alt={snapshot.profile.username}
                width={42}
                height={42}
                className="w-[42px] h-[42px] rounded-md object-cover block"
              />
            </div>
            <div className="min-w-0 flex-1">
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
              data-awards-toggle="true"
              onClick={onToggleAwards}
              aria-label="Ver todas as badges do perfil"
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

          {awardsOpen && (
            <div
              role="region"
              aria-label="Badges do perfil"
              className="rounded-xl border p-3 space-y-2"
              style={{
                background: 'var(--surface-pop)',
                borderColor: 'var(--line)',
              }}
            >
              <div className="flex items-center text-[11px]">
                <span className="font-medium" style={{ color: 'var(--ink-2)' }}>
                  Badges do Perfil
                </span>
              </div>

              {snapshot.profile.awards.length === 0 ? (
                <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
                  Nenhuma badge visível ainda.
                </p>
              ) : (
                <div
                  className="rh-awards-scroll grid grid-cols-4 gap-2.5 max-h-[220px] overflow-y-auto pr-1"
                  onScroll={() => setHoveredAward(null)}
                >
                  {snapshot.profile.awards.map((aw) => {
                    const showTooltip = (el: HTMLElement) => {
                      const rect = el.getBoundingClientRect();
                      const islandEl = el.closest('.dynamic-island');
                      const bounds = islandEl?.getBoundingClientRect();
                      setHoveredAward({
                        title: aw.title,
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
                        aria-label={aw.title}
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
                    );
                  })}
                </div>
              )}

              {hoveredAward && <BadgeTooltip award={hoveredAward} />}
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

      {/* HISTÓRICO DE SESSÕES E TEMPO JOGADO */}
      {snapshot.playStats.sessionsCount > 0 && (
        <details
          className="group pt-3 border-t space-y-1.5"
          style={{ borderColor: 'var(--line)' }}
        >
          <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
            <span
              className="inline-flex items-center gap-1.5 font-medium"
              style={{ color: 'var(--ink-2)' }}
            >
              <SectionChevron />
              <span>Tempo jogado</span>
            </span>
            <span className="mono text-[10px]" style={{ color: 'var(--accent)' }}>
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
                      style={{ color: 'var(--accent)' }}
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
          open
          className="group pt-3 border-t space-y-1.5"
          style={{ borderColor: 'var(--line)' }}
        >
          <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
            <span
              className="inline-flex items-center gap-1.5 font-medium"
              style={{ color: 'var(--ink-2)' }}
            >
              <SectionChevron />
              <span>Últimas conquistas</span>
            </span>
          </summary>

          <div className="mt-1">
            {snapshot.recentAchievements.map((ach, idx) => {
              const itemKey = `${ach.gameId}-${ach.id}`;
              const isItemOpen = expandedRecentKey === itemKey;
              const { text: descText, truncated: isTruncated } = truncateDescription(
                ach.description
              );

              return (
                <div
                  key={itemKey}
                  className="py-2 space-y-1"
                  style={{
                    borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                  }}
                >
                  <button
                    type="button"
                    aria-expanded={isItemOpen}
                    onClick={() =>
                      setExpandedRecentKey((prev) => (prev === itemKey ? null : itemKey))
                    }
                    className="w-full flex items-center gap-2 text-left cursor-pointer hover:opacity-85"
                  >
                    <ChevronIcon open={isItemOpen} />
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

                  {isItemOpen && (
                    <div className="pl-5 pt-0.5 flex items-start justify-between gap-2">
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
          open
          className="group pt-3 border-t space-y-1.5"
          style={{ borderColor: 'var(--line)' }}
        >
          <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
            <span
              className="inline-flex items-center gap-1.5 font-medium"
              style={{ color: 'var(--ink-2)' }}
            >
              <SectionChevron />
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
                        onClick={() => onTogglePinGame(inc.gameId)}
                        aria-label={isPinned ? 'Desafixar jogo' : 'Fixar no topo'}
                        className={`rh-btn-icon shrink-0 ${isPinned ? 'is-active' : ''}`}
                      >
                        <PinIcon filled={isPinned} />
                      </button>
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
                            className="rh-btn-link"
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
        <EmptyState
          title="Conecte sua conta do RetroAchievements"
          description="Clique na engrenagem acima para vincular seu usuário e Web API Key."
        />
      )}
    </div>
  );
}
