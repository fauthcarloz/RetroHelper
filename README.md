# RetroHelper

Companion desktop para **RetroAchievements** no Windows. Roda silenciosamente na bandeja do sistema e projeta uma **Dynamic Island** translúcida e *click-through* ancorada no topo ou na base de qualquer monitor — acompanhando sua sessão atual (local ou remota), alertando sobre conquistas perdíveis na área em que você está, monitorando novidades e revisões de sets e organizando seus jogos incompletos e favoritos com foco em **Hardcore Mastery**.

---

## Instalação e Uso Rápido

### Usuário final (Windows 10/11)
1. Baixe `RetroHelper-Setup.exe` (instalador) ou `RetroHelper-Portable.exe` (portátil) na página de **Releases** do repositório (ou nos artifacts do workflow `Build EXE`).
2. Ao abrir sem conta vinculada, o app inicia em **Modo Demonstração** — você pode testar cenários e disparar troféus (**Bronze, Prata, Ouro, Diamante**) e **Alerta de Perdível** clicando com o botão direito no ícone `RH` na bandeja do sistema.
3. Para conectar sua conta, abra a Dynamic Island → engrenagem (**Configurações**) e informe seu usuário + `Web API Key` do RetroAchievements.

> [!IMPORTANT]
> Sua `Web API Key` é armazenada **apenas localmente** no SQLite (`%APPDATA%/RetroHelper/retrohelper.sqlite`) com criptografia DPAPI do Windows (`electron.safeStorage`).

---

## Dynamic Island e Atalho Global

- **Atalho global:** pressione **`Alt+R`** a qualquer momento (inclusive durante o jogo em *Windowed* ou *Borderless Fullscreen*) para expandir ou recolher o painel sem usar o mouse.
- **Posicionamento livre:** arraste a cápsula ou o cabeçalho do painel horizontalmente, entre monitores ou para o topo/base da tela.
- **Recolhimento rápido:** clicar fora do painel (`blur`) ou pressionar `Escape` recolhe a ilha imediatamente, lembrando a última aba visitada fora de jogo.
- **Aviso de Tela Cheia Exclusiva:** se o emulador entrar em *Exclusive Fullscreen* (Direct3D/Vulkan), o Windows oculta janelas desktop externas; o app detecta o estado e orienta a troca para *Borderless Fullscreen* quando necessário.

| Estado | Recolhida | Expandida (`384×468px`) |
| :--- | :--- | :--- |
| **Em jogo** | Capa do jogo + título completo (marquee) + troféu por faixa (`0–25%` Bronze, `26–50%` Prata, `51–75%` Ouro, `76–99%` Diamante, `100%` Mastered) | Card do jogo com Rich Presence, barra de Mastery Hardcore, busca e filtros *Perdíveis* / *Na área* |
| **Fora de jogo** | Apenas o emblema `RH` discreto (`42×34px`) | Abas **Perfil**, **Favoritos** e **Novidades** + **Configurações** |
| **Fora de jogo com novidade** | Emblema `RH` com respiração âmbar suave | Ponto âmbar na aba **Novidades** e badge `Novo` nos itens recém-chegados ao abrir a aba |

---

## Funcionalidades Principais

- **Detecção híbrida confirmada:** monitora 29 processos de emuladores no Windows (`tasklist.exe`) e lê o título da janela para acelerar o polling (`10s`), confirmando atividade real na API do RetroAchievements antes de ativar o estado *Em jogo* (evitando falsos positivos com o emulador parado no menu). Também acompanha sessões remotas (celular, portáteis, Switch).
- **Alertas de conquistas e perdíveis na área:**
  - Com a ilha recolhida, cresce apenas na vertical (`320×62px`) em dois tempos (título/pontos → descrição).
  - Com o painel já aberto, exibe um **banner compacto no topo** por `5s` sem fechar o que você está lendo.
  - Avisos de perdíveis disparam apenas quando o Rich Presence indica que você está na área correspondente.
- **Foco em Hardcore com suporte a reconquista Softcore:** o Mastery considera exclusivamente conquistas Hardcore; conquistas obtidas apenas em Softcore continuam pendentes com marcação `SC` (mantendo o jogo em *Incompletos para finalizar* e notificando quando refeitas em Hardcore).
- **Perfil e Histórico:** resumo da conta, badges deduplicadas, histórico de sessões (`>= 2 min`), últimas 6 conquistas com descrição expansível e lista completa de jogos incompletos com busca, filtro de console e **Pin** persistido em SQLite.
- **Favoritos (*Want to Play*):** sugestão rápida (*Para começar agora*), busca/filtro por console, **Pin** e sinopse sob demanda via Wikipedia (PT/EN).
- **Radar de Novidades (4 seções):**
  1. *Notícias oficiais* (RSS do RetroAchievements);
  2. *Sets recém-lançados* com filtro por console;
  3. *Revisões nos seus jogos* (alerta quando um jogo que você já jogou ou masterizou entra em revisão ou recebe revisão publicada);
  4. *Favoritos em desenvolvimento* (claims ativos nos itens da sua lista *Want to Play*).

---

## Troféus por Pontuação

| Pontos | Troféu |
| :--- | :--- |
| 1 a 9 | Bronze |
| 10 a 24 | Prata |
| 25 a 49 | Ouro |
| 50+ | Diamante |

---

## Desenvolvimento e Testes

**Pré-requisitos:** Windows 10/11 e **Node.js `>= 22`** (necessário para o módulo nativo `node:sqlite`).

```powershell
# Instalar dependências
npm install

# Rodar em modo desenvolvimento (Vite + Electron na bandeja)
npm run dev

# Verificar tipagem (renderer + processo principal)
npm run typecheck

# Executar suíte de testes unitários (node --test)
npm test

# Build de produção + smoke test do Electron
npm run build
npm run smoke

# Gerar instalador (RetroHelper-Setup.exe) e portátil (RetroHelper-Portable.exe) em release/
npm run pack:win
```

### CI / Releases no GitHub Actions
- [ci.yml](.github/workflows/ci.yml): executa `typecheck`, `test` e `build` em todo push/PR para `main`/`master` usando Node 22.
- [build-exe.yml](.github/workflows/build-exe.yml): gera os executáveis Windows (`RetroHelper-Setup.exe` e `RetroHelper-Portable.exe`) sob demanda (`workflow_dispatch`) ou automaticamente ao publicar tags `v*`.

---

## Estrutura do Projeto

- `electron/` — Processo principal Electron, janela overlay, bandeja, atalho `Alt+R`, `LocalDatabase` (`node:sqlite`), DPAPI, watcher de emuladores e sincronização com a API/RSS do RetroAchievements.
- `src/` — Interface React 19 + Tailwind CSS v4, hooks da Dynamic Island (`src/hooks/`) e contratos compartilhados (`src/shared/`).
- `tests/` — Testes unitários (`areaRadar`, `database`, `raActivityTracker`, `raMappers`, `raNewsService`, `resilience`).
- [ARCHITECTURE.md](ARCHITECTURE.md) — Detalhes da arquitetura Electron/React/SQLite, fluxo de polling e persistência.
- [DECISIONS.md](DECISIONS.md) — Decisões de produto e engenharia consolidadas.

---

## Créditos

RetroHelper é um projeto independente e não é afiliado ao [RetroAchievements](https://retroachievements.org).
