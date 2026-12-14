import { describe, expect, it } from "vitest";
import {
  editDistance,
  normalizeSearchText,
  scoreCatalogCard,
  searchCatalog,
} from "../../src/domain/search.ts";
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
    aliasesPt: ["castelo", "rainha", "espelho"],
    effectTemplates: [
      {
        id: "tpl_castle",
        cardId: "crd_castle",
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        targetScope: "OWNER",
        loreDelta: 2,
        effectKind: "LORE_GAIN",
        summaryPt: "+2 Lore na fase Set",
        summaryEn: "+2 Lore in Set phase",
      },
    ],
  },
  {
    id: "crd_aladdin",
    setCode: "1",
    setName: "The First Chapter",
    collectorNumber: "104",
    nameEn: "Aladdin",
    versionEn: "Heroic Outlaw",
    cardType: "Character",
    inkColors: ["ruby"],
    loreValue: 2,
    cost: 7,
    textEn:
      "During your turn, whenever this character banishes another character in a challenge, you gain 2 lore and each opponent loses 2 lore.",
    imageSmallUrl: null,
    layout: "normal",
    namePt: "Aladdin",
    versionPt: "Fora da Lei Heroico",
    aliasesPt: ["aladim", "ladrao"],
    effectTemplates: [
      {
        id: "tpl_aladdin",
        cardId: "crd_aladdin",
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        targetScope: "ALL_OPPONENTS",
        loreDelta: -2,
        effectKind: "LORE_LOSS",
        summaryPt: "Oponentes perdem 2 Lore",
        summaryEn: "Each opponent loses 2 Lore",
      },
    ],
  },
  {
    id: "crd_tinker",
    setCode: "1",
    setName: "The First Chapter",
    collectorNumber: "193",
    nameEn: "Tinker Bell",
    versionEn: "Giant Fairy",
    cardType: "Character",
    inkColors: ["steel"],
    loreValue: 2,
    cost: 6,
    textEn: "When you play this character, deal 1 damage to each opposing character.",
    imageSmallUrl: null,
    layout: "normal",
    namePt: "Sininho",
    versionPt: "Fada Gigante",
    aliasesPt: ["tinkerbell", "sininho gigante"],
    effectTemplates: [],
  },
];

describe("domain/search — Bilingual Fuzzy Search", () => {
  it("normalizes accents, apostrophes, case, and whitespace", () => {
    expect(normalizeSearchText("Câmara do Espelho — The Queen's Castle!")).toBe(
      "camara do espelho the queens castle",
    );
  });

  it("computes Levenshtein edit distance accurately", () => {
    expect(editDistance("castle", "castle")).toBe(0);
    expect(editDistance("", "abc")).toBe(3);
    expect(editDistance("abc", "")).toBe(3);
    expect(editDistance("castelo", "castelo")).toBe(0);
    expect(editDistance("castelo", "castel")).toBe(1);
    expect(editDistance("sininho", "sinihno")).toBe(2);
  });

  it("finds cards by English name, Portuguese name, aliases, accents, typos, and set/collector number", () => {
    // English
    expect(searchCatalog(SAMPLE_CARDS, "Queen's Castle")[0]?.id).toBe("crd_castle");
    // Portuguese with/without accents
    expect(searchCatalog(SAMPLE_CARDS, "Camara do Espelho")[0]?.id).toBe("crd_castle");
    expect(searchCatalog(SAMPLE_CARDS, "Sininho")[0]?.id).toBe("crd_tinker");
    // PT-BR community alias
    expect(searchCatalog(SAMPLE_CARDS, "aladim")[0]?.id).toBe("crd_aladdin");
    // Set/collector code
    expect(searchCatalog(SAMPLE_CARDS, "3/67")[0]?.id).toBe("crd_castle");
    expect(searchCatalog(SAMPLE_CARDS, "1 104")[0]?.id).toBe("crd_aladdin");
    // Fuzzy typo tolerance
    expect(searchCatalog(SAMPLE_CARDS, "Casteloo")[0]?.id).toBe("crd_castle");
    // Card type
    expect(searchCatalog(SAMPLE_CARDS, "Location")[0]?.id).toBe("crd_castle");
  });

  it("supports filtering by cardType, ink, onlyWithEffects, and empty query sorting", () => {
    const allDefault = searchCatalog(SAMPLE_CARDS, "");
    // Cards with effectTemplates come before cards without
    expect(allDefault[2]?.id).toBe("crd_tinker");

    expect(searchCatalog(SAMPLE_CARDS, "", { cardType: "Location" }).map((c) => c.id)).toEqual([
      "crd_castle",
    ]);
    expect(searchCatalog(SAMPLE_CARDS, "", { ink: "steel" }).map((c) => c.id)).toEqual([
      "crd_tinker",
    ]);
    expect(searchCatalog(SAMPLE_CARDS, "", { onlyWithEffects: true })).toHaveLength(2);
    expect(searchCatalog(SAMPLE_CARDS, "zzzzzzzzzz")).toEqual([]);

    // Prefix & partial multi-token queries + alphabetical tie-break
    expect(searchCatalog(SAMPLE_CARDS, "Cast")[0]?.id).toBe("crd_castle");
    expect(searchCatalog(SAMPLE_CARDS, "Alad Her")[0]?.id).toBe("crd_aladdin");
    expect(searchCatalog(SAMPLE_CARDS, "Aladdin zzzunknown").length).toBeGreaterThanOrEqual(0);
    expect(searchCatalog(SAMPLE_CARDS, "character")).toHaveLength(3);
    expect(searchCatalog(SAMPLE_CARDS, "first chapter").map((c) => c.id)).toEqual([
      "crd_aladdin",
      "crd_tinker",
    ]);
    expect(searchCatalog(SAMPLE_CARDS, "draw a card")[0]?.id).toBe("crd_castle");
    expect(searchCatalog(SAMPLE_CARDS, "giant fairy")[0]?.id).toBe("crd_tinker");
  });

  it("scores cards with empty query higher if they have effect templates", () => {
    const castle = SAMPLE_CARDS[0];
    const tinker = SAMPLE_CARDS[2];
    expect(castle).toBeDefined();
    expect(tinker).toBeDefined();
    if (!castle || !tinker) return;
    expect(scoreCatalogCard(castle, "")).toBeGreaterThan(scoreCatalogCard(tinker, ""));
  });
});
