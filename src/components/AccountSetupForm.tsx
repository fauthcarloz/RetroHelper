import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { AccountStatus, SoundSlot, SoundState } from '../shared/types';
import { playSoundDataUrl } from '../services/soundPlayer';

interface AccountSetupFormProps {
  account: AccountStatus;
  opacity: number;
  onConnect: (username: string, webApiKey: string) => Promise<{ ok: boolean; error?: string }>;
  onDisconnect: () => Promise<void>;
  onOpacityChange: (opacity: number) => Promise<void>;
  soundState: SoundState | null;
  onSoundStateChange: (next: SoundState) => void;
  onCloseSettings: () => void;
}

export function AccountSetupForm({
  account,
  opacity,
  onConnect,
  onDisconnect,
  onOpacityChange,
  soundState,
  onSoundStateChange,
  onCloseSettings,
}: AccountSetupFormProps) {
  const formTitleId = useId();
  const usernameId = useId();
  const apiKeyId = useId();
  const opacityId = useId();
  const openAtLoginId = useId();
  const statusMsgId = useId();

  const [username, setUsername] = useState(account.username ?? '');
  const [webApiKey, setWebApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);

  const [openAtLogin, setOpenAtLogin] = useState<boolean>(() => {
    try {
      const cached = window.localStorage.getItem('rh.openAtLogin');
      return cached === null ? true : cached === '1';
    } catch {
      return true;
    }
  });
  const [loginSettingReady, setLoginSettingReady] = useState(false);
  const [updatingLoginSetting, setUpdatingLoginSetting] = useState(false);

  const [usernameTouched, setUsernameTouched] = useState(false);
  const [keyTouched, setKeyTouched] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    if (!window.retroHelper?.getOpenAtLogin) {
      setLoginSettingReady(true);
    } else {
      void window.retroHelper.getOpenAtLogin().then((enabled) => {
        if (!active) return;
        const val = Boolean(enabled);
        setOpenAtLogin(val);
        setLoginSettingReady(true);
        try {
          window.localStorage.setItem('rh.openAtLogin', val ? '1' : '0');
        } catch {
          // Ignore storage errors
        }
      });
    }
    return () => {
      active = false;
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const handleToggleOpenAtLogin = async () => {
    if (updatingLoginSetting || !window.retroHelper) return;
    const nextValue = !openAtLogin;
    setUpdatingLoginSetting(true);
    setOpenAtLogin(nextValue);
    try {
      const confirmed = await window.retroHelper.setOpenAtLogin(nextValue);
      const val = Boolean(confirmed);
      setOpenAtLogin(val);
      try {
        window.localStorage.setItem('rh.openAtLogin', val ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
    } finally {
      setUpdatingLoginSetting(false);
    }
  };

  const checkUsername = (val: string): string | null => {
    const trimmed = val.trim();
    if (trimmed.length < 2 || trimmed.length > 40) {
      return 'Informe seu nome de usuário (2 a 40 caracteres).';
    }
    return null;
  };

  const checkApiKey = (val: string): string | null => {
    const trimmed = val.trim();
    if (!/^[A-Za-z0-9]{16,64}$/.test(trimmed)) {
      return 'Cole sua Web API Key (16 a 64 letras/números em Settings no RA).';
    }
    return null;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const uErr = checkUsername(username);
    const kErr = checkApiKey(webApiKey);
    setUsernameError(uErr);
    setKeyError(kErr);
    setUsernameTouched(true);
    setKeyTouched(true);

    if (uErr || kErr) {
      const firstId = uErr ? usernameId : apiKeyId;
      document.getElementById(firstId)?.focus();
      return;
    }

    setSubmitting(true);
    setStatusMessage('Validando credenciais no RetroAchievements...');
    const res = await onConnect(username.trim(), webApiKey.trim());
    setSubmitting(false);

    if (res.ok) {
      setWebApiKey('');
      setStatusMessage('Conta conectada com sucesso!');
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      closeTimerRef.current = window.setTimeout(() => onCloseSettings(), 500);
    } else {
      setStatusMessage(res.error ?? 'Falha ao conectar conta.');
    }
  };

  const pctDisplay = Math.round(opacity * 100);
  const sliderFillPct = Math.max(0, Math.min(100, ((pctDisplay - 45) / (96 - 45)) * 100));

  return (
    <div className="px-3.5 pb-3 pt-2 space-y-2.5 text-xs">
      {/* Cabeçalho da sub-página */}
      <div>
        <h1 className="text-[13px] font-semibold tracking-tight leading-tight" style={{ color: 'var(--ink)' }}>
          Configurações
        </h1>
      </div>

      {/* Seção 1: Aparência e Sistema */}
      <section aria-label="Aparência e sistema" className="space-y-2.5 pt-1">
        {/* Opacidade da Ilha */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <svg
                width={13}
                height={13}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="shrink-0"
                style={{ color: 'var(--ink-2)' }}
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 3v18" />
                <path d="M12 8l5-3" />
                <path d="M12 13l6-3.5" />
                <path d="M12 18l4-2.5" />
              </svg>
              <label htmlFor={opacityId} className="font-medium truncate">
                Opacidade da Dynamic Island
              </label>
            </div>

            <span
              className="mono text-[11px] font-medium px-2 py-0.5 rounded-md shrink-0"
              style={{
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              {pctDisplay}%
            </span>
          </div>

          <div className="space-y-1">
            <input
              id={opacityId}
              name="islandOpacity"
              type="range"
              min={45}
              max={96}
              value={pctDisplay}
              onChange={(e) => void onOpacityChange(Number(e.target.value) / 100)}
              className="rh-range"
              style={{
                background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${sliderFillPct}%, rgba(255, 255, 255, 0.14) ${sliderFillPct}%, rgba(255, 255, 255, 0.14) 100%)`,
              }}
            />
            <div className="flex justify-between text-[10px] mono" style={{ color: 'var(--ink-3)' }}>
              <span>45%</span>
              <span>96%</span>
            </div>
          </div>
        </div>

        {/* Iniciar com o Windows */}
        <div
          className="pt-2.5 border-t flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--line)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <svg
              width={13}
              height={13}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
              style={{ color: 'var(--ink-2)' }}
              aria-hidden="true"
            >
              <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
              <line x1="12" y1="2" x2="12" y2="12" />
            </svg>
            <div className="min-w-0">
              <label htmlFor={openAtLoginId} className="font-medium block cursor-pointer">
                Iniciar com o Windows
              </label>
            </div>
          </div>

          <button
            id={openAtLoginId}
            type="button"
            role="switch"
            aria-checked={openAtLogin}
            disabled={updatingLoginSetting}
            onClick={() => void handleToggleOpenAtLogin()}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full cursor-pointer disabled:opacity-60 ${
              loginSettingReady ? 'transition-colors' : ''
            }`}
            style={{
              background: openAtLogin ? 'var(--accent)' : 'rgba(255, 255, 255, 0.16)',
            }}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full ${
                loginSettingReady ? 'transition-transform' : ''
              }`}
              style={{
                background: openAtLogin ? '#101816' : 'var(--ink)',
                transform: openAtLogin ? 'translateX(18px)' : 'translateX(3px)',
              }}
            />
          </button>
        </div>

        {/* Sons de notificação */}
        <div className="pt-2.5 border-t space-y-2" style={{ borderColor: 'var(--line)' }}>
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium">Sons de notificação</span>
            <button
              type="button"
              role="switch"
              aria-label="Ativar sons de notificação"
              aria-checked={Boolean(soundState?.settings.enabled)}
              onClick={async () => {
                if (!window.retroHelper?.setSoundEnabled || !soundState) return;
                const next = await window.retroHelper.setSoundEnabled(!soundState.settings.enabled);
                onSoundStateChange(next);
              }}
              className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full cursor-pointer transition-colors"
              style={{
                background: soundState?.settings.enabled
                  ? 'var(--accent)'
                  : 'rgba(255, 255, 255, 0.16)',
              }}
            >
              <span
                className="inline-block h-3.5 w-3.5 rounded-full transition-transform"
                style={{
                  background: soundState?.settings.enabled ? '#101816' : 'var(--ink)',
                  transform: soundState?.settings.enabled ? 'translateX(18px)' : 'translateX(3px)',
                }}
              />
            </button>
          </div>

          {soundState?.settings.enabled && (
            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span style={{ color: 'var(--ink-2)' }}>Volume</span>
                  <span className="mono" style={{ color: 'var(--ink-2)' }}>
                    {Math.round((soundState.settings.volume ?? 0.7) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Volume dos sons"
                  value={Math.round((soundState.settings.volume ?? 0.7) * 100)}
                  onChange={async (e) => {
                    if (!window.retroHelper?.setSoundVolume) return;
                    const next = await window.retroHelper.setSoundVolume(
                      Number(e.target.value) / 100
                    );
                    onSoundStateChange(next);
                  }}
                  className="w-full accent-[var(--accent)] cursor-pointer h-1.5"
                />
              </div>

              {(
                [
                  { slot: 'unlockCommon', label: 'Conquistas (padrão)' },
                  { slot: 'unlockDiamond', label: 'Diamante (Xbox)' },
                  { slot: 'missable', label: 'Perdível na área' },
                ] as Array<{ slot: SoundSlot; label: string }>
              ).map(({ slot, label }) => {
                const fileName = soundState.settings.fileNames[slot];
                const hasData = Boolean(soundState.dataUrls[slot]);
                return (
                  <div
                    key={slot}
                    className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg"
                    style={{ background: 'var(--row)' }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium truncate">{label}</div>
                      <div
                        className="text-[10px] truncate"
                        style={{ color: fileName ? 'var(--ink-2)' : 'var(--ink-3)' }}
                        title={fileName ?? undefined}
                      >
                        {fileName ?? 'Nenhum áudio'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {hasData && (
                        <button
                          type="button"
                          onClick={() =>
                            playSoundDataUrl(soundState.dataUrls[slot], soundState.settings.volume)
                          }
                          aria-label={`Testar ${label}`}
                          title="Testar áudio"
                          className="rh-btn-icon text-[10px]"
                        >
                          ▶
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.retroHelper?.pickSoundFile) return;
                          const next = await window.retroHelper.pickSoundFile(slot);
                          onSoundStateChange(next);
                        }}
                        className="px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors"
                        style={{ background: 'var(--row-hover)', color: 'var(--ink)' }}
                      >
                        {fileName ? 'Trocar' : 'Escolher'}
                      </button>
                      {fileName && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.retroHelper?.clearSoundFile) return;
                            const next = await window.retroHelper.clearSoundFile(slot);
                            onSoundStateChange(next);
                          }}
                          aria-label={`Remover ${label}`}
                          title="Remover áudio"
                          className="rh-btn-icon text-[11px]"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Seção 2: Conta RetroAchievements */}
      <form
        aria-labelledby={formTitleId}
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
        className="pt-3 border-t space-y-2.5"
        style={{ borderColor: 'var(--line)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id={formTitleId} className="font-semibold text-xs">
            Conta RetroAchievements
          </h2>
          {account.connected ? (
            <span
              className="inline-flex items-center gap-1.5 mono text-[10px] px-2 py-0.5 rounded-full shrink-0"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--accent)' }} />
              {account.username}
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 mono text-[10px] px-2 py-0.5 rounded-full shrink-0"
              style={{ background: 'rgba(255, 255, 255, 0.06)', color: 'var(--ink-3)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--ink-3)' }} />
              Desconectado
            </span>
          )}
        </div>

        {/* Usuário */}
        <div className="space-y-1">
          <label htmlFor={usernameId} className="block text-[11px] font-medium" style={{ color: 'var(--ink-2)' }}>
            Usuário do RetroAchievements
          </label>
          <input
            id={usernameId}
            name="username"
            type="text"
            required
            placeholder="Ex.: seu_usuario"
            value={username}
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            aria-invalid={usernameError ? 'true' : undefined}
            onChange={(e) => {
              setUsername(e.target.value);
              if (usernameError) setUsernameError(null);
            }}
            onBlur={() => {
              if (usernameTouched || username.length > 0) {
                setUsernameTouched(true);
                setUsernameError(checkUsername(username));
              }
            }}
            className="rh-input"
          />
          {usernameError && (
            <p className="text-[11px]" style={{ color: 'var(--amber)' }}>
              {usernameError}
            </p>
          )}
        </div>

        {/* Web API Key com botão embutido */}
        <div className="space-y-1">
          <label htmlFor={apiKeyId} className="block text-[11px] font-medium" style={{ color: 'var(--ink-2)' }}>
            Web API Key
          </label>

          <div className="relative flex items-center">
            <input
              id={apiKeyId}
              name="webApiKey"
              type={showKey ? 'text' : 'password'}
              required
              placeholder="Cole sua Web API Key"
              value={webApiKey}
              autoComplete="current-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="done"
              aria-invalid={keyError ? 'true' : undefined}
              aria-describedby={statusMsgId}
              onChange={(e) => {
                setWebApiKey(e.target.value);
                if (keyError) setKeyError(null);
              }}
              onBlur={() => {
                if (keyTouched || webApiKey.length > 0) {
                  setKeyTouched(true);
                  setKeyError(checkApiKey(webApiKey));
                }
              }}
              className="rh-input mono pr-[72px]"
            />
            <button
              type="button"
              aria-pressed={showKey}
              onClick={() => setShowKey((prev) => !prev)}
              className="rh-btn-secondary rh-btn-compact absolute right-1.5"
            >
              {showKey ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>

          <p id={statusMsgId} className="text-[10px] leading-snug" style={{ color: 'var(--ink-3)' }}>
            Disponível em retroachievements.org/settings — armazenada com criptografia local.
          </p>
          {keyError && (
            <p className="text-[11px]" style={{ color: 'var(--amber)' }}>
              {keyError}
            </p>
          )}
        </div>

        {/* Status ao vivo */}
        {statusMessage && (
          <div
            role="status"
            aria-live="polite"
            className="px-2.5 py-1.5 rounded-lg text-[11px]"
            style={{
              background: 'rgba(255, 255, 255, 0.05)',
              color: 'var(--ink-2)',
              border: '1px solid var(--line)',
            }}
          >
            {statusMessage}
          </div>
        )}

        {/* Ações do formulário */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="rh-btn-primary flex-1"
          >
            {submitting ? 'Conectando...' : 'Salvar e conectar'}
          </button>

          {account.connected && (
            <button
              type="button"
              onClick={() => void onDisconnect()}
              className="rh-btn-secondary shrink-0"
            >
              Desconectar
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
