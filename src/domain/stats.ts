import type { InkColor, MatchMode } from "./types.ts";

export interface StoredMatchParticipant {
  id: string;
  groupPlayerId: string | null;
  playerName: string;
  inks: InkColor[];
  deckId?: string | null;
  deckName?: string | null;
  deckNickname?: string | null;
  finalLore: number;
  seatOrder: number;
  isWinner: boolean;
}

export interface StoredMatchRecord {
  id: string;
  groupId: string;
  mode: MatchMode;
  targetLore: number;
  totalRounds: number;
  durationSeconds: number;
  sessionId?: string | null;
  sessionRoundNumber?: number | null;
  startedAt: string;
  finishedAt: string;
  effectsSummary: string[];
  participants: StoredMatchParticipant[];
}

export type StatsPeriodFilter = "all" | "7d" | "30d" | "90d";
export type StatsTableSizeFilter = "all" | "1v1" | "multiplayer";

export interface GroupStatsFilter {
  period?: StatsPeriodFilter;
  tableSize?: StatsTableSizeFilter;
  nowMs?: number;
}

export interface PlayerRankingEntry {
  key: string;
  groupPlayerId: string | null;
  playerName: string;
  matchesPlayed: number;
  wins: number;
  winRate: number;
  avgLore: number;
  totalLore: number;
}

export interface InkPairStatEntry {
  inkKey: string;
  inks: InkColor[];
  matchesPlayed: number;
  wins: number;
  winRate: number;
}

export interface DeckStatEntry {
  deckKey: string;
  deckId: string | null;
  deckName: string;
  deckNickname?: string | null;
  inks: InkColor[];
  matchesPlayed: number;
  wins: number;
  winRate: number;
}

export interface GroupStatsSummary {
  totalMatches: number;
  avgRounds: number;
  avgDurationSeconds: number;
  leaderboard: PlayerRankingEntry[];
  inkStats: InkPairStatEntry[];
  deckStats: DeckStatEntry[];
}

const PERIOD_DAYS: Record<Exclude<StatsPeriodFilter, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

export function canonicalInkPairKey(inks: readonly InkColor[]): string {
  if (inks.length === 0) return "unassigned";
  return [...new Set(inks)].sort().join("+");
}

export function filterMatchesForStats(
  matches: readonly StoredMatchRecord[],
  filter: GroupStatsFilter = {},
): StoredMatchRecord[] {
  const period = filter.period ?? "all";
  const tableSize = filter.tableSize ?? "all";
  const nowMs = filter.nowMs ?? Date.now();
  const cutoffMs = period === "all" ? null : nowMs - PERIOD_DAYS[period] * 24 * 60 * 60 * 1000;

  return matches.filter((match) => {
    if (tableSize === "1v1" && match.participants.length !== 2) {
      return false;
    }
    if (tableSize === "multiplayer" && match.participants.length < 3) {
      return false;
    }
    if (cutoffMs !== null) {
      const finishedMs = Date.parse(match.finishedAt);
      if (Number.isNaN(finishedMs) || finishedMs < cutoffMs) {
        return false;
      }
    }
    return true;
  });
}

export function computeGroupStats(
  matches: readonly StoredMatchRecord[],
  filter: GroupStatsFilter = {},
): GroupStatsSummary {
  const filtered = filterMatchesForStats(matches, filter);
  if (filtered.length === 0) {
    return {
      totalMatches: 0,
      avgRounds: 0,
      avgDurationSeconds: 0,
      leaderboard: [],
      inkStats: [],
      deckStats: [],
    };
  }

  let totalRounds = 0;
  let totalDuration = 0;

  const playerMap = new Map<
    string,
    {
      groupPlayerId: string | null;
      playerName: string;
      matchesPlayed: number;
      wins: number;
      totalLore: number;
    }
  >();

  const inkMap = new Map<
    string,
    {
      inks: InkColor[];
      matchesPlayed: number;
      wins: number;
    }
  >();

  const deckMap = new Map<
    string,
    {
      deckId: string | null;
      deckName: string;
      deckNickname: string | null;
      inks: InkColor[];
      matchesPlayed: number;
      wins: number;
    }
  >();

  // Pre-index known player & deck IDs by normalized name so legacy/unlinked matches unify with community profiles
  const nameToPlayerId = new Map<string, string>();
  const nameToDeckId = new Map<string, string>();
  for (const match of filtered) {
    for (const participant of match.participants) {
      const normalizedPlayer = participant.playerName.trim().toLowerCase();
      if (participant.groupPlayerId && !nameToPlayerId.has(normalizedPlayer)) {
        nameToPlayerId.set(normalizedPlayer, participant.groupPlayerId);
      }
      const normalizedDeck = participant.deckName?.trim().toLowerCase();
      if (participant.deckId && normalizedDeck && !nameToDeckId.has(normalizedDeck)) {
        nameToDeckId.set(normalizedDeck, participant.deckId);
      }
    }
  }

  for (const match of filtered) {
    totalRounds += match.totalRounds;
    totalDuration += match.durationSeconds;

    for (const participant of match.participants) {
      const normalizedPlayer = participant.playerName.trim().toLowerCase();
      const resolvedPlayerId =
        participant.groupPlayerId ?? nameToPlayerId.get(normalizedPlayer) ?? null;
      const playerKey = resolvedPlayerId ?? `name:${normalizedPlayer}`;
      const existingPlayer = playerMap.get(playerKey);
      if (existingPlayer) {
        existingPlayer.matchesPlayed += 1;
        existingPlayer.wins += participant.isWinner ? 1 : 0;
        existingPlayer.totalLore += participant.finalLore;
        existingPlayer.playerName = participant.playerName;
      } else {
        playerMap.set(playerKey, {
          groupPlayerId: resolvedPlayerId,
          playerName: participant.playerName,
          matchesPlayed: 1,
          wins: participant.isWinner ? 1 : 0,
          totalLore: participant.finalLore,
        });
      }

      if (participant.inks.length > 0) {
        const sortedInks = [...new Set(participant.inks)].sort() as InkColor[];
        const inkKey = sortedInks.join("+");
        const existingInk = inkMap.get(inkKey);
        if (existingInk) {
          existingInk.matchesPlayed += 1;
          existingInk.wins += participant.isWinner ? 1 : 0;
        } else {
          inkMap.set(inkKey, {
            inks: sortedInks,
            matchesPlayed: 1,
            wins: participant.isWinner ? 1 : 0,
          });
        }
      }

      const trimmedDeck = participant.deckName?.trim();
      if (trimmedDeck) {
        const normalizedDeck = trimmedDeck.toLowerCase();
        const resolvedDeckId = participant.deckId ?? nameToDeckId.get(normalizedDeck) ?? null;
        const deckKey = resolvedDeckId ?? `name:${normalizedDeck}`;
        const existingDeck = deckMap.get(deckKey);
        const trimmedNickname = participant.deckNickname?.trim() || null;
        if (existingDeck) {
          existingDeck.matchesPlayed += 1;
          existingDeck.wins += participant.isWinner ? 1 : 0;
          existingDeck.deckName = trimmedDeck;
          if (trimmedNickname) existingDeck.deckNickname = trimmedNickname;
        } else {
          deckMap.set(deckKey, {
            deckId: resolvedDeckId,
            deckName: trimmedDeck,
            deckNickname: trimmedNickname,
            inks: [...new Set(participant.inks)].sort() as InkColor[],
            matchesPlayed: 1,
            wins: participant.isWinner ? 1 : 0,
          });
        }
      }
    }
  }

  const leaderboard: PlayerRankingEntry[] = [...playerMap.entries()]
    .map(([key, p]) => ({
      key,
      groupPlayerId: p.groupPlayerId,
      playerName: p.playerName,
      matchesPlayed: p.matchesPlayed,
      wins: p.wins,
      winRate: Number(((p.wins / p.matchesPlayed) * 100).toFixed(1)),
      avgLore: Number((p.totalLore / p.matchesPlayed).toFixed(1)),
      totalLore: p.totalLore,
    }))
    .sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      return b.avgLore - a.avgLore;
    });

  const inkStats: InkPairStatEntry[] = [...inkMap.entries()]
    .map(([inkKey, entry]) => ({
      inkKey,
      inks: entry.inks,
      matchesPlayed: entry.matchesPlayed,
      wins: entry.wins,
      winRate: Number(((entry.wins / entry.matchesPlayed) * 100).toFixed(1)),
    }))
    .sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      return b.matchesPlayed - a.matchesPlayed;
    });

  const deckStats: DeckStatEntry[] = [...deckMap.entries()]
    .map(([deckKey, entry]) => ({
      deckKey,
      deckId: entry.deckId,
      deckName: entry.deckName,
      deckNickname: entry.deckNickname,
      inks: entry.inks,
      matchesPlayed: entry.matchesPlayed,
      wins: entry.wins,
      winRate: Number(((entry.wins / entry.matchesPlayed) * 100).toFixed(1)),
    }))
    .sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      return b.matchesPlayed - a.matchesPlayed;
    });

  return {
    totalMatches: filtered.length,
    avgRounds: Number((totalRounds / filtered.length).toFixed(1)),
    avgDurationSeconds: Math.round(totalDuration / filtered.length),
    leaderboard,
    inkStats,
    deckStats,
  };
}
