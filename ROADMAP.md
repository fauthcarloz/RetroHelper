# Roadmap — RetroHelper

Este documento registra o estado das entregas estruturais e as próximas evoluções planejadas para o **RetroHelper** rumo à versão `1.0`.

---

## Concluído no Ciclo Atual (Auditoria & Alinhamento Arquitetural)

- [x] **Geometria e Transições da Dynamic Island:** *peek bar* independente (`::before`), formato *notch* encostado na borda (`top: 0` / `bottom: 0`), posição inicial centralizada (`0.5`) e contraste aprimorado sobre janelas claras/escuras.
- [x] **Ciclo de Sessão Realista:** encerramento imediato ao fechar emulador local (sem falso positivo de *"Sessão Remota"*), timeout de `75s` no preview *"Aguardando RA"* para jogos offline, corte automático em `powerMonitor.on('suspend')` e desconto de ociosidade em `play_sessions`.
- [x] **Regras Hardcore + Conclusão Mista (`Completed`):** inclusão de sets 100% concluídos de forma mista (HC + SC) nas *Badges do Perfil* com marcação `SC`, preservando o rastreamento de reconquista Hardcore em sessão.
- [x] **Multi-Conta e Segurança Estrita:** particionamento de tabelas SQLite por `username` (com migração v1→v2), criptografia DPAPI obrigatória (sem fallback `b64:`) e allowlist de subdomínios RA + links `https://` do RSS oficial.
- [x] **Prontidão de Distribuição:** `Iniciar com o Windows` ativado por padrão na primeira instalação limpa, menu da bandeja enxuto em builds de usuário final (restringindo `Demo` e `Gerar .exe` ao ambiente dev) e pipeline de Releases automatizado no GitHub Actions.

---

## Próximos Passos Planejados (Rumo à `v1.0`)

### 1. Notificação Opcional de Atualização via GitHub Releases
- Consultar periodicamente (ex.: 1× por dia em background, sem peso) a última tag publicada na API pública de Releases do repositório e exibir um aviso discreto em **Configurações** quando houver nova versão de `RetroHelper-Setup.exe` / `RetroHelper-Portable.exe`.

### 2. Refinamento Contínuo do Radar de Perdíveis (`findAreaMatch`)
- Expandir dicionário de abreviações e padrões de Rich Presence conforme novos sets complexos (RPGs multi-disco, metroidvanias e traduções comunitárias) forem testados em uso real.

### 3. Testes End-to-End de Interface (Renderer)
- Complementar o `--smoke-test` do Electron e as suítes unitárias de domínio (`tests/*.test.mjs`) com testes automatizados de interação nos componentes React (`DynamicIsland`, `ProfileTab`, `InGameView`).
