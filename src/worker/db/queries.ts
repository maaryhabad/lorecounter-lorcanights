import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type {
  CardEffectTemplate,
  CardType,
  CatalogCard,
  DurationType,
  EffectKind,
  InkColor,
  TargetScope,
  TriggerPhase,
} from "../../domain/types.ts";
import { cardCatalog, cardEffectTemplate, cardLocalization } from "./schema.ts";

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export async function getCatalogCount(db: D1Database): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) as total FROM card_catalog")
    .first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export async function loadAllCatalogCards(db: D1Database): Promise<CatalogCard[]> {
  const orm = drizzle(db);

  const [cards, localizations, templates] = await Promise.all([
    orm.select().from(cardCatalog).all(),
    orm.select().from(cardLocalization).where(eq(cardLocalization.locale, "pt-BR")).all(),
    orm.select().from(cardEffectTemplate).all(),
  ]);

  const locByCard = new Map(localizations.map((l) => [l.cardId, l]));
  const templatesByCard = new Map<string, CardEffectTemplate[]>();

  for (const tpl of templates) {
    const list = templatesByCard.get(tpl.cardId) ?? [];
    list.push({
      id: tpl.id,
      cardId: tpl.cardId,
      triggerPhase: tpl.triggerPhase as TriggerPhase,
      durationType: tpl.durationType as DurationType,
      targetScope: tpl.targetScope as TargetScope,
      loreDelta: tpl.loreDelta,
      effectKind: tpl.effectKind as EffectKind,
      summaryPt: tpl.summaryPt,
      summaryEn: tpl.summaryEn,
    });
    templatesByCard.set(tpl.cardId, list);
  }

  return cards.map((row) => {
    const loc = locByCard.get(row.id);
    return {
      id: row.id,
      setCode: row.setCode,
      setName: row.setName,
      collectorNumber: row.collectorNumber,
      nameEn: row.nameEn,
      versionEn: row.versionEn,
      cardType: row.cardType as CardType,
      inkColors: parseJsonArray<InkColor>(row.inkColors),
      loreValue: row.loreValue,
      cost: row.cost,
      textEn: row.textEn,
      imageSmallUrl: row.imageSmallUrl,
      layout: row.layout,
      namePt: loc?.nameLocalized ?? null,
      versionPt: loc?.versionLocalized ?? null,
      aliasesPt: parseJsonArray<string>(loc?.searchAliases),
      effectTemplates: templatesByCard.get(row.id) ?? [],
    };
  });
}

export async function loadCatalogCardById(
  db: D1Database,
  cardId: string,
): Promise<CatalogCard | null> {
  const orm = drizzle(db);
  const rows = await orm.select().from(cardCatalog).where(eq(cardCatalog.id, cardId)).all();
  const row = rows[0];
  if (!row) return null;

  const [locs, templates] = await Promise.all([
    orm.select().from(cardLocalization).where(eq(cardLocalization.cardId, cardId)).all(),
    orm.select().from(cardEffectTemplate).where(eq(cardEffectTemplate.cardId, cardId)).all(),
  ]);

  const ptLoc = locs.find((l) => l.locale === "pt-BR");

  return {
    id: row.id,
    setCode: row.setCode,
    setName: row.setName,
    collectorNumber: row.collectorNumber,
    nameEn: row.nameEn,
    versionEn: row.versionEn,
    cardType: row.cardType as CardType,
    inkColors: parseJsonArray<InkColor>(row.inkColors),
    loreValue: row.loreValue,
    cost: row.cost,
    textEn: row.textEn,
    imageSmallUrl: row.imageSmallUrl,
    layout: row.layout,
    namePt: ptLoc?.nameLocalized ?? null,
    versionPt: ptLoc?.versionLocalized ?? null,
    aliasesPt: parseJsonArray<string>(ptLoc?.searchAliases),
    effectTemplates: templates.map((tpl) => ({
      id: tpl.id,
      cardId: tpl.cardId,
      triggerPhase: tpl.triggerPhase as TriggerPhase,
      durationType: tpl.durationType as DurationType,
      targetScope: tpl.targetScope as TargetScope,
      loreDelta: tpl.loreDelta,
      effectKind: tpl.effectKind as EffectKind,
      summaryPt: tpl.summaryPt,
      summaryEn: tpl.summaryEn,
    })),
  };
}
