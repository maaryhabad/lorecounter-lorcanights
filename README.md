# Lorcanights Lore Counter

Aplicação web progressiva (PWA) bilíngue (**PT-BR / EN**) para **Disney Lorcana TCG** (2–5 jogadores), implementada integralmente nas **Fases 1, 2 e 3** sobre o **Cloudflare Free Tier**:

- **Fase 1 (MVP):** Contador de mesa única ("Um pra todos") para 2–5 jogadores com layouts rotacionados, motor puro de turnos/rodadas (`src/domain/`), catálogo pesquisável bilíngue (EN/PT-BR) via Lorcast API + templates de efeitos semi-automáticos com alerta sonoro, Undo/Redo ilimitado e timer de torneio com 5 turnos extras.
- **Fase 2 (Multi-dispositivo & Comunidade):** Modo **"Um pra cada"** sincronizado em tempo real via **Durable Objects (SQLite + WebSocket Hibernation API)** com código curto (`LORC-XXXX`) e QR Code; **Grupos Recorrentes** com código de convite + PIN opcional, histórico de partidas, dashboard de estatísticas (ranking, win rate e combinações de tintas) e **login opcional exclusivo com Google**.
- **Fase 3 (Câmera OCR + AI & Offline PWA):** Scanner híbrido de cartas físicas com **OCR local offline (`tesseract.js` WASM)** + fallback opcional via **Cloudflare Workers AI** (em memória, zero armazenamento de imagens, com circuit breaker diário do Free Tier), cache offline completo em IndexedDB e fila de sincronização automática de partidas offline.

> Especificação completa em [`docs/REQUIREMENTS.md`](./docs/REQUIREMENTS.md).

## Comandos Principais

```bash
npm install               # Instala dependências
npm run dev               # Vite frontend local (proxy /api -> Wrangler)
npm run dev:worker        # Cloudflare Worker + Durable Objects + D1 local
npm run db:migrate:local  # Aplica todas as migrations + seed no D1 local
npm run catalog:sync      # Sincroniza cartas da Lorcast API preservando PT-BR e templates
npm run cf:typegen        # Gera worker-configuration.d.ts via Wrangler

# Pirâmide de testes & qualidade
npm run lint              # Biome check
npm run typecheck         # tsc -b --noEmit
npm run test:unit         # Unitários do domínio + gate de cobertura >= 95%
npm run test:components   # Testes de componente + acessibilidade (vitest-axe)
npm run test:workers      # Integração Hono + D1 + Durable Objects + Workers AI (mockado)
npm run test:e2e          # E2E Playwright (Desktop + Mobile: 5p, 2-tab WS, grupos, scanner, offline)

# Build & Deploy
npm run build
npm run deploy:dry-run
npm run deploy
```

## Secrets para CI/CD & OAuth

- **GitHub Actions Repository Secrets:**
  - `CLOUDFLARE_API_TOKEN` (_Workers Scripts: Edit_, _D1: Edit_, _Account Settings: Read_)
  - `CLOUDFLARE_ACCOUNT_ID` (`454175c928b636734d4fd09c073cdb2c`)
- **Cloudflare Worker Secrets (opcionais, apenas para ativar login com Google):**
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`
