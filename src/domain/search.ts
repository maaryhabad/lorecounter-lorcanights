import type { CardType, CatalogCard, InkColor } from "./types.ts";

export interface CatalogSearchFilters {
  cardType?: CardType;
  ink?: InkColor;
  onlyWithEffects?: boolean;
  limit?: number;
}

export function normalizeSearchText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/['’`´]/g, "")
    .replace(/[^a-z0-9/\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Bounded Levenshtein edit distance (optimized for short query tokens).
 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const aChar = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = aChar === b.charCodeAt(j - 1) ? 0 : 1;
      const del = (prev[j] ?? 0) + 1;
      const ins = (curr[j - 1] ?? 0) + 1;
      const sub = (prev[j - 1] ?? 0) + cost;
      curr[j] = Math.min(del, ins, sub);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[b.length] ?? Math.max(a.length, b.length);
}

function scoreField(normalizedField: string, query: string, tokens: string[]): number {
  if (!normalizedField) return 0;
  if (normalizedField === query) return 120;
  if (normalizedField.startsWith(query)) return 95;
  if (normalizedField.includes(query)) return 75;

  const fieldWords = normalizedField.split(/[\s/-]+/).filter(Boolean);
  let matchedTokens = 0;
  let fuzzyScore = 0;

  for (const token of tokens) {
    if (fieldWords.some((w) => w === token)) {
      matchedTokens++;
      fuzzyScore += 30;
      continue;
    }
    if (fieldWords.some((w) => w.startsWith(token))) {
      matchedTokens++;
      fuzzyScore += 22;
      continue;
    }
    if (normalizedField.includes(token)) {
      matchedTokens++;
      fuzzyScore += 16;
      continue;
    }
    if (token.length >= 4) {
      const maxEdits = token.length >= 7 ? 2 : 1;
      const hasFuzzyMatch = fieldWords.some(
        (w) => Math.abs(w.length - token.length) <= maxEdits && editDistance(w, token) <= maxEdits,
      );
      if (hasFuzzyMatch) {
        matchedTokens++;
        fuzzyScore += 10;
      }
    }
  }

  if (matchedTokens === 0) return 0;
  if (matchedTokens === tokens.length) {
    return 40 + fuzzyScore;
  }
  return Math.floor((fuzzyScore * matchedTokens) / tokens.length);
}

export function scoreCatalogCard(card: CatalogCard, normalizedQuery: string): number {
  if (!normalizedQuery) {
    return card.effectTemplates.length > 0 ? 20 : 10;
  }

  const tokens = normalizedQuery.split(" ").filter(Boolean);
  const codeSlash = `${card.setCode.toLowerCase()}/${card.collectorNumber.toLowerCase()}`;
  const codeSpace = `${card.setCode.toLowerCase()} ${card.collectorNumber.toLowerCase()}`;

  if (normalizedQuery === codeSlash || normalizedQuery === codeSpace) {
    return 150;
  }

  const fullNameEn = normalizeSearchText(
    card.versionEn ? `${card.nameEn} ${card.versionEn}` : card.nameEn,
  );
  const fullNamePt = normalizeSearchText(
    card.namePt ? (card.versionPt ? `${card.namePt} ${card.versionPt}` : card.namePt) : "",
  );
  const aliasesNormalized = card.aliasesPt.map((alias) => normalizeSearchText(alias));
  const cardTypeNorm = normalizeSearchText(card.cardType);
  const textNorm = normalizeSearchText(card.textEn);
  const setNorm = normalizeSearchText(`${card.setName} set ${card.setCode} ${codeSlash}`);

  let best = Math.max(
    scoreField(fullNameEn, normalizedQuery, tokens),
    scoreField(fullNamePt, normalizedQuery, tokens),
    ...aliasesNormalized.map((alias) => scoreField(alias, normalizedQuery, tokens)),
    Math.floor(scoreField(setNorm, normalizedQuery, tokens) * 0.8),
    Math.floor(scoreField(cardTypeNorm, normalizedQuery, tokens) * 0.7),
    Math.floor(scoreField(textNorm, normalizedQuery, tokens) * 0.45),
  );

  // Boost cards with structured effect templates slightly on ties
  if (best > 0 && card.effectTemplates.length > 0) {
    best += 5;
  }

  return best;
}

export function searchCatalog(
  cards: readonly CatalogCard[],
  query: string,
  filters: CatalogSearchFilters = {},
): CatalogCard[] {
  const normalizedQuery = normalizeSearchText(query);
  const limit = filters.limit ?? 40;

  const filtered = cards.filter((card) => {
    if (filters.cardType && card.cardType !== filters.cardType) {
      return false;
    }
    if (filters.ink && !card.inkColors.includes(filters.ink)) {
      return false;
    }
    if (filters.onlyWithEffects && card.effectTemplates.length === 0) {
      return false;
    }
    return true;
  });

  if (!normalizedQuery) {
    return [...filtered]
      .sort((a, b) => {
        const effDiff = b.effectTemplates.length - a.effectTemplates.length;
        if (effDiff !== 0) return effDiff;
        return a.nameEn.localeCompare(b.nameEn);
      })
      .slice(0, limit);
  }

  const scored: Array<{ card: CatalogCard; score: number }> = [];
  for (const card of filtered) {
    const score = scoreCatalogCard(card, normalizedQuery);
    if (score >= 16) {
      scored.push({ card, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.card.nameEn.localeCompare(b.card.nameEn);
  });

  return scored.slice(0, limit).map((item) => item.card);
}
