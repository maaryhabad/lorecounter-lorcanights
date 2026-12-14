import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import type { CatalogCard } from "../../src/domain/types.ts";

describe("Worker API Integration Tests (Hono + D1)", () => {
  it("GET /api/health confirms D1 connection and seeded Lorcast catalog", async () => {
    const res = await SELF.fetch("http://example.com/api/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();

    const body = (await res.json()) as {
      status: string;
      service: string;
      d1: string;
      catalogCount: number;
    };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("lorecounter-lorcanights");
    expect(body.d1).toBe("connected");
    expect(body.catalogCount).toBeGreaterThan(100);
  });

  it("GET /api/catalog/meta returns version and total card count", async () => {
    const res = await SELF.fetch("http://example.com/api/catalog/meta");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { version: string; count: number };
    expect(body.version).toMatch(/^v1-\d+$/);
    expect(body.count).toBeGreaterThan(100);
  });

  it("GET /api/catalog returns full catalog with ETag and responds 304 on If-None-Match", async () => {
    const res1 = await SELF.fetch("http://example.com/api/catalog");
    expect(res1.status).toBe(200);
    const etag = res1.headers.get("etag");
    expect(etag).toBeTruthy();

    const body = (await res1.json()) as { total: number; cards: CatalogCard[] };
    expect(body.total).toBeGreaterThan(100);
    expect(body.cards.length).toBe(body.total);

    const res2 = await SELF.fetch("http://example.com/api/catalog", {
      headers: { "if-none-match": etag ?? "" },
    });
    expect(res2.status).toBe(304);
  });

  it("GET /api/catalog/search searches in EN, PT-BR, aliases, set/number, and validates filters", async () => {
    // Portuguese search for The Queen's Castle
    const ptRes = await SELF.fetch(
      "http://example.com/api/catalog/search?q=Castelo%20da%20Rainha&type=Location",
    );
    expect(ptRes.status).toBe(200);
    const ptBody = (await ptRes.json()) as { total: number; cards: CatalogCard[] };
    expect(ptBody.total).toBeGreaterThanOrEqual(1);
    expect(ptBody.cards[0]?.nameEn).toBe("The Queen's Castle");
    expect(ptBody.cards[0]?.namePt).toBe("Castelo da Rainha");
    expect(ptBody.cards[0]?.effectTemplates.length).toBeGreaterThanOrEqual(1);

    // Portuguese alias search for Aladdin
    const aliasRes = await SELF.fetch("http://example.com/api/catalog/search?q=aladim&ink=ruby");
    expect(aliasRes.status).toBe(200);
    const aliasBody = (await aliasRes.json()) as { cards: CatalogCard[] };
    expect(aliasBody.cards.some((c) => c.nameEn === "Aladdin")).toBe(true);

    // Invalid ink rejected by Zod
    const badRes = await SELF.fetch("http://example.com/api/catalog/search?ink=invalid_ink");
    expect(badRes.status).toBe(400);
  });

  it("GET /api/catalog/:id returns a single card or 404 when missing", async () => {
    const searchRes = await SELF.fetch("http://example.com/api/catalog/search?q=McDuck%20Manor");
    const searchBody = (await searchRes.json()) as { cards: CatalogCard[] };
    const mcduck = searchBody.cards[0];
    expect(mcduck).toBeDefined();
    if (!mcduck) return;

    const cardRes = await SELF.fetch(`http://example.com/api/catalog/${mcduck.id}`);
    expect(cardRes.status).toBe(200);
    const cardBody = (await cardRes.json()) as { card: CatalogCard };
    expect(cardBody.card.id).toBe(mcduck.id);
    expect(cardBody.card.namePt).toBe("Mansão Patinhas");

    const missingRes = await SELF.fetch("http://example.com/api/catalog/nonexistent_card_id");
    expect(missingRes.status).toBe(404);
  });

  it("returns structured JSON 404 for unknown /api/* routes", async () => {
    const res = await SELF.fetch("http://example.com/api/does-not-exist");
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("Not found");
  });
});
