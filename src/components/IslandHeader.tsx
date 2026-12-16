import type { PointerEventHandler } from 'react';
import type { ActiveGameState, DockEdge } from '../shared/types';

interface IslandHeaderProps {
  dockEdge: DockEdge;
  settingsOpen: boolean;
  isPlaying: boolean;
  isDragging: boolean;
  game: ActiveGameState | null;
  localPreview: { displayName: string; gameTitle: string } | null;
  connected: boolean;
  syncError: string | null;
  canSyncNow: boolean;
  syncing: boolean;
  onSyncNow: () => void;
  onToggleSettings: () => void;
  onPointerDown: PointerEventHandler<HTMLElement>;
  onPointerMove: PointerEventHandler<HTMLElement>;
  onPointerUp: PointerEventHandler<HTMLElement>;
  onPointerCancel: PointerEventHandler<HTMLElement>;
  onLostPointerCapture: PointerEventHandler<HTMLElement>;
}

export function IslandHeader({
  dockEdge,
  settingsOpen,
  isPlaying,
  isDragging,
  game,
  localPreview,
  connected,
  syncError,
  canSyncNow,
  syncing,
  onSyncNow,
  onToggleSettings,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onLostPointerCapture,
}: IslandHeaderProps) {
  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onLostPointerCapture}
      className={`grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3.5 h-10 shrink-0 select-none ${
        dockEdge === 'bottom' ? 'border-t' : 'border-b'
      } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      style={{
        background: 'rgba(0, 0, 0, 0.16)',
        borderColor: settingsOpen || isPlaying ? 'var(--line)' : 'transparent',
      }}
    >
      {(() => {
        const hasApiError = !isPlaying && !localPreview && connected && Boolean(syncError);
        return (
          <span
            title={hasApiError ? (syncError ?? undefined) : undefined}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium min-w-0 truncate justify-self-start"
            style={{
              background: isPlaying
                ? 'color-mix(in srgb, var(--accent) 12%, transparent)'
                : hasApiError
                  ? 'var(--amber-soft)'
                  : 'rgba(255, 255, 255, 0.06)',
              borderColor: isPlaying
                ? 'color-mix(in srgb, var(--accent) 34%, transparent)'
                : hasApiError
                  ? 'var(--amber-line)'
                  : 'rgba(255, 255, 255, 0.09)',
              color: isPlaying ? 'var(--accent)' : hasApiError ? 'var(--amber)' : 'var(--ink-2)',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{
                background: isPlaying
                  ? 'var(--accent)'
                  : hasApiError
                    ? 'var(--amber)'
                    : 'rgba(255, 255, 255, 0.28)',
              }}
            />
            <span className="truncate">
              {isPlaying && game
                ? game.emulatorName ?? 'Em jogo'
                : localPreview
                  ? `${localPreview.displayName} · Aguardando RA`
                  : hasApiError
                    ? 'Offline · erro API'
                    : connected
                      ? 'Offline'
                      : 'Desconectado'}
            </span>
          </span>
        );
      })()}

      {/* Espaço reservado: a marca flutuante fica por cima daqui */}
      <div className="min-w-[96px] h-[22px] justify-self-center" aria-hidden="true" />

      <div className="flex items-center gap-1 shrink-0 justify-self-end" data-no-drag="true">
        {canSyncNow && (
          <button
            type="button"
            onClick={onSyncNow}
            disabled={syncing}
            aria-label="Atualizar dados do RetroAchievements"
            title="Atualizar agora"
            className={`rh-btn-icon rh-btn-icon-lg ${syncing ? 'is-active' : ''}`}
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
              <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
              <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
              <path d="M8 16H3v5" />
            </svg>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleSettings}
          aria-label="Configurações"
          aria-pressed={settingsOpen}
          className={`rh-btn-icon rh-btn-icon-lg ${settingsOpen ? 'is-active' : ''}`}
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
  );
}
