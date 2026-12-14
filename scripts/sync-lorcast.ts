import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CURATED_PTBR_ENTRIES,
  findCuratedPtBr,
  inferEffectTemplates,
} from "../src/data/curated-ptbr.ts";
import { catalogCardSchema, lorcastCardSchema, lorcastSetSchema } from "../src/domain/schemas.ts";
import type { CardType, CatalogCard, InkColor } from "../src/domain/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const SEED_JSON_PATH = path.join(ROOT_DIR, "src", "data", "seed-catalog.json");
const SEED_SQL_PATH = path.join(ROOT_DIR, "drizzle", "migrations", "0002_seed_catalog.sql");

const LORCAST_BASE = "https://api.lorcast.com/v0";
const VALID_INKS = new Set<InkColor>(["amber", "amethyst", "emerald", "ruby", "sapphire", "steel"]);
const VALID_CARD_TYPES = new Set<CardType>(["Character", "Action", "Item", "Location"]);

function parseInks(ink?: string | null, inks?: string[] | null): InkColor[] {
  const raw = inks && inks.length > 0 ? inks : ink ? [ink] : [];
  const normalized = raw
    .map((i) => i.trim().toLowerCase())
    .filter((i): i is InkColor => VALID_INKS.has(i as InkColor));
  return normalized.length > 0 ? normalized.slice(0, 2) : ["amber"];
}

function parseCardType(types: string[]): CardType {
  for (const t of types) {
    if (VALID_CARD_TYPES.has(t as CardType)) {
      return t as CardType;
    }
  }
  return "Action";
}

function sqlEscape(value: string | null | undefined): string {
  if (value === null || value === undefined) return "NULL";
  return `'${value.replace(/'/g, "''")}'`;
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "lorcanights-lorecounter-sync/1.0",
    },
  });
  if (!res.ok) {
    throw new Error(`Lorcast API error ${res.status} for ${url}`);
  }
  return res.json();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const fullMode = process.argv.includes("--full");
  console.log(
    `[catalog:sync] Starting Lorcast sync (mode: ${fullMode ? "full" : "curated+locations"})...`,
  );

  const setsPayload = (await fetchJson(`${LORCAST_BASE}/sets`)) as { results?: unknown[] };
  const sets = (setsPayload.results ?? [])
    .map((item) => lorcastSetSchema.safeParse(item))
    .filter((r) => r.success)
    .map((r) => r.data);

  console.log(`[catalog:sync] Found ${sets.length} sets on Lorcast API.`);

  const rawCardsMap = new Map<string, ReturnType<typeof lorcastCardSchema.parse>>();

  if (fullMode) {
    // Full sync across all main sets
    for (const set of sets) {
      await sleep(100);
      const data = (await fetchJson(`${LORCAST_BASE}/sets/${set.code}/cards`)) as unknown[];
      for (const entry of data) {
        const parsed = lorcastCardSchema.safeParse(entry);
        if (parsed.success) {
          rawCardsMap.set(parsed.data.id, parsed.data);
        }
      }
    }
  } else {
    // Fast curated + Locations + Turn-trigger staples sync (keeps seed compact & rich for MVP)
    const searchQueries = [
      "type:location",
      '"start of your turn"',
      '"end of your turn"',
      '"each opponent loses"',
      ...CURATED_PTBR_ENTRIES.map((e) => e.nameEn),
    ];

    const uniqueQueries = [...new Set(searchQueries)];
    for (const q of uniqueQueries) {
      await sleep(90);
      try {
        const data = (await fetchJson(
          `${LORCAST_BASE}/cards/search?q=${encodeURIComponent(q)}`,
        )) as { results?: unknown[] };
        for (const item of data.results ?? []) {
          const parsed = lorcastCardSchema.safeParse(item);
          if (parsed.success) {
            rawCardsMap.set(parsed.data.id, parsed.data);
          }
        }
      } catch (err) {
        console.warn(
          `[catalog:sync] Query "${q}" skipped:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
  }

  const catalogCards: CatalogCard[] = [];
  for (const raw of rawCardsMap.values()) {
    const cardType = parseCardType(raw.type);
    const inkColors = parseInks(raw.ink, raw.inks);
    const curated = findCuratedPtBr(raw.name, raw.version);

    const inferredTemplates = inferEffectTemplates({
      id: raw.id,
      cardType,
      loreValue: raw.lore ?? null,
      textEn: raw.text ?? "",
      inkColors,
    });

    const effectTemplates =
      curated?.effectOverrides && curated.effectOverrides.length > 0
        ? curated.effectOverrides.map((tpl, idx) => ({
            ...tpl,
            id: `${raw.id}_curated_${idx}`,
            cardId: raw.id,
          }))
        : inferredTemplates;

    const card: CatalogCard = {
      id: raw.id,
      setCode: raw.set.code,
      setName: raw.set.name,
      collectorNumber: raw.collector_number,
      nameEn: raw.name,
      versionEn: raw.version ?? null,
      cardType,
      inkColors,
      loreValue: raw.lore ?? null,
      cost: raw.cost ?? null,
      textEn: raw.text ?? "",
      imageSmallUrl: raw.image_uris?.digital?.small ?? raw.image_uris?.digital?.normal ?? null,
      layout: raw.layout,
      namePt: curated?.namePt ?? null,
      versionPt: curated?.versionPt ?? null,
      aliasesPt: curated?.aliasesPt ?? [],
      effectTemplates,
    };

    catalogCardSchema.parse(card);
    catalogCards.push(card);
  }

  catalogCards.sort((a, b) => {
    const nameDiff = a.nameEn.localeCompare(b.nameEn);
    if (nameDiff !== 0) return nameDiff;
    return `${a.setCode}/${a.collectorNumber}`.localeCompare(`${b.setCode}/${b.collectorNumber}`);
  });

  await fs.writeFile(SEED_JSON_PATH, `${JSON.stringify(catalogCards, null, 2)}\n`, "utf8");
  console.log(`[catalog:sync] Wrote ${catalogCards.length} validated cards to ${SEED_JSON_PATH}`);

  // Also emit idempotent SQL seed migration for Cloudflare D1
  const sqlLines: string[] = [
    "-- Auto-generated idempotent Lorcast card catalog seed (preserves curated PT-BR & templates)",
  ];

  for (const card of catalogCards) {
    sqlLines.push(
      `INSERT OR REPLACE INTO card_catalog (id, set_code, set_name, collector_number, name_en, version_en, card_type, ink_colors, lore_value, cost, text_en, image_small_url, layout) VALUES (${sqlEscape(card.id)}, ${sqlEscape(card.setCode)}, ${sqlEscape(card.setName)}, ${sqlEscape(card.collectorNumber)}, ${sqlEscape(card.nameEn)}, ${sqlEscape(card.versionEn)}, ${sqlEscape(card.cardType)}, ${sqlEscape(JSON.stringify(card.inkColors))}, ${card.loreValue ?? "NULL"}, ${card.cost ?? "NULL"}, ${sqlEscape(card.textEn)}, ${sqlEscape(card.imageSmallUrl)}, ${sqlEscape(card.layout)});`,
    );

    if (card.namePt || card.aliasesPt.length > 0) {
      sqlLines.push(
        `INSERT OR REPLACE INTO card_localization (card_id, locale, name_localized, version_localized, search_aliases) VALUES (${sqlEscape(card.id)}, 'pt-BR', ${sqlEscape(card.namePt ?? card.nameEn)}, ${sqlEscape(card.versionPt)}, ${sqlEscape(JSON.stringify(card.aliasesPt))});`,
      );
    }

    for (const tpl of card.effectTemplates) {
      sqlLines.push(
        `INSERT OR REPLACE INTO card_effect_template (id, card_id, trigger_phase, duration_type, target_scope, lore_delta, effect_kind, summary_pt, summary_en) VALUES (${sqlEscape(tpl.id)}, ${sqlEscape(tpl.cardId)}, ${sqlEscape(tpl.triggerPhase)}, ${sqlEscape(tpl.durationType)}, ${sqlEscape(tpl.targetScope)}, ${tpl.loreDelta}, ${sqlEscape(tpl.effectKind)}, ${sqlEscape(tpl.summaryPt)}, ${sqlEscape(tpl.summaryEn)});`,
      );
    }
  }

  await fs.mkdir(path.dirname(SEED_SQL_PATH), { recursive: true });
  await fs.writeFile(SEED_SQL_PATH, `${sqlLines.join("\n")}\n`, "utf8");
  console.log(`[catalog:sync] Wrote idempotent D1 seed SQL to ${SEED_SQL_PATH}`);
}

main().catch((err) => {
  console.error("[catalog:sync] Fatal error:", err);
  process.exit(1);
});
