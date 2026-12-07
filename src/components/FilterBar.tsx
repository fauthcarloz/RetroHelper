import { useEffect, useRef, useState } from 'react';

export function PinIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  );
}

export function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-0' : '-rotate-90'}`}
      style={{ color: open ? 'var(--accent)' : 'var(--ink-3)' }}
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

export function SectionChevron() {
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 transition-transform duration-200 -rotate-90 group-open:rotate-0"
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="py-3 px-1 space-y-1">
      <p className="text-xs font-medium" style={{ color: 'var(--ink)' }}>
        {title}
      </p>
      <p className="text-[11px] leading-relaxed" style={{ color: 'var(--ink-3)' }}>
        {description}
      </p>
    </div>
  );
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

interface FilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  placeholder: string;
  selectedConsole?: string;
  consoles?: string[];
  onConsoleChange?: (value: string) => void;
  className?: string;
}

export function FilterBar({
  search,
  onSearchChange,
  placeholder,
  selectedConsole = 'ALL',
  consoles = [],
  onConsoleChange,
  className = 'mt-2',
}: FilterBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className={`${className} flex items-center gap-1.5`}>
      <div
        className="flex-1 min-w-0 flex items-center gap-1.5 px-2.5 h-7 rounded-lg"
        style={{ background: 'var(--surface-input)' }}
      >
        <svg
          width={11}
          height={11}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="shrink-0"
          style={{ color: 'var(--ink-3)' }}
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-0 bg-transparent text-[11px] outline-none focus:outline-none focus-visible:outline-none"
          style={{ color: 'var(--ink)', outline: 'none', boxShadow: 'none' }}
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Limpar busca"
            className="text-[11px] leading-none px-0.5 cursor-pointer hover:opacity-80"
            style={{ color: 'var(--ink-3)' }}
          >
            ×
          </button>
        )}
      </div>

      {onConsoleChange && consoles.length > 1 && (
        <div ref={dropdownRef} className="relative shrink-0">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] cursor-pointer transition-colors hover:opacity-90"
            style={{
              background:
                selectedConsole !== 'ALL' ? 'var(--accent-soft)' : 'var(--surface-input)',
              color: selectedConsole !== 'ALL' ? 'var(--accent)' : 'var(--ink-2)',
              maxWidth: '126px',
              outline: 'none',
            }}
          >
            <span className="truncate">
              {selectedConsole === 'ALL' ? 'Consoles' : selectedConsole}
            </span>
            <svg
              width={10}
              height={10}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`shrink-0 transition-transform duration-150 ${
                menuOpen ? 'rotate-180' : 'rotate-0'
              }`}
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {menuOpen && (
            <div
              role="listbox"
              aria-label="Filtrar por console"
              className="absolute right-0 mt-1 w-44 max-h-44 overflow-y-auto rounded-lg py-1 z-30 shadow-xl"
              style={{ background: 'var(--surface-pop)' }}
            >
              <button
                type="button"
                role="option"
                aria-selected={selectedConsole === 'ALL'}
                onClick={() => {
                  onConsoleChange('ALL');
                  setMenuOpen(false);
                }}
                className="w-full px-2.5 py-1.5 text-left text-[11px] flex items-center justify-between cursor-pointer hover:bg-white/5"
                style={{
                  color: selectedConsole === 'ALL' ? 'var(--accent)' : 'var(--ink)',
                  fontWeight: selectedConsole === 'ALL' ? 600 : 400,
                }}
              >
                <span>Todos os consoles</span>
                {selectedConsole === 'ALL' && (
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: 'var(--accent)' }}
                  />
                )}
              </button>

              <div className="my-1 border-t" style={{ borderColor: 'var(--line)' }} />

              {consoles.map((consoleName) => {
                const isSelected = selectedConsole === consoleName;
                return (
                  <button
                    key={consoleName}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onConsoleChange(consoleName);
                      setMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-left text-[11px] flex items-center justify-between gap-2 cursor-pointer hover:bg-white/5"
                    style={{
                      color: isSelected ? 'var(--accent)' : 'var(--ink-2)',
                      fontWeight: isSelected ? 600 : 400,
                    }}
                  >
                    <span className="truncate">{consoleName}</span>
                    {isSelected && (
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ background: 'var(--accent)' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
