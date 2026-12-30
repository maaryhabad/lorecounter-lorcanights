import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("Phase 5 Workers Integration — Email OTP, Contacts + Deck Nicknames, Communities & Session QR", () => {
  it("authenticates via single-use email OTP, manages contacts with deck nicknames, and shares community stats", async () => {
    // 1. Request single-use OTP
    const otpRes = await SELF.fetch("http://example.com/api/auth/request-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "illumineer@lorcanights.test" }),
    });
    expect(otpRes.status).toBe(200);
    const otpData = (await otpRes.json()) as { ok: boolean; devCode?: string };
    expect(otpData.ok).toBe(true);
    expect(otpData.devCode).toMatch(/^\d{6}$/);

    // 2. Verify OTP and receive HttpOnly session cookie
    const verifyRes = await SELF.fetch("http://example.com/api/auth/verify-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "illumineer@lorcanights.test",
        code: otpData.devCode,
        displayName: "Mary",
      }),
    });
    expect(verifyRes.status).toBe(200);
    const setCookie = verifyRes.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("lorcanights_session=");
    const cookiePair = setCookie.split(";")[0] ?? "";

    // 3. Reusing the exact same OTP must fail (single-use)
    const replayRes = await SELF.fetch("http://example.com/api/auth/verify-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "illumineer@lorcanights.test",
        code: otpData.devCode,
      }),
    });
    expect(replayRes.status).toBe(400);

    // 4. Verify /api/auth/me returns authenticated user
    const meRes = await SELF.fetch("http://example.com/api/auth/me", {
      headers: { Cookie: cookiePair },
    });
    expect(meRes.status).toBe(200);
    const meData = (await meRes.json()) as { user: { email: string; displayName: string } | null };
    expect(meData.user?.email).toBe("illumineer@lorcanights.test");
    expect(meData.user?.displayName).toBe("Mary");

    // 5. Create a contact and add a deck with a nickname (apelido)
    const contactRes = await SELF.fetch("http://example.com/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookiePair },
      body: JSON.stringify({
        displayName: "Lucas",
        email: "lucas@lorcanights.test",
        defaultInks: ["ruby", "amethyst"],
      }),
    });
    expect(contactRes.status).toBe(201);
    const { contact } = (await contactRes.json()) as { contact: { id: string } };

    const deckRes = await SELF.fetch(`http://example.com/api/contacts/${contact.id}/decks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookiePair },
      body: JSON.stringify({
        name: "Ruby/Amethyst Bounce",
        nickname: "Malévola Turbo",
        inks: ["ruby", "amethyst"],
        isDefault: true,
      }),
    });
    expect(deckRes.status).toBe(201);
    const { deck } = (await deckRes.json()) as { deck: { name: string; nickname: string | null } };
    expect(deck.nickname).toBe("Malévola Turbo");

    // 6. Create a community and import the contact with their deck + nickname
    const groupRes = await SELF.fetch("http://example.com/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookiePair },
      body: JSON.stringify({ name: "Comunidade Lorcanights" }),
    });
    expect(groupRes.status).toBe(201);
    const { group } = (await groupRes.json()) as { group: { id: string; inviteCode: string } };

    const importRes = await SELF.fetch(`http://example.com/api/groups/${group.id}/players`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookiePair },
      body: JSON.stringify({
        displayName: "Lucas",
        email: "lucas@lorcanights.test",
        contactId: contact.id,
        defaultInks: ["ruby", "amethyst"],
        decks: [
          {
            name: "Ruby/Amethyst Bounce",
            nickname: "Malévola Turbo",
            inks: ["ruby", "amethyst"],
            isDefault: true,
          },
        ],
      }),
    });
    expect(importRes.status).toBe(201);
    const imported = (await importRes.json()) as {
      player: { id: string; decks: Array<{ id: string; nickname: string | null }> };
    };
    expect(imported.player.decks[0]?.nickname).toBe("Malévola Turbo");

    // 7. Save a match with deckNickname and verify group stats expose it
    const now = new Date().toISOString();
    const saveMatchRes = await SELF.fetch(`http://example.com/api/groups/${group.id}/matches`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookiePair },
      body: JSON.stringify({
        id: "match_phase5_01",
        mode: "multi_device",
        targetLore: 20,
        totalRounds: 7,
        durationSeconds: 900,
        startedAt: now,
        finishedAt: now,
        participants: [
          {
            id: "mp_1",
            groupPlayerId: imported.player.id,
            playerName: "Lucas",
            inks: ["ruby", "amethyst"],
            deckId: imported.player.decks[0]?.id ?? null,
            deckName: "Ruby/Amethyst Bounce",
            deckNickname: "Malévola Turbo",
            finalLore: 20,
            seatOrder: 0,
            isWinner: true,
          },
          {
            id: "mp_2",
            groupPlayerId: null,
            playerName: "Mary",
            inks: ["amber", "steel"],
            deckId: null,
            deckName: "Amber/Steel Songs",
            deckNickname: "Princesas Cantoras",
            finalLore: 14,
            seatOrder: 1,
            isWinner: false,
          },
        ],
      }),
    });
    expect(saveMatchRes.status).toBe(201);

    // 8. Authenticated user sees their community in GET /api/groups without needing ?codes=
    const myGroupsRes = await SELF.fetch("http://example.com/api/groups", {
      headers: { Cookie: cookiePair },
    });
    expect(myGroupsRes.status).toBe(200);
    const myGroups = (await myGroupsRes.json()) as { groups: Array<{ id: string }> };
    expect(myGroups.groups.some((g) => g.id === group.id)).toBe(true);

    const detailRes = await SELF.fetch(`http://example.com/api/groups/${group.inviteCode}`, {
      headers: { Cookie: cookiePair },
    });
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as {
      stats: { deckStats: Array<{ deckName: string; deckNickname?: string | null; wins: number }> };
    };
    const bounceStat = detail.stats.deckStats.find((d) => d.deckName === "Ruby/Amethyst Bounce");
    expect(bounceStat?.deckNickname).toBe("Malévola Turbo");
    expect(bounceStat?.wins).toBe(1);
  });

  it("reuses the same session roomCode/QR across multiple matches while preserving table seating", async () => {
    // 1. Create a session room with a round table
    const createRoomRes = await SELF.fetch("http://example.com/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        config: {
          mode: "multi_device",
          targetLore: 20,
          tableShape: "round",
          turnDirection: "clockwise",
          players: [
            { name: "Mary", inks: ["amber", "steel"], rotation: 180 },
            { name: "Lucas", inks: ["ruby", "amethyst"], rotation: 0 },
          ],
        },
      }),
    });
    expect(createRoomRes.status).toBe(201);
    const room1 = (await createRoomRes.json()) as {
      roomCode: string;
      matchNumber: number;
      state: { id: string; tableShape: string };
    };
    expect(room1.matchNumber).toBe(1);
    expect(room1.state.tableShape).toBe("round");

    // 2. Start Match #2 inside the SAME session room (different decks, no tableShape override)
    const nextMatchRes = await SELF.fetch(
      `http://example.com/api/rooms/${room1.roomCode}/next-match`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: {
            mode: "multi_device",
            targetLore: 20,
            players: [
              {
                name: "Mary",
                inks: ["emerald", "sapphire"],
                deckName: "Emerald/Sapphire Items",
                deckNickname: "Bugigangas",
              },
              {
                name: "Lucas",
                inks: ["amethyst", "steel"],
                deckName: "Amethyst/Steel Tempo",
                deckNickname: "Broom Control",
              },
            ],
          },
        }),
      },
    );
    expect(nextMatchRes.status).toBe(200);
    const room2 = (await nextMatchRes.json()) as {
      roomCode: string;
      matchNumber: number;
      state: {
        id: string;
        tableShape: string;
        players: Array<{ name: string; rotation: number; deckNickname?: string | null }>;
      };
    };

    // Exact same session roomCode / QR link, new match ID, match #2, and preserved round table & rotations!
    expect(room2.roomCode).toBe(room1.roomCode);
    expect(room2.matchNumber).toBe(2);
    expect(room2.state.id).not.toBe(room1.state.id);
    expect(room2.state.tableShape).toBe("round");
    expect(room2.state.players[0]?.rotation).toBe(180);
    expect(room2.state.players[0]?.deckNickname).toBe("Bugigangas");
  });

  it("supports personal user decks with nicknames via /api/auth/me/decks CRUD", async () => {
    // 1. Authenticate user via OTP
    const reqRes = await SELF.fetch("http://example.com/api/auth/request-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "decks-owner@lorcanights.test" }),
    });
    expect(reqRes.status).toBe(200);
    const { devCode } = (await reqRes.json()) as { devCode: string };

    const verRes = await SELF.fetch("http://example.com/api/auth/verify-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "decks-owner@lorcanights.test",
        code: devCode,
        displayName: "Mary Decks",
      }),
    });
    expect(verRes.status).toBe(200);
    const { sessionToken } = (await verRes.json()) as { sessionToken: string };
    const authHeaders = {
      "Content-Type": "application/json",
      "X-Session-Token": sessionToken,
    };

    // 2. Create personal deck with nickname
    const createRes = await SELF.fetch("http://example.com/api/auth/me/decks", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        name: "Amber/Steel Songs",
        nickname: "Princesas Cantoras",
        inks: ["amber", "steel"],
        isDefault: true,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      deck: { id: string; name: string; nickname: string | null; isDefault: boolean };
    };
    expect(created.deck.nickname).toBe("Princesas Cantoras");
    expect(created.deck.isDefault).toBe(true);

    // 3. List personal decks
    const listRes = await SELF.fetch("http://example.com/api/auth/me/decks", {
      headers: { "X-Session-Token": sessionToken },
    });
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as {
      decks: Array<{ id: string; nickname: string | null }>;
    };
    expect(listed.decks.length).toBe(1);
    expect(listed.decks[0]?.nickname).toBe("Princesas Cantoras");

    // 4. Update nickname
    const patchRes = await SELF.fetch(`http://example.com/api/auth/me/decks/${created.deck.id}`, {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({ nickname: "Ariel Turbo" }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { deck: { nickname: string | null } };
    expect(patched.deck.nickname).toBe("Ariel Turbo");

    // 5. Delete personal deck
    const delRes = await SELF.fetch(`http://example.com/api/auth/me/decks/${created.deck.id}`, {
      method: "DELETE",
      headers: { "X-Session-Token": sessionToken },
    });
    expect(delRes.status).toBe(200);
  });

  it("merges a legacy group into a new community unifying players, decks, and match stats, and supports deleting groups", async () => {
    // 1. Create a legacy group (unauthenticated -> isLegacy: true) with 2 players & 1 match
    const legacyCreate = await SELF.fetch("http://example.com/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Grupo Antigo",
        players: [
          { displayName: "Mary", defaultInks: ["amber", "steel"] },
          { displayName: "Beto", defaultInks: ["emerald", "sapphire"] },
        ],
      }),
    });
    expect(legacyCreate.status).toBe(201);
    const { group: legacyGroup } = (await legacyCreate.json()) as {
      group: {
        id: string;
        inviteCode: string;
        players: Array<{ id: string; displayName: string }>;
      };
    };
    const legacyMary = legacyGroup.players.find((p) => p.displayName === "Mary")!;
    const legacyBeto = legacyGroup.players.find((p) => p.displayName === "Beto")!;

    await SELF.fetch(
      `http://example.com/api/groups/${legacyGroup.id}/players/${legacyMary.id}/decks`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Amber/Steel Songs",
          nickname: "Princesas",
          inks: ["amber", "steel"],
          isDefault: true,
        }),
      },
    );

    const now = new Date().toISOString();
    await SELF.fetch(`http://example.com/api/groups/${legacyGroup.id}/matches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "m_legacy_merge_1",
        mode: "single_device",
        targetLore: 20,
        totalRounds: 6,
        durationSeconds: 600,
        startedAt: now,
        finishedAt: now,
        participants: [
          {
            id: "mp_lm_1",
            groupPlayerId: legacyMary.id,
            playerName: "Mary",
            inks: ["amber", "steel"],
            deckName: "Amber/Steel Songs",
            deckNickname: "Princesas",
            finalLore: 20,
            seatOrder: 0,
            isWinner: true,
          },
          {
            id: "mp_lm_2",
            groupPlayerId: legacyBeto.id,
            playerName: "Beto",
            inks: ["emerald", "sapphire"],
            finalLore: 12,
            seatOrder: 1,
            isWinner: false,
          },
        ],
      }),
    });

    // 2. Create a new Community (overlapping player Mary + new player Lucas)
    const targetCreate = await SELF.fetch("http://example.com/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Comunidade Nova",
        players: [
          { displayName: "Mary", defaultInks: ["amber", "steel"] },
          { displayName: "Lucas", defaultInks: ["ruby", "amethyst"] },
        ],
      }),
    });
    expect(targetCreate.status).toBe(201);
    const { group: targetGroup } = (await targetCreate.json()) as {
      group: { id: string; inviteCode: string };
    };

    // 3. Merge legacy group into new community
    const mergeRes = await SELF.fetch(`http://example.com/api/groups/${targetGroup.id}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceCodeOrId: legacyGroup.inviteCode }),
    });
    expect(mergeRes.status).toBe(200);
    const mergeData = (await mergeRes.json()) as {
      ok: boolean;
      mergedMatchesCount: number;
      mergedPlayersCount: number;
    };
    expect(mergeData.ok).toBe(true);
    expect(mergeData.mergedMatchesCount).toBe(1);
    expect(mergeData.mergedPlayersCount).toBe(2);

    // 4. Old group is gone (404); target community has 3 unified players, Mary's deck, and 1 match in stats
    const oldCheck = await SELF.fetch(`http://example.com/api/groups/${legacyGroup.inviteCode}`);
    expect(oldCheck.status).toBe(404);

    const detailRes = await SELF.fetch(`http://example.com/api/groups/${targetGroup.inviteCode}`);
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as {
      group: { players: Array<{ displayName: string; decks: Array<{ nickname: string | null }> }> };
      stats: { totalMatches: number; leaderboard: Array<{ playerName: string; wins: number }> };
    };
    expect(detail.group.players.map((p) => p.displayName).sort()).toEqual([
      "Beto",
      "Lucas",
      "Mary",
    ]);
    const unifiedMary = detail.group.players.find((p) => p.displayName === "Mary");
    expect(unifiedMary?.decks.some((d) => d.nickname === "Princesas")).toBe(true);
    expect(detail.stats.totalMatches).toBe(1);
    expect(detail.stats.leaderboard[0]?.playerName).toBe("Mary");
    expect(detail.stats.leaderboard[0]?.wins).toBe(1);

    // 5. Delete target community permanently
    const deleteRes = await SELF.fetch(`http://example.com/api/groups/${targetGroup.id}`, {
      method: "DELETE",
    });
    expect(deleteRes.status).toBe(200);
    const afterDelete = await SELF.fetch(`http://example.com/api/groups/${targetGroup.inviteCode}`);
    expect(afterDelete.status).toBe(404);
  });
});
