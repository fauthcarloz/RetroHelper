import { useMemo, useState } from 'react';
import type { NewsItem } from '../shared/types';
import { ConsoleSelectDropdown, EmptyState, SectionChevron, usePersistedOpen } from './FilterBar';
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
  const [officialOpen, setOfficialOpen] = usePersistedOpen('rh.sec.news.official', true);
  const [newSetsOpen, setNewSetsOpen] = usePersistedOpen('rh.sec.news.newSets', true);
  const [revisionsOpen, setRevisionsOpen] = usePersistedOpen('rh.sec.news.revisions', true);
  const [wipOpen, setWipOpen] = usePersistedOpen('rh.sec.news.wip', true);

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
    <div className="px-3.5 py-2.5">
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
          <details
            open={officialOpen}
            onToggle={(e) => setOfficialOpen(e.currentTarget.open)}
            className="group pb-2"
            aria-label="Notícias oficiais"
          >
            <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
              <span
                className="inline-flex items-center gap-1.5 font-semibold"
                style={{ color: 'var(--ink)' }}
              >
                <SectionChevron />
                <span>Notícias oficiais</span>
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSyncNow();
                }}
                disabled={syncing}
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
            </summary>

            {officialNews.length === 0 ? (
              <p
                className="mt-2 text-[11px] leading-relaxed"
                style={{ color: 'var(--ink-3)' }}
              >
                {syncing
                  ? 'Carregando notícias oficiais...'
                  : 'Nenhuma notícia oficial carregada no momento.'}
              </p>
            ) : (
              <div className="mt-2">
                {officialNews.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.url && window.retroHelper?.openExternalUrl(item.url)}
                    className="rh-list-row w-full -mx-1.5 px-1.5 py-2 text-left cursor-pointer space-y-0.5"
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
          </details>

          {/* SEÇÃO 2: SETS RECÉM-LANÇADOS (COM FILTRO DE CONSOLE) */}
          <details
            open={newSetsOpen}
            onToggle={(e) => setNewSetsOpen(e.currentTarget.open)}
            className="group py-2 border-t"
            style={{ borderColor: 'var(--line)' }}
            aria-label="Sets recém-lançados"
          >
            <summary className="list-none flex items-center justify-between gap-2 text-[11px] cursor-pointer select-none">
              <span
                className="inline-flex items-center gap-1.5 font-semibold"
                style={{ color: 'var(--ink)' }}
              >
                <SectionChevron />
                <span>Sets recém-lançados</span>
              </span>

              <div
                className="flex items-center gap-1.5 shrink-0"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                {newSetConsoles.length > 1 && (
                  <ConsoleSelectDropdown
                    consoles={newSetConsoles}
                    selectedConsole={activeConsoleFilter}
                    onConsoleChange={setNewSetsConsole}
                    allLabel={`Todos (${newSets.length})`}
                    defaultButtonLabel={`Consoles (${newSets.length})`}
                    compact
                    ariaLabel="Filtrar novos sets por console"
                  />
                )}
                {newSetConsoles.length <= 1 && (
                  <span className="mono text-[10px]" style={{ color: 'var(--ink-2)' }}>
                    {newSets.length} novos
                  </span>
                )}
              </div>
            </summary>

            {filteredNewSets.length === 0 ? (
              <p className="mt-2 text-[11px]" style={{ color: 'var(--ink-3)' }}>
                {syncing
                  ? 'Carregando lançamentos recentes...'
                  : 'Nenhum lançamento recente disponível para este filtro.'}
              </p>
            ) : (
              <div className="mt-2">
                {filteredNewSets.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.url && window.retroHelper?.openExternalUrl(item.url)}
                    className="rh-list-row group/row relative overflow-hidden w-full flex items-center gap-2.5 -mx-1.5 px-1.5 py-2 text-left cursor-pointer"
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                    }}
                  >
                    {item.iconUrl && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 -bottom-2 h-8 bg-cover bg-center blur-xl opacity-0 group-hover/row:opacity-25 transition-opacity duration-200 pointer-events-none"
                        style={{ backgroundImage: `url("${item.iconUrl}")` }}
                      />
                    )}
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
                        <p className="mono text-[10px]" style={{ color: 'var(--ink-2)' }}>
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
          </details>

          {/* SEÇÃO 3: REVISÕES EM JOGOS QUE VOCÊ JÁ JOGOU / MASTERIZOU */}
          <details
            open={revisionsOpen}
            onToggle={(e) => setRevisionsOpen(e.currentTarget.open)}
            className="group py-2 border-t"
            style={{ borderColor: 'var(--line)' }}
            aria-label="Revisões nos seus jogos"
          >
            <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
              <span
                className="inline-flex items-center gap-1.5 font-semibold"
                style={{ color: 'var(--ink)' }}
              >
                <SectionChevron />
                <span>Revisões nos seus jogos</span>
              </span>
              <span className="mono text-[10px]" style={{ color: 'var(--ink-2)' }}>
                {playedRevisions.length}
              </span>
            </summary>

            {playedRevisions.length === 0 ? (
              <p className="mt-2 text-[11px]" style={{ color: 'var(--ink-3)' }}>
                {syncing
                  ? 'Verificando revisões nos jogos da sua conta...'
                  : 'Nenhum jogo que você já jogou teve revisão recente.'}
              </p>
            ) : (
              <div className="mt-2">
                {playedRevisions.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.url && window.retroHelper?.openExternalUrl(item.url)}
                    className="rh-list-row group/row relative overflow-hidden w-full flex items-center gap-2.5 -mx-1.5 px-1.5 py-2 text-left cursor-pointer"
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                    }}
                  >
                    {item.iconUrl && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 -bottom-2 h-8 bg-cover bg-center blur-xl opacity-0 group-hover/row:opacity-25 transition-opacity duration-200 pointer-events-none"
                        style={{ backgroundImage: `url("${item.iconUrl}")` }}
                      />
                    )}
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
                          className="mono inline-flex items-center gap-1 text-[10px] shrink-0"
                          style={{ color: 'var(--amber)' }}
                        >
                          <svg
                            width={9}
                            height={9}
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2.2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
                          </svg>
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
          </details>

          {/* SEÇÃO 4: FAVORITOS EM DESENVOLVIMENTO */}
          <details
            open={wipOpen}
            onToggle={(e) => setWipOpen(e.currentTarget.open)}
            className="group pt-2 border-t"
            style={{ borderColor: 'var(--line)' }}
            aria-label="Favoritos em desenvolvimento"
          >
            <summary className="list-none flex items-center justify-between text-[11px] cursor-pointer select-none">
              <span
                className="inline-flex items-center gap-1.5 font-semibold"
                style={{ color: 'var(--ink)' }}
              >
                <SectionChevron />
                <span>Favoritos em desenvolvimento</span>
              </span>
              <span className="mono text-[10px]" style={{ color: 'var(--ink-2)' }}>
                {favoriteWip.length}
              </span>
            </summary>

            {favoriteWip.length === 0 ? (
              <p className="mt-2 text-[11px]" style={{ color: 'var(--ink-3)' }}>
                {syncing
                  ? 'Verificando claims dos seus favoritos...'
                  : 'Nenhum jogo da sua lista Quero Jogar está com set em desenvolvimento no momento.'}
              </p>
            ) : (
              <div className="mt-2">
                {favoriteWip.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => item.url && window.retroHelper?.openExternalUrl(item.url)}
                    className="rh-list-row group/row relative overflow-hidden w-full flex items-center gap-2.5 -mx-1.5 px-1.5 py-2 text-left cursor-pointer"
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--line)' : undefined,
                    }}
                  >
                    {item.iconUrl && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 -bottom-2 h-8 bg-cover bg-center blur-xl opacity-0 group-hover/row:opacity-25 transition-opacity duration-200 pointer-events-none"
                        style={{ backgroundImage: `url("${item.iconUrl}")` }}
                      />
                    )}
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
                          className="mono inline-flex items-center gap-1 text-[10px] shrink-0"
                          style={{ color: '#7dd3fc' }}
                        >
                          <svg
                            width={9}
                            height={9}
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2.2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                          </svg>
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
          </details>
        </>
      )}
    </div>
  );
}
