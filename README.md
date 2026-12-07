# RetroHelper

Companion desktop para **RetroAchievements** no Windows. Roda silenciosamente na bandeja do sistema e projeta uma **Dynamic Island** translúcida e *click-through* ancorada no topo ou na base de qualquer monitor — acompanhando sua sessão atual (local ou remota), alertando sobre conquistas perdíveis na área em que você está, monitorando novidades/revisões de sets e organizando seus jogos incompletos e favoritos com foco em **Hardcore Mastery**.

## Como executar

```powershell
# Instalar dependências
npm install

# Rodar em modo desenvolvimento (Vite + Electron na bandeja)
npm run dev

# Verificar tipagem, build e smoke test do Electron
npm run typecheck
npm run smoke

# Gerar / atualizar versão executável (.exe) rapidamente
# Clique em "Gerar / Atualizar .exe..." no menu da bandeja do Windows,
# dê dois cliques em Gerar-RetroHelper.exe na pasta do projeto, ou rode:
npm run update:exe

# Gerar versão executável completa do zero (win-unpacked + portátil)
npm run pack:win
```

Ao abrir sem conta vinculada, o app inicia em **Modo Demonstração** (você também pode simular cenários e disparar troféus **Bronze, Prata, Ouro, Diamante** e **Alerta de Perdível** clicando com o botão direito no ícone `RH` na bandeja do Windows). Para conectar sua conta, abra a Dynamic Island → engrenagem (**Configurações**) e informe seu usuário + `Web API Key`.

## Dynamic Island e Atalho Global

- **Atalho global:** pressione **`Alt+R`** a qualquer momento (inclusive durante o jogo em *Windowed/Borderless Fullscreen*) para expandir ou recolher o painel sem usar o mouse.
- **Posicionamento livre:** arraste a cápsula ou o cabeçalho do painel horizontalmente, entre monitores ou para o topo/base da tela.
- **Recolhimento rápido:** clicar fora do painel (`blur`) ou pressionar `Escape` recolhe a ilha imediatamente, lembrando a última aba visitada fora de jogo.

| Estado | Recolhida | Expandida (`384×468px`) |
| :--- | :--- | :--- |
| **Em jogo** | Capa do jogo + título completo (marquee) + troféu por faixa (`0–25%` Bronze, `26–50%` Prata, `51–75%` Ouro, `76–99%` Diamante, `100% masterizado`) | Card do jogo com Rich Presence, barra de Mastery Hardcore, busca e filtros *Perdíveis* / *Na área* |
| **Fora de jogo** | Apenas o emblema `RH` discreto (`42×34px`) | Abas **Perfil**, **Favoritos** e **Novidades** + **Configurações** |
| **Fora de jogo com novidade** | Emblema `RH` com respiração âmbar suave | Ponto âmbar na aba **Novidades** e badge `Novo` nos itens recém-chegados ao abrir a aba |

## Funcionalidades principais

- **Detecção híbrida confirmada**: monitora 29 processos de emuladores no Windows (`tasklist.exe`) para acelerar o polling (`10s`) e confirma atividade real na API do RetroAchievements (evitando falso *Em jogo* com emulador parado no menu). Também acompanha sessões remotas (celular, portáteis, Switch).
- **Alertas de conquistas e perdíveis na área**:
  - Com a ilha recolhida, cresce apenas na vertical (`320×62px`) em dois tempos (título/pontos → descrição).
  - Com o painel já aberto, exibe um **banner compacto no topo** sem fechar o que você está lendo.
  - Avisos de perdíveis disparam apenas quando o Rich Presence indica que você está na área correspondente.
- **Foco em Hardcore com suporte a reconquista Softcore**: o Mastery considera exclusivamente conquistas Hardcore; conquistas obtidas apenas em Softcore continuam pendentes com marcação `SC` (mantendo o jogo em *Incompletos para finalizar* e notificando quando refeitas em Hardcore).
- **Perfil e Histórico**: resumo da conta, badges deduplicadas, histórico de sessões (`>= 2 min`), últimas 6 conquistas com descrição expansível e lista completa de jogos incompletos com busca, filtro de console e **Pin** persistido em SQLite.
- **Favoritos (*Want to Play*)**: sugestão rápida (*Para começar agora*), busca/filtro por console, **Pin** e sinopse sob demanda via Wikipedia (PT/EN).
- **Radar de Novidades (4 seções)**:
  1. *Notícias oficiais* (RSS do RetroAchievements);
  2. *Sets recém-lançados* com filtro por console;
  3. *Revisões nos seus jogos* (alerta quando um jogo que você já jogou ou masterizou entra em revisão ou recebe revisão publicada);
  4. *Favoritos em desenvolvimento* (claims ativos nos itens da sua lista *Want to Play*).

## Troféus por pontuação da conquista

| Pontos | Troféu |
| :--- | :--- |
| 1 a 9 | Bronze |
| 10 a 24 | Prata |
| 25 a 49 | Ouro |
| 50+ | Diamante |

## Documentação complementar

- [ARCHITECTURE.md](ARCHITECTURE.md) — arquitetura Electron/React/SQLite, janela overlay, fluxo de polling e persistência.
- [DECISIONS.md](DECISIONS.md) — decisões de produto e engenharia consolidadas.

> [!IMPORTANT]
> A `Web API Key` do RetroAchievements é armazenada apenas localmente no SQLite com criptografia DPAPI do Windows (`electron.safeStorage`).

## Créditos

RetroHelper é um projeto independente e não é afiliado ao [RetroAchievements](https://retroachievements.org).
