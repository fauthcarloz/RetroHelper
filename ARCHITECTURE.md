# Arquitetura do RetroHelper

## Visão Geral

O RetroHelper opera em dois processos Electron comunicando-se por IPC tipado (`window.retroHelper`):

1. **Processo Principal (`electron/`)**: gerencia janela overlay transparente, bandeja do sistema, atalho global `Alt+R`, banco SQLite (`node:sqlite`), criptografia DPAPI de credenciais, monitoramento de emuladores no Windows e sincronização com a Web API / RSS do RetroAchievements.
2. **Renderer (`src/`)**: interface React 19 + Tailwind CSS v4 orientada a snapshot único (`RetroHelperSnapshot`) e fila de eventos (`IslandEventPayload`).

---

## Janela Overlay, Foco e Multi-Monitor (`electron/main.ts`)

- **Dimensões fixas da janela**: `392×480px`, `frame: false`, `transparent: true`, `skipTaskbar: true`, `contextIsolation: true`, `sandbox: true`.
- **Sobreposição para Tela Cheia**: `win.setAlwaysOnTop(true, 'screen-saver')` + `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`, garantindo visibilidade sobre emuladores em *Windowed / Borderless Fullscreen* no Windows. *(Nota técnica do SO: modos D3D/Vulkan Exclusive Fullscreen tomam posse exclusiva do monitor no Windows DWM e ocultam janelas desktop externas).*
- **Click-through**: por padrão `win.setIgnoreMouseEvents(true, { forward: true })`. Apenas quando o ponteiro entra na área viva da Dynamic Island (ou quando expandida/arrastando) o renderer ativa `setOverlayInteractive(true)`.
- **Arraste e Snap**: loop de `16ms` no processo principal lendo `screen.getCursorScreenPoint()` e `screen.getDisplayNearestPoint()`, persistindo `dockEdge` (`top` | `bottom`), `anchorXRatio` (`0..1`) e `displayId` no SQLite ao soltar.
- **Atalho Global**: `Alt+R` envia `rh:toggle-expand` ao renderer; ao abrir chama `rh:focus-overlay`, e ao recolher chama `rh:blur-overlay` (devolvendo foco imediatamente ao jogo e reativando *click-through*).

---

## Ciclo de Polling e Detecção Híbrida (`raService.ts` + `raActivityTracker.ts`)

1. **`EmulatorWatcher` (`emulatorWatcher.ts`)**: consulta `tasklist.exe /FO CSV /NH` a cada `4s` (`10s` em repouso) buscando 29 processos conhecidos de emuladores e utiliza o helper Win32 pré-compilado `rh-winprobe-v1.exe` para ler título da janela (apenas em standby) e checar tela cheia exclusiva (`15s`).
2. **Cadência de Polling (`RetroHelperCoordinator`)**:
   - **Rápido (`5s`)**: quando há emulador aberto localmente ou sessão confirmada em andamento.
   - **Repouso (`45s`)**: fora de jogo.
   - **Quick Sync (`15s` cooldown)**: disparado ao focar/expandir a ilha.
   - **Feeds pesados (`15 min` ou `syncNow`)**: executados em paralelo com `Promise.allSettled` (`getUserAwards`, `getUserCompletionProgress`, `getUserWantToPlayList`, RSS oficial, `getClaims(completed)` e `getActiveClaims`).
3. **Confirmação de Sessão (`evaluateSession`)**:
   - Tanto para emulador local quanto para sessão remota, `isPlaying` só é ativado quando a API do RetroAchievements confirma atividade recente (`status === 'InGame'`, `lastPlayed`/`lastActivity` dentro de `10 min`, ou mudança observada de Rich Presence / `gameId`).
   - Se um emulador local estiver aberto apenas no menu ou rodando jogo offline sem RA, o polling rápido permanece ativo em standby sem exibir falso *In-Game* nem gravar sessão.

---

## Regras Hardcore vs. Softcore e Perdíveis (`raActivityTracker.ts`)

- **Mastery estritamente Hardcore**: `earnedHardcore`, `masteryPct`, `pointsEarned` e o filtro de *Incompletos para finalizar* (`earnedHardcore < totalAchievements` com `earnedTotal > 0`) baseiam-se exclusivamente em conquistas Hardcore.
- **Rastreamento de reconquista (`unlocked_seen`)**:
  - Conquista ganha em Hardcore grava `achievement_id > 0` em `unlocked_seen`.
  - Conquista ganha apenas em Softcore grava `-achievement_id` (negativo), permanecendo na lista de pendentes com flag `unlockedSoftcoreOnly: true` (badge `SC`). Quando o jogador a refaz em Hardcore, `+achievement_id` ainda não consta como visto e o toast Hardcore dispara normalmente.
- **Radar de Perdíveis na Área**: `matchAchievementToArea` cruza tokens normalizados (`>= 5` caracteres, sem stopwords) do `richPresenceMsg` com título e descrição das conquistas `type === 'missable'`. Toasts âmbar só são emitidos quando há correspondência com a área atual (deduplicados por `${gameId}:area:${achievementId}` durante a sessão).

---

## Persistência Local (`electron/db/database.ts`)

Arquivo SQLite em `%APPDATA%/RetroHelper/retrohelper.sqlite` (modo `WAL`):

- `settings`: preferências (`ui_opacity`, `ui_dock_edge`, `ui_anchor_x_ratio`, `ui_display_id`, `ui_open_at_login`) e credenciais (`ra_username`, `ra_web_api_key_enc` com prefixo `dpapi:` via `safeStorage`).
- `games_seeded`: evita inundar toasts antigos na primeira leitura de um jogo já jogado.
- `unlocked_seen`: controle de conquistas já notificadas (`+id` Hardcore, `-id` Softcore).
- `news_seen`: IDs de notícias/sets/revisões já visualizados na aba *Novidades*.
- `pinned_games`: IDs de jogos fixados no topo em *Incompletos* e *Favoritos*.
- `snapshot_cache`: último snapshot serializado por usuário para abertura instantânea offline.
- `play_sessions`: histórico de sessões jogadas (persistidas somente ao atingir **`>= 2 minutos`** de duração).
