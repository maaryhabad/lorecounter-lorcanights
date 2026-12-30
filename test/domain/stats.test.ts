import { describe, expect, it } from "vitest";
import { formatRoomCode, generateShortCode, roomActionSchema } from "../../src/domain/realtime.ts";
import {
  canonicalInkPairKey,
  computeGroupStats,
  filterMatchesForStats,
  type StoredMatchRecord,
} from "../../src/domain/stats.ts";

const NOW_MS = Date.parse("2026-12-14T18:00:00.000Z");

const SAMPLE_MATCHES: StoredMatchRecord[] = [
  {
    id: "m1",
    groupId: "g1",
    mode: "single_device",
    targetLore: 20,
    totalRounds: 7,
    durationSeconds: 900,
    startedAt: "2026-12-13T18:00:00.000Z",
    finishedAt: "2026-12-13T18:15:00.000Z", // 1 day ago (within 7d)
    effectsSummary: ["The Queen's Castle"],
    participants: [
      {
        id: "mp1",
        groupPlayerId: "gp_ana",
        playerName: "Ana",
        inks: ["ruby", "amethyst"],
        finalLore: 20,
        seatOrder: 0,
        isWinner: true,
      },
      {
        id: "mp2",
        groupPlayerId: "gp_bruno",
        playerName: "Bruno",
        inks: ["amber", "steel"],
        finalLore: 14,
        seatOrder: 1,
        isWinner: false,
      },
    ],
  },
  {
    id: "m2",
    groupId: "g1",
    mode: "multi_device",
    targetLore: 20,
    totalRounds: 9,
    durationSeconds: 1500,
    startedAt: "2026-12-01T18:00:00.000Z",
    finishedAt: "2026-12-01T18:25:00.000Z", // 13 days ago (within 30d, outside 7d)
    effectsSummary: [],
    participants: [
      {
        id: "mp3",
        groupPlayerId: "gp_ana",
        playerName: "Ana",
        inks: ["amethyst", "ruby"],
        finalLore: 18,
        seatOrder: 0,
        isWinner: false,
      },
      {
        id: "mp4",
        groupPlayerId: "gp_bruno",
        playerName: "Bruno",
        inks: ["amber", "steel"],
        finalLore: 21,
        seatOrder: 1,
        isWinner: true,
      },
      {
        id: "mp5",
        groupPlayerId: null,
        playerName: "Carla",
        inks: ["emerald"],
        finalLore: 12,
        seatOrder: 2,
        isWinner: false,
      },
    ],
  },
  {
    id: "m3",
    groupId: "g1",
    mode: "single_device",
    targetLore: 20,
    totalRounds: 8,
    durationSeconds: 1200,
    startedAt: "2026-08-01T18:00:00.000Z",
    finishedAt: "2026-08-01T18:20:00.000Z", // > 90 days ago
    effectsSummary: [],
    participants: [
      {
        id: "mp6",
        groupPlayerId: null,
        playerName: "Carla",
        inks: [],
        finalLore: 20,
        seatOrder: 0,
        isWinner: true,
      },
      {
        id: "mp7",
        groupPlayerId: "gp_bruno",
        playerName: "Bruno",
        inks: ["sapphire", "steel"],
        finalLore: 16,
        seatOrder: 1,
        isWinner: false,
      },
    ],
  },
];

describe("domain/stats — Group Statistics & Filters", () => {
  it("normalizes ink pairs canonically regardless of order", () => {
    expect(canonicalInkPairKey(["ruby", "amethyst"])).toBe("amethyst+ruby");
    expect(canonicalInkPairKey(["amethyst", "ruby"])).toBe("amethyst+ruby");
    expect(canonicalInkPairKey([])).toBe("unassigned");
  });

  it("filters matches by period (7d, 30d, 90d, all) and table size (1v1 vs multiplayer)", () => {
    expect(filterMatchesForStats(SAMPLE_MATCHES, { nowMs: NOW_MS })).toHaveLength(3);
    expect(filterMatchesForStats(SAMPLE_MATCHES, { period: "7d", nowMs: NOW_MS })).toHaveLength(1);
    expect(filterMatchesForStats(SAMPLE_MATCHES, { period: "30d", nowMs: NOW_MS })).toHaveLength(2);
    expect(filterMatchesForStats(SAMPLE_MATCHES, { period: "90d", nowMs: NOW_MS })).toHaveLength(2);
    expect(filterMatchesForStats(SAMPLE_MATCHES, { tableSize: "1v1", nowMs: NOW_MS })).toHaveLength(
      2,
    );
    expect(
      filterMatchesForStats(SAMPLE_MATCHES, { tableSize: "multiplayer", nowMs: NOW_MS }),
    ).toHaveLength(1);
  });

  it("computes empty summary cleanly when no matches match filter", () => {
    const empty = computeGroupStats([], { period: "7d", nowMs: NOW_MS });
    expect(empty).toEqual({
      totalMatches: 0,
      avgRounds: 0,
      avgDurationSeconds: 0,
      leaderboard: [],
      inkStats: [],
      deckStats: [],
    });
  });

  it("computes leaderboard win rates, avg lore, and canonical ink pair stats", () => {
    const stats = computeGroupStats(SAMPLE_MATCHES, { period: "30d", nowMs: NOW_MS });
    expect(stats.totalMatches).toBe(2);
    expect(stats.avgRounds).toBe(8);
    expect(stats.avgDurationSeconds).toBe(1200);

    // Ana and Bruno both have 1 win in 2 games (50%); Ana has higher avg lore (19 vs 17.5)
    expect(stats.leaderboard[0]?.playerName).toBe("Ana");
    expect(stats.leaderboard[0]?.winRate).toBe(50);
    expect(stats.leaderboard[0]?.avgLore).toBe(19);
    expect(stats.leaderboard[1]?.playerName).toBe("Bruno");
    expect(stats.leaderboard[2]?.playerName).toBe("Carla");
    expect(stats.leaderboard[2]?.wins).toBe(0);

    // amethyst+ruby & amber+steel both have 1 win / 2 matches (50%)
    const rubyAmethyst = stats.inkStats.find((i) => i.inkKey === "amethyst+ruby");
    expect(rubyAmethyst?.matchesPlayed).toBe(2);
    expect(rubyAmethyst?.wins).toBe(1);
    expect(rubyAmethyst?.winRate).toBe(50);
  });

  it("aggregates deckStats when participants record deckId or deckName", () => {
    const deckMatches: StoredMatchRecord[] = [
      {
        id: "dm1",
        groupId: "g1",
        mode: "single_device",
        targetLore: 20,
        totalRounds: 6,
        durationSeconds: 600,
        startedAt: "2026-12-10T18:00:00.000Z",
        finishedAt: "2026-12-10T18:10:00.000Z",
        effectsSummary: [],
        participants: [
          {
            id: "dp1",
            groupPlayerId: "gp1",
            playerName: "Ana",
            inks: ["ruby", "amethyst"],
            deckId: "dck_1",
            deckName: "Bounce Control",
            finalLore: 20,
            seatOrder: 0,
            isWinner: true,
          },
          {
            id: "dp2",
            groupPlayerId: "gp2",
            playerName: "Beto",
            inks: ["amber", "steel"],
            deckId: null,
            deckName: "Steelsong",
            finalLore: 12,
            seatOrder: 1,
            isWinner: false,
          },
        ],
      },
      {
        id: "dm2",
        groupId: "g1",
        mode: "single_device",
        targetLore: 20,
        totalRounds: 7,
        durationSeconds: 700,
        startedAt: "2026-12-10T18:20:00.000Z",
        finishedAt: "2026-12-10T18:32:00.000Z",
        effectsSummary: [],
        participants: [
          {
            id: "dp3",
            groupPlayerId: "gp1",
            playerName: "Ana",
            inks: ["ruby", "amethyst"],
            deckId: "dck_1",
            deckName: "Bounce Control",
            finalLore: 16,
            seatOrder: 0,
            isWinner: false,
          },
          {
            id: "dp4",
            groupPlayerId: "gp2",
            playerName: "Beto",
            inks: ["amber", "steel"],
            deckId: null,
            deckName: "Steelsong",
            finalLore: 20,
            seatOrder: 1,
            isWinner: true,
          },
        ],
      },
    ];

    const stats = computeGroupStats(deckMatches);
    expect(stats.deckStats).toHaveLength(2);
    expect(stats.deckStats[0]?.wins).toBe(1);
    expect(stats.deckStats[0]?.matchesPlayed).toBe(2);
    expect(stats.deckStats[0]?.winRate).toBe(50);
  });

  it("unifies legacy unlinked participants and decks with linked community profiles by name", () => {
    const mixedMatches: StoredMatchRecord[] = [
      {
        id: "m_legacy",
        groupId: "g1",
        mode: "single_device",
        targetLore: 20,
        totalRounds: 7,
        durationSeconds: 700,
        startedAt: "2026-12-01T18:00:00.000Z",
        finishedAt: "2026-12-01T18:12:00.000Z",
        effectsSummary: [],
        participants: [
          {
            id: "lp1",
            groupPlayerId: null,
            playerName: "Mary",
            inks: ["amber", "steel"],
            deckId: null,
            deckName: "Amber/Steel Songs",
            finalLore: 20,
            seatOrder: 0,
            isWinner: true,
          },
          {
            id: "lp2",
            groupPlayerId: null,
            playerName: "Guest",
            inks: ["ruby"],
            finalLore: 10,
            seatOrder: 1,
            isWinner: false,
          },
        ],
      },
      {
        id: "m_new",
        groupId: "g1",
        mode: "single_device",
        targetLore: 20,
        totalRounds: 6,
        durationSeconds: 600,
        startedAt: "2026-12-10T18:00:00.000Z",
        finishedAt: "2026-12-10T18:10:00.000Z",
        effectsSummary: [],
        participants: [
          {
            id: "np1",
            groupPlayerId: "gpl_mary",
            playerName: "Mary",
            inks: ["amber", "steel"],
            deckId: "dck_songs",
            deckName: "Amber/Steel Songs",
            deckNickname: "Princesas",
            finalLore: 18,
            seatOrder: 0,
            isWinner: false,
          },
          {
            id: "np2",
            groupPlayerId: "gpl_lucas",
            playerName: "Lucas",
            inks: ["ruby", "amethyst"],
            finalLore: 20,
            seatOrder: 1,
            isWinner: true,
          },
        ],
      },
    ];

    const stats = computeGroupStats(mixedMatches);
    const maryEntries = stats.leaderboard.filter((e) => e.playerName === "Mary");
    expect(maryEntries).toHaveLength(1);
    expect(maryEntries[0]?.matchesPlayed).toBe(2);
    expect(maryEntries[0]?.wins).toBe(1);

    const songsDecks = stats.deckStats.filter((d) => d.deckName === "Amber/Steel Songs");
    expect(songsDecks).toHaveLength(1);
    expect(songsDecks[0]?.matchesPlayed).toBe(2);
    expect(songsDecks[0]?.deckNickname).toBe("Princesas");
  });
});

describe("domain/realtime — Room Codes & Schemas", () => {
  it("formats short room codes and generates deterministic codes", () => {
    expect(formatRoomCode("4821")).toBe("LORC-4821");
    expect(formatRoomCode("lorc4821")).toBe("LORC-4821");
    expect(formatRoomCode("lorc-ab12")).toBe("LORC-AB12");

    expect(generateShortCode("LORC", () => 0)).toBe("LORC-2222");
    expect(generateShortCode("GRP", () => 0.99)).toBe("GRP-ZZZZ");
  });

  it("validates WebSocket room actions via Zod", () => {
    expect(
      roomActionSchema.safeParse({ type: "ADJUST_LORE", playerId: "p1", delta: 2 }).success,
    ).toBe(true);
    expect(roomActionSchema.safeParse({ type: "PASS_TURN" }).success).toBe(true);
    expect(roomActionSchema.safeParse({ type: "UNKNOWN_ACTION" }).success).toBe(false);
  });
});
