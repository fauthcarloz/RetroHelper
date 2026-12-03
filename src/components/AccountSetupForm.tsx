import { useEffect, useId, useState, type FormEvent } from 'react';
import type { AccountStatus } from '../shared/types';

interface AccountSetupFormProps {
  account: AccountStatus;
  opacity: number;
  onConnect: (username: string, webApiKey: string) => Promise<{ ok: boolean; error?: string }>;
  onDisconnect: () => Promise<void>;
  onOpacityChange: (opacity: number) => Promise<void>;
  onLaunchExeGenerator: () => Promise<{ ok: boolean; error?: string }>;
  onCloseSettings: () => void;
}

export function AccountSetupForm({
  account,
  opacity,
  onConnect,
  onDisconnect,
  onOpacityChange,
  onLaunchExeGenerator,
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

  const [openAtLogin, setOpenAtLogin] = useState(false);
  const [updatingLoginSetting, setUpdatingLoginSetting] = useState(false);

  const [usernameTouched, setUsernameTouched] = useState(false);
  const [keyTouched, setKeyTouched] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [generatorMessage, setGeneratorMessage] = useState<string | null>(null);
  const [launchingGenerator, setLaunchingGenerator] = useState(false);

  useEffect(() => {
    let active = true;
    void window.retroHelper?.getOpenAtLogin().then((enabled) => {
      if (active) setOpenAtLogin(Boolean(enabled));
    });
    return () => {
      active = false;
    };
  }, []);

  const handleToggleOpenAtLogin = async () => {
    if (updatingLoginSetting || !window.retroHelper) return;
    const nextValue = !openAtLogin;
    setUpdatingLoginSetting(true);
    setOpenAtLogin(nextValue);
    try {
      const confirmed = await window.retroHelper.setOpenAtLogin(nextValue);
      setOpenAtLogin(Boolean(confirmed));
    } finally {
      setUpdatingLoginSetting(false);
    }
  };

  const handleLaunchGenerator = async () => {
    if (launchingGenerator) return;
    setLaunchingGenerator(true);
    setGeneratorMessage('Abrindo gerador e lendo os arquivos do projeto...');
    const res = await onLaunchExeGenerator();
    setLaunchingGenerator(false);
    if (res.ok) {
      setGeneratorMessage('Gerador iniciado! Acompanhe na janela que abriu.');
    } else {
      setGeneratorMessage(res.error ?? 'Não foi possível iniciar o gerador de .exe.');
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
      setTimeout(() => onCloseSettings(), 500);
    } else {
      setStatusMessage(res.error ?? 'Falha ao conectar conta.');
    }
  };

  const pctDisplay = Math.round(opacity * 100);

  return (
    <div className="p-3.5 space-y-3.5 text-xs">
      {/* Preferências gerais: Opacidade + Iniciar com o Windows */}
      <div
        className="p-2.5 rounded-lg border space-y-2.5"
        style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor={opacityId} className="font-medium">
              Opacidade da Dynamic Island
            </label>
            <span className="mono text-[11px]" style={{ color: 'var(--accent)' }}>
              {pctDisplay}%
            </span>
          </div>
          <input
            id={opacityId}
            name="islandOpacity"
            type="range"
            min={45}
            max={96}
            value={pctDisplay}
            onChange={(e) => void onOpacityChange(Number(e.target.value) / 100)}
            className="w-full cursor-pointer"
            style={{ accentColor: 'var(--accent)' }}
          />
        </div>

        <div
          className="pt-2.5 border-t flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--line)' }}
        >
          <div className="min-w-0">
            <label htmlFor={openAtLoginId} className="font-medium block cursor-pointer">
              Iniciar com o Windows
            </label>
            <p className="text-[11px] leading-snug mt-0.5" style={{ color: 'var(--ink-2)' }}>
              Abre automaticamente ao ligar o computador.
            </p>
          </div>
          <button
            id={openAtLoginId}
            type="button"
            role="switch"
            aria-checked={openAtLogin}
            disabled={updatingLoginSetting}
            onClick={() => void handleToggleOpenAtLogin()}
            className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60"
            style={{
              background: openAtLogin ? 'var(--accent)' : 'rgba(255, 255, 255, 0.16)',
            }}
          >
            <span
              className="inline-block h-3.5 w-3.5 rounded-full transition-transform"
              style={{
                background: openAtLogin ? '#101816' : 'var(--ink)',
                transform: openAtLogin ? 'translateX(18px)' : 'translateX(3px)',
              }}
            />
          </button>
        </div>
      </div>

      {/* RetroAchievements Account Form */}
      <form
        aria-labelledby={formTitleId}
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
        className="p-3 rounded-lg border space-y-3"
        style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
      >
        <div className="flex items-center justify-between">
          <h2 id={formTitleId} className="font-semibold text-xs">
            Conta RetroAchievements
          </h2>
          {account.connected && (
            <span
              className="mono text-[10px] px-1.5 py-0.5 rounded"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              Conectado: {account.username}
            </span>
          )}
        </div>

        {/* Username Field */}
        <div className="space-y-1">
          <label htmlFor={usernameId} className="block text-[11px]" style={{ color: 'var(--ink-2)' }}>
            Usuário do RetroAchievements *
          </label>
          <input
            id={usernameId}
            name="username"
            type="text"
            required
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

        {/* Web API Key Field */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label htmlFor={apiKeyId} className="block text-[11px]" style={{ color: 'var(--ink-2)' }}>
              Web API Key *
            </label>
            <button
              type="button"
              aria-pressed={showKey}
              onClick={() => setShowKey((prev) => !prev)}
              className="text-[11px] px-1.5 py-0.5 rounded cursor-pointer"
              style={{ color: 'var(--ink-2)', background: 'rgba(255,255,255,0.06)' }}
            >
              {showKey ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>

          <input
            id={apiKeyId}
            name="webApiKey"
            type={showKey ? 'text' : 'password'}
            required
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
            className="rh-input mono"
          />
          <p id={statusMsgId} className="text-[10px]" style={{ color: 'var(--ink-3)' }}>
            Disponível em retroachievements.org/settings (criptografada localmente).
          </p>
          {keyError && (
            <p className="text-[11px]" style={{ color: 'var(--amber)' }}>
              {keyError}
            </p>
          )}
        </div>

        {/* Live Status Announcement */}
        <div role="status" aria-live="polite" className="min-h-[14px]">
          {statusMessage && (
            <p className="text-[11px]" style={{ color: 'var(--ink-2)' }}>
              {statusMessage}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="submit"
            disabled={submitting}
            className="px-3 py-1.5 rounded-lg font-semibold text-xs cursor-pointer"
            style={{
              background: 'var(--accent)',
              color: '#101816',
              opacity: submitting ? 0.65 : 1,
            }}
          >
            {submitting ? 'Conectando...' : 'Salvar e conectar'}
          </button>

          <div className="flex items-center gap-1.5">
            {account.connected && (
              <button
                type="button"
                onClick={() => void onDisconnect()}
                className="px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer"
                style={{ background: 'rgba(255,255,255,0.06)', color: 'var(--ink-2)' }}
              >
                Desconectar
              </button>
            )}
            <button
              type="button"
              onClick={onCloseSettings}
              className="px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer"
              style={{ background: 'rgba(255,255,255,0.06)', color: 'var(--ink-2)' }}
            >
              Voltar
            </button>
          </div>
        </div>
      </form>

      {/* One-Click .exe Generator / Updater Card */}
      <div
        className="p-3 rounded-lg border space-y-2"
        style={{ background: 'var(--row)', borderColor: 'var(--line)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-semibold text-xs">Gerador de Executável (.exe)</h3>
            <p className="text-[11px] leading-snug mt-0.5" style={{ color: 'var(--ink-2)' }}>
              Lê os arquivos atuais e altera o .exe já criado (ou cria um novo se não existir).
            </p>
          </div>
          <button
            type="button"
            disabled={launchingGenerator}
            onClick={() => void handleLaunchGenerator()}
            className="shrink-0 px-2.5 py-1.5 rounded-lg font-semibold text-[11px] cursor-pointer"
            style={{
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              border: '1px solid rgba(82, 224, 157, 0.28)',
              opacity: launchingGenerator ? 0.65 : 1,
            }}
          >
            {launchingGenerator ? 'Abrindo...' : 'Gerar / Atualizar .exe'}
          </button>
        </div>

        {generatorMessage && (
          <p className="text-[11px]" style={{ color: 'var(--ink-2)' }}>
            {generatorMessage}
          </p>
        )}
      </div>
    </div>
  );
}