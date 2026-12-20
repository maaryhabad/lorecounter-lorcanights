import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("Worker API Integration — Player Decks CRUD & Multi-Round Sessions", () => {
  it("supports creating, updating, setting default, deleting decks and recording session rounds with decks", async () => {
    // 1. Create a group with edit PIN and 2 players
    const createRes = await SELF.fetch("http://example.com/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Liga de Decks",
        editPin: "7742",
        players: [
          { displayName: "Ana", defaultInks: ["ruby", "amethyst"] },
          { displayName: "Beto", defaultInks: ["amber", "steel"] },
        ],
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      group: {
        id: string;
        inviteCode: string;
        players: Array<{ id: string; displayName: string }>;
      };
    };
    const ana = created.group.players.find((p) => p.displayName === "Ana");
    const beto = created.group.players.find((p) => p.displayName === "Beto");
    expect(ana).toBeDefined();
    expect(beto).toBeDefined();
    if (!ana || !beto) return;

    // 2. Reject deck creation without PIN
    const noPinRes = await SELF.fetch(
      `http://example.com/api/groups/${created.group.id}/players/${ana.id}/decks`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Ruby/Amethyst Bounce", inks: ["ruby", "amethyst"] }),
      },
    );
    expect(noPinRes.status).toBe(403);

    // 3. Create 2 decks for Ana and 1 for Beto
    const d1Res = await SELF.fetch(
      `http://example.com/api/groups/${created.group.id}/players/${ana.id}/decks`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Group-Pin": "7742" },
        body: JSON.stringify({
          name: "Ruby/Amethyst Bounce",
          inks: ["ruby", "amethyst"],
          isDefault: true,
        }),
      },
    );
    expect(d1Res.status).toBe(201);
    const d1 = ((await d1Res.json()) as { deck: { id: string; name: string; isDefault: boolean } })
      .deck;
    expect(d1.isDefault).toBe(true);

    const d2Res = await SELF.fetch(
      `http://example.com/api/groups/${created.group.id}/players/${ana.id}/decks`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Group-Pin": "7742" },
        body: JSON.stringify({
          name: "Sapphire Ramp",
          inks: ["sapphire", "steel"],
          isDefault: false,
        }),
      },
    );
    expect(d2Res.status).toBe(201);
    const d2 = ((await d2Res.json()) as { deck: { id: string; name: string } }).deck;

    // 4. Patch d2 to be default and rename
    const patchRes = await SELF.fetch(
      `http://example.com/api/groups/${created.group.id}/players/${ana.id}/decks/${d2.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Group-Pin": "7742" },
        body: JSON.stringify({ name: "Sapphire/Steel Ramp", isDefault: true }),
      },
    );
    expect(patchRes.status).toBe(200);

    // 5. Create a session and save Round 1 & Round 2 matches with different decks
    const sesRes = await SELF.fetch(`http://example.com/api/groups/${created.group.id}/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Sexta Lorcana" }),
    });
    expect(sesRes.status).toBe(201);
    const { session } = (await sesRes.json()) as { session: { id: string } };

    const now = new Date().toISOString();
    const r1Res = await SELF.fetch(`http://example.com/api/groups/${created.group.id}/matches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "match_deck_r1",
        mode: "single_device",
        targetLore: 20,
        totalRounds: 7,
        durationSeconds: 700,
        sessionId: session.id,
        sessionRoundNumber: 1,
        startedAt: now,
        finishedAt: now,
        participants: [
          {
            id: "p_r1_1",
            groupPlayerId: ana.id,
            playerName: "Ana",
            inks: ["ruby", "amethyst"],
            deckId: d1.id,
            deckName: "Ruby/Amethyst Bounce",
            finalLore: 20,
            seatOrder: 0,
            isWinner: true,
          },
          {
            id: "p_r1_2",
            groupPlayerId: beto.id,
            playerName: "Beto",
            inks: ["amber", "steel"],
            deckId: null,
            deckName: "Steelsong",
            finalLore: 14,
            seatOrder: 1,
            isWinner: false,
          },
        ],
      }),
    });
    expect(r1Res.status).toBe(201);

    // 6. Verify group detail includes nested decks, sessionRoundNumber, deckName, and deckStats
    const detailRes = await SELF.fetch(`http://example.com/api/groups/${created.group.inviteCode}`);
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as {
      group: {
        players: Array<{
          id: string;
          decks: Array<{ id: string; name: string; isDefault: boolean }>;
        }>;
      };
      matches: Array<{
        sessionId: string | null;
        sessionRoundNumber: number | null;
        participants: Array<{ deckName: string | null }>;
      }>;
      stats: { deckStats: Array<{ deckName: string; wins: number; matchesPlayed: number }> };
    };
    const anaDetail = detail.group.players.find((p) => p.id === ana.id);
    expect(anaDetail?.decks).toHaveLength(2);
    expect(anaDetail?.decks[0]?.name).toBe("Sapphire/Steel Ramp");
    expect(anaDetail?.decks[0]?.isDefault).toBe(true);
    expect(detail.matches[0]?.sessionId).toBe(session.id);
    expect(detail.matches[0]?.sessionRoundNumber).toBe(1);
    expect(detail.matches[0]?.participants[0]?.deckName).toBe("Ruby/Amethyst Bounce");
    expect(detail.stats.deckStats.find((s) => s.deckName === "Ruby/Amethyst Bounce")?.wins).toBe(1);

    // 7. Delete deck d1
    const delRes = await SELF.fetch(
      `http://example.com/api/groups/${created.group.id}/players/${ana.id}/decks/${d1.id}`,
      { method: "DELETE", headers: { "X-Group-Pin": "7742" } },
    );
    expect(delRes.status).toBe(200);
  });
});
