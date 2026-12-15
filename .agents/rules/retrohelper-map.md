# Diretriz de Eficiência e Mapa do Projeto RetroHelper

Para economizar tokens e evitar buscas desnecessárias em novos chats neste repositório, **vá direto ao(s) arquivo(s) exato(s)** listados abaixo usando `read_file` com intervalo de linhas (`StartLine`/`EndLine`) ou `edit_file` diretamente. Consulte `ARCHITECTURE.md`, `DECISIONS.md`, `CHANGELOG.md` e `ROADMAP.md` antes de propor mudanças comportamentais.

## Mapa Exato dos Arquivos

### Processo Principal (Electron / Backend)
- **`electron/main.ts`**: Janela overlay transparente (`alwaysOnTop: 'screen-saver'`, padrão central `anchorXRatio = 0.5`), posicionamento e arraste multi-monitor (`computeOverlayLayout`, `screen.getDisplayNearestPoint`), atalho global `Alt+R`, `powerMonitor` (`suspend`/`resume`), bandeja contextual (itens `Demo` e `Gerar .exe` restritos ao ambiente dev), `openAtLogin` (`ON` na 1ª instalação), allowlist de links (`canOpenExternalUrl`) e sinopse Wikipedia.
- **`electron/preload.ts`**: Exposição do `contextBridge` (`window.retroHelper`).
- **`electron/services/raService.ts`**: Coordenador (`RetroHelperCoordinator`) — polling (`5s` rápido / `45s` idle / `requestQuickSync`), preview local temporário (`75s` `LOCAL_PREVIEW_TIMEOUT_MS`), conexão/desconexão multi-conta, cache persistente, feeds paralelos (`refreshFeeds` via `Promise.allSettled`), aviso único de tela cheia exclusiva (`onOsNotification` na entrada + toast na saída) e montagem do `RetroHelperSnapshot`.
- **`electron/services/raMappers.ts`**: Mappers puros de perfil, badges (`mapUserCompletionAwards`: *Mastered HC* + *Concluído SC/Misto*), últimas conquistas, jogos incompletos e último jogo.
- **`electron/services/raResilience.ts`**: Classificação de erros de API (com redação de API key) e backoff exponencial.
- **`electron/services/demoSnapshot.ts`**: Builders puros de modo demonstração (`buildDemoSnapshot` e `buildDemoEventPayload`).
- **`electron/services/raActivityTracker.ts`**: Confirmação híbrida de sessão (`evaluateSession`), corte imediato ao fechar emulador local (`notifyLocalSessionClosed`), tempo efetivo sem cauda ociosa + corte em suspensão (`handleSystemSuspend`), reconquista Softcore→Hardcore (`-id` vs `+id`) e radar de perdíveis na área (`findAreaMatch`).
- **`electron/services/raNewsService.ts`**: RSS oficial (`fetchOfficialRaNews` + `og:image`), novos sets (`7d`), revisões em jogos jogados (`mapPlayedRevisionNews`) e favoritos em desenvolvimento (`mapFavoriteWipNews`).
- **`electron/services/emulatorWatcher.ts`**: Detecção de 29 processos de emuladores via `tasklist.exe` e probe Win32 pré-compilado (`rh-winprobe-v1.exe`) para título de janela e *Exclusive Fullscreen*.
- **`electron/db/database.ts`**: Banco SQLite (`LocalDatabase`) particionado por `username` (com migração automática v1→v2) — tabelas `settings`, `unlocked_seen`, `games_seeded`, `news_seen`, `pinned_games`, `snapshot_cache` e `play_sessions`.
- **`electron/security/credentials.ts`** e **`electron/security/urlSafety.ts`**: Criptografia obrigatória DPAPI (`safeStorage`, sem fallback `b64:`) e validação de URLs (`*.retroachievements.org` + links `https://` do RSS oficial).
- **`electron/trayIcon.ts`**: Geração procedural do ícone `.ico` `RH` da bandeja.

### Interface (React / Tailwind / Vite)
- **`src/shared/types.ts`**, **`src/shared/trophy.ts`**, **`src/shared/consoleTheme.ts`**: Contratos TypeScript, tiers de troféus (`1–9` Bronze, `10–24` Prata, `25–49` Ouro, `50+` Diamante) e paleta dinâmica por console.
- **`src/components/DynamicIsland.tsx`**, **`src/hooks/useIslandEventQueue.ts`**, **`src/hooks/useIslandPlacement.ts`**: Orquestrador da ilha, peek bar independente (`::before`), formato notch expandido (`top: 0` / `bottom: 0`), fila de eventos e arraste/click-through.
- **`src/components/InGameView.tsx`**: Visão em jogo (Hero Card, barra de Mastery Hardcore, busca, tag `SC` e filtros *Perdíveis* / *Na área*).
- **`src/components/ProfileTab.tsx`**: Aba Perfil (card do usuário, grade expansível de Badges *Mastered HC* e *Concluído SC*, último jogo, tempo jogado, últimas 6 conquistas e jogos incompletos com filtro e pin).
- **`src/components/FavoritesTab.tsx`**, **`src/components/NewsTab.tsx`**, **`src/components/FilterBar.tsx`**, **`src/components/AccountSetupForm.tsx`**: Favoritos + sinopse Wikipedia, Novidades (4 seções + badge `"Novo"`), filtros reutilizáveis e Configurações.
- **`src/components/GameIcon.tsx`**, **`src/components/RhLogo.tsx`**, **`src/components/MarqueeText.tsx`**, **`src/components/TrophyIcon.tsx`**, **`src/styles/index.css`**: Componentes visuais atômicos e animações/tokens CSS.

### Documentação, Testes e Build
- **`README.md`**, **`ARCHITECTURE.md`**, **`DECISIONS.md`**, **`CHANGELOG.md`**, **`ROADMAP.md`**: Documentação oficial completa.
- **`tests/`**: Suíte unitária (`node --test`) cobrindo `areaRadar`, `credentials`, `database`, `raActivityTracker`, `raMappers`, `raNewsService`, `resilience` e `urlSafety`.
- **`package.json`**, **`.github/workflows/ci.yml`**, **`.github/workflows/build-exe.yml`**: Scripts e pipelines CI/Release (`--publish never`, `winCodeSign: 1.1.0`).
