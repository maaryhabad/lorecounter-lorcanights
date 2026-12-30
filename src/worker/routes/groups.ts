import { type Context, Hono } from "hono";
import {
  addGroupPlayerSchema,
  computeGroupStats,
  createGroupRequestSchema,
  createGroupSessionSchema,
  createId,
  createPlayerDeckSchema,
  cryptoRng,
  generateShortCode,
  type StatsPeriodFilter,
  type StatsTableSizeFilter,
  type StoredMatchParticipant,
  type StoredMatchRecord,
  saveGroupMatchSchema,
  updatePlayerDeckSchema,
} from "../../domain/index.ts";
import type { InkColor, MatchMode, PlayerDeck } from "../../domain/types.ts";
import { getAuthenticatedUser } from "../lib/auth.ts";
import { hashPin, verifyPin } from "../lib/crypto.ts";
import { rateLimit } from "../middleware/rateLimit.ts";

export interface GroupRow {
  id: string;
  invite_code: string;
  name: string;
  edit_pin_hash: string | null;
  created_at: string;
}

export interface GroupPlayerRow {
  id: string;
  group_id: string;
  display_name: string;
  default_inks: string;
  avatar_color: string;
  contact_id: string | null;
  email: string | null;
  created_at: string;
}

interface PlayerDeckRow {
  id: string;
  group_player_id: string;
  name: string;
  nickname: string | null;
  inks: string;
  is_default: number;
  created_at: string;
  updated_at: string;
}

interface MatchRow {
  id: string;
  group_id: string;
  mode: string;
  target_lore: number;
  total_rounds: number;
  duration_seconds: number;
  session_id: string | null;
  session_round_number: number | null;
  winner_participant_id: string | null;
  effects_summary: string;
  started_at: string;
  finished_at: string;
}

interface ParticipantRow {
  id: string;
  match_id: string;
  group_player_id: string | null;
  player_name: string;
  inks: string;
  deck_id: string | null;
  deck_name: string | null;
  deck_nickname: string | null;
  final_lore: number;
  seat_order: number;
  is_winner: number;
}

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

async function findGroup(db: D1Database, codeOrId: string): Promise<GroupRow | null> {
  const normalizedCode = codeOrId.trim().toUpperCase();
  const row = await db
    .prepare(
      "SELECT id, invite_code, name, edit_pin_hash, created_at FROM groups WHERE id = ? OR invite_code = ?",
    )
    .bind(codeOrId.trim(), normalizedCode)
    .first<GroupRow>();
  return row ?? null;
}

async function authorizeGroupEdit(
  c: Context<{ Bindings: Env }>,
  group: GroupRow,
): Promise<{ authorized: boolean; error?: string }> {
  if (!group.edit_pin_hash) {
    return { authorized: true };
  }

  const providedPin = c.req.header("x-group-pin");
  if (!providedPin) {
    return { authorized: false, error: "Edit PIN required" };
  }
  const ok = await verifyPin(providedPin, group.edit_pin_hash);
  if (!ok) {
    return { authorized: false, error: "Invalid edit PIN" };
  }
  return { authorized: true };
}

async function loadGroupMatches(db: D1Database, groupId: string): Promise<StoredMatchRecord[]> {
  const matchRes = await db
    .prepare(
      `SELECT id, group_id, mode, target_lore, total_rounds, duration_seconds,
              session_id, session_round_number, winner_participant_id, effects_summary, started_at, finished_at
       FROM matches WHERE group_id = ? ORDER BY finished_at DESC LIMIT 200`,
    )
    .bind(groupId)
    .all<MatchRow>();

  const rows = matchRes.results ?? [];
  if (rows.length === 0) return [];

  const partRes = await db
    .prepare(
      `SELECT mp.id, mp.match_id, mp.group_player_id, mp.player_name, mp.inks,
              mp.deck_id, mp.deck_name, mp.deck_nickname, mp.final_lore, mp.seat_order, mp.is_winner
       FROM match_participants mp
       INNER JOIN matches m ON m.id = mp.match_id
       WHERE m.group_id = ?
       ORDER BY mp.seat_order ASC`,
    )
    .bind(groupId)
    .all<ParticipantRow>();

  const partsByMatch = new Map<string, StoredMatchParticipant[]>();
  for (const p of partRes.results ?? []) {
    const list = partsByMatch.get(p.match_id) ?? [];
    list.push({
      id: p.id,
      groupPlayerId: p.group_player_id,
      playerName: p.player_name,
      inks: parseJsonArray<InkColor>(p.inks),
      deckId: p.deck_id,
      deckName: p.deck_name,
      deckNickname: p.deck_nickname,
      finalLore: p.final_lore,
      seatOrder: p.seat_order,
      isWinner: Boolean(p.is_winner),
    });
    partsByMatch.set(p.match_id, list);
  }

  return rows.map((m) => ({
    id: m.id,
    groupId: m.group_id,
    mode: m.mode as MatchMode,
    targetLore: m.target_lore,
    totalRounds: m.total_rounds,
    durationSeconds: m.duration_seconds,
    sessionId: m.session_id,
    sessionRoundNumber: m.session_round_number,
    startedAt: m.started_at,
    finishedAt: m.finished_at,
    effectsSummary: parseJsonArray<string>(m.effects_summary),
    participants: partsByMatch.get(m.id) ?? [],
  }));
}

export const groupRoutes = new Hono<{ Bindings: Env }>();

groupRoutes.get("/", async (c) => {
  const user = await getAuthenticatedUser(c);
  const codesParam = c.req.query("codes") ?? "";
  const codes = codesParam
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^[A-Z0-9-]{4,16}$/.test(s))
    .slice(0, 20);

  const groupsMap = new Map<string, GroupRow>();

  // Load all communities the authenticated user belongs to (via membership or player email)
  if (user) {
    const memberRes = await c.env.DB.prepare(
      `SELECT DISTINCT g.id, g.invite_code, g.name, g.edit_pin_hash, g.created_at
       FROM groups g
       LEFT JOIN group_memberships gm ON gm.group_id = g.id
       LEFT JOIN group_players gp ON gp.group_id = g.id
       WHERE gm.user_id = ? OR lower(gp.email) = ?
       ORDER BY g.created_at DESC
       LIMIT 50`,
    )
      .bind(user.id, user.email.toLowerCase())
      .all<GroupRow>();

    for (const row of memberRes.results ?? []) {
      groupsMap.set(row.id, row);
    }
  }

  for (const code of codes) {
    const found = await findGroup(c.env.DB, code);
    if (found) {
      groupsMap.set(found.id, found);
    }
  }

  const list = [];
  for (const g of groupsMap.values()) {
    const counts = await c.env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM group_players WHERE group_id = ?) AS player_count,
        (SELECT COUNT(*) FROM matches WHERE group_id = ?) AS match_count,
        (SELECT COUNT(*) FROM group_memberships WHERE group_id = ?) AS member_count`,
    )
      .bind(g.id, g.id, g.id)
      .first<{ player_count: number; match_count: number; member_count: number }>();

    list.push({
      id: g.id,
      inviteCode: g.invite_code,
      name: g.name,
      hasEditPin: Boolean(g.edit_pin_hash),
      createdAt: g.created_at,
      playerCount: Number(counts?.player_count ?? 0),
      matchCount: Number(counts?.match_count ?? 0),
      isLegacy: Number(counts?.member_count ?? 0) === 0,
    });
  }

  return c.json({ groups: list });
});

groupRoutes.post(
  "/",
  rateLimit({ keyPrefix: "groups:create", maxRequests: 20, windowMs: 60_000 }),
  async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const parsed = createGroupRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid group payload", details: parsed.error.flatten() }, 400);
    }

    const user = await getAuthenticatedUser(c);
    const id = createId("grp", cryptoRng);
    const inviteCode = generateShortCode("GRP", cryptoRng);
    const editPinHash = parsed.data.editPin ? await hashPin(parsed.data.editPin) : null;
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      "INSERT INTO groups (id, invite_code, name, edit_pin_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(id, inviteCode, parsed.data.name, editPinHash, now)
      .run();

    if (user) {
      await c.env.DB.prepare(
        "INSERT OR IGNORE INTO group_memberships (user_id, group_id, role, created_at) VALUES (?, ?, 'owner', ?)",
      )
        .bind(user.id, id, now)
        .run();
    }

    const createdPlayers = [];
    for (const player of parsed.data.players) {
      const playerId = createId("gpl", cryptoRng);
      await c.env.DB.prepare(
        `INSERT INTO group_players (id, group_id, display_name, default_inks, avatar_color, contact_id, email, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          playerId,
          id,
          player.displayName,
          JSON.stringify(player.defaultInks),
          player.avatarColor,
          player.contactId ?? null,
          player.email ?? null,
          now,
        )
        .run();
      createdPlayers.push({
        id: playerId,
        groupId: id,
        displayName: player.displayName,
        defaultInks: player.defaultInks,
        avatarColor: player.avatarColor,
        contactId: player.contactId ?? null,
        email: player.email ?? null,
      });
    }

    return c.json(
      {
        group: {
          id,
          inviteCode,
          name: parsed.data.name,
          hasEditPin: Boolean(editPinHash),
          createdAt: now,
          players: createdPlayers,
        },
      },
      201,
    );
  },
);

groupRoutes.get("/:codeOrId", async (c) => {
  const group = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!group) {
    return c.json({ error: "Group not found" }, 404);
  }

  // Ensure any signed-in player who opens a community gets persistent membership access to its stats
  const user = await getAuthenticatedUser(c);
  if (user) {
    await c.env.DB.prepare(
      "INSERT OR IGNORE INTO group_memberships (user_id, group_id, role, created_at) VALUES (?, ?, 'member', ?)",
    )
      .bind(user.id, group.id, new Date().toISOString())
      .run();
  }

  const playersRes = await c.env.DB.prepare(
    `SELECT id, group_id, display_name, default_inks, avatar_color, contact_id, email, created_at
     FROM group_players
     WHERE group_id = ?
     ORDER BY display_name ASC`,
  )
    .bind(group.id)
    .all<GroupPlayerRow>();

  const decksRes = await c.env.DB.prepare(
    `SELECT pd.id, pd.group_player_id, pd.name, pd.nickname, pd.inks, pd.is_default, pd.created_at, pd.updated_at
     FROM player_decks pd
     INNER JOIN group_players gp ON gp.id = pd.group_player_id
     WHERE gp.group_id = ?
     ORDER BY pd.is_default DESC, pd.name ASC`,
  )
    .bind(group.id)
    .all<PlayerDeckRow>();

  const decksByPlayer = new Map<string, PlayerDeck[]>();
  for (const d of decksRes.results ?? []) {
    const list = decksByPlayer.get(d.group_player_id) ?? [];
    list.push({
      id: d.id,
      groupPlayerId: d.group_player_id,
      name: d.name,
      nickname: d.nickname,
      inks: parseJsonArray<InkColor>(d.inks),
      isDefault: Boolean(d.is_default),
      createdAt: d.created_at,
      updatedAt: d.updated_at,
    });
    decksByPlayer.set(d.group_player_id, list);
  }

  const players = (playersRes.results ?? []).map((p) => ({
    id: p.id,
    groupId: p.group_id,
    displayName: p.display_name,
    defaultInks: parseJsonArray<InkColor>(p.default_inks),
    avatarColor: p.avatar_color,
    contactId: p.contact_id,
    email: p.email,
    decks: decksByPlayer.get(p.id) ?? [],
  }));

  const matches = await loadGroupMatches(c.env.DB, group.id);
  const periodParam = (c.req.query("period") ?? "all") as StatsPeriodFilter;
  const tableSizeParam = (c.req.query("tableSize") ?? "all") as StatsTableSizeFilter;
  const stats = computeGroupStats(matches, {
    period: ["all", "7d", "30d", "90d"].includes(periodParam) ? periodParam : "all",
    tableSize: ["all", "1v1", "multiplayer"].includes(tableSizeParam) ? tableSizeParam : "all",
  });

  return c.json({
    group: {
      id: group.id,
      inviteCode: group.invite_code,
      name: group.name,
      hasEditPin: Boolean(group.edit_pin_hash),
      createdAt: group.created_at,
      players,
    },
    matches,
    stats,
  });
});

groupRoutes.post("/:codeOrId/players", async (c) => {
  const group = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!group) return c.json({ error: "Group not found" }, 404);

  const auth = await authorizeGroupEdit(c, group);
  if (!auth.authorized) {
    return c.json({ error: auth.error }, 403);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = addGroupPlayerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid player payload", details: parsed.error.flatten() }, 400);
  }

  const playerId = createId("gpl", cryptoRng);
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO group_players (id, group_id, display_name, default_inks, avatar_color, contact_id, email, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      playerId,
      group.id,
      parsed.data.displayName,
      JSON.stringify(parsed.data.defaultInks),
      parsed.data.avatarColor,
      parsed.data.contactId ?? null,
      parsed.data.email ?? null,
      now,
    ),
  ];

  const createdDecks: PlayerDeck[] = [];
  for (const deck of parsed.data.decks ?? []) {
    const deckId = createId("dck", cryptoRng);
    const nickname = deck.nickname?.trim() || null;
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO player_decks (id, group_player_id, name, nickname, inks, is_default, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        deckId,
        playerId,
        deck.name,
        nickname,
        JSON.stringify(deck.inks),
        deck.isDefault ? 1 : 0,
        now,
        now,
      ),
    );
    createdDecks.push({
      id: deckId,
      groupPlayerId: playerId,
      name: deck.name,
      nickname,
      inks: deck.inks,
      isDefault: deck.isDefault,
      createdAt: now,
      updatedAt: now,
    });
  }

  await c.env.DB.batch(statements);

  // If this player's email already has an account, link their membership automatically
  if (parsed.data.email) {
    const existingUser = await c.env.DB.prepare(
      "SELECT id FROM users WHERE lower(email) = ? LIMIT 1",
    )
      .bind(parsed.data.email.toLowerCase())
      .first<{ id: string }>();
    if (existingUser) {
      await c.env.DB.prepare(
        "INSERT OR IGNORE INTO group_memberships (user_id, group_id, role, created_at) VALUES (?, ?, 'member', ?)",
      )
        .bind(existingUser.id, group.id, now)
        .run();
    }
  }

  return c.json(
    {
      player: {
        id: playerId,
        groupId: group.id,
        displayName: parsed.data.displayName,
        defaultInks: parsed.data.defaultInks,
        avatarColor: parsed.data.avatarColor,
        contactId: parsed.data.contactId ?? null,
        email: parsed.data.email ?? null,
        decks: createdDecks,
      },
    },
    201,
  );
});

groupRoutes.delete("/:codeOrId/players/:playerId", async (c) => {
  const group = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!group) return c.json({ error: "Group not found" }, 404);

  const auth = await authorizeGroupEdit(c, group);
  if (!auth.authorized) {
    return c.json({ error: auth.error }, 403);
  }

  await c.env.DB.prepare("DELETE FROM group_players WHERE id = ? AND group_id = ?")
    .bind(c.req.param("playerId"), group.id)
    .run();

  return c.json({ ok: true });
});

// Player Decks CRUD
groupRoutes.post("/:codeOrId/players/:playerId/decks", async (c) => {
  const group = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!group) return c.json({ error: "Group not found" }, 404);

  const auth = await authorizeGroupEdit(c, group);
  if (!auth.authorized) {
    return c.json({ error: auth.error }, 403);
  }

  const playerId = c.req.param("playerId");
  const playerRow = await c.env.DB.prepare(
    "SELECT id FROM group_players WHERE id = ? AND group_id = ?",
  )
    .bind(playerId, group.id)
    .first<{ id: string }>();
  if (!playerRow) {
    return c.json({ error: "Player not found in group" }, 404);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = createPlayerDeckSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid deck payload", details: parsed.error.flatten() }, 400);
  }

  const deckId = createId("dck", cryptoRng);
  const now = new Date().toISOString();
  const nickname = parsed.data.nickname?.trim() || null;
  const statements: D1PreparedStatement[] = [];

  if (parsed.data.isDefault) {
    statements.push(
      c.env.DB.prepare("UPDATE player_decks SET is_default = 0 WHERE group_player_id = ?").bind(
        playerId,
      ),
      c.env.DB.prepare("UPDATE group_players SET default_inks = ? WHERE id = ?").bind(
        JSON.stringify(parsed.data.inks),
        playerId,
      ),
    );
  }

  statements.push(
    c.env.DB.prepare(
      `INSERT INTO player_decks (id, group_player_id, name, nickname, inks, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      deckId,
      playerId,
      parsed.data.name,
      nickname,
      JSON.stringify(parsed.data.inks),
      parsed.data.isDefault ? 1 : 0,
      now,
      now,
    ),
  );

  await c.env.DB.batch(statements);

  return c.json(
    {
      deck: {
        id: deckId,
        groupPlayerId: playerId,
        name: parsed.data.name,
        nickname,
        inks: parsed.data.inks,
        isDefault: parsed.data.isDefault,
        createdAt: now,
        updatedAt: now,
      } satisfies PlayerDeck,
    },
    201,
  );
});

groupRoutes.patch("/:codeOrId/players/:playerId/decks/:deckId", async (c) => {
  const group = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!group) return c.json({ error: "Group not found" }, 404);

  const auth = await authorizeGroupEdit(c, group);
  if (!auth.authorized) {
    return c.json({ error: auth.error }, 403);
  }

  const playerId = c.req.param("playerId");
  const deckId = c.req.param("deckId");
  const existing = await c.env.DB.prepare(
    `SELECT pd.id, pd.group_player_id, pd.name, pd.nickname, pd.inks, pd.is_default, pd.created_at, pd.updated_at
     FROM player_decks pd
     INNER JOIN group_players gp ON gp.id = pd.group_player_id
     WHERE pd.id = ? AND pd.group_player_id = ? AND gp.group_id = ?`,
  )
    .bind(deckId, playerId, group.id)
    .first<PlayerDeckRow>();

  if (!existing) {
    return c.json({ error: "Deck not found" }, 404);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = updatePlayerDeckSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid deck payload", details: parsed.error.flatten() }, 400);
  }

  const nextName = parsed.data.name ?? existing.name;
  const nextNickname =
    parsed.data.nickname !== undefined ? parsed.data.nickname?.trim() || null : existing.nickname;
  const nextInks = parsed.data.inks ?? parseJsonArray<InkColor>(existing.inks);
  const nextDefault =
    parsed.data.isDefault !== undefined ? parsed.data.isDefault : Boolean(existing.is_default);
  const now = new Date().toISOString();

  const statements: D1PreparedStatement[] = [];
  if (nextDefault) {
    statements.push(
      c.env.DB.prepare("UPDATE player_decks SET is_default = 0 WHERE group_player_id = ?").bind(
        playerId,
      ),
      c.env.DB.prepare("UPDATE group_players SET default_inks = ? WHERE id = ?").bind(
        JSON.stringify(nextInks),
        playerId,
      ),
    );
  }

  statements.push(
    c.env.DB.prepare(
      "UPDATE player_decks SET name = ?, nickname = ?, inks = ?, is_default = ?, updated_at = ? WHERE id = ?",
    ).bind(nextName, nextNickname, JSON.stringify(nextInks), nextDefault ? 1 : 0, now, deckId),
  );

  await c.env.DB.batch(statements);

  return c.json({
    deck: {
      id: deckId,
      groupPlayerId: playerId,
      name: nextName,
      nickname: nextNickname,
      inks: nextInks,
      isDefault: nextDefault,
      createdAt: existing.created_at,
      updatedAt: now,
    } satisfies PlayerDeck,
  });
});

groupRoutes.delete("/:codeOrId/players/:playerId/decks/:deckId", async (c) => {
  const group = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!group) return c.json({ error: "Group not found" }, 404);

  const auth = await authorizeGroupEdit(c, group);
  if (!auth.authorized) {
    return c.json({ error: auth.error }, 403);
  }

  const playerId = c.req.param("playerId");
  const deckId = c.req.param("deckId");
  await c.env.DB.prepare(
    `DELETE FROM player_decks
     WHERE id = ? AND group_player_id = ?
       AND EXISTS (SELECT 1 FROM group_players gp WHERE gp.id = ? AND gp.group_id = ?)`,
  )
    .bind(deckId, playerId, playerId, group.id)
    .run();

  return c.json({ ok: true });
});

// Multi-round Sessions
groupRoutes.post("/:codeOrId/sessions", async (c) => {
  const group = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!group) return c.json({ error: "Group not found" }, 404);

  let body: unknown = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }

  const parsed = createGroupSessionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid session payload", details: parsed.error.flatten() }, 400);
  }

  const sessionId = createId("ses", cryptoRng);
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    "INSERT INTO group_sessions (id, group_id, name, started_at, ended_at) VALUES (?, ?, ?, ?, NULL)",
  )
    .bind(sessionId, group.id, parsed.data.name ?? null, now)
    .run();

  return c.json(
    {
      session: {
        id: sessionId,
        groupId: group.id,
        name: parsed.data.name ?? null,
        startedAt: now,
      },
    },
    201,
  );
});

groupRoutes.post("/:codeOrId/matches", async (c) => {
  const group = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!group) return c.json({ error: "Group not found" }, 404);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = saveGroupMatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid match payload", details: parsed.error.flatten() }, 400);
  }

  const data = parsed.data;
  const winnerParticipant = data.participants.find((p) => p.isWinner);

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT OR REPLACE INTO matches
       (id, group_id, mode, target_lore, total_rounds, duration_seconds, session_id, session_round_number, winner_participant_id, effects_summary, started_at, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      data.id,
      group.id,
      data.mode,
      data.targetLore,
      data.totalRounds,
      data.durationSeconds,
      data.sessionId ?? null,
      data.sessionRoundNumber ?? null,
      winnerParticipant?.id ?? null,
      JSON.stringify(data.effectsSummary),
      data.startedAt,
      data.finishedAt,
    ),
    c.env.DB.prepare("DELETE FROM match_participants WHERE match_id = ?").bind(data.id),
  ];

  for (const p of data.participants) {
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO match_participants
         (id, match_id, group_player_id, player_name, inks, deck_id, deck_name, deck_nickname, final_lore, seat_order, is_winner)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        p.id,
        data.id,
        p.groupPlayerId ?? null,
        p.playerName,
        JSON.stringify(p.inks),
        p.deckId ?? null,
        p.deckName ?? null,
        p.deckNickname ?? null,
        p.finalLore,
        p.seatOrder,
        p.isWinner ? 1 : 0,
      ),
    );
  }

  await c.env.DB.batch(statements);

  return c.json({ ok: true, matchId: data.id }, 201);
});

groupRoutes.delete("/:codeOrId/matches/:matchId", async (c) => {
  const group = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!group) return c.json({ error: "Group not found" }, 404);

  const auth = await authorizeGroupEdit(c, group);
  if (!auth.authorized) {
    return c.json({ error: auth.error }, 403);
  }

  await c.env.DB.prepare("DELETE FROM matches WHERE id = ? AND group_id = ?")
    .bind(c.req.param("matchId"), group.id)
    .run();

  return c.json({ ok: true });
});

// Delete a group/community permanently (cascades players, decks, sessions, matches, memberships)
groupRoutes.delete("/:codeOrId", async (c) => {
  const group = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!group) return c.json({ error: "Group not found" }, 404);

  const auth = await authorizeGroupEdit(c, group);
  if (!auth.authorized) {
    return c.json({ error: auth.error }, 403);
  }

  await c.env.DB.prepare("DELETE FROM groups WHERE id = ?").bind(group.id).run();
  return c.json({ ok: true, deletedGroupId: group.id, deletedInviteCode: group.invite_code });
});

// Merge a source (e.g. legacy) group into a target community, unifying players, decks, sessions & match stats
groupRoutes.post("/:codeOrId/merge", async (c) => {
  const target = await findGroup(c.env.DB, c.req.param("codeOrId"));
  if (!target) return c.json({ error: "Target group not found" }, 404);

  const targetAuth = await authorizeGroupEdit(c, target);
  if (!targetAuth.authorized) {
    return c.json({ error: targetAuth.error }, 403);
  }

  let body: { sourceCodeOrId?: string; sourceEditPin?: string };
  try {
    body = (await c.req.json()) as { sourceCodeOrId?: string; sourceEditPin?: string };
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const sourceCodeOrId = body.sourceCodeOrId?.trim();
  if (!sourceCodeOrId) {
    return c.json({ error: "sourceCodeOrId is required" }, 400);
  }

  const source = await findGroup(c.env.DB, sourceCodeOrId);
  if (!source) return c.json({ error: "Source group not found" }, 404);
  if (source.id === target.id) {
    return c.json({ error: "Cannot merge a group into itself" }, 400);
  }

  if (source.edit_pin_hash) {
    const providedSourcePin = body.sourceEditPin?.trim() || c.req.header("x-group-pin") || "";
    const ok = providedSourcePin ? await verifyPin(providedSourcePin, source.edit_pin_hash) : false;
    if (!ok) {
      return c.json({ error: "Invalid or missing edit PIN for source group" }, 403);
    }
  }

  const [targetPlayersRes, sourcePlayersRes, targetDecksRes, sourceDecksRes, sourceMatchesCount] =
    await Promise.all([
      c.env.DB.prepare(
        "SELECT id, group_id, display_name, default_inks, avatar_color, contact_id, email, created_at FROM group_players WHERE group_id = ?",
      )
        .bind(target.id)
        .all<GroupPlayerRow>(),
      c.env.DB.prepare(
        "SELECT id, group_id, display_name, default_inks, avatar_color, contact_id, email, created_at FROM group_players WHERE group_id = ?",
      )
        .bind(source.id)
        .all<GroupPlayerRow>(),
      c.env.DB.prepare(
        `SELECT pd.id, pd.group_player_id, pd.name, pd.nickname, pd.inks, pd.is_default, pd.created_at, pd.updated_at
         FROM player_decks pd
         INNER JOIN group_players gp ON gp.id = pd.group_player_id
         WHERE gp.group_id = ?`,
      )
        .bind(target.id)
        .all<PlayerDeckRow>(),
      c.env.DB.prepare(
        `SELECT pd.id, pd.group_player_id, pd.name, pd.nickname, pd.inks, pd.is_default, pd.created_at, pd.updated_at
         FROM player_decks pd
         INNER JOIN group_players gp ON gp.id = pd.group_player_id
         WHERE gp.group_id = ?`,
      )
        .bind(source.id)
        .all<PlayerDeckRow>(),
      c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM matches WHERE group_id = ?")
        .bind(source.id)
        .first<{ cnt: number }>(),
    ]);

  const targetPlayers = targetPlayersRes.results ?? [];
  const sourcePlayers = sourcePlayersRes.results ?? [];
  const targetDecksByPlayer = new Map<string, PlayerDeckRow[]>();
  for (const d of targetDecksRes.results ?? []) {
    const arr = targetDecksByPlayer.get(d.group_player_id) ?? [];
    arr.push(d);
    targetDecksByPlayer.set(d.group_player_id, arr);
  }
  const sourceDecksByPlayer = new Map<string, PlayerDeckRow[]>();
  for (const d of sourceDecksRes.results ?? []) {
    const arr = sourceDecksByPlayer.get(d.group_player_id) ?? [];
    arr.push(d);
    sourceDecksByPlayer.set(d.group_player_id, arr);
  }

  const statements: D1PreparedStatement[] = [];
  const duplicateSourcePlayerIds: string[] = [];

  for (const sp of sourcePlayers) {
    const spEmail = sp.email?.trim().toLowerCase() || null;
    const spName = sp.display_name.trim().toLowerCase();

    const matchedTarget = targetPlayers.find((tp) => {
      const tpEmail = tp.email?.trim().toLowerCase() || null;
      if (spEmail && tpEmail && spEmail === tpEmail) return true;
      return tp.display_name.trim().toLowerCase() === spName;
    });

    if (matchedTarget) {
      // Unify decks from source player into matched target player
      const tpDecks = targetDecksByPlayer.get(matchedTarget.id) ?? [];
      const spDecks = sourceDecksByPlayer.get(sp.id) ?? [];
      for (const sd of spDecks) {
        const dupDeck = tpDecks.find(
          (td) => td.name.trim().toLowerCase() === sd.name.trim().toLowerCase(),
        );
        if (dupDeck) {
          if (!dupDeck.nickname && sd.nickname) {
            statements.push(
              c.env.DB.prepare("UPDATE player_decks SET nickname = ? WHERE id = ?").bind(
                sd.nickname,
                dupDeck.id,
              ),
            );
          }
          statements.push(
            c.env.DB.prepare("UPDATE match_participants SET deck_id = ? WHERE deck_id = ?").bind(
              dupDeck.id,
              sd.id,
            ),
          );
        } else {
          statements.push(
            c.env.DB.prepare(
              "UPDATE player_decks SET group_player_id = ?, is_default = 0 WHERE id = ?",
            ).bind(matchedTarget.id, sd.id),
          );
          tpDecks.push({ ...sd, group_player_id: matchedTarget.id, is_default: 0 });
          targetDecksByPlayer.set(matchedTarget.id, tpDecks);
        }
      }

      // Preserve email/contact_id if target player was missing them
      if ((!matchedTarget.email && sp.email) || (!matchedTarget.contact_id && sp.contact_id)) {
        statements.push(
          c.env.DB.prepare(
            "UPDATE group_players SET email = COALESCE(email, ?), contact_id = COALESCE(contact_id, ?) WHERE id = ?",
          ).bind(sp.email ?? null, sp.contact_id ?? null, matchedTarget.id),
        );
      }

      // Re-point match history participants to the unified target player
      statements.push(
        c.env.DB.prepare(
          "UPDATE match_participants SET group_player_id = ? WHERE group_player_id = ?",
        ).bind(matchedTarget.id, sp.id),
      );
      duplicateSourcePlayerIds.push(sp.id);
    } else {
      // Move unique player directly into target community
      statements.push(
        c.env.DB.prepare("UPDATE group_players SET group_id = ? WHERE id = ?").bind(
          target.id,
          sp.id,
        ),
      );
    }
  }

  // Move sessions, matches, and memberships into target community
  statements.push(
    c.env.DB.prepare("UPDATE group_sessions SET group_id = ? WHERE group_id = ?").bind(
      target.id,
      source.id,
    ),
    c.env.DB.prepare("UPDATE matches SET group_id = ? WHERE group_id = ?").bind(
      target.id,
      source.id,
    ),
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO group_memberships (user_id, group_id, role, created_at)
       SELECT user_id, ?, role, created_at FROM group_memberships WHERE group_id = ?`,
    ).bind(target.id, source.id),
  );

  // Remove merged duplicate players (after match_participants & unique decks were re-pointed)
  for (const dupId of duplicateSourcePlayerIds) {
    statements.push(c.env.DB.prepare("DELETE FROM group_players WHERE id = ?").bind(dupId));
  }

  // Ensure current authenticated user has membership on target community
  const user = await getAuthenticatedUser(c);
  if (user) {
    statements.push(
      c.env.DB.prepare(
        "INSERT OR IGNORE INTO group_memberships (user_id, group_id, role, created_at) VALUES (?, ?, 'owner', ?)",
      ).bind(user.id, target.id, new Date().toISOString()),
    );
  }

  // Delete the now-merged source group
  statements.push(c.env.DB.prepare("DELETE FROM groups WHERE id = ?").bind(source.id));

  await c.env.DB.batch(statements);

  return c.json({
    ok: true,
    targetGroupId: target.id,
    targetInviteCode: target.invite_code,
    sourceGroupId: source.id,
    sourceInviteCode: source.invite_code,
    mergedPlayersCount: sourcePlayers.length,
    mergedMatchesCount: Number(sourceMatchesCount?.cnt ?? 0),
  });
});
