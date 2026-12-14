import { describe, expect, it } from "vitest";
import {
  matchOcrTextToCatalog,
  parseCardOcrText,
  visionIdentifyRequestSchema,
} from "../../src/domain/ocrParser.ts";
import type { CatalogCard } from "../../src/domain/types.ts";

const SAMPLE_CARDS: CatalogCard[] = [
  {
    id: "crd_castle",
    setCode: "3",
    setName: "Into the Inklands",
    collectorNumber: "67",
    nameEn: "The Queen's Castle",
    versionEn: "Mirror Chamber",
    cardType: "Location",
    inkColors: ["amethyst"],
    loreValue: 2,
    cost: 4,
    textEn: "At the start of your turn, for each character you have here, you may draw a card.",
    imageSmallUrl: null,
    layout: "landscape",
    namePt: "Castelo da Rainha",
    versionPt: "Câmara do Espelho",
    aliasesPt: ["castelo", "rainha"],
    effectTemplates: [],
  },
  {
    id: "crd_other_67",
    setCode: "1",
    setName: "The First Chapter",
    collectorNumber: "67",
    nameEn: "Maleficent",
    versionEn: "Biding Her Time",
    cardType: "Character",
    inkColors: ["amethyst"],
    loreValue: 2,
    cost: 1,
    textEn: "",
    imageSmallUrl: null,
    layout: "normal",
    namePt: "Malévola",
    versionPt: null,
    aliasesPt: ["malevola"],
    effectTemplates: [],
  },
  {
    id: "crd_mcduck",
    setCode: "3",
    setName: "Into the Inklands",
    collectorNumber: "168",
    nameEn: "McDuck Manor",
    versionEn: "Scrooge's Mansion",
    cardType: "Location",
    inkColors: ["sapphire"],
    loreValue: 2,
    cost: 4,
    textEn: "",
    imageSmallUrl: null,
    layout: "landscape",
    namePt: "Mansão Patinhas",
    versionPt: null,
    aliasesPt: ["patinhas"],
    effectTemplates: [],
  },
];

describe("domain/ocrParser — Physical Lorcana Card OCR Parsing & Matching", () => {
  it("parses collector number + set code from standard Lorcana footer and set/num shorthand", () => {
    const standard = parseCardOcrText(
      "THE QUEEN'S CASTLE\nMirror Chamber\n© Disney\n67/204 • EN • 3",
    );
    expect(standard.collectorNumber).toBe("67");
    expect(standard.setCode).toBe("3");
    expect(standard.cleanedTitle).toContain("queens castle");

    const shortCode = parseCardOcrText("3/168\nMcDuck Manor");
    expect(shortCode.setCode).toBe("3");
    expect(shortCode.collectorNumber).toBe("168");

    const explicitSet = parseCardOcrText("McDuck Manor\nSet 3");
    expect(explicitSet.setCode).toBe("3");
  });

  it("matches with highest confidence on exact collector number + set code", () => {
    const res = matchOcrTextToCatalog(SAMPLE_CARDS, "THE QUEEN'S CASTLE\n67/204 • EN • 3", 0.9);
    expect(res.bestMatch?.id).toBe("crd_castle");
    expect(res.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it("matches unique collector number even without set code", () => {
    const res = matchOcrTextToCatalog(SAMPLE_CARDS, "168/204", 0.85);
    expect(res.bestMatch?.id).toBe("crd_mcduck");
    expect(res.confidence).toBeGreaterThanOrEqual(0.75);
  });

  it("disambiguates shared collector numbers using title similarity", () => {
    const res = matchOcrTextToCatalog(SAMPLE_CARDS, "Maleficent\n67/204", 0.85);
    expect(res.bestMatch?.id).toBe("crd_other_67");
    expect(res.candidates.length).toBeGreaterThanOrEqual(2);
  });

  it("falls back to fuzzy bilingual title search and returns null on noise", () => {
    const res = matchOcrTextToCatalog(SAMPLE_CARDS, "Castelo da Rainha", 0.8);
    expect(res.bestMatch?.id).toBe("crd_castle");
    expect(res.confidence).toBeGreaterThan(0.5);

    const noise = matchOcrTextToCatalog(SAMPLE_CARDS, "### 999 !!!", 0.5);
    expect(noise.bestMatch).toBeNull();
    expect(noise.confidence).toBe(0);
  });

  it("validates Workers AI base64 image payloads via Zod", () => {
    const valid = visionIdentifyRequestSchema.safeParse({
      imageDataUrl:
        "data:image/jpeg;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      ocrHint: "Queen's Castle",
    });
    expect(valid.success).toBe(true);

    const invalid = visionIdentifyRequestSchema.safeParse({
      imageDataUrl: "https://example.com/not-base64.png",
    });
    expect(invalid.success).toBe(false);
  });
});
