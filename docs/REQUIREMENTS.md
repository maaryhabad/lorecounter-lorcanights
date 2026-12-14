# Especificação de Requisitos e Escopo — Lorcanights Lore Counter

> **Projeto:** `lorecounter-lorcanights`  
> **Versão do Documento:** 1.0 (Draft para aprovação antes da codificação)  
> **Data:** Dezembro de 2026  
> **Idioma da Aplicação:** Bilíngue (`PT-BR` e `EN`)  
> **Infraestrutura Alvo:** Cloudflare Workers (priorizando Free Tier) + GitHub Actions  

---

## 1. Visão Geral do Produto

O **Lorcanights Lore Counter** é uma aplicação web progressiva (PWA) focada em partidas presenciais e em comunidade de **Disney Lorcana TCG**, suportando de **2 a 5 jogadores**.

Diferente de contadores genéricos de pontos, o sistema entende o fluxo real de turnos e rodadas de Lorcana — permitindo anexar **efeitos de cartas oficiais** (busca em inglês, português ou via câmera) e **efeitos customizados**, disparando **notificações semi-automáticas com alerta sonoro** nas viradas de turno/rodada, além de suportar **modo mesa única ("um pra todos")**, **modo multi-dispositivo em tempo real ("um pra cada")** e **grupos recorrentes com histórico e estatísticas**.

### 1.1 Objetivos Principais
- **Agilidade na mesa:** registrar ganhos/perdas de Lore e avançar turnos com o mínimo de toques, reduzindo esquecimentos de triggers (como *Locations* na fase *Set*).
- **Flexibilidade de uso:** o jogador escolhe antes da partida entre **um dispositivo na mesa** ou **cada jogador no seu celular**, sem exigir cadastro obrigatório.
- **Comunidade Lorcanights:** facilitar noites de jogo recorrentes com grupos salvos, histórico de partidas e estatísticas por jogador e combinação de tintas (*Inks*).
- **Confiabilidade e custo zero inicial:** operar de ponta a ponta no **Cloudflare Free Tier**, com suporte offline para o modo local, testes automatizados abrangentes e pipelines limpos de CI/CD.

---

## 2. Escopo e Fatiamento em Fases (Milestones)

Para entregar valor testado e utilizável desde o início sem sacrificar qualidade arquitetural, o escopo é dividido em **3 fases incrementais**:

| Fase | Nome | Objetivo Principal | Entregáveis-Chave |
| :--- | :--- | :--- | :--- |
| **Fase 1 (MVP)** | **Core Lore Counter & Efeitos** | Contador completo de mesa única para 2–5 jogadores pronto para uso em loja/casa | Setup 2–5 jogadores, layouts rotacionados, motor de turnos/rodadas, catálogo de cartas (EN/PT-BR), motor de efeitos semi-automático + alerta sonoro, log com Undo/Redo, timer de torneio, i18n (PT-BR/EN), testes completos e CI/CD na Cloudflare |
| **Fase 2** | **Multi-dispositivo, Grupos & Estatísticas** | Sincronização em tempo real ("um pra cada") e inteligência da comunidade | Salas em tempo real via Durable Objects (QR Code/código), grupos recorrentes (modo livre por código/PIN + login opcional), histórico de partidas, estatísticas/rankings por grupo e por combinação de tintas |
| **Fase 3** | **Câmera (OCR + AI) & PWA Avançado** | Leitura rápida de cartas físicas pela câmera e experiência offline robusta | Scanner de cartas híbrido (OCR local + fallback Cloudflare Workers AI), cache offline completo do catálogo (IndexedDB), instalação PWA otimizada, refinamentos de acessibilidade e UX |

> **Nota arquitetural:** Desde a **Fase 1**, o motor de regras de partida (`domain/engine`) será escrito em TypeScript puro, determinístico e desacoplado de UI/rede, para ser reutilizado integralmente tanto no navegador (Fase 1) quanto nos Durable Objects (Fase 2).

---

## 3. Requisitos Funcionais (RF)

### 3.1 Configuração de Partida e Modos de Uso
- **RF-01 — Escolha do Modo de Partida:** Antes de iniciar, o usuário escolhe entre:
  - **Um pra todos (Dispositivo Único):** toda a mesa interage em um celular ou tablet compartilhado.
  - **Um pra cada (Multi-dispositivo — Fase 2):** cria uma sala sincronizada com código curto (ex.: `LORC-4821`) e QR Code para que cada jogador entre pelo próprio celular e controle/acompanhe a partida.
- **RF-02 — Suporte de 2 a 5 Jogadores:** Permitir configurar partidas com 2, 3, 4 ou 5 jogadores.
- **RF-03 — Perfil dos Jogadores na Partida:** Cada jogador pode definir:
  - Nome (ou selecionar um membro de um Grupo Recorrente).
  - Combinação de até **2 Tintas (Inks)** do Lorcana (*Amber, Amethyst, Emerald, Ruby, Sapphire, Steel*), refletida visualmente na identidade do painel do jogador.
  - Meta de Lore configurável por partida (padrão: `20`; presets rápidos: `15`, `20`, `25`, `40` ou valor customizado).
- **RF-04 — Sorteio de 1º Jogador e Ferramentas de Mesa:**
  - Seleção aleatória do jogador inicial (roleta visual / sorteio justo ou dado virtual).
  - Definição da ordem de turno (horária/personalizada) na mesa.
- **RF-05 — Layouts Responsivos para Mesa (2 a 5 Jogadores):**
  - No modo "Um pra todos", adaptar automaticamente o grid e a rotação dos painéis conforme o número de jogadores (ex.: 2 frente a frente, 3–4 ao redor da mesa, 5 com opção de rotação individual ou modo lista compacta para telas pequenas).
  - Opção de manter a tela acesa durante a partida (`Screen Wake Lock API`, com fallback gracioso).

### 3.2 Contagem de Lore, Turnos, Rodadas e Histórico
- **RF-06 — Controle de Lore:**
  - Botões grandes e responsivos de `+1` e `-1` (e atalho de toque longo ou `+2/+3/+5` rápido para Quests múltiplos sem cliques repetitivos).
  - Prevenção de Lore negativo (mínimo `0`, com indicação visual clara).
  - Feedback visual transitório de delta acumulado (ex.: `+4` em sequência antes de consolidar no log da ação).
- **RF-07 — Controle de Turno e Rodada:**
  - Indicação clara do **jogador ativo**, **número do turno** e **número da rodada** (uma rodada completa quando todos os jogadores ativos concluem seu turno).
  - Botão explícito de **"Passar Turno"**, respeitando o fluxo de fases relevantes de Lorcana (*Fim de Turno do jogador atual → Fase Inicial / Set do próximo jogador*).
- **RF-08 — Log de Ações com Desfazer (Undo) e Refazer (Redo):**
  - Registrar toda alteração de Lore, aplicação/remoção de efeito, mudança de turno e ajustes manuais com timestamp, rodada, jogador e motivo (ex.: *"Turno 4 — Ana: +2 Lore (The Queen's Castle)"*).
  - Permitir **Desfazer** e **Refazer** múltiplos passos sem corromper estados de efeitos ou durações.
- **RF-09 — Condição de Vitória e Encerramento:**
  - Detectar automaticamente quando um jogador atinge ou ultrapassa a meta de Lore configurada.
  - Exibir tela de vitória com resumo da partida (vencedor, placar final, duração, total de turnos/rodadas, evolução de Lore por rodada) e opção de **"Continuar jogando"** (caso um efeito ainda precise ser resolvido ou haja desempate) ou **"Finalizar e Salvar"**.

### 3.3 Motor de Efeitos de Turno e Rodada (Cartas de Lorcana)
- **RF-10 — Taxonomia de Efeitos Suportados:** O sistema deve modelar os principais padrões de efeitos das cartas de Lorcana lançadas até o momento (Sets 1–14, de *The First Chapter* a *Hyperia City*, extensível para futuros sets):
  1. **Trigger de Início de Turno (Fase *Set*):** ex. *Locations* que geram Lore passivo (`+1`, `+2` Lore no início do turno do controlador) e habilidades *"At the start of your turn..."*.
  2. **Trigger de Fim de Turno:** habilidades *"At the end of your turn..."* (ganho/perda de Lore ou checagem de condição).
  3. **Modificador / Penalidade de Lore:** efeitos que adicionam ou removem Lore do dono ou de oponentes (ex.: *"Each opponent loses 1 lore"*, *"Gain +1 lore when questing"*).
  4. **Restrição / Estado Temporário:** lembretes ativos com duração controlada (ex.: *"Can't quest"*, *"Reckless"*, *"Can't gain lore"*, modificadores de custo/força/resistência).
  5. **Efeito Manual / Customizado:** permite criar qualquer efeito livre com título, descrição, alvo (jogador dono, jogador específico, todos os oponentes ou mesa toda), impacto opcional de Lore e duração.
- **RF-11 — Ciclo de Vida e Duração dos Efeitos:**
  - `THIS_TURN`: expira automaticamente ao encerrar o turno atual.
  - `UNTIL_NEXT_TURN`: dura até o início do próximo turno do jogador que aplicou (ex.: restrições aplicadas por oponentes).
  - `FULL_ROUND`: dura uma rodada completa (até retornar ao jogador de origem).
  - `PERSISTENT` (*While in play*): permanece ativo turno após turno até ser removido/banido manualmente (ex.: *Locations*, itens ou personagens em campo).
  - `EVENT_REMINDER`: fica visível como badge/atalho de 1 toque no painel do jogador enquanto estiver em jogo.
- **RF-12 — Execução Semi-Automática com Alerta Sonoro:**
  - Ao avançar o turno/rodada, o motor identifica todos os triggers pendentes (Fim de Turno do jogador que sai e Fase *Set* do jogador que entra).
  - Quando houver ao menos 1 trigger pendente:
    - O app **emite um alerta sonoro** claro e configurável (respeitando preferência de mudo/volume).
    - Exibe um **modal/drawer de confirmação de triggers** listando carta, efeito e impacto de Lore (ex.: *The Queen's Castle: +2 Lore*).
    - O usuário pode confirmar **todos com 1 toque**, confirmar individualmente, pular neste turno ou **remover a carta da mesa** (caso tenha sido banida).
  - Efeitos expirados são removidos automaticamente na virada, com registro no histórico (reversível via Undo).

### 3.4 Catálogo de Cartas (PT-BR / EN) e Reconhecimento por Câmera
- **RF-13 — Base Pesquisável Bilíngue (EN + PT-BR):**
  - Sincronização com fonte pública especializada de Lorcana (**Lorcast API**) armazenada em cache estruturado (D1 + IndexedDB local), cobrindo todos os sets lançados e preparados para novos lançamentos.
  - Camada curada de **traduções/aliases em PT-BR** (nomes oficiais Copag + termos populares da comunidade brasileira) e **templates estruturados de efeitos** para as cartas com impacto em Lore/turno/rodada.
  - Busca instantânea tolerante a acentos e erros leves (*fuzzy search*) por nome em inglês, nome em português, versão/subtítulo, código do set/número (ex.: `3/134`) ou tipo (*Location*, *Action*, *Character*, *Item*).
- **RF-14 — Reconhecimento de Carta pela Câmera (Fase 3):**
  - No mobile/tablet, permitir abrir a câmera com guia visual de enquadramento da carta.
  - **Camada 1 (Local / Offline / Grátis):** OCR no dispositivo focado nas regiões de interesse da carta (faixa do título e rodapé com número de colecionador + código do set) → consulta imediata à base local.
  - **Camada 2 (Fallback Online Opcional):** caso o OCR não alcance confiança mínima (reflexo de *sleeve foil*, baixa luz, carta *Enchanted*/*Full-Art*), oferecer opção de reconhecimento assistido via **Cloudflare Workers AI** (com limite diário protegido dentro do Free Tier).
  - Sempre exibir a carta identificada (com imagem miniatura e efeito pré-preenchido) para confirmação em 1 toque antes de anexá-la à partida.

### 3.5 Timer de Rodada de Torneio
- **RF-15 — Cronômetro de Torneio:**
  - Timer configurável (padrão de torneio: `50 min`, mais presets rápidos como `30 min`, `45 min`, `60 min` ou desativado).
  - Controles de iniciar, pausar, retomar e resetar.
  - Alerta visual e sonoro em marcos configuráveis (ex.: faltando 5 min e ao zerar o tempo).
  - **Modo Turnos Extras (*Time Called*):** ao zerar o relógio, ativa contador opcional de turnos adicionais (padrão oficial: **5 turnos extras** — Turno 0 a Turno 5) com destaque visual para evitar dúvidas na mesa.

### 3.6 Grupos Recorrentes, Acesso Híbrido e Estatísticas (Fase 2)
- **RF-16 — Grupos Recorrentes de Jogadores:**
  - Criar e gerenciar grupos (ex.: *"Lorcanights Quinta"*, *"Mesa de Sábado"*) com lista de jogadores recorrentes (apelido, avatar/cor favorita, combinações de tinta frequentes).
  - Ao iniciar uma partida, basta selecionar um grupo e marcar de 2 a 5 jogadores com 1 toque, sem redigitar nomes.
- **RF-17 — Modelo de Acesso Híbrido (Sem Login Obrigatório):**
  - **Modo Livre (Padrão):** qualquer pessoa cria/usa grupos localmente e pode compartilhar um grupo na nuvem via **código/link de convite** + **PIN opcional de edição** para proteger alterações/exclusões acidentais.
  - **Login Opcional (somente Google):** quem desejar pode entrar exclusivamente com **Google OAuth** (sem criação de senha ou outros provedores) para vincular seus grupos e histórico à sua conta e sincronizá-los automaticamente entre celular, tablet e desktop.
- **RF-18 — Histórico de Partidas e Estatísticas do Grupo:**
  - Salvar partidas encerradas vinculadas ao grupo (data, modo, jogadores, tintas usadas, Lore final, vencedor, duração, total de rodadas e resumo de efeitos).
  - Painel de estatísticas do grupo:
    - Ranking de vitórias e taxa de vitória (*win rate*), filtrável por período e por tamanho da mesa (ex.: 1v1 vs Multiplayer 3–5 jogadores).
    - Desempenho por combinação de tintas (*Ink pairs*).
    - Histórico consultável de partidas anteriores (com possibilidade de exclusão/correção por administrador do grupo).

### 3.7 Áudio, Idioma e Personalização
- **RF-19 — Sistema de Áudio Configurável:**
  - Sons distintos e agradáveis (sintetizados via Web Audio API ou assets leves `< 20 KB`) para:
    - Alerta de trigger de efeito a aplicar.
    - Mudança de turno / nova rodada.
    - Alerta de timer / turnos extras.
    - Vitória (20+ Lore).
  - Controles rápidos de **Mudo / Volume** acessíveis na barra superior da partida.
- **RF-20 — Interface Bilíngue (PT-BR / EN):**
  - Toda a interface traduzida em Português (BR) e Inglês (EN), com detecção inicial pelo navegador e troca instantânea nas configurações.
  - Independentemente do idioma da UI, a busca de cartas aceita termos em **ambos os idiomas**.

---

## 4. Requisitos Não Funcionais (RNF)

- **RNF-01 — Custo Zero Inicial (Cloudflare Free Tier):** A arquitetura deve operar integralmente nos limites gratuitos da Cloudflare (Workers Free, D1 Free, SQLite-backed Durable Objects Free e Workers AI Free com rate-limit).
- **RNF-02 — Performance e Responsividade:**
  - First Contentful Paint (FCP) `< 1.5s` em 4G.
  - Resposta a toques de Lore (`+1/-1`) e busca local no catálogo em `< 50ms`.
  - Sincronização WebSocket no modo multi-dispositivo com latência alvo `< 250ms`.
- **RNF-03 — Offline-First (Modo Mesa Única):**
  - Uma partida no modo "Um pra todos", incluindo catálogo em cache, efeitos, sons, undo/redo e timer, deve funcionar **100% offline** após o primeiro acesso (PWA via Service Worker + IndexedDB).
  - Partidas encerradas offline vinculadas a um grupo entram em fila de sincronização local e sobem automaticamente quando a conexão voltar.
- **RNF-04 — Usabilidade em Ambiente de Loja/Noite (*Lorcanights*):**
  - Tema escuro (*Dark Mode*) como padrão (economiza bateria OLED e reduz cansaço visual em eventos noturnos), com opção de tema claro/alto contraste.
  - Alvos de toque confortáveis (mínimo `48x48px`) e contraste WCAG AA.
- **RNF-05 — Segurança, Privacidade e Integridade:**
  - Validação estrita de payloads de API e mensagens WebSocket via schemas tipados (**Zod**).
  - Rate-limiting em endpoints sensíveis (criação de sala, criação de grupo, fallback de Workers AI).
  - Fotos enviadas ao fallback de Workers AI **não são armazenadas** (processamento apenas em memória e descarte imediato).
  - Sem exposição de segredos no client; cookies de sessão com `HttpOnly`, `Secure` e `SameSite=Lax`.
- **RNF-06 — Manutenibilidade e Observabilidade:**
  - Código modular em TypeScript estrito (`strict: true`).
  - Logs estruturados nos Workers + endpoint `/api/health` para verificação pós-deploy.

---

## 5. Arquitetura Técnica Proposta (Cloudflare)

### 5.1 Stack Recomendada

| Camada | Tecnologia | Justificativa |
| :--- | :--- | :--- |
| **Linguagem** | TypeScript (strict) | Tipagem fim-a-fim compartilhada entre domínio, frontend, API e WebSockets |
| **Frontend** | React 19 + Vite 6 + Tailwind CSS v4 | Ecossistema maduro, build ultra rápido, excelente suporte a PWA e testes |
| **Estado & Motor** | Motor puro em TypeScript (`src/domain/`) + Zustand | Regras de jogo 100% testáveis sem DOM/rede e compartilhadas com o Durable Object |
| **Internacionalização** | `i18next` + `react-i18next` | Troca instantânea PT-BR / EN com chaves tipadas |
| **PWA / Offline** | `vite-plugin-pwa` (Workbox) + IndexedDB (`idb`) | App instalável e catálogo/partidas disponíveis sem internet |
| **Backend / API** | Cloudflare Workers + Hono + Zod | Ultra leve, nativo de Workers, excelente DX para testes com `vitest-pool-workers` |
| **Banco Relacional** | Cloudflare D1 + Drizzle ORM | SQLite gerenciado no Free Tier com migrations versionadas e queries tipadas |
| **Tempo Real (Fase 2)** | Durable Objects (SQLite-backed) + WebSocket Hibernation API | Estado fortemente consistente por sala de jogo, sem cobrar duração ociosa |
| **Câmera / OCR (Fase 3)** | `getUserMedia` + Tesseract.js (WASM) + fallback Cloudflare Workers AI | Custo zero no caminho comum e alta taxa de acerto em casos difíceis |
| **Lint & Format** | Biome (ou ESLint + Prettier) | Feedback em milissegundos no CI e no editor |
| **Testes** | Vitest + Testing Library + `vitest-axe` + `@cloudflare/vitest-pool-workers` + Playwright | Cobertura completa: unitário, integração real Cloudflare, acessibilidade e E2E |

### 5.2 Diagrama de Arquitetura

```mermaid
flowchart TD
    subgraph Client["Cliente Web / PWA (Mobile, Tablet, Desktop)"]
        UI["React + Tailwind + i18n (PT-BR / EN)"]
        Engine["Motor de Regras Puro (src/domain)"]
        Audio["Web Audio API (Alertas Sonoros)"]
        LocalDB["IndexedDB (Catálogo Cache, Partida Offline, Fila Sync)"]
        OCR["Scanner Câmera (Tesseract.js WASM)"]
        UI --> Engine
        UI --> Audio
        UI --> LocalDB
        UI --> OCR
    end

    subgraph CF["Cloudflare Edge (Workers Free Tier)"]
        Assets["Workers Static Assets (SPA + PWA)"]
        Worker["API Worker (Hono + Zod)"]
        DO["Durable Object: MatchRoom (SQLite + WS Hibernation)"]
        D1["Cloudflare D1 (Catálogo, Traduções PT-BR, Grupos, Partidas)"]
        AI["Workers AI (Fallback Visão — Cap Diário)"]

        Worker --> D1
        Worker --> DO
        Worker --> AI
    end

    subgraph External["Fontes Externas e CI/CD"]
        Lorcast["Lorcast API (Sets 1–14+)"]
        GHA["GitHub Actions (CI, Preview, Deploy, Sync)"]
    end

    Client -->|"HTTPS (SPA/Assets)"| Assets
    Client -->|"REST /api/*"| Worker
    Client <-->|"WebSocket (Modo Um pra Cada)"| DO
    GHA -->|"Wrangler Deploy & Migrations"| CF
    GHA -->|"Sync Semanal de Cartas"| Lorcast
    GHA -->|"Atualiza Seed / Catálogo"| D1
```

### 5.3 Adequação ao Cloudflare Free Tier

| Recurso Cloudflare | Limite Free Tier (ref. 2026) | Uso Estimado no Projeto | Estratégia de Proteção |
| :--- | :--- | :--- | :--- |
| **Workers Static Assets** | Ilimitado e gratuito | Entrega do app React/PWA | Assets estáticos não consomem cota de requests do Worker |
| **Workers Compute** | 100.000 req/dia | API de grupos, histórico, catálogo | Catálogo em cache no browser (ETag + IndexedDB); modo mesa única faz 0 req durante a partida |
| **Cloudflare D1** | 5M leituras/dia, 100k escritas/dia, 5 GB | Catálogo (~3.500 cartas), grupos, partidas | Índices otimizados; sincronização em lote; gravação da partida apenas ao finalizar |
| **Durable Objects (SQLite)** | 100k req/dia, 13k GB-s/dia, 5M leituras, 100k escritas, 5 GB | Salas ativas no modo "um pra cada" | **WebSocket Hibernation API** (não consome duração quando ocioso; mensagens WS contam 20:1 na entrada e 0 na saída) |
| **Workers AI** | 10.000 Neurons/dia | Fallback de reconhecimento de carta por foto | Acionado apenas se OCR local falhar ou usuário solicitar; rate-limit por IP/sessão + circuit breaker antes da cota |

---

## 6. Modelo de Dados Conceitual

```mermaid
erDiagram
    CARD_CATALOG ||--o{ CARD_LOCALIZATION : "traduzida por"
    CARD_CATALOG ||--o{ CARD_EFFECT_TEMPLATE : "possui regras"
    GROUP ||--o{ GROUP_PLAYER : "contém"
    GROUP ||--o{ MATCH : "registra"
    MATCH ||--o{ MATCH_PARTICIPANT : "participantes"
    GROUP_PLAYER ||--o{ MATCH_PARTICIPANT : "joga como"
    USER ||--o{ GROUP_MEMBERSHIP : "vincula opcionalmente"
    GROUP ||--o{ GROUP_MEMBERSHIP : "acessado por"

    CARD_CATALOG {
        string id PK
        string set_code
        string collector_number
        string name_en
        string version_en
        string card_type
        string ink_colors
        int lore_value
        string text_en
        string image_small_url
        string layout
    }

    CARD_LOCALIZATION {
        string card_id FK
        string locale
        string name_localized
        string version_localized
        string search_aliases
    }

    CARD_EFFECT_TEMPLATE {
        string id PK
        string card_id FK
        string trigger_phase
        string duration_type
        string target_scope
        int lore_delta
        string effect_kind
        string summary_pt
        string summary_en
    }

    GROUP {
        string id PK
        string invite_code UK
        string name
        string edit_pin_hash
        datetime created_at
    }

    GROUP_PLAYER {
        string id PK
        string group_id FK
        string display_name
        string default_inks
        string avatar_color
    }

    MATCH {
        string id PK
        string group_id FK
        string mode
        int target_lore
        int total_rounds
        int duration_seconds
        string winner_participant_id
        datetime started_at
        datetime finished_at
    }

    MATCH_PARTICIPANT {
        string id PK
        string match_id FK
        string group_player_id FK
        string player_name
        string inks
        int final_lore
        int seat_order
        boolean is_winner
    }
```

---

## 7. Estratégia de Testes Automatizados

O projeto adotará uma **pirâmide de testes completa** como critério obrigatório de aceite para qualquer entrega:

| Camada | Ferramenta | Escopo Coberto | Meta / Gate no CI |
| :--- | :--- | :--- | :--- |
| **1. Análise Estática** | TypeScript (`tsc --noEmit`) + Biome/ESLint | Tipagem estrita, regras de lint, formatação e contratos Zod | Zero erros e zero warnings bloqueantes |
| **2. Testes Unitários (Domínio)** | Vitest | Motor de Lore (2–5 jogadores), ciclo de turnos/rodadas, disparo semi-automático de efeitos, expiração (`THIS_TURN`, `UNTIL_NEXT_TURN`, `FULL_ROUND`, `PERSISTENT`), pilha Undo/Redo, timer + turnos extras, parser de OCR e cálculo de estatísticas | **≥ 95% de cobertura** em `src/domain/` |
| **3. Testes de Integração (Cloudflare)** | `@cloudflare/vitest-pool-workers` (Miniflare) | Rotas Hono, migrations e queries reais no D1, salas WebSocket nos Durable Objects (concorrência, reconexão, broadcast), rate-limit e fallback de Workers AI (mockado) | **100% dos endpoints e eventos WS** cobertos |
| **4. Testes de Componente & A11y** | Vitest + React Testing Library + `vitest-axe` | Layouts 2/3/4/5 jogadores, drawer de confirmação de triggers, áudio (mock Web Audio), busca bilíngue EN/PT-BR, troca de idioma e auditoria WCAG | Zero violações críticas de acessibilidade |
| **5. Testes End-to-End (E2E)** | Playwright (Chromium + Mobile viewport) | Jornadas completas: (a) partida mesa única 5 jogadores com efeitos + som + undo + vitória; (b) partida multi-dispositivo com 2 abas sincronizadas; (c) criação de grupo + salvamento de histórico/stats; (d) uso offline PWA; (e) scanner de câmera com imagem de fixture | 100% das jornadas críticas passando antes do deploy |

---

## 8. Pipelines de Publicação (CI/CD Limpo)

Todos os pipelines serão automatizados via **GitHub Actions** integrados à Cloudflare via **Wrangler** (usando Secrets de escopo mínimo: `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`).

```mermaid
flowchart LR
    PR["Pull Request"] --> CI["CI: Lint + Typecheck + Unit + Workers Integration + Build + E2E"]
    CI --> Preview["Preview Deploy (Cloudflare Workers Preview + Comentário com URL no PR)"]
    Merge["Merge em main"] --> CIProd["Validação Completa (CI)"]
    CIProd --> Migrate["D1 Migrations Apply (Remoto)"]
    Migrate --> Deploy["Wrangler Deploy (Produção)"]
    Deploy --> Smoke["Smoke Tests Pós-Deploy (/api/health + UI)"]
    Cron["Agendamento Semanal / Manual"] --> Sync["Sync Catálogo Lorcast -> PR Automático"]
```

### Detalhamento dos Workflows
1. **`.github/workflows/ci.yml`** (em todo PR e push em `main`):
   - Jobs paralelos com cache de dependências (`pnpm` ou `npm`): `quality` (lint/typecheck), `test-unit`, `test-workers`, `build`.
   - Job `test-e2e` executando Playwright contra o build compilado (salva traces/vídeos como artifact somente em falhas).
2. **`.github/workflows/preview.yml`** (em PRs de branches internas):
   - Publica uma versão de preview isolada na Cloudflare e publica/atualiza comentário no PR com o link para testar direto no celular antes de aprovar.
3. **`.github/workflows/deploy.yml`** (em push na `main` após aprovação):
   - Reexecuta checks essenciais, aplica migrations D1 idempotentes, faz deploy atômico na Cloudflare e executa **smoke test automático** de saúde. Em caso de falha no smoke test, sinaliza erro imediatamente para rollback (`wrangler rollback`).
4. **`.github/workflows/sync-catalog.yml`** (semanal ou manual via `workflow_dispatch`):
   - Consulta a **Lorcast API** em busca de novos sets/cartas, valida contra schema Zod, preserva as traduções PT-BR e templates de efeitos existentes, e abre um **Pull Request automático** com o diff para revisão segura antes de ir para produção.

---

## 9. Critérios de Aceite por Fase

### Critérios da Fase 1 (MVP)
- [ ] Partida funcional para 2, 3, 4 e 5 jogadores em dispositivo único com layouts adaptativos.
- [ ] Escolha de tintas do Lorcana, meta de Lore configurável, sorteio de 1º jogador e timer com turnos extras.
- [ ] Busca de cartas em inglês e português + efeitos customizados com durações reais de Lorcana.
- [ ] Virada de turno/rodada dispara alerta sonoro e modal semi-automático de confirmação de efeitos.
- [ ] Histórico completo da partida com Undo/Redo ilimitado.
- [ ] Interface bilíngue (PT-BR / EN) em tema escuro otimizado para mobile/tablet.
- [ ] Suíte de testes unitários, componentes, integração e E2E verde + pipeline CI/Preview/Deploy rodando na Cloudflare.

### Critérios da Fase 2 (Multi-dispositivo & Comunidade)
- [ ] Criação e ingresso em sala multi-dispositivo ("um pra cada") via código/QR Code com sincronização em tempo real via Durable Objects.
- [ ] Reconexão automática sem perda de estado em caso de oscilação de rede.
- [ ] CRUD de grupos recorrentes com compartilhamento por código/link + PIN opcional e login opcional para sincronização entre aparelhos.
- [ ] Salvamento de partidas encerradas e dashboard de estatísticas (ranking, win rate, tintas e histórico).

### Critérios da Fase 3 (Câmera & PWA Avançado)
- [ ] Scanner por câmera no mobile/tablet identificando cartas localmente via OCR (nome e código do set).
- [ ] Fallback opcional para Cloudflare Workers AI com proteção de cota diária e aviso claro ao usuário.
- [ ] Experiência 100% offline para partidas locais + sincronização automática de partidas pendentes ao reconectar.

---

## 10. Riscos Conhecidos e Mitigações

| Risco | Impacto | Mitigação |
| :--- | :--- | :--- |
| **Autoplay de áudio bloqueado em iOS/Android** | Alerta sonoro de efeito não tocar na virada de turno | Inicializar/desbloquear `AudioContext` na primeira interação do usuário ("Iniciar Partida") e manter feedback visual + vibração (`navigator.vibrate` onde suportado) |
| **Traduções PT-BR incompletas em APIs públicas** | Jogador buscar nome em português e não encontrar a carta | Manter tabela/JSON curado de aliases PT-BR (incluindo nomes oficiais Copag e personagens Disney em português) acoplado ao catálogo da Lorcast API |
| **Efeitos complexos de cartas novas** | Carta recém-lançada ainda sem regra automatizada | Todo card do catálogo pode ser anexado imediatamente como lembrete com texto oficial + opção de ajustar delta/duração em 1 toque |
| **Limites do Cloudflare Free Tier em eventos grandes** | Queda de requisições ou bloqueio de IA em dia de torneio | Modo mesa única 100% offline/local; cache agressivo em IndexedDB; WebSocket Hibernation nos Durable Objects; circuit breaker diário no Workers AI |
| **Reflexo de sleeves / baixa luz no OCR da câmera** | Dificuldade em ler cartas físicas à noite (*Lorcanights*) | Recorte guiado focado no código do rodapé (`num/total`) + título, lanterna/flash quando suportado pelo navegador, fallback Workers AI e busca manual a 1 toque |
