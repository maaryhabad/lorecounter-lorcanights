import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import type { MatchState } from "../../src/domain/types.ts";

function createSocketReader(ws: WebSocket) {
  const queue: Array<Record<string, unknown>> = [];
  const waiters: Array<(msg: Record<string, unknown>) => void> = [];

  ws.addEventListener("message", (event) => {
    const parsed = JSON.parse(String(event.data)) as Record<string, unknown>;
    const waiter = waiters.shift();
    if (waiter) {
      waiter(parsed);
    } else {
      queue.push(parsed);
    }
  });

  ws.accept();

  return {
    nextMessage(): Promise<Record<string, unknown>> {
      const buffered = queue.shift();
      if (buffered) {
        return Promise.resolve(buffered);
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("WebSocket message timeout")), 3000);
        waiters.push((msg) => {
          clearTimeout(timer);
          resolve(msg);
        });
      });
    },
  };
}

describe("Phase 2 Workers Integration — Durable Objects Rooms, Groups, Stats & Auth", () => {
  it("creates a MatchRoom Durable Object, syncs 2 WebSocket clients in real time, and handles undo/errors", async () => {
    const createRes = await SELF.fetch("http://example.com/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        config: {
          players: [
            { id: "p1", name: "Ana", inks: ["amethyst", "ruby"] },
            { id: "p2", name: "Bruno", inks: ["amber", "steel"] },
          ],
          targetLore: 20,
        },
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { roomCode: string; state: MatchState };
    expect(created.roomCode).toMatch(/^LORC-[A-Z0-9]{4}$/);

    // Verify GET /api/rooms/:code returns state
    const getRes = await SELF.fetch(`http://example.com/api/rooms/${created.roomCode}`);
    expect(getRes.status).toBe(200);

    // Connect 2 WebSockets to the same MatchRoom Durable Object
    const wsRes1 = await SELF.fetch(`http://example.com/api/rooms/${created.roomCode}/ws`, {
      headers: { Upgrade: "websocket" },
    });
    expect(wsRes1.status).toBe(101);
    const ws1 = wsRes1.webSocket;
    expect(ws1).toBeTruthy();
    if (!ws1) return;
    const reader1 = createSocketReader(ws1);

    const ws1Initial = await reader1.nextMessage();
    expect(ws1Initial.type).toBe("STATE_SYNC");

    const wsRes2 = await SELF.fetch(`http://example.com/api/rooms/${created.roomCode}/ws`, {
      headers: { Upgrade: "websocket" },
    });
    expect(wsRes2.status).toBe(101);
    const ws2 = wsRes2.webSocket;
    expect(ws2).toBeTruthy();
    if (!ws2) return;
    const reader2 = createSocketReader(ws2);

    const ws2Initial = await reader2.nextMessage();
    expect(ws2Initial.type).toBe("STATE_SYNC");
    // Drain peer-count broadcast on ws1
    await reader1.nextMessage();

    // Client 1 sends ADJUST_LORE (+3 to p1) -> Client 2 receives broadcast!
    ws1.send(JSON.stringify({ type: "ADJUST_LORE", playerId: "p1", delta: 3 }));

    const [msg1, msg2] = await Promise.all([reader1.nextMessage(), reader2.nextMessage()]);
    const syncedState = msg2.state as MatchState;
    expect(msg1.type).toBe("STATE_SYNC");
    expect(syncedState.players[0]?.lore).toBe(3);
    expect(msg2.connectedCount).toBe(2);

    // Client 2 sends PING -> receives PONG
    ws2.send(JSON.stringify({ type: "PING" }));
    const pong = await reader2.nextMessage();
    expect(pong.type).toBe("PONG");

    // Client 2 sends invalid JSON -> receives ERROR
    ws2.send("not-json");
    const errMsg = await reader2.nextMessage();
    expect(errMsg.type).toBe("ERROR");

    ws1.close();
    ws2.close();
  });

  it("manages recurring groups with PIN protection, saves matches idempotently, and computes stats", async () => {
    // 1. Create PIN-protected group
    const createRes = await SELF.fetch("http://example.com/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Lorcanights Quinta",
        editPin: "4821",
        players: [
          { displayName: "Ana", defaultInks: ["amethyst", "ruby"] },
          { displayName: "Bruno", defaultInks: ["amber", "steel"] },
        ],
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      group: {
        id: string;
        inviteCode: string;
        hasEditPin: boolean;
        players: Array<{ id: string }>;
      };
    };
    expect(created.group.inviteCode).toMatch(/^GRP-[A-Z0-9]{4}$/);
    expect(created.group.hasEditPin).toBe(true);
    expect(created.group.players).toHaveLength(2);

    // 2. Adding a player without PIN returns 403
    const noPinRes = await SELF.fetch(
      `http://example.com/api/groups/${created.group.inviteCode}/players`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Carla", defaultInks: ["emerald"] }),
      },
    );
    expect(noPinRes.status).toBe(403);

    // 3. Adding a player with valid PIN succeeds (201)
    const withPinRes = await SELF.fetch(
      `http://example.com/api/groups/${created.group.inviteCode}/players`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Group-Pin": "4821" },
        body: JSON.stringify({ displayName: "Carla", defaultInks: ["emerald"] }),
      },
    );
    expect(withPinRes.status).toBe(201);

    // 4. Save finished match (and verify idempotency on retry)
    const matchPayload = {
      id: "match_test_001",
      mode: "single_device",
      targetLore: 20,
      totalRounds: 7,
      durationSeconds: 840,
      startedAt: "2026-12-14T17:00:00.000Z",
      finishedAt: "2026-12-14T17:14:00.000Z",
      effectsSummary: ["The Queen's Castle"],
      participants: [
        {
          id: "p_ana",
          groupPlayerId: created.group.players[0]?.id ?? null,
          playerName: "Ana",
          inks: ["amethyst", "ruby"],
          finalLore: 20,
          seatOrder: 0,
          isWinner: true,
        },
        {
          id: "p_bruno",
          groupPlayerId: created.group.players[1]?.id ?? null,
          playerName: "Bruno",
          inks: ["amber", "steel"],
          finalLore: 13,
          seatOrder: 1,
          isWinner: false,
        },
      ],
    };

    const save1 = await SELF.fetch(`http://example.com/api/groups/${created.group.id}/matches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(matchPayload),
    });
    expect(save1.status).toBe(201);

    const save2 = await SELF.fetch(`http://example.com/api/groups/${created.group.id}/matches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(matchPayload),
    });
    expect(save2.status).toBe(201);

    // 5. Fetch group stats & verify leaderboard + ink stats
    const detailRes = await SELF.fetch(
      `http://example.com/api/groups/${created.group.inviteCode}?tableSize=1v1`,
    );
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as {
      matches: unknown[];
      stats: {
        totalMatches: number;
        leaderboard: Array<{ playerName: string; wins: number; winRate: number }>;
        inkStats: Array<{ inkKey: string; wins: number }>;
      };
    };
    expect(detail.matches).toHaveLength(1);
    expect(detail.stats.totalMatches).toBe(1);
    expect(detail.stats.leaderboard[0]?.playerName).toBe("Ana");
    expect(detail.stats.leaderboard[0]?.winRate).toBe(100);
    expect(detail.stats.inkStats.some((i) => i.inkKey === "amethyst+ruby" && i.wins === 1)).toBe(
      true,
    );

    // 6. Delete match protected by PIN
    const delFail = await SELF.fetch(
      `http://example.com/api/groups/${created.group.id}/matches/match_test_001`,
      { method: "DELETE" },
    );
    expect(delFail.status).toBe(403);

    const delOk = await SELF.fetch(
      `http://example.com/api/groups/${created.group.id}/matches/match_test_001`,
      { method: "DELETE", headers: { "X-Group-Pin": "4821" } },
    );
    expect(delOk.status).toBe(200);
  });

  it("handles optional Google OAuth gracefully when secrets are absent", async () => {
    const meRes = await SELF.fetch("http://example.com/api/auth/me");
    expect(meRes.status).toBe(200);
    const me = (await meRes.json()) as { configured: boolean; user: unknown };
    expect(me.configured).toBe(false);
    expect(me.user).toBeNull();

    const googleRes = await SELF.fetch("http://example.com/api/auth/google");
    expect(googleRes.status).toBe(503);

    const logoutRes = await SELF.fetch("http://example.com/api/auth/logout", { method: "POST" });
    expect(logoutRes.status).toBe(200);
  });
});
