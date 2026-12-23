# RetroHelper

Companion desktop para **RetroAchievements** no Windows. Roda silenciosamente na bandeja do sistema e projeta uma **Dynamic Island** translúcida e *click-through* ancorada no topo (centralizada por padrão) ou na base de qualquer monitor — acompanhando sua sessão atual (local ou remota), alertando sobre conquistas perdíveis na área em que você está, monitorando novidades e revisões de sets e organizando seus jogos incompletos, badges e favoritos.

---

## Instalação e Uso Rápido

### Usuário final (Windows 10/11)
1. Baixe `RetroHelper-Setup.exe` (instalador) ou `RetroHelper-Portable.exe` (portátil) na página de **Releases** do repositório.
2. Na primeira instalação, o RetroHelper inicia centralizado no topo do monitor primário com **Iniciar com o Windows** ativado por padrão (ajustável a qualquer momento em **Configurações**).
3. Passe o mouse na barrinha do topo para revelar o emblema **`RH`**, clique para expandir o painel → engrenagem (**Configurações**) e informe seu usuário + `Web API Key` do RetroAchievements.

> [!IMPORTANT]
> Sua `Web API Key` é armazenada **apenas localmente** no SQLite (`%APPDATA%/RetroHelper/retrohelper.sqlite`) com criptografia **DPAPI obrigatória** do Windows (`electron.safeStorage`).

---

## Dynamic Island e Atalho Global

- **Atalho global:** pressione **`Alt+X`** a qualquer momento (inclusive durante o jogo em *Windowed* ou *Borderless Fullscreen*) para expandir ou recolher o painel sem usar o mouse.
- **Posicionamento livre:** arraste a cápsula ou o cabeçalho do painel horizontalmente, entre monitores ou para o topo/base da tela.
- **Recolhimento rápido:** clicar fora do painel (`blur`) ou pressionar `Escape` recolhe a ilha imediatamente, lembrando a última aba visitada fora de jogo.
- **Aviso inteligente de Tela Cheia Exclusiva:** se o emulador entrar em *Exclusive Fullscreen* (Direct3D/Vulkan), o Windows oculta janelas desktop externas; o app envia 1 notificação do Windows ao entrar e 1 dica visual na ilha ao sair orientando o uso de *Borderless Fullscreen*.

| Estado | Recolhida | Expandida (`384px` × até `468px`) |
| :--- | :--- | :--- |
| **Em jogo** | Cápsula `320×34px` com capa + título completo (marquee) + troféu por faixa (`0–25%` Bronze, `26–50%` Prata, `51–75%` Ouro, `76–99%` Diamante, `100%` Masterizado) | Card do jogo com Rich Presence, barra de Mastery Hardcore, busca e filtros *Perdíveis* / *Na área* |
| **Fora de jogo** | Filete *peek* discreto na borda (`56×4px`) que revela o emblema `RH` no hover | Abas **Perfil**, **Favoritos** e **Novidades** + **Configurações** |
| **Fora de jogo com novidade** | Filete *peek* e emblema `RH` com brilho âmbar suave | Contador âmbar na aba **Novidades** e badge `Novo` nos itens recém-chegados durante a visita |

---

## Funcionalidades Principais

- **Detecção híbrida confirmada e sem falsos positivos:** monitora 29 emuladores no Windows (`tasklist.exe` + probe Win32 nativo) com polling rápido de `5s`, exibindo um preview temporário (*"Aguardando RA"*, `75s`) ao abrir uma ROM e recolhendo silenciosamente caso seja um jogo offline sem RA. Ao fechar o emulador local, encerra a sessão imediatamente sem gerar falsa *"Sessão Remota"*. Também acompanha sessões remotas reais (portáteis, celular, Switch).
- **Alertas de conquistas e perdíveis na área:**
  - Com a ilha recolhida, cresce apenas na vertical (`320×62px`) em dois tempos (título/pontos → descrição).
  - Com o painel aberto, exibe um **banner compacto no topo** por `5s` sem interromper sua leitura.
  - Avisos de perdíveis disparam apenas quando o Rich Presence indica que você está na área correspondente (ou avisa uma vez caso o Rich Presence do jogo não informe área).
- **Hardcore Mastery + Conclusão Mista (`Completed`) e Reconquista `SC`:**
  - Jogos com `100%` das conquistas desbloqueadas entram nas **Badges do Perfil** tanto quando **Masterizados 100% em Hardcore** quanto quando **Concluídos combinando Hardcore + Softcore** (marcados com selo `SC` nas Badges e considerados concluídos).
  - Durante uma sessão ativa, conquistas feitas apenas em Softcore continuam listadas com tag `SC` e disparam novo toast quando reconquistadas em Hardcore.
- **Perfil, Multi-Conta e Tempo Jogado Preciso:** resumo da conta, grade expansível de badges, histórico de sessões (`>= 2 min`, descontando tempo ocioso e cortando automaticamente ao suspender o Windows), últimas 6 conquistas expansíveis e jogos incompletos com filtro e **Pin** — tudo isolado por usuário no SQLite.
- **Favoritos (*Want to Play*):** sugestão rápida (*Para começar agora*), busca/filtro por console, **Pin** e sinopse sob demanda via Wikipedia (PT/EN).
- **Radar de Novidades (4 seções):** *Notícias oficiais* (RSS do RA), *Sets recém-lançados* com filtro por console, *Revisões nos seus jogos* e *Favoritos em desenvolvimento*.

---

## Troféus por Pontuação

| Pontos | Troféu |
| :--- | :--- |
| 1 a 9 | Bronze |
| 10 a 24 | Prata |
| 25 a 49 | Ouro |
| 50+ | Diamante |

---

## Desenvolvimento, Build e Testes

**Pré-requisitos:** Windows 10/11 e **Node.js `>= 22`** (necessário para `node:sqlite` nativo).

```powershell
# Instalar dependências
npm install

# Rodar em modo desenvolvimento (habilita submenu Demo na bandeja)
npm run dev

# Verificar tipagem, testes unitários, build e smoke test
npm run typecheck
npm test
npm run build
npm run smoke

# Gerar instalador (RetroHelper-Setup.exe) e portátil (RetroHelper-Portable.exe) em release/
npm run pack:win
```

### Documentação do Projeto
- [ARCHITECTURE.md](ARCHITECTURE.md) — Arquitetura detalhada Electron/React/SQLite, ciclo de sessão e segurança.
- [DECISIONS.md](DECISIONS.md) — Decisões consolidadas de produto e engenharia.
- [CHANGELOG.md](CHANGELOG.md) — Histórico de versões e entregas.
- [ROADMAP.md](ROADMAP.md) — Evolução planejada do projeto.

---

## Créditos

RetroHelper é um projeto independente e não é afiliado ao [RetroAchievements](https://retroachievements.org).
