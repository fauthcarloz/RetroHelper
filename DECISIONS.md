# Registro de Decisões de Produto e Arquitetura (DECISIONS)

Este documento consolida as decisões confirmadas para o **RetroHelper**, evitando que sessões futuras reintroduzam comportamentos descartados ou alterem regras intencionais.

## 1. Detecção de jogo exige confirmação da API (mesmo com emulador local aberto)
- **Decisão:** detectar um processo de emulador no Windows acelera o polling (`10s`), mas **não** ativa o modo *In-Game* sozinho sem confirmação de atividade recente na API (`status === 'InGame'`, `lastPlayed`/`lastActivity` recente ou mudança de Rich Presence).
- **Motivo:** evita exibir o último jogo histórico da conta (e gravar tempo jogado falso) quando o emulador está apenas aberto no menu ou rodando um jogo offline sem conquistas.

## 2. Tela cheia, visibilidade constante e atalho global `Alt+R`
- **Decisão:** em jogo, a cápsula recolhida (`320×34px`) permanece sempre visível sobre emuladores em *Windowed/Borderless Fullscreen* usando nível `'screen-saver'`, acompanhada do atalho global **`Alt+R`** para expandir/recolher o painel sem depender do mouse.

## 3. Toasts nunca fecham o painel aberto
- **Decisão:** se um evento (`unlock` ou `missable`) chegar enquanto o painel estiver expandido, o app **não** recolhe o painel; exibe um banner compacto no topo do painel aberto por `5s`. A animação vertical na cápsula (`320×62px`) ocorre apenas quando a ilha já está recolhida.

## 4. Alertas de conquistas perdíveis apenas na área atual
- **Decisão:** toasts preventivos de conquistas perdíveis disparam **exclusivamente** quando o Rich Presence corresponde à área/contexto da conquista. Não há toast genérico de perdível na abertura do jogo.

## 5. Foco em Hardcore Mastery + proteção para conquistas feitas em Softcore
- **Decisão:** barras, percentuais e a lista *Incompletos para finalizar* consideram um jogo concluído apenas com `100%` em **Hardcore**. Conquistas obtidas apenas em Softcore continuam listadas como pendentes (com tag `SC`) e disparam novo toast quando reconquistadas em Hardcore.

## 6. Filtro de micro-sessões no histórico (`>= 2 minutos`)
- **Decisão:** `play_sessions` só persiste no SQLite sessões que atinjam **2 minutos ou mais**, descartando aberturas rápidas de teste/configuração de emulador.

## 7. Ciclo de leitura e escopo do Radar (`Novidades`)
- **Decisão:** expandir a ilha na aba *Perfil* ou *Favoritos* **não** apaga o alerta de novidades. Os itens só são marcados como lidos ao abrir a aba **Novidades**, mantendo a badge `"Novo"` visível durante aquela visita. O radar inclui *Notícias oficiais*, *Sets recém-lançados* (com filtro por console), *Revisões nos seus jogos* e *Favoritos em desenvolvimento*.

## 8. Backlog enxuto (apenas Pin no SQLite; sem status/notas/convites)
- **Decisão:** a organização pessoal de jogos usa **apenas o Pin** (persistido em `pinned_games` no SQLite). Foram intencionalmente descartados: sistema de status/tags (`Foco/Pausado/Dropado`), botão de ocultar jogos, notas por jogo, array `suggestions` paralelo e convites agendados para jogar.

## 9. Ferramentas de build e troca de monitor
- **Decisão:** a ação *"Gerar / Atualizar .exe..."* fica exclusivamente no menu da bandeja do sistema (fora da tela de *Configurações*), e a troca de monitor é feita exclusivamente arrastando a Dynamic Island com o mouse.
