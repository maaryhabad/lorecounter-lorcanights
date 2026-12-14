# Lorcanights Lore Counter

Aplicação web progressiva (PWA) bilíngue (**PT-BR / EN**) para **Disney Lorcana TCG** (2–5 jogadores), com motor de regras puro em TypeScript, catálogo pesquisável via **Lorcast API** + aliases curados em português, efeitos semi-automáticos com alerta sonoro nas viradas de turno/rodada, Undo/Redo ilimitado e timer de torneio com 5 turnos extras.

> Especificação completa e roadmap das Fases 1, 2 e 3 em [`docs/REQUIREMENTS.md`](./docs/REQUIREMENTS.md).

## Arquitetura & Cloudflare Free Tier

- **Frontend / PWA:** React 19, Vite 7, Tailwind CSS v4, Zustand, `i18next` (`PT-BR` / `EN`), Web Audio API, `vite-plugin-pwa`, IndexedDB (`idb`)
- **Domínio Puro (`src/domain/`):** TypeScript estrito, determinístico, zero dependências de DOM/rede (pronto para reutilização em Durable Objects na Fase 2)
- **Backend / API (`src/worker/`):** Cloudflare Workers + Hono + Zod + Drizzle ORM + Cloudflare D1 (`lorecounter-lorcanights-db`)
- **Qualidade & Testes:** Biome, TypeScript strict (`tsc -b`), Vitest (`≥ 95%` cobertura em `src/domain/`), React Testing Library + `vitest-axe`, `@cloudflare/vitest-pool-workers` (Miniflare + D1 real), Playwright (Desktop + Mobile)

## Comandos Principais

```bash
npm install               # Instala dependências
npm run dev               # Vite + Cloudflare Worker local (Miniflare + D1)
npm run db:migrate:local  # Aplica migrations + seed no D1 local
npm run catalog:sync      # Sincroniza cartas da Lorcast API preservando PT-BR e templates
npm run cf:typegen        # Gera worker-configuration.d.ts via Wrangler

# Pirâmide de testes & qualidade
npm run lint              # Biome check
npm run typecheck         # tsc -b --noEmit
npm run test:unit         # Testes unitários do domínio + gate de cobertura >= 95%
npm run test:components   # Testes de componente + acessibilidade (vitest-axe)
npm run test:workers      # Testes de integração Hono + D1 em Miniflare
npm run test:e2e          # Testes E2E Playwright (Desktop + Mobile)

# Build & Deploy
npm run build
npm run deploy:dry-run
npm run deploy
```

## Configuração de CI/CD (GitHub Actions)

Configure os seguintes **Repository Secrets** no GitHub para habilitar Preview Deploy (`.github/workflows/preview.yml`) e Deploy em Produção (`.github/workflows/deploy.yml`):

- `CLOUDFLARE_API_TOKEN` — Token com escopo mínimo: _Workers Scripts: Edit_, _D1: Edit_, _Account Settings: Read_
- `CLOUDFLARE_ACCOUNT_ID` — `454175c928b636734d4fd09c073cdb2c`
