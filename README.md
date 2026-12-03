# RetroHelper

Companion desktop para **RetroAchievements** no Windows. Roda em segundo plano na bandeja do sistema e aparece como uma **Dynamic Island** translúcida no canto superior da tela — acompanhando seu jogo atual, avisando sobre conquistas perdíveis, trazendo novidades do site e te lembrando dos jogos que ficaram para trás.

> [!TIP]
> **Fase 1 implementada!** Você já pode rodar o RetroHelper localmente ou gerar o executável `.exe` para Windows.

## Como executar

```powershell
# Instalar dependências
npm install

# Rodar em modo desenvolvimento (Vite + Electron na bandeja)
npm run dev

# Gerar / atualizar versão executável (.exe) rapidamente
# Basta dar dois cliques em Gerar-RetroHelper.exe na pasta do projeto,
# clicar em "Gerar / Atualizar .exe" nas Configurações do app, ou rodar:
npm run update:exe

# Gerar versão executável completa do zero (win-unpacked + portátil)
npm run pack:win
```

Ao abrir pela primeira vez, o app inicia em **Modo Demonstração** (você também pode testar os troféus **Bronze, Prata, Ouro, Diamante** e o **Alerta de Perdível** clicando com o botão direito no ícone `RH` na bandeja do Windows). Para conectar sua conta real, clique na Dynamic Island → **Config** e cole seu usuário + `Web API Key`.

## Por que existe

O site do RetroAchievements é ótimo como banco de dados, mas não acompanha você enquanto joga nem te lembra do que ficou parado. O RetroHelper cobre essa lacuna com foco em **Hardcore** e **Mastery**.

## Dynamic Island

Fica sempre no canto superior direito, discreta, e expande ao clicar.

| Estado | Recolhida | Expandida |
| :--- | :--- | :--- |
| **Em jogo** | Logo `RH` colorida + nome completo do jogo + `% masterizado` | Progresso descritivo, pontos, próximas metas e perdíveis |
| **Fora do jogo** | Apenas o ícone `RH` cinza | Notícias do site, últimos jogados e ideias do backlog |
| **Fora do jogo com novidade** | Ícone `RH` cinza com glow laranja suave | Mesmo conteúdo, com itens não lidos destacados |

### Regras visuais

- **Nome do jogo sempre por extenso**: fica parado quando cabe e desliza suavemente quando é longo demais.
- **Porcentagens descritivas**: `77% do Mastery concluído · 34 de 44 conquistas`, nunca um número solto.
- **Eventos crescem só na vertical**: a largura da ilha não muda; a altura vai no máximo ao dobro (`34px → 62px`).
- **Transição do ícone**: o `RH` gira e vira o troféu ou o alerta, e gira de volta ao fechar.
- **Conquista desbloqueada**: visual básico — foto da conquista, troféu e nome, depois a descrição breve, e fecha.
- **Alerta de perdível**: tom âmbar sóbrio, perceptível sem ser extravagante.

### Troféus por pontos

| Pontos | Troféu |
| :--- | :--- |
| 1 a 5 | 🥉 Bronze |
| 10 | 🥈 Prata |
| 25 | 🥇 Ouro |
| 50 a 100 | 💎 Diamante |

## Funcionalidades planejadas

- **Detecção híbrida do jogo**: API do RetroAchievements + processos de emuladores abertos no Windows (RetroArch, DuckStation, PCSX2, PPSSPP, Dolphin, Flycast, Azahar/Citra, RALibretro, BizHawk, Snes9x, mGBA). Também acompanha jogos no celular e Switch pela API.
- **Alertas preventivos de perdíveis** durante a sessão.
- **Backlog melhorado**: importa o *Want to Play* com prioridades, tags e status (Foco atual, Pausado, Dropado, Masterizado).
- **Radar do site**: novos sets nos seus consoles favoritos, eventos (Achievement of the Week, mensais) e revisões de sets que você jogou.
- **Convites para jogar** configuráveis por horário, dia e frequência, com modo silencioso.
- **Estatísticas** de sessões, tempo jogado e ritmo de conquistas.
- **Notas e guias** salvos por jogo.
- **Configurações**: transparência da ilha, notificações e conta.

## Stack planejada

| Camada | Tecnologia |
| :--- | :--- |
| Desktop / `.exe` | Electron + electron-builder |
| Interface | React + TypeScript + Vite |
| Banco local | SQLite |
| Integração | RetroAchievements Web API (`@retroachievements/api`) |

> [!IMPORTANT]
> A `Web API Key` do RetroAchievements fica armazenada apenas localmente e criptografada. Nunca deve ser commitada.

## Roadmap

1. **Fundação** — estrutura do app, bandeja do sistema, conexão com a conta, detecção do jogo, Dynamic Island em jogo e backlog.
2. **Notificações** — conquistas, alertas de perdíveis, radar do site e convites para jogar.
3. **Estatísticas e notas** — histórico de sessões, dashboard pessoal e guias por jogo.
4. **Polimento e distribuição** — tela de configurações, identidade visual final e instalador `.exe`.

## Créditos

RetroHelper é um projeto independente e não é afiliado ao [RetroAchievements](https://retroachievements.org).
