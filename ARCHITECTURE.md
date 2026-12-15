# Arquitetura do RetroHelper

## Visão Geral

O RetroHelper opera em dois processos Electron comunicando-se exclusivamente por IPC tipado (`window.retroHelper`):

1. **Processo Principal (`electron/`)**: gerencia janela overlay transparente, bandeja do sistema contextual (produção vs. dev), atalho global `Alt+R`, eventos de energia (`powerMonitor`), banco SQLite multi-conta (`node:sqlite` em WAL), criptografia obrigatória DPAPI de credenciais, monitoramento de emuladores no Windows e sincronização com a Web API / RSS do RetroAchievements e Wikipedia.
2. **Renderer (`src/`)**: interface React 19 + Tailwind CSS v4 (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`) orientada a snapshot imutável (`RetroHelperSnapshot`) e fila FIFO de eventos (`IslandEventPayload`).

---

## Janela Overlay, Geometria e Multi-Monitor (`electron/main.ts`)

- **Dimensões fixas da janela**: `392×480px`, `frame: false`, `transparent: true`, `hasShadow: false`, `skipTaskbar: true`.
- **Ancoragem padrão e formato Notch**: inicia centralizada no topo do monitor primário (`dockEdge = 'top'`, `anchorXRatio = 0.5`). Quando expandida (`384px` × até `468px`), encosta em `top: 0` / `bottom: 0` com cantos planos na borda acoplada (`0 0 20px 20px` no topo / `20px 20px 0 0` na base). Fora de jogo, o indicador *peek* (`56×4px`) é desenhado por `::before` independente do shell (`--glass: 0`).
- **Sobreposição para Tela Cheia**: `win.setAlwaysOnTop(true, 'screen-saver')` + `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`. Quando detecta D3D/Vulkan *Exclusive Fullscreen* (`SHQueryUserNotificationState` via `rh-winprobe-v1.exe`), emite **1 notificação nativa do Windows** na entrada e **1 toast silencioso na Dynamic Island** ao retornar ao modo janela/desktop.
- **Click-through dinâmico**: `win.setIgnoreMouseEvents(true, { forward: true })` por padrão; `setOverlayInteractive(true)` é ativado apenas dentro da hitbox viva (`72×20px` em peek, `72×34px` no hover `RH`, `320×34px` em cápsula ou `384×H` expandida) e durante arraste.
- **Arraste e Multi-Monitor**: loop de `16ms` no processo principal lendo `screen.getCursorScreenPoint()` e `screen.getDisplayNearestPoint()`, persistindo `dockEdge`, `anchorXRatio` e `displayId` ao soltar e recalculando automaticamente em `display-metrics-changed`, `display-added` e `display-removed`.
- **Inicialização com o Windows**: `ensureDefaultOpenAtLogin()` ativa `openAtLogin` por padrão na primeira execução empacotada (`ui_open_at_login === null`), sincronizando o registro do Windows com o switch em Configurações sem *flicker*.

---

## Ciclo de Polling, Preview Temporário e Sessão Híbrida (`raService.ts` + `raActivityTracker.ts`)

1. **`EmulatorWatcher` (`emulatorWatcher.ts`)**:
   - Monitora 29 emuladores via `tasklist.exe /FO CSV /NH` a cada `4s` (`10s` após 3 scans vazios, com filtro rápido por `IMAGENAME` quando já rastreado).
   - Compila sob demanda `%LOCALAPPDATA%/RetroHelper/bin/rh-winprobe-v1.exe` (`csc.exe` nativo do .NET Framework) para ler `MainWindowTitle` (apenas fora de jogo confirmado) e consultar estado de tela cheia exclusiva (`15s`).
2. **Cadência de Polling (`RetroHelperCoordinator`)**:
   - **Rápido (`5s`)**: com emulador local aberto ou sessão confirmada ativa (usando ticks enxutos `recentGamesCount: 1` por até `60s` quando o progresso não mudou).
   - **Repouso (`45s`)**: fora de jogo.
   - **Quick Sync (`15s` cooldown)**: ao focar/expandir a ilha.
   - **Feeds paralelos (`15 min` ou `syncNow`)**: `Promise.allSettled` consultando `getUserAwards`, `getUserCompletionProgress`, `getUserWantToPlayList`, RSS oficial (`og:image`), `getClaims(completed)` e `getActiveClaims`.
   - **Resiliência (`raResilience.ts`)**: classificação de erros (`rate_limit`, `auth`, `transient`, `unknown`), redação automática de `?y=<API_KEY>` em logs e backoff exponencial.
3. **Ciclo de Vida da Sessão (`evaluateSession` + `notifyLocalSessionClosed` + `powerMonitor`)**:
   - **Preview local (`LOCAL_PREVIEW_TIMEOUT_MS = 75s`)**: exibe título da janela do emulador (`<Emulador> · Aguardando RA`) por até `75s`; sem confirmação da API, recolhe de volta para o modo discreto.
   - **Corte imediato local**: fechar o emulador local chama `notifyLocalSessionClosed()`, gravando a sessão imediatamente e exigindo atividade na API estritamente posterior ao fechamento antes de considerar qualquer *"Sessão Remota"*.
   - **Tempo efetivo e energia**: sessões remotas expiradas por timeout (`10 min`) gravam `ended_at = lastActiveAt` (descartando os 10 minutos ociosos), e `powerMonitor.on('suspend')` encerra a sessão antes do PC dormir.

---

## Regras Hardcore / Softcore, Badges e Radar de Área (`raMappers.ts` + `raActivityTracker.ts`)

- **Badges do Perfil (`mapUserCompletionAwards`)**: inclui tanto sets **Mastered (100% Hardcore)** (`awardType === 'Mastery/Completion'`, `awardDataExtra === 1`, `isHardcore: true`) quanto sets **Concluídos com Softcore/Misto** (`awardDataExtra === 0`, `isHardcore: false`, exibidos com anel prateado e selo `SC`). Se ambos existirem para o mesmo jogo, deduplica mantendo Hardcore. `Game Beaten` (história zerada parcial) não entra nas Badges do Perfil, mas alimenta `playedGameIds` para alertas de revisão.
- **Incompletos e Reconquista**: jogos com `100%` das conquistas obtidas (`earnedTotal >= totalAchievements`) ficam fora de *Incompletos para finalizar*. Em sessões abertas (`InGameView`), conquistas ganhas apenas em Softcore gravam `-achievement_id` em `unlocked_seen`, exibem selo `SC` e disparam toast Hardcore quando reconquistadas (`+achievement_id`).
- **Radar de Perdíveis na Área**: `findAreaMatch` cruza segmentos, códigos de fase (`World 3-2`, `Stage 4`, `B2F`) e palavras significativas do `richPresenceMsg` com conquistas `type === 'missable'`. Re-arma alertas após 2 ticks fora da área e emite 1 aviso único `radar_unavailable` quando o Rich Presence do jogo é genérico por 2 ticks seguidos havendo perdíveis pendentes.

---

## Segurança e Persistência Multi-Conta (`database.ts`, `credentials.ts`, `urlSafety.ts`)

Arquivo SQLite em `%APPDATA%/RetroHelper/retrohelper.sqlite` (`WAL`, `busy_timeout = 5000`, migração automática v1 → v2):

- `settings`: preferências globais de janela (`ui_opacity`, `ui_dock_edge`, `ui_anchor_x_ratio`, `ui_display_id`, `ui_open_at_login`) e credenciais ativas (`ra_username`, `ra_web_api_key_enc`).
- **Criptografia DPAPI Obrigatória**: `saveCredentials` exige `safeStorage.isAsyncEncryptionAvailable() === true` (`dpapi:<base64>`), falhando de forma fechada (`DpapiUnavailableError`) sem fallback reversível. Segredos legados `b64:` são migrados automaticamente para `dpapi:` na primeira leitura válida.
- **Tabelas Particionadas por `username` (`LOWER(username)`)**:
  - `games_seeded (username, game_id, seeded_at)`
  - `unlocked_seen (username, game_id, achievement_id, seen_at)`
  - `news_seen (username, news_id, read_at)`
  - `pinned_games (username, game_id, pinned_at)`
  - `play_sessions (id, username, game_id, game_title, console_name, source, started_at, ended_at, duration_minutes, achievements_earned)`
  - `snapshot_cache (username, payload, updated_at)`
- **Validação de URLs Externas (`canOpenExternalUrl`)**: aceita `https://retroachievements.org` e `https://*.retroachievements.org` (sem credenciais embutidas), além de URLs `https://` validadas pelo processo principal como pertencentes a itens `official` carregados do RSS oficial do RA.
