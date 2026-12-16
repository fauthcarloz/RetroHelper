# Changelog

Todas as mudanças relevantes do **RetroHelper** são documentadas neste arquivo, seguindo o padrão [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [0.2.5] - 2026-12-16

### Alterado
- **Sync manual global no cabeçalho:** botão de atualização movido da seção *Notícias oficiais* (`NewsTab`) para o cabeçalho principal ao lado da engrenagem, atualizando dados em qualquer aba.
- **Rich Presence expansível na `InGameView`:** clicar na linha de Rich Presence alterna entre 1 linha (`truncate`) e texto completo quebrado em linhas.
- **Roadmap:** removida a proposta de notificação de atualização via GitHub Releases.

## [0.2.4] - 2026-12-15

### Adicionado
- **Isolamento multi-conta no SQLite:** particionamento automático por `username` (com migração transparente de bancos v1 existentes) nas tabelas `pinned_games`, `play_sessions`, `unlocked_seen`, `games_seeded` e `news_seen`.
- **Badges de Conclusão Mista / Softcore (*Completed*):** a grade *Badges do Perfil* agora inclui sets 100% concluídos combinando conquistas Hardcore + Softcore (`awardDataExtra === 0`), com selo visual `SC` e deduplicação automática caso promovidos a *Mastered* Hardcore.
- **Gestão de energia e tempo efetivo em `play_sessions`:** integração com `powerMonitor` (`suspend`/`resume`) para encerrar sessões ao suspender o Windows e descarte da cauda ociosa de timeout (`endedAt = lastActiveAt`).
- **Suporte a subdomínios RA e links HTTPS do RSS oficial:** `urlSafety` agora aceita `https://*.retroachievements.org` e URLs `https://` validadas a partir das *Notícias Oficiais* do RSS.
- **Documentação viva:** criação de `CHANGELOG.md` e `ROADMAP.md` e atualização integral de `ARCHITECTURE.md`, `DECISIONS.md` e `README.md`.
- **Novos testes automatizados:** cobertura expandida para criptografia DPAPI estrita (`tests/credentials.test.mjs`), migração e isolamento multi-conta SQLite, corte de sessão local/suspensão, badges mistas e validação de URLs.

### Alterado
- **Posição inicial padrão:** instalações novas agora iniciam centralizadas no topo do monitor primário (`anchorXRatio = 0.5`).
- **Iniciar com o Windows:** habilitado automaticamente na primeira instalação limpa (`Setup.exe`), eliminando *flicker* visual do switch em Configurações.
- **Encerramento imediato de sessão local:** fechar o emulador no PC encerra a sessão na hora e impede que ecos recentes da API reabram uma falsa *"Sessão Remota"*.
- **Timeout no preview *"Aguardando RA"* (`75s`):** jogos offline/sem RA abertos em emuladores monitorados recolhem silenciosamente para o modo discreto após 75 segundos sem confirmação da API.
- **Aviso único em Tela Cheia Exclusiva:** 1 notificação nativa do Windows ao entrar em *Exclusive Fullscreen* e 1 toast silencioso na Dynamic Island ao sair (eliminando a segunda notificação duplicada do Windows).
- **Menu da bandeja em produção:** *"Gerar / Atualizar .exe..."* e *"Testar na Dynamic Island (Demo)"* ficam visíveis apenas em ambiente de desenvolvimento local.
- **Alinhamento dos cards:** remoção de margens negativas (`-mx-1.5`) e espaçamento `4px` entre itens nas listas de Perfil, Favoritos e Novidades.

### Segurança e Limpeza
- **DPAPI obrigatório para `Web API Key`:** removido o fallback silencioso em Base64 (`b64:`), com upgrade automático de chaves legadas para `dpapi:` e falha fechada caso o serviço criptográfico do SO esteja indisponível.
- Removido código morto em `FilterBar.tsx` e regra CSS órfã `.has-area-missable` em `index.css`.

---

## [0.2.3] - 2026-12-15

### Corrigido
- **Pipeline de Release (`Build EXE`):** desativado publish implícito do `electron-builder` em tags de CI (`--publish never`) e configurado `toolsets.winCodeSign: "1.1.0"`, corrigindo a geração e publicação automática de `RetroHelper-Setup.exe` e `RetroHelper-Portable.exe` no GitHub Releases.

### Alterado
- **Polimento estético da Dynamic Island:** formato *notch* colado na borda quando expandida (`border-radius: 0 0 20px 20px`), melhor contraste sobre janelas com texto (`--surface-alpha` e `.rh-list-row`), pílula de status no cabeçalho, destaque na barra `100%` / badges `+Np` e contorno sutil no emblema `RH` sobre fundos claros.

---

## [0.2.2] - 2026-12-15

### Corrigido
- **Transição `peek ↔ RH` sem flash fantasma:** separação da barrinha de borda (`::before`) do shell de vidro da ilha (`--glass: 0` fixo em repouso), eliminando o esticamento/encolhimento de caixa na abertura e no fechamento.
- **Hitbox e acoplamento na borda:** ajuste da área de ativação do `RH` (`72×20px` / `72×34px`), remoção da faixa morta de `2px` acima do painel expandido (`top: 0`) e remoção da sombra externa recortada.

---

## [0.2.1] - 2026-12-11

### Alterado
- Remoção do blur/rotação 3D no emblema `RH`, equalização de escala do wordmark e suavização da transição de fechamento do painel.

---

## [0.2.0] - 2026-12-10

### Adicionado
- Probe Win32 nativo pré-compilado (`rh-winprobe-v1.exe`) substituindo spawns recorrentes de PowerShell para leitura de título de janela e detecção de *Exclusive Fullscreen*.
- Calibração de polling, endurecimento de segurança (`urlSafety`, CSP, sanitização de imagens) e polimento visual da Dynamic Island.
