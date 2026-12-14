import { Hono } from "hono";
import { catalogSearchQuerySchema } from "../../domain/schemas.ts";
import { searchCatalog } from "../../domain/search.ts";
import { getCatalogCount, loadAllCatalogCards, loadCatalogCardById } from "../db/queries.ts";

export const catalogRoutes = new Hono<{ Bindings: Env }>();

function computeCatalogEtag(count: number, firstId: string | undefined): string {
  return `W/"catalog-v1-${count}-${firstId ?? "empty"}"`;
}

catalogRoutes.get("/meta", async (c) => {
  const count = await getCatalogCount(c.env.DB);
  return c.json({
    version: `v1-${count}`,
    count,
    updatedAt: new Date().toISOString(),
  });
});

catalogRoutes.get("/search", async (c) => {
  const parsed = catalogSearchQuerySchema.safeParse({
    q: c.req.query("q"),
    type: c.req.query("type") || undefined,
    ink: c.req.query("ink") || undefined,
    limit: c.req.query("limit") || undefined,
  });

  if (!parsed.success) {
    return c.json(
      {
        error: "Invalid search parameters",
        details: parsed.error.flatten(),
      },
      400,
    );
  }

  const allCards = await loadAllCatalogCards(c.env.DB);
  const results = searchCatalog(allCards, parsed.data.q, {
    cardType: parsed.data.type,
    ink: parsed.data.ink,
    limit: parsed.data.limit,
  });

  return c.json({
    query: parsed.data.q,
    total: results.length,
    cards: results,
  });
});

catalogRoutes.get("/", async (c) => {
  const cards = await loadAllCatalogCards(c.env.DB);
  const etag = computeCatalogEtag(cards.length, cards[0]?.id);
  const ifNoneMatch = c.req.header("if-none-match");

  c.header("ETag", etag);
  c.header("Cache-Control", "public, max-age=300, stale-while-revalidate=86400");

  if (ifNoneMatch && ifNoneMatch === etag) {
    return c.body(null, 304);
  }

  return c.json({
    version: `v1-${cards.length}`,
    total: cards.length,
    cards,
  });
});

catalogRoutes.get("/:id", async (c) => {
  const id = c.req.param("id");
  if (!id || id.length > 80) {
    return c.json({ error: "Invalid card ID" }, 400);
  }

  const card = await loadCatalogCardById(c.env.DB, id);
  if (!card) {
    return c.json({ error: "Card not found" }, 404);
  }

  return c.json({ card });
});
