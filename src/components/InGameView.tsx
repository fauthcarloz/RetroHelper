import { useEffect, useMemo, useState } from 'react';
import type { ActiveGameState } from '../shared/types';
import { getTrophyTierInfo } from '../shared/trophy';
import { GameIcon } from './GameIcon';
import { MarqueeText } from './MarqueeText';
import { TrophyIcon } from './TrophyIcon';
import { FilterBar, SectionChevron, usePersistedOpen } from './FilterBar';

type AchievementFilter = 'all' | 'missable' | 'area';

interface InGameViewProps {
  game: ActiveGameState;
}

export function InGameView({ game }: InGameViewProps) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<AchievementFilter>('all');
  const [rpExpanded, setRpExpanded] = useState(false);
  const [pendingOpen, setPendingOpen] = usePersistedOpen('rh.sec.ingame.pending', true);

  useEffect(() => {
    setSearch('');
    setFilterMode('all');
    setRpExpanded(false);
  }, [game.gameId]);

  const areaCount = game.areaMissablesCount ?? 0;

  const filteredAchievements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return game.nextAchievements.filter((ach) => {
      if (filterMode === 'missable' && !ach.isMissable) return false;
      if (filterMode === 'area' && !(ach.isMissable && ach.matchesArea)) return false;
      if (
        q &&
        !ach.title.toLowerCase().includes(q) &&
        !ach.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [filterMode, game.nextAchievements, search]);

  const masteryPctClamped = Math.min(100, Math.max(0, Number(game.masteryPct) || 0));

  return (
    <div className="p-3.5 space-y-3">
      {/* Hero Card alinhado ao tema translúcido da ilha */}
      <div
        className="relative overflow-hidden rounded-xl border p-2.5"
        style={{
          borderColor: 'var(--line)',
          background: 'linear-gradient(135deg, var(--accent-soft) 0%, var(--row) 65%)',
        }}
      >
        {game.coverUrl && (
          <div
            aria-hidden="true"
            className="absolute -inset-4 bg-cover bg-center blur-xl opacity-25 scale-115 pointer-events-none"
            style={{
              backgroundImage: `url("${game.coverUrl}")`,
              maskImage: 'linear-gradient(135deg, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.15) 85%)',
              WebkitMaskImage:
                'linear-gradient(135deg, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.15) 85%)',
            }}
          />
        )}

        <div className="relative flex items-center gap-3">
          <div
            className="rounded-lg p-0.5 shrink-0"
            style={{
              background: 'linear-gradient(145deg, rgba(255,255,255,0.22), rgba(255,255,255,0.04))',
            }}
          >
            <GameIcon
              src={game.coverUrl}
              alt={game.title}
              consoleName={game.consoleName}
              size={48}
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 min-w-0">
              <MarqueeText text={game.title} className="text-xs font-semibold tracking-tight" />
              <span
                className="mono text-[10px] px-1.5 py-0.5 rounded-md shrink-0 font-medium"
                style={{
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                {game.consoleName} · {game.isRemoteSession ? 'Remoto' : 'HC'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRpExpanded((prev) => !prev)}
              aria-expanded={rpExpanded}
              title={rpExpanded ? 'Recolher Rich Presence' : 'Expandir Rich Presence completo'}
              className={`block w-full text-left text-[11px] cursor-pointer hover:opacity-90 ${
                rpExpanded ? 'whitespace-normal break-words leading-snug' : 'truncate'
              }`}
              style={{ color: 'var(--ink-2)' }}
            >
              {game.richPresence} · <span className="mono">{game.sessionMinutes}m</span>
            </button>
          </div>
        </div>
      </div>

      {/* Barra de Mastery */}
      <div className="py-1 space-y-2">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span
            className="font-semibold"
            style={{ color: masteryPctClamped >= 100 ? 'var(--tier-gold)' : 'var(--accent)' }}
          >
            {masteryPctClamped >= 100
              ? '100% Mastered · Hardcore!'
              : `${game.masteryPct}% do Mastery concluído`}
          </span>
          <span className="mono text-[11px]" style={{ color: 'var(--ink-2)' }}>
            {game.earnedHardcore} de {game.totalAchievements} conquistas
          </span>
        </div>

        <div
          className="w-full h-2 rounded-full overflow-hidden relative"
          style={{ background: 'rgba(255,255,255,0.09)' }}
        >
          <div
            className={`relative h-full rounded-full overflow-hidden transition-[width] duration-500 ease-out ${
              masteryPctClamped >= 80 ? 'rh-mastery-shimmer' : ''
            }`}
            style={{
              width: `${masteryPctClamped}%`,
              background:
                masteryPctClamped >= 100
                  ? 'linear-gradient(90deg, var(--tier-gold), #fff1a8, var(--tier-gold))'
                  : 'var(--accent)',
              boxShadow:
                masteryPctClamped >= 100
                  ? '0 0 12px rgba(238, 195, 78, 0.55)'
                  : '0 0 10px var(--accent-soft)',
            }}
          />
          {[25, 50, 75].map((mark) => (
            <span
              key={mark}
              aria-hidden="true"
              className="absolute top-0 bottom-0 w-px bg-black/45 pointer-events-none"
              style={{ left: `${mark}%` }}
            />
          ))}
        </div>

        <div
          className="flex items-center justify-between text-[11px]"
          style={{ color: 'var(--ink-2)' }}
        >
          <span>
            {game.pointsPct}% dos pontos ({game.pointsEarned} de {game.pointsTotal} pts)
          </span>
          <span
            className="font-medium"
            style={{
              color: game.missablesRemaining > 0 ? 'var(--amber)' : 'var(--ink-3)',
            }}
          >
            {game.missablesRemaining > 0
              ? areaCount > 0
                ? `${game.missablesRemaining} perdíveis (${areaCount} na área)`
                : `${game.missablesRemaining} perdíveis restantes`
              : '0 perdíveis restantes'}
          </span>
        </div>
      </div>

      <details
        open={pendingOpen}
        onToggle={(e) => setPendingOpen(e.currentTarget.open)}
        className="group pt-1 space-y-2"
      >
        <summary className="list-none flex items-center justify-between text-[11px] gap-2 cursor-pointer select-none">
          <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--ink)' }}>
            <SectionChevron />
            <span>
              Conquistas pendentes ({filteredAchievements.length}
              {filteredAchievements.length !== game.nextAchievements.length
                ? `/${game.nextAchievements.length}`
                : ''}
              )
            </span>
          </span>

          {game.missablesRemaining > 0 ? (
            <div className="flex items-center gap-1">
              {areaCount > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setFilterMode((prev) => (prev === 'area' ? 'all' : 'area'));
                  }}
                  className="px-2 py-0.5 rounded-md text-[10px] font-medium cursor-pointer transition-colors"
                  style={{
                    background:
                      filterMode === 'area' ? 'var(--amber-soft)' : 'var(--row)',
                    color: filterMode === 'area' ? 'var(--amber)' : 'var(--ink-2)',
                  }}
                >
                  Na área ({areaCount})
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setFilterMode((prev) => (prev === 'missable' ? 'all' : 'missable'));
                }}
                className="px-2 py-0.5 rounded-md text-[10px] font-medium cursor-pointer transition-colors"
                style={{
                  background:
                    filterMode === 'missable' ? 'var(--amber-soft)' : 'var(--row)',
                  color: filterMode === 'missable' ? 'var(--amber)' : 'var(--ink-2)',
                }}
              >
                Perdíveis ({game.missablesRemaining})
              </button>
            </div>
          ) : (
            <span style={{ color: 'var(--ink-3)' }}>Clique p/ descrição</span>
          )}
        </summary>

        {game.nextAchievements.length > 6 && (
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            placeholder="Buscar conquista por nome ou descrição..."
            className="mt-0"
          />
        )}

        {game.nextAchievements.length === 0 ? (
          <div
            className="py-2 text-xs text-center"
            style={{ color: 'var(--accent)' }}
          >
            Jogo 100% Masterizado no modo Hardcore!
          </div>
        ) : filteredAchievements.length === 0 ? (
          <p className="text-[11px] py-3 text-center" style={{ color: 'var(--ink-3)' }}>
            Nenhuma conquista pendente encontrada com esse filtro.
          </p>
        ) : (
          <div
            className="rh-accordion"
            aria-label="Conquistas pendentes da sessão"
          >
            {filteredAchievements.map((ach, idx) => {
              const tierInfo = getTrophyTierInfo(ach.points);
              const isAreaAlert = Boolean(ach.isMissable && ach.matchesArea);
              return (
                <details
                  key={ach.id}
                  open={isAreaAlert || (idx === 0 && ach.isMissable && !search)}
                  className="rh-list-row group/row relative overflow-hidden"
                >
                  {ach.badgeUrl && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-cover bg-center blur-xl opacity-0 group-open/row:opacity-22 group-hover/row:opacity-30 transition-opacity duration-200 pointer-events-none"
                      style={{ backgroundImage: `url("${ach.badgeUrl}")` }}
                    />
                  )}
                  <summary className="relative text-xs">
                    <TrophyIcon tier={ach.tier} size={14} />
                    <span className="relative font-medium truncate flex-1">{ach.title}</span>
                    {ach.unlockedSoftcoreOnly && (
                      <span
                        aria-label="Já desbloqueada em Softcore — falta refazer em Hardcore para Mastery"
                        className="mono text-[9px] px-1 py-0.5 rounded shrink-0"
                        style={{
                          background: 'var(--row-hover)',
                          color: 'var(--ink-2)',
                        }}
                      >
                        SC
                      </span>
                    )}
                    {ach.isMissable ? (
                      <span
                        className="mono text-[10px] px-1.5 py-0.5 rounded shrink-0"
                        style={{
                          background: 'var(--amber-soft)',
                          color: 'var(--amber)',
                          border: isAreaAlert ? '1px solid var(--amber-line)' : 'none',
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
                    className="relative px-3 pb-2.5 pl-6 text-xs leading-relaxed"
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
      </details>
    </div>
  );
}
