# Diretriz de Eficiência e Mapa do Projeto RetroHelper

Para economizar tokens e evitar buscas desnecessárias em novos chats neste repositório, **vá direto ao(s) arquivo(s) exato(s)** listados abaixo usando `read_file` com intervalo de linhas (`StartLine`/`EndLine`) ou `edit_file` diretamente. Consulte `ARCHITECTURE.md` e `DECISIONS.md` antes de propor mudanças comportamentais.

## Mapa Exato dos Arquivos

### Processo Principal (Electron / Backend)
- **`electron/main.ts`**: Janela overlay transparente (`alwaysOnTop: 'screen-saver'`), posicionamento e arraste multi-monitor (`resolveDisplay`, `computeOverlayLayout`, `screen.getDisplayNearestPoint`), atalho global `Alt+R` (`rh:toggle-expand`), bandeja do sistema (`buildTrayContextMenu`), IPC handlers, `open-at-login`, sinopse Wikipedia e inicialização do `Gerar-RetroHelper.exe`.
- **`electron/preload.ts`**: Exposição do `contextBridge` (`window.retroHelper`).
- **`electron/services/raService.ts`**: Coordenador principal (`RetroHelperCoordinator`) — ciclo de polling (`10s` rápido / `45s` idle / `requestQuickSync`), conexão/desconexão, pins (`togglePinGame`), cache persistente (`hydrateFromCache`, `persistCache`), feeds paralelos (`refreshFeeds` via `Promise.allSettled`) e montagem do `RetroHelperSnapshot`.
- **`electron/services/raMappers.ts`**: Mappers puros de resumo de perfil, últimas conquistas, jogos incompletos e último jogo.
- **`electron/services/raResilience.ts`**: Classificação de erros de API (com redação de API key) e cálculo de backoff exponencial.
- **`electron/services/demoSnapshot.ts`**: Builders puros de modo demonstração (`buildDemoSnapshot` e `buildDemoEventPayload`).
- **`electron/services/raActivityTracker.ts`**: Confirmação híbrida de sessão local/remota (`evaluateSession`), persistência de sessões `>= 2 min` (`syncPlaySession`), progresso Hardcore + suporte a reconquista Softcore (`-id` vs `+id` em `unlocked_seen`), detecção de perdíveis na área (`matchAchievementToArea`) e emissão de eventos.
- **`electron/services/raNewsService.ts`**: Feed RSS oficial (`fetchOfficialRaNews` + `og:image`), novos sets + claims concluídos (`fetchCompletedClaimsAndNewSets`), revisões em sets já jogados (`mapPlayedRevisionNews`) e favoritos em desenvolvimento (`mapFavoriteWipNews`).
- **`electron/services/emulatorWatcher.ts`**: Detecção de 29 processos de emuladores no Windows via `tasklist.exe`.
- **`electron/db/database.ts`**: Banco SQLite (`LocalDatabase`) — tabelas `settings`, `unlocked_seen`, `games_seeded`, `news_seen`, `pinned_games`, `snapshot_cache` e `play_sessions`.
- **`electron/security/credentials.ts`**: Validação e criptografia assíncrona DPAPI da `Web API Key` (`safeStorage`).
- **`electron/trayIcon.ts`**: Geração do ícone `RH` da bandeja.

### Interface (React / Tailwind / Vite)
- **`src/shared/types.ts`**: Contratos TypeScript compartilhados (`RetroHelperSnapshot`, `ActiveGameState`, `NewsItem`, `RetroHelperBridge`, etc.).
- **`src/shared/trophy.ts`** e **`src/shared/consoleTheme.ts`**: Tiers de troféus (Bronze, Prata, Ouro, Diamante) e paleta dinâmica por console.
- **`src/components/DynamicIsland.tsx`**: Orquestrador da ilha (cápsula recolhida com capa e troféu por faixa de `%`, atalho `Alt+R`, ciclo de leitura de novidades, abas e Configurações).
- **`src/hooks/useIslandEventQueue.ts`** e **`src/hooks/useIslandPlacement.ts`**: Fila sequencial de eventos/toasts e lógica de arraste, posicionamento e *click-through*.
- **`src/components/InGameView.tsx`**: Tela em jogo (Hero Card translúcido, barra de Mastery Hardcore, busca de conquistas pendentes, tag `SC` e filtros *Perdíveis* / *Na área*).
- **`src/components/ProfileTab.tsx`**: Aba Perfil (avatar/rank, badges, último jogo, tempo jogado, últimas 6 conquistas com chevron expansível e jogos incompletos para Mastery Hardcore com filtro e pin).
- **`src/components/FavoritesTab.tsx`**: Aba Favoritos (*Para começar agora*, lista completa, filtro, pin e sinopse).
- **`src/components/NewsTab.tsx`**: Aba Novidades com destaque `"Novo"` (notícias oficiais, sets recém-lançados com filtro de console, revisões nos seus jogos e favoritos em desenvolvimento).
- **`src/components/FilterBar.tsx`**: Busca + dropdown de console + `PinIcon`, `ChevronIcon`, `SectionChevron`, `EmptyState` e `formatDurationMinutes`.
- **`src/components/AccountSetupForm.tsx`**: Aba Configurações (opacidade, iniciar com Windows e credenciais RA).
- **`src/components/GameIcon.tsx`**, **`src/components/RhLogo.tsx`**, **`src/components/MarqueeText.tsx`**, **`src/components/TrophyIcon.tsx`**: Componentes visuais atômicos.
- **`src/styles/index.css`**: Tokens de tema, variantes `.rh-btn-*`, animações da Dynamic Island e estilos globais.

### Documentação, Testes, Build, CI e Gerador Local de `.exe`
- **`README.md`**, **`ARCHITECTURE.md`**, **`DECISIONS.md`**: Documentação oficial de produto, arquitetura e decisões.
- **`tests/`**: Suíte unitária (`node --test`) cobrindo `areaRadar`, `database`, `raActivityTracker`, `raMappers`, `raNewsService` e `resilience`.
- **`package.json`**, **`.github/workflows/ci.yml`** e **`.github/workflows/build-exe.yml`**: Scripts (`typecheck`, `test`, `build`, `smoke`, `pack:win`, `update:exe`) e pipelines GitHub Actions.
- **`scripts/exe-generator/`**: Atualizador incremental local do `.exe` (gitignored).
