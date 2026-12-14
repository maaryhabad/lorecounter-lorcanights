import { env, SELF } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import type { CatalogCard } from "../../src/domain/types.ts";
import { app } from "../../src/worker/index.ts";
import { MAX_DAILY_VISION_CALLS } from "../../src/worker/routes/vision.ts";

const TINY_JPEG_DATA_URL =
  "data:image/jpeg;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

describe("Phase 3 Workers Integration — Vision AI Fallback & Daily Free Tier Circuit Breaker", () => {
  it("rejects malformed image payloads with HTTP 400", async () => {
    const res = await SELF.fetch("http://example.com/api/vision/identify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageDataUrl: "not-a-valid-data-url" }),
    });
    expect(res.status).toBe(400);
  });

  it("identifies a card via mocked Workers AI strictly in memory and enforces daily circuit breaker in D1", async () => {
    const aiSpy = vi.fn(async () => ({
      response: "The Queen's Castle - Mirror Chamber 67/204 EN 3",
    }));

    const mockedEnv = {
      ...env,
      AI: { run: aiSpy } as unknown as Ai,
    } satisfies Env;

    const todayKey = new Date().toISOString().slice(0, 10);
    await env.DB.prepare("DELETE FROM ai_daily_usage WHERE usage_date = ?").bind(todayKey).run();

    const res = await app.fetch(
      new Request("http://example.com/api/vision/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: TINY_JPEG_DATA_URL }),
      }),
      mockedEnv,
    );

    expect(res.status).toBe(200);
    expect(aiSpy).toHaveBeenCalledTimes(1);

    const body = (await res.json()) as {
      source: string;
      dailyRemaining: number;
      bestMatch: CatalogCard | null;
      confidence: number;
    };
    expect(body.source).toBe("workers_ai");
    expect(body.dailyRemaining).toBe(MAX_DAILY_VISION_CALLS - 1);
    expect(body.bestMatch?.nameEn).toBe("The Queen's Castle");
    expect(body.bestMatch?.namePt).toBe("Castelo da Rainha");
    expect(body.confidence).toBeGreaterThanOrEqual(0.8);

    // Simulate daily quota reached in D1 -> circuit breaker trips with 429 BEFORE calling AI
    await env.DB.prepare("UPDATE ai_daily_usage SET request_count = ? WHERE usage_date = ?")
      .bind(MAX_DAILY_VISION_CALLS, todayKey)
      .run();

    const quotaRes = await app.fetch(
      new Request("http://example.com/api/vision/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: TINY_JPEG_DATA_URL }),
      }),
      mockedEnv,
    );
    expect(quotaRes.status).toBe(429);
    const quotaBody = (await quotaRes.json()) as { code: string; dailyRemaining: number };
    expect(quotaBody.code).toBe("AI_DAILY_QUOTA_REACHED");
    expect(quotaBody.dailyRemaining).toBe(0);
    expect(aiSpy).toHaveBeenCalledTimes(1);
  });
});
