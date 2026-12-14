import { type Context, Hono } from "hono";
import {
  addGroupPlayerSchema,
  computeGroupStats,
  createGroupRequestSchema,
  createId,
  cryptoRng,
  generateShortCode,
  type StatsPeriodFilter,
  type StatsTableSizeFilter,
  type StoredMatchParticipant,
  type StoredMatchRecord,
  saveGroupMatchSchema,
} from "../../domain/index.ts";
import type { InkColor, MatchMode } from "../../domain/types.ts";
import { hashPin, verifyPin } from "../lib/crypto.ts";
import { rateLimit } from "../middleware/rateLimit.ts";
import { readSessionUser } from "./auth.ts";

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
  created_at: string;
}

interface MatchRow {
  id: string;
  group_id: string;
  mode: string;
  target_lore: number;
  total_rounds: number;
  duration_seconds: number;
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

  // Authenticated Google owner of the group bypasses PIN prompt
  const user = await readSessionUser(c);
  if (user) {
    const membership = await c.env.DB.prepare(
      "SELECT role FROM group_memberships WHERE user_id = ? AND group_id = ?",
    )
      .bind(user.id, group.id)
      .first<{ role: string }>();
    if (membership?.role === "owner") {
      return { authorized: true };
    }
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
              winner_participant_id, effects_summary, started_at, finished_at
       FROM matches WHERE group_id = ? ORDER BY finished_at DESC LIMIT 200`,
    )
    .bind(groupId)
    .all<MatchRow>();

  const rows = matchRes.results ?? [];
  if (rows.length === 0) return [];

  const partRes = await db
    .prepare(
      `SELECT mp.id, mp.match_id, mp.group_player_id, mp.player_name, mp.inks,
              mp.final_lore, mp.seat_order, mp.is_winner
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
    startedAt: m.started_at,
    finishedAt: m.finished_at,
    effectsSummary: parseJsonArray<string>(m.effects_summary),
    participants: partsByMatch.get(m.id) ?? [],
  }));
}

export const groupRoutes = new Hono<{ Bindings: Env }>();

groupRoutes.get("/", async (c) => {
  const user = await readSessionUser(c);
  const codesParam = c.req.query("codes") ?? "";
  const codes = codesParam
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^[A-Z0-9-]{4,16}$/.test(s))
    .slice(0, 20);

  const groupsMap = new Map<string, GroupRow>();

  if (user) {
    const userGroups = await c.env.DB.prepare(
      `SELECT g.id, g.invite_code, g.name, g.edit_pin_hash, g.created_at
       FROM groups g
       INNER JOIN group_memberships gm ON gm.group_id = g.id
       WHERE gm.user_id = ?
       ORDER BY g.created_at DESC`,
    )
      .bind(user.id)
      .all<GroupRow>();
    for (const g of userGroups.results ?? []) {
      groupsMap.set(g.id, g);
    }
  }

  for (const code of codes) {
    const found = await findGroup(c.env.DB, code);
    if (found) {
      groupsMap.set(found.id, found);
    }
  }

  const list = [...groupsMap.values()].map((g) => ({
    id: g.id,
    inviteCode: g.invite_code,
    name: g.name,
    hasEditPin: Boolean(g.edit_pin_hash),
    createdAt: g.created_at,
  }));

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

    const id = createId("grp", cryptoRng);
    const inviteCode = generateShortCode("GRP", cryptoRng);
    const editPinHash = parsed.data.editPin ? await hashPin(parsed.data.editPin) : null;
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      "INSERT INTO groups (id, invite_code, name, edit_pin_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(id, inviteCode, parsed.data.name, editPinHash, now)
      .run();

    const user = await readSessionUser(c);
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
        "INSERT INTO group_players (id, group_id, display_name, default_inks, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(
          playerId,
          id,
          player.displayName,
          JSON.stringify(player.defaultInks),
          player.avatarColor,
          now,
        )
        .run();
      createdPlayers.push({
        id: playerId,
        groupId: id,
        displayName: player.displayName,
        defaultInks: player.defaultInks,
        avatarColor: player.avatarColor,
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

  // If authenticated Google user opens a group by invite code, link membership for multi-device sync
  const user = await readSessionUser(c);
  if (user) {
    await c.env.DB.prepare(
      "INSERT OR IGNORE INTO group_memberships (user_id, group_id, role, created_at) VALUES (?, ?, 'member', ?)",
    )
      .bind(user.id, group.id, new Date().toISOString())
      .run();
  }

  const playersRes = await c.env.DB.prepare(
    "SELECT id, group_id, display_name, default_inks, avatar_color, created_at FROM group_players WHERE group_id = ? ORDER BY display_name ASC",
  )
    .bind(group.id)
    .all<GroupPlayerRow>();

  const players = (playersRes.results ?? []).map((p) => ({
    id: p.id,
    groupId: p.group_id,
    displayName: p.display_name,
    defaultInks: parseJsonArray<InkColor>(p.default_inks),
    avatarColor: p.avatar_color,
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
  await c.env.DB.prepare(
    "INSERT INTO group_players (id, group_id, display_name, default_inks, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(
      playerId,
      group.id,
      parsed.data.displayName,
      JSON.stringify(parsed.data.defaultInks),
      parsed.data.avatarColor,
      now,
    )
    .run();

  return c.json(
    {
      player: {
        id: playerId,
        groupId: group.id,
        displayName: parsed.data.displayName,
        defaultInks: parsed.data.defaultInks,
        avatarColor: parsed.data.avatarColor,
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
       (id, group_id, mode, target_lore, total_rounds, duration_seconds, winner_participant_id, effects_summary, started_at, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      data.id,
      group.id,
      data.mode,
      data.targetLore,
      data.totalRounds,
      data.durationSeconds,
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
         (id, match_id, group_player_id, player_name, inks, final_lore, seat_order, is_winner)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        p.id,
        data.id,
        p.groupPlayerId ?? null,
        p.playerName,
        JSON.stringify(p.inks),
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
