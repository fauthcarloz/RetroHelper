import { useMemo, useState } from 'react';
import type { NewsItem } from '../shared/types';
import { EmptyState } from './FilterBar';
import { GameIcon } from './GameIcon';

interface NewsTabProps {
  connected: boolean;
  syncError: string | null;
  syncing: boolean;
  news: NewsItem[];
  highlightedIds: Set<string>;
  onSyncNow: () => void;
}

function NewBadge() {
  return (
    <span
      className="mono text-[9px] px-1.5 py-0.5 rounded shrink-0 font-medium"
      style={{
        background: 'var(--amber-soft)',
        color: 'var(--amber)',
      }}
    >
      Novo
    </span>
  );
}

export function NewsTab({
  connected,
  syncError,
  syncing,
  news,
  highlightedIds,
  onSyncNow,
}: NewsTabProps) {
  const [newSetsConsole, setNewSetsConsole] = useState('ALL');

  const officialNews = useMemo(
    () => news.filter((n) => n.section === 'official'),
    [news]
  );
  const newSets = useMemo(
    () => news.filter((n) => n.section === 'new_sets'),
    [news]
  );
  const playedRevisions = useMemo(
    () => news.filter((n) => n.section === 'played_revisions'),
    [news]
  );
  const favoriteWip = useMemo(
    () => news.filter((n) => n.section === 'favorite_wip'),
    [news]
  );

  const newSetConsoles = useMemo(() => {
    const set = new Set(newSets.map((n) => n.consoleName).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [newSets]);

  const activeConsoleFilter =
    newSetsConsole === 'ALL' || newSetConsoles.includes(newSetsConsole)
      ? newSetsConsole
      : 'ALL';

  const filteredNewSets = useMemo(() => {
    if (activeConsoleFilter === 'ALL') return newSets;
    return newSets.filter((n) => n.consoleName === activeConsoleFilter);
  }, [newSets, activeConsoleFilter]);

  const isHighlighted = (item: NewsItem) =>
    item.unread || highlightedIds.has(item.id);

  return (
    <div className="p-3.5 space-y-4">
      {syncError && (
        <div
          className="px-2.5 py-2 rounded-lg text-[11px]"
          style={{
            background: 'var(--amber-soft)',
            color: 'var(--amber)',
          }}
        >
          Falha ao atualizar agora. Exibindo últimos dados em cache.
        </div>
      )}

      {!connected ? (
        <EmptyState
          title="Conecte sua conta do RetroAchievements"
          description="Clique na engrenagem acima para acompanhar lançamentos de sets, revisões e seus favoritos em desenvolvimento."
        />
      ) : (
        <>
          {/* SEÇÃO 1: NOTÍCIAS OFICIAIS */}
          <section className="space-y-2" aria-label="Notícias oficiais">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                Notícias oficiais
              </span>
              <button
                type="button"
                onClick={onSyncNow}
                disabled={syncing}
                title="Atualizar novidades"
                aria-label="Atualizar novidades"
                className="rh-btn-icon"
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

            {officialNews.length === 0 ? (
              <p
                className="text-[11px] leading-relaxed"
                style={{ color: 'var(--ink-3)' }}
              >
                {syncing
                  ? 'Carregando notícias oficiais...'
                  : 'Nenhuma notícia oficial carregada no momento.'}
              </p>
            ) : (
              <div>
                {officialNews.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.url && window.retroHelper?.openExternalUrl(item.url)}
                    className="w-full py-2 text-left cursor-pointer hover:opacity-85 space-y-0.5"
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isHighlighted(item) && <NewBadge />}
                        <span className="text-xs font-medium truncate">{item.title}</span>
                      </div>
                      {item.dateLabel && (
                        <span
                          className="mono text-[10px] shrink-0"
                          style={{ color: 'var(--ink-3)' }}
                        >
                          {item.dateLabel}
                        </span>
                      )}
                    </div>
                    <p
                      className="text-[11px] line-clamp-2"
                      style={{ color: 'var(--ink-2)' }}
                    >
                      {item.summary}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* SEÇÃO 2: SETS RECÉM-LANÇADOS (COM FILTRO DE CONSOLE) */}
          <section
            className="pt-3 border-t space-y-2"
            style={{ borderColor: 'var(--line)' }}
            aria-label="Sets recém-lançados"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                Sets recém-lançados
              </span>

              <div className="flex items-center gap-1.5 shrink-0">
                {newSetConsoles.length > 1 && (
                  <select
                    aria-label="Filtrar novos sets por console"
                    value={activeConsoleFilter}
                    onChange={(e) => setNewSetsConsole(e.target.value)}
                    className="h-6 px-1.5 rounded-md text-[10px] cursor-pointer outline-none"
                    style={{
                      background: 'var(--surface-input)',
                      color:
                        activeConsoleFilter === 'ALL' ? 'var(--ink-2)' : 'var(--accent)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    <option value="ALL">Todos ({newSets.length})</option>
                    {newSetConsoles.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
                {newSetConsoles.length <= 1 && (
                  <span className="mono text-[10px]" style={{ color: 'var(--accent)' }}>
                    {newSets.length} novos
                  </span>
                )}
              </div>
            </div>

            {filteredNewSets.length === 0 ? (
              <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
                {syncing
                  ? 'Carregando lançamentos recentes...'
                  : 'Nenhum lançamento recente disponível para este filtro.'}
              </p>
            ) : (
              <div>
                {filteredNewSets.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.url && window.retroHelper?.openExternalUrl(item.url)}
                    className="w-full flex items-center gap-2.5 py-2 text-left cursor-pointer hover:opacity-85"
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                    }}
                  >
                    <GameIcon
                      src={item.iconUrl}
                      alt={item.title}
                      consoleName={item.consoleName}
                      size={36}
                      className="rounded-md"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isHighlighted(item) && <NewBadge />}
                          <span className="text-xs font-medium truncate">{item.title}</span>
                        </div>
                        {item.dateLabel && (
                          <span
                            className="mono text-[10px] shrink-0"
                            style={{ color: 'var(--ink-3)' }}
                          >
                            {item.dateLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                        {item.consoleName}
                        {item.developer ? ` · por ${item.developer}` : ''}
                      </p>
                      {(item.achievementsCount || item.pointsTotal) && (
                        <p className="mono text-[10px]" style={{ color: 'var(--accent)' }}>
                          {item.achievementsCount
                            ? `${item.achievementsCount} conquistas`
                            : ''}
                          {item.achievementsCount && item.pointsTotal ? ' · ' : ''}
                          {item.pointsTotal ? `${item.pointsTotal} pts` : ''}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* SEÇÃO 3: REVISÕES EM JOGOS QUE VOCÊ JÁ JOGOU / MASTERIZOU */}
          <section
            className="pt-3 border-t space-y-2"
            style={{ borderColor: 'var(--line)' }}
            aria-label="Revisões nos seus jogos"
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                Revisões nos seus jogos
              </span>
              <span className="mono text-[10px]" style={{ color: 'var(--amber)' }}>
                {playedRevisions.length}
              </span>
            </div>

            {playedRevisions.length === 0 ? (
              <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
                {syncing
                  ? 'Verificando revisões nos jogos da sua conta...'
                  : 'Nenhum jogo que você já jogou teve revisão recente.'}
              </p>
            ) : (
              <div>
                {playedRevisions.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.url && window.retroHelper?.openExternalUrl(item.url)}
                    className="w-full flex items-center gap-2.5 py-2 text-left cursor-pointer hover:opacity-85"
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                    }}
                  >
                    <GameIcon
                      src={item.iconUrl}
                      alt={item.title}
                      consoleName={item.consoleName}
                      size={36}
                      className="rounded-md"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isHighlighted(item) && <NewBadge />}
                          <span className="text-xs font-medium truncate">{item.title}</span>
                        </div>
                        <span
                          className="mono text-[10px] px-1.5 py-0.5 rounded shrink-0"
                          style={{
                            background: 'var(--amber-soft)',
                            color: 'var(--amber)',
                          }}
                        >
                          {item.tag}
                        </span>
                      </div>
                      <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                        {item.consoleName}
                        {item.developer ? ` · dev ${item.developer}` : ''}
                        {item.dateLabel ? ` · ${item.dateLabel}` : ''}
                      </p>
                      {item.statusLabel && (
                        <p className="text-[10px] truncate" style={{ color: 'var(--ink-3)' }}>
                          {item.statusLabel}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* SEÇÃO 4: FAVORITOS EM DESENVOLVIMENTO */}
          <section
            className="pt-3 border-t space-y-2"
            style={{ borderColor: 'var(--line)' }}
            aria-label="Favoritos em desenvolvimento"
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                Favoritos em desenvolvimento
              </span>
              <span className="mono text-[10px]" style={{ color: 'var(--amber)' }}>
                {favoriteWip.length}
              </span>
            </div>

            {favoriteWip.length === 0 ? (
              <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
                {syncing
                  ? 'Verificando claims dos seus favoritos...'
                  : 'Nenhum jogo da sua lista Quero Jogar está com set em desenvolvimento no momento.'}
              </p>
            ) : (
              <div>
                {favoriteWip.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.url && window.retroHelper?.openExternalUrl(item.url)}
                    className="w-full flex items-center gap-2.5 py-2 text-left cursor-pointer hover:opacity-85"
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                    }}
                  >
                    <GameIcon
                      src={item.iconUrl}
                      alt={item.title}
                      consoleName={item.consoleName}
                      size={36}
                      className="rounded-md"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isHighlighted(item) && <NewBadge />}
                          <span className="text-xs font-medium truncate">{item.title}</span>
                        </div>
                        <span
                          className="mono text-[10px] px-1.5 py-0.5 rounded shrink-0"
                          style={{
                            background: 'var(--amber-soft)',
                            color: 'var(--amber)',
                          }}
                        >
                          {item.tag}
                        </span>
                      </div>
                      <p className="text-[11px] truncate" style={{ color: 'var(--ink-2)' }}>
                        {item.consoleName}
                        {item.developer ? ` · dev ${item.developer}` : ''}
                        {item.dateLabel ? ` · ${item.dateLabel}` : ''}
                      </p>
                      {item.statusLabel && (
                        <p className="text-[10px] truncate" style={{ color: 'var(--ink-3)' }}>
                          {item.statusLabel}
                          {item.achievementsCount
                            ? ` · ${item.achievementsCount} conquistas atuais`
                            : ''}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
