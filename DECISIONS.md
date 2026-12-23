# Registro de Decisões de Produto e Arquitetura (DECISIONS)

Este documento consolida as decisões confirmadas para o **RetroHelper**, servindo como fonte de verdade para evitar regressões ou reintrodução de comportamentos descartados.

## 1. Posicionamento inicial e geometria da Dynamic Island
- **Decisão:** Em instalações limpas, a Dynamic Island inicia **centralizada no topo** do monitor primário (`dockEdge = 'top'`, `anchorXRatio = 0.5`). Quando expandida (`384px` × altura adaptativa até `468px`), encosta diretamente na borda da tela (`top: 0` / `bottom: 0`) em formato *notch* sem sombra externa nem borda morta acima/abaixo.
- **Peek independente:** Fora de jogo, o filete de borda (`56×4px`) é renderizado via `::before` independente do vidro da ilha (`--glass: 0`), evitando retângulos fantasmas esticando ao revelar/ocultar o emblema `RH`.

## 2. Detecção híbrida de sessão, preview temporário e encerramento imediato
- **Confirmação pela API:** Detectar um processo de emulador no Windows acelera o polling da API (`5s` rápido vs. `45s` em repouso), mas o estado *Em jogo* (`isPlaying`) só ativa com confirmação de atividade recente na API (`status === 'InGame'`, `lastPlayed`/`lastActivity` recente ou mudança de Rich Presence).
- **Preview *"Aguardando RA"* com timeout (`75s`):** Quando um emulador local exibe título de jogo na janela antes da confirmação da API, a cápsula `320×34px` aparece por no máximo `75s`; se a API não confirmar sessão (ex.: jogo offline sem suporte a RA), a ilha retorna silenciosamente ao modo discreto (`peek` / `RH`).
- **Corte imediato ao fechar emulador local:** Fechar o emulador local encerra a sessão imediatamente, grava os minutos jogados e bloqueia ecos residuais da API (`status === 'InGame'` antigo ou `lastPlayed` anterior ao fechamento) para **não** reabrir uma falsa *"Sessão Remota"* nos 10 minutos seguintes.

## 3. Visibilidade sobre jogos, Tela Cheia Exclusiva e atalho `Alt+X`
- **Overlay e atalho:** A janela usa nível `'screen-saver'` para sobrepor emuladores em *Windowed / Borderless Fullscreen*, acompanhada do atalho global **`Alt+X`** (que expande/foca ou recolhe/devolve o foco ao jogo).
- **Aviso único em *Exclusive Fullscreen*:** Quando um jogo entra em D3D/Vulkan *Exclusive Fullscreen* (onde o Windows DWM oculta overlays desktop), o app dispara **1 notificação nativa do Windows** na entrada e **1 toast silencioso na Dynamic Island** ao sair da tela cheia exclusiva (sem duplicar notificações do Windows).

## 4. Toasts não interrompem leitura e sem pulso contínuo na cápsula
- **Painel aberto vs. recolhido:** Com a ilha recolhida, eventos crescem apenas na vertical (`320×62px`, `5,3s` em dois tempos). Com o painel aberto, exibem um banner compacto no topo por `5s` sem fechar a tela atual.
- **Alertas de perdíveis na área:** Toasts de conquistas `missable` disparam exclusivamente quando o Rich Presence corresponde à área atual (com re-arme após sair da área por 2 ticks). Foi intencionalmente descartado qualquer pulso âmbar contínuo na cápsula após o toast.

## 5. Foco em Hardcore, Conclusão Mista (`Completed`) nas Badges e Reconquista `SC`
- **Conclusão Mista HC + SC:** Jogos em que `100%` das conquistas do set foram obtidas combinando Hardcore + Softcore (gerando a badge *Completed* `awardDataExtra === 0` no RA) são tratados como **concluídos**: entram na grade **Badges do Perfil** (com marcação visual `SC` diferenciada das badges *Mastered* 100% Hardcore) e ficam fora de *Incompletos para finalizar*. Não há seção em lista separada de *"Jogos concluídos"*, pois a grade de Badges cumpre esse papel.
- **Reconquista durante o jogo:** Em sessões ativas, conquistas obtidas apenas em Softcore permanecem listadas em `InGameView` com badge `SC` (`-id` em `unlocked_seen`) e disparam novo toast quando reconquistadas em Hardcore (`+id`), promovendo automaticamente a badge do perfil de *Completed* para *Mastered* ao fechar 100% HC.

## 6. Tempo jogado efetivo (`play_sessions >= 2 min`) e suspensão do Windows
- **Filtro e precisão:** `play_sessions` persiste apenas sessões com **2 minutos ou mais**, descontando o tempo ocioso de expiração de timeout (`endedAt = lastActiveAt`) e encerrando automaticamente a sessão em `powerMonitor.on('suspend')` para que horas de suspensão/hibernação do PC nunca inflem o histórico.

## 7. Ciclo de leitura do Radar (`Novidades`) e segurança de links externos
- **Leitura consciente:** Expandir a ilha em *Perfil* ou *Favoritos* não limpa o contador de novidades; os itens só são marcados como lidos ao abrir **Novidades**, preservando a tag `"Novo"` durante aquela visita.
- **Allowlist de URLs:** Links gerais aceitam `https://retroachievements.org` e subdomínios `https://*.retroachievements.org`. Especificamente nos itens de *Notícias Oficiais* (vindos do RSS oficial do RA no processo principal), qualquer link `https://` válido publicado na notícia é permitido.

## 8. Isolamento Multi-Conta no SQLite, DPAPI Obrigatório e Inicialização com Windows
- **Multi-conta sem perda:** `pinned_games`, `play_sessions`, `unlocked_seen`, `games_seeded`, `news_seen` e `snapshot_cache` são isolados por `username` no SQLite. Desconectar remove apenas as credenciais ativas, preservando o histórico de cada conta sem misturar usuários.
- **DPAPI estrito:** A `Web API Key` exige criptografia Windows DPAPI (`electron.safeStorage`) obrigatória (`dpapi:`), sem fallback silencioso em Base64 (`b64:`).
- **Iniciar com o Windows:** Ativado (`ON`) por padrão na primeira instalação limpa (`Setup.exe`), respeitando alterações posteriores do usuário.

## 9. Backlog enxuto, navegação e ferramentas exclusivas de desenvolvimento na bandeja
- **Organização pessoal:** Usa apenas **Pin** no SQLite (sem tags de status, notas ou agendamento). Ao recolher a ilha, lembra a última aba principal, fecha *Configurações*/*Badges* e limpa buscas ao trocar de aba.
- **Bandeja limpa em produção:** O submenu *"Testar na Dynamic Island (Demo)"* e a ação *"Gerar / Atualizar .exe..."* aparecem na bandeja **apenas no ambiente de desenvolvimento local** (quando executando via código-fonte ou com `Gerar-RetroHelper.exe` presente), mantendo builds distribuídas nas Releases enxutas para o usuário final.
