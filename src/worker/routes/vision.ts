import { Hono } from "hono";
import { matchOcrTextToCatalog, visionIdentifyRequestSchema } from "../../domain/ocrParser.ts";
import { loadAllCatalogCards } from "../db/queries.ts";
import { rateLimit } from "../middleware/rateLimit.ts";

export const MAX_DAILY_VISION_CALLS = 150;

export const visionRoutes = new Hono<{ Bindings: Env }>();

function getUtcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

async function consumeDailyQuota(
  db: D1Database,
): Promise<{ allowed: boolean; count: number; remaining: number }> {
  const dateKey = getUtcDateKey();
  const now = new Date().toISOString();

  await db
    .prepare(
      "INSERT OR IGNORE INTO ai_daily_usage (usage_date, request_count, updated_at) VALUES (?, 0, ?)",
    )
    .bind(dateKey, now)
    .run();

  const row = await db
    .prepare("SELECT request_count FROM ai_daily_usage WHERE usage_date = ?")
    .bind(dateKey)
    .first<{ request_count: number }>();

  const current = Number(row?.request_count ?? 0);
  if (current >= MAX_DAILY_VISION_CALLS) {
    return { allowed: false, count: current, remaining: 0 };
  }

  await db
    .prepare(
      "UPDATE ai_daily_usage SET request_count = request_count + 1, updated_at = ? WHERE usage_date = ?",
    )
    .bind(now, dateKey)
    .run();

  return {
    allowed: true,
    count: current + 1,
    remaining: Math.max(0, MAX_DAILY_VISION_CALLS - (current + 1)),
  };
}

function extractTextFromAiResult(result: unknown): string {
  if (typeof result === "string") return result;
  if (result && typeof result === "object") {
    const obj = result as Record<string, unknown>;
    if (typeof obj.response === "string") return obj.response;
    if (typeof obj.description === "string") return obj.description;
    if (typeof obj.text === "string") return obj.text;
  }
  return "";
}

visionRoutes.post(
  "/identify",
  rateLimit({ keyPrefix: "vision:identify", maxRequests: 10, windowMs: 60_000 }),
  async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const parsed = visionIdentifyRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid image payload", details: parsed.error.flatten() }, 400);
    }

    if (!c.env.AI) {
      return c.json(
        {
          error: "Workers AI binding is unavailable in this environment",
          code: "AI_UNAVAILABLE",
        },
        503,
      );
    }

    const quota = await consumeDailyQuota(c.env.DB);
    if (!quota.allowed) {
      return c.json(
        {
          error: "Daily Free Tier AI limit reached. Please use local OCR or manual search.",
          code: "AI_DAILY_QUOTA_REACHED",
          dailyRemaining: 0,
        },
        429,
      );
    }

    // Extract raw bytes strictly in memory — NEVER persisted to disk, D1, R2, or logs (RNF-05)
    const base64Part = parsed.data.imageDataUrl.split(",")[1] ?? "";
    const binaryStr = atob(base64Part);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }

    let rawAiText = "";
    try {
      const aiRunner = c.env.AI as unknown as {
        run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
      };
      const aiRes = await aiRunner.run("@cf/meta/llama-3.2-11b-vision-instruct", {
        prompt:
          "Identify this Disney Lorcana TCG card. Return ONLY the card name, subtitle, and collector number (e.g. The Queen's Castle - Mirror Chamber 67/204 EN 3).",
        image: Array.from(bytes),
        max_tokens: 60,
      });
      rawAiText = extractTextFromAiResult(aiRes);
    } catch (err) {
      return c.json(
        {
          error: err instanceof Error ? err.message : "Vision inference failed",
          code: "AI_INFERENCE_ERROR",
          dailyRemaining: quota.remaining,
        },
        502,
      );
    }

    const combinedHint = [rawAiText, parsed.data.ocrHint ?? ""].filter(Boolean).join("\n");
    const catalog = await loadAllCatalogCards(c.env.DB);
    const match = matchOcrTextToCatalog(catalog, combinedHint, 0.92);

    return c.json({
      source: "workers_ai",
      rawHint: rawAiText,
      dailyRemaining: quota.remaining,
      bestMatch: match.bestMatch,
      candidates: match.candidates,
      confidence: match.confidence,
    });
  },
);
