import { z } from "zod";
import { normalizeSearchText, scoreCatalogCard, searchCatalog } from "./search.ts";
import type { CatalogCard } from "./types.ts";

export interface ParsedCardOcr {
  collectorNumber: string | null;
  setCode: string | null;
  cleanedTitle: string;
  rawLines: string[];
}

export interface CardScanMatchResult {
  bestMatch: CatalogCard | null;
  candidates: CatalogCard[];
  confidence: number; // 0..1
  parsed: ParsedCardOcr;
}

export const visionIdentifyRequestSchema = z.object({
  imageDataUrl: z
    .string()
    .min(30)
    .max(3_500_000)
    .refine(
      (val) => /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(val),
      "Invalid base64 image data URL",
    ),
  ocrHint: z.string().max(400).optional(),
});

/**
 * Extracts collector number (e.g. "67/204", "067/204", "3/67") and optional set code
 * from raw OCR text read off a physical Disney Lorcana card.
 */
export function parseCardOcrText(rawText: string): ParsedCardOcr {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 2);

  let collectorNumber: string | null = null;
  let setCode: string | null = null;

  // Pattern 1: Footer format "67/204 • EN • 3" or "67/204 EN 3"
  const footerMatch = rawText.match(
    /\b0*(\d{1,3})\s*\/\s*(\d{2,3})(?:\s*[•·|-]?\s*(?:EN|PT|FR|DE|IT)\s*[•·|-]?\s*([A-Z]?\d{1,2}))?/i,
  );
  if (footerMatch) {
    const first = Number(footerMatch[1]);
    const second = Number(footerMatch[2]);
    // Distinguish "67/204" (Lorcana sets have 204+ cards, or locale suffix) vs "3/168" (setCode/cardNum)
    if (second >= 200 || footerMatch[3]) {
      collectorNumber = String(first);
      if (footerMatch[3]) {
        setCode = footerMatch[3].toUpperCase();
      }
    } else if (first <= 20 && second > 0) {
      setCode = String(first);
      collectorNumber = String(second);
    }
  }

  // Pattern 2: Explicit "Set 3" hint
  if (!setCode) {
    const setHint = rawText.match(/\bset\s*#?\s*([A-Z]?\d{1,2})\b/i);
    if (setHint?.[1]) {
      setCode = setHint[1].toUpperCase();
    }
  }

  // Clean candidate title lines (ignore footer lines, single numbers, copyright lines)
  const titleLines = rawLines
    .filter((line) => {
      const lower = line.toLowerCase();
      if (lower.includes("disney") || lower.includes("ravensburger")) return false;
      if (/^\d+\s*\/\s*\d+/.test(line)) return false;
      if (/^[\d\W]+$/.test(line)) return false;
      return normalizeSearchText(line).length >= 3;
    })
    .slice(0, 2);

  const cleanedTitle = normalizeSearchText(titleLines.join(" "));

  return {
    collectorNumber,
    setCode,
    cleanedTitle,
    rawLines,
  };
}

/**
 * Matches parsed OCR text against the local/D1 Lorcana catalog and returns ranked candidates
 * with an overall confidence score (0..1).
 */
export function matchOcrTextToCatalog(
  cards: readonly CatalogCard[],
  rawText: string,
  ocrEngineConfidence = 0.8,
): CardScanMatchResult {
  const parsed = parseCardOcrText(rawText);
  const clampedOcrConf = Math.min(1, Math.max(0.2, ocrEngineConfidence));

  // 1. Highest-precision path: exact collector number + set code
  if (parsed.collectorNumber && parsed.setCode) {
    const exact = cards.filter(
      (c) =>
        c.collectorNumber.replace(/^0+/, "") === parsed.collectorNumber &&
        c.setCode.toUpperCase() === parsed.setCode,
    );
    if (exact.length === 1 && exact[0]) {
      return {
        bestMatch: exact[0],
        candidates: exact,
        confidence: Number(Math.min(0.99, 0.92 * clampedOcrConf + 0.08).toFixed(2)),
        parsed,
      };
    }
  }

  // 2. Collector number match narrowed by title text
  if (parsed.collectorNumber) {
    const byCollector = cards.filter(
      (c) => c.collectorNumber.replace(/^0+/, "") === parsed.collectorNumber,
    );
    if (byCollector.length === 1 && byCollector[0]) {
      return {
        bestMatch: byCollector[0],
        candidates: byCollector,
        confidence: Number(Math.min(0.94, 0.85 * clampedOcrConf + 0.07).toFixed(2)),
        parsed,
      };
    }
    if (byCollector.length > 1 && parsed.cleanedTitle) {
      const ranked = [...byCollector].sort(
        (a, b) =>
          scoreCatalogCard(b, parsed.cleanedTitle) - scoreCatalogCard(a, parsed.cleanedTitle),
      );
      const top = ranked[0] ?? null;
      const topScore = top ? scoreCatalogCard(top, parsed.cleanedTitle) : 0;
      if (top && topScore >= 20) {
        return {
          bestMatch: top,
          candidates: ranked.slice(0, 5),
          confidence: Number(
            Math.min(0.95, (topScore >= 75 ? 0.9 : 0.78) * clampedOcrConf + 0.06).toFixed(2),
          ),
          parsed,
        };
      }
    }
  }

  // 3. Bilingual fuzzy title search fallback
  if (parsed.cleanedTitle) {
    const titleMatches = searchCatalog(cards, parsed.cleanedTitle, { limit: 5 });
    const top = titleMatches[0] ?? null;
    if (top) {
      const topScore = scoreCatalogCard(top, parsed.cleanedTitle);
      const normalizedScore = Math.min(1, topScore / 115);
      const confidence = Number((normalizedScore * clampedOcrConf).toFixed(2));
      return {
        bestMatch: top,
        candidates: titleMatches,
        confidence,
        parsed,
      };
    }
  }

  return {
    bestMatch: null,
    candidates: [],
    confidence: 0,
    parsed,
  };
}
