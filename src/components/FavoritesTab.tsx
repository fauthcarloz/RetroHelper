import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FavoriteGameItem } from '../shared/types';
import { GameIcon } from './GameIcon';
import { ChevronIcon, EmptyState, FilterBar, PinIcon, SectionChevron } from './FilterBar';

interface FavoritesTabProps {
  favorites: FavoriteGameItem[];
  pinnedSet: Set<number>;
  onTogglePinGame: (gameId: number) => void;
}

export function FavoritesTab({
  favorites,
  pinnedSet,
  onTogglePinGame,
}: FavoritesTabProps) {
  const [suggestedFavIndex, setSuggestedFavIndex] = useState(0);
  const [favSearch, setFavSearch] = useState('');
  const [favConsole, setFavConsole] = useState('ALL');
  const [expandedFavoriteId, setExpandedFavoriteId] = useState<number | null>(null);
  const [synopsisByGameId, setSynopsisByGameId] = useState<Record<number, string>>({});
  const [loadingSynopsisId, setLoadingSynopsisId] = useState<number | null>(null);

  useEffect(() => {
    if (favorites.length === 0) {
      setSuggestedFavIndex(0);
    } else if (suggestedFavIndex >= favorites.length) {
      setSuggestedFavIndex(0);
    }
  }, [favorites.length, suggestedFavIndex]);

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

  const handlePickAnotherFavorite = () => {
    const total = favorites.length;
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

  const favoriteConsoles = useMemo(() => {
    const set = new Set(favorites.map((g) => g.consoleName));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [favorites]);

  const filteredFavorites = useMemo(() => {
    const q = favSearch.trim().toLowerCase();
    return favorites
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
  }, [favorites, favConsole, favSearch, pinnedSet]);

  const suggestedFavorite =
    favorites.length > 0 ? (favorites[suggestedFavIndex] ?? favorites[0]) : null;

  return (
    <div className="p-3.5 space-y-3.5">
      {favorites.length === 0 ? (
        <EmptyState
          title="Nenhum favorito encontrado"
          description='Adicione jogos na sua lista "Want to Play" no RetroAchievements para vê-los aqui.'
        />
      ) : (
        <>
          {/* SUGESTÃO RÁPIDA */}
          {suggestedFavorite && (
            <section className="space-y-2" aria-label="Sugestão para começar agora">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium" style={{ color: 'var(--accent)' }}>
                  Para começar agora
                </span>
                {favorites.length > 1 && (
                  <button
                    type="button"
                    onClick={handlePickAnotherFavorite}
                    className="rh-btn-link rh-btn-link-muted"
                  >
                    <svg
                      width={12}
                      height={12}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="16 3 21 3 21 8" />
                      <line x1="4" y1="20" x2="21" y2="3" />
                      <polyline points="21 16 21 21 16 21" />
                      <line x1="15" y1="15" x2="21" y2="21" />
                      <line x1="4" y1="4" x2="9" y2="9" />
                    </svg>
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
                      {suggestedFavorite.consoleName} · {suggestedFavorite.totalAchievements}{' '}
                      conquistas · {suggestedFavorite.pointsTotal} pts
                    </p>
                  </div>
                </div>

                {suggestedFavorite.url && (
                  <button
                    type="button"
                    onClick={() =>
                      window.retroHelper?.openExternalUrl(suggestedFavorite.url!)
                    }
                    className="rh-btn-link"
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
                <SectionChevron />
                <span>Todos os favoritos</span>
              </span>
              <span className="mono text-[10px]" style={{ color: 'var(--ink-3)' }}>
                {filteredFavorites.length}
                {filteredFavorites.length !== favorites.length
                  ? `/${favorites.length}`
                  : ''}{' '}
                jogos
              </span>
            </summary>

            {favorites.length > 4 && (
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
                          onClick={() => onTogglePinGame(fav.gameId)}
                          title={isPinned ? 'Desafixar jogo' : 'Fixar no topo'}
                          aria-label={isPinned ? 'Desafixar jogo' : 'Fixar no topo'}
                          className={`rh-btn-icon shrink-0 ${isPinned ? 'is-active' : ''}`}
                        >
                          <PinIcon filled={isPinned} />
                        </button>
                      </div>

                      {isItemOpen && (
                        <div className="pl-5 pt-1 space-y-2">
                          <p
                            className="text-[11px] leading-relaxed"
                            style={{ color: 'var(--ink-2)' }}
                          >
                            {isLoadingSyn ? 'Buscando resumo do jogo...' : synopsisText}
                          </p>

                          <div className="grid grid-cols-2 gap-3 text-[11px]">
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
                          </div>

                          {fav.url && (
                            <button
                              type="button"
                              onClick={() =>
                                window.retroHelper?.openExternalUrl(fav.url!)
                              }
                              className="rh-btn-link"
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
  );
}
