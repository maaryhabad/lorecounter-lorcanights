import { DurableObject } from "cloudflare:workers";
import {
  adjustCommanderDamage,
  adjustLore,
  adjustPoison,
  attachEffect,
  beginTurnTransition,
  cancelPendingTransition,
  continueAfterVictory,
  createMatch,
  finishMatch,
  pauseTimer,
  redo,
  removeEffect,
  resetTimer,
  resolvePendingTriggers,
  roomActionSchema,
  setMatchStartingPlayer,
  setMatchTableShape,
  setMatchTurnDirection,
  shuffleMatchSeats,
  startTimer,
  swapMatchSeats,
  tickTimer,
  toggleMonarch,
  triggerReminderEffect,
  undo,
  updateMatchTimer,
} from "../../domain/index.ts";
import type { MatchConfig, MatchState, SessionSeatingState } from "../../domain/types.ts";

export interface RoomSnapshotPayload {
  roomCode: string;
  groupId: string | null;
  state: MatchState;
  connectedCount: number;
  sessionSeating?: SessionSeatingState;
  matchNumber?: number;
  eventCue?: "trigger" | "turn" | "lore" | "timerWarning" | "timerExpired" | "victory";
}

interface StoredRoomRow extends Record<string, SqlStorageValue> {
  room_code: string;
  group_id: string | null;
  state_json: string;
  seating_json: string | null;
  match_number: number | null;
  updated_at: string;
}

function buildSessionSeatingFromState(state: MatchState, configured = true): SessionSeatingState {
  return {
    tableShape: state.tableShape ?? "rectangular",
    turnDirection: state.turnDirection ?? "clockwise",
    configured,
    seatOrder: state.players.map((p) => ({
      name: p.name,
      groupPlayerId: p.groupPlayerId ?? null,
      rotation: p.rotation,
    })),
  };
}

export class MatchRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          room_code TEXT NOT NULL,
          group_id TEXT,
          state_json TEXT NOT NULL,
          seating_json TEXT,
          match_number INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        )
      `);
      // Backwards-compatible migration for existing DO SQLite tables
      try {
        this.ctx.storage.sql.exec("ALTER TABLE room_state ADD COLUMN seating_json TEXT");
      } catch {
        // Column already exists
      }
      try {
        this.ctx.storage.sql.exec(
          "ALTER TABLE room_state ADD COLUMN match_number INTEGER NOT NULL DEFAULT 1",
        );
      } catch {
        // Column already exists
      }
    });
  }

  private readStoredRoom(): {
    roomCode: string;
    groupId: string | null;
    state: MatchState;
    sessionSeating: SessionSeatingState;
    matchNumber: number;
  } | null {
    const rows = this.ctx.storage.sql
      .exec<StoredRoomRow>(
        "SELECT room_code, group_id, state_json, seating_json, match_number, updated_at FROM room_state WHERE id = 1",
      )
      .toArray();
    const row = rows[0];
    if (!row) return null;
    const state = JSON.parse(row.state_json) as MatchState;
    const sessionSeating = row.seating_json
      ? (JSON.parse(row.seating_json) as SessionSeatingState)
      : buildSessionSeatingFromState(state, true);
    const matchNumber = row.match_number ?? state.sessionRoundNumber ?? 1;
    return {
      roomCode: row.room_code,
      groupId: row.group_id,
      state,
      sessionSeating,
      matchNumber,
    };
  }

  private persistRoom(
    roomCode: string,
    groupId: string | null,
    state: MatchState,
    sessionSeating: SessionSeatingState,
    matchNumber: number,
  ): void {
    const now = new Date().toISOString();
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO room_state (id, room_code, group_id, state_json, seating_json, match_number, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?)`,
      roomCode,
      groupId,
      JSON.stringify(state),
      JSON.stringify(sessionSeating),
      matchNumber,
      now,
    );
  }

  private broadcast(payload: RoomSnapshotPayload): void {
    const serialized = JSON.stringify({ type: "STATE_SYNC", ...payload });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(serialized);
      } catch {
        // Ignore stale sockets that closed mid-broadcast
      }
    }
  }

  /**
   * RPC: Initialize a session room with its first MatchState from a validated MatchConfig.
   */
  async initRoom(
    roomCode: string,
    config: MatchConfig,
    groupId: string | null = null,
  ): Promise<RoomSnapshotPayload> {
    const matchNumber = config.sessionRoundNumber ?? 1;
    const state = createMatch({
      ...config,
      mode: "multi_device",
      sessionRoundNumber: matchNumber,
    });
    const sessionSeating = buildSessionSeatingFromState(state, true);
    this.persistRoom(roomCode, groupId, state, sessionSeating, matchNumber);
    const payload: RoomSnapshotPayload = {
      roomCode,
      groupId,
      state,
      sessionSeating,
      matchNumber,
      connectedCount: this.ctx.getWebSockets().length,
    };
    this.broadcast(payload);
    return payload;
  }

  /**
   * RPC: Start a new match inside the SAME session room (preserving roomCode/QR and session seating).
   */
  async startNextMatchInSession(config: MatchConfig): Promise<RoomSnapshotPayload | null> {
    const stored = this.readStoredRoom();
    if (!stored) return null;

    const nextMatchNumber = (stored.matchNumber ?? 1) + 1;
    const prevSeating = stored.sessionSeating;

    // Preserve session table shape, turn direction, and per-player seat rotation automatically
    const rotationByKey = new Map<string, (typeof prevSeating.seatOrder)[number]["rotation"]>();
    for (const s of prevSeating.seatOrder) {
      if (s.groupPlayerId) rotationByKey.set(`gp:${s.groupPlayerId}`, s.rotation);
      rotationByKey.set(`name:${s.name.trim().toLowerCase()}`, s.rotation);
    }

    const nextState = createMatch({
      ...config,
      mode: "multi_device",
      tableShape: prevSeating.tableShape ?? config.tableShape ?? "rectangular",
      turnDirection: prevSeating.turnDirection ?? config.turnDirection ?? "clockwise",
      sessionId: config.sessionId ?? stored.state.sessionId ?? null,
      sessionRoundNumber: config.sessionRoundNumber ?? nextMatchNumber,
      players: config.players.map((p) => {
        const inheritedRotation =
          (p.groupPlayerId ? rotationByKey.get(`gp:${p.groupPlayerId}`) : undefined) ??
          rotationByKey.get(`name:${p.name.trim().toLowerCase()}`);
        return {
          ...p,
          rotation: p.rotation ?? inheritedRotation,
        };
      }),
    });

    const nextSeating: SessionSeatingState = {
      tableShape: nextState.tableShape ?? prevSeating.tableShape,
      turnDirection: nextState.turnDirection ?? prevSeating.turnDirection,
      configured: true,
      seatOrder: nextState.players.map((p) => ({
        name: p.name,
        groupPlayerId: p.groupPlayerId ?? null,
        rotation: p.rotation,
      })),
    };

    this.persistRoom(stored.roomCode, stored.groupId, nextState, nextSeating, nextMatchNumber);
    const payload: RoomSnapshotPayload = {
      roomCode: stored.roomCode,
      groupId: stored.groupId,
      state: nextState,
      sessionSeating: nextSeating,
      matchNumber: nextMatchNumber,
      connectedCount: this.ctx.getWebSockets().length,
      eventCue: "turn",
    };
    this.broadcast(payload);
    return payload;
  }

  /**
   * RPC: Read current authoritative session room state (or null if room does not exist).
   */
  async getRoomState(): Promise<RoomSnapshotPayload | null> {
    const stored = this.readStoredRoom();
    if (!stored) return null;
    return {
      roomCode: stored.roomCode,
      groupId: stored.groupId,
      state: stored.state,
      sessionSeating: stored.sessionSeating,
      matchNumber: stored.matchNumber,
      connectedCount: this.ctx.getWebSockets().length,
    };
  }

  override async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get("Upgrade");
    if (upgrade?.toLowerCase() !== "websocket") {
      const current = await this.getRoomState();
      if (!current) {
        return Response.json({ error: "Room not found" }, { status: 404 });
      }
      return Response.json(current);
    }

    const stored = this.readStoredRoom();
    if (!stored) {
      return Response.json({ error: "Room not found" }, { status: 404 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);

    const connectedCount = this.ctx.getWebSockets().length;
    const syncPayload: RoomSnapshotPayload = {
      roomCode: stored.roomCode,
      groupId: stored.groupId,
      state: stored.state,
      sessionSeating: stored.sessionSeating,
      matchNumber: stored.matchNumber,
      connectedCount,
    };

    // Broadcast authoritative snapshot & updated participant count to all sockets (including new peer)
    this.broadcast(syncPayload);

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const text = typeof message === "string" ? message : new TextDecoder().decode(message);

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(text);
    } catch {
      ws.send(JSON.stringify({ type: "ERROR", error: "Malformed JSON message" }));
      return;
    }

    const parsed = roomActionSchema.safeParse(rawJson);
    if (!parsed.success) {
      ws.send(JSON.stringify({ type: "ERROR", error: "Invalid room action payload" }));
      return;
    }

    const action = parsed.data;
    if (action.type === "PING") {
      ws.send(JSON.stringify({ type: "PONG", timestamp: Date.now() }));
      return;
    }

    if (action.type === "START_NEXT_MATCH") {
      const updated = await this.startNextMatchInSession(action.config);
      if (!updated) {
        ws.send(JSON.stringify({ type: "ERROR", error: "Session room not initialized" }));
      }
      return;
    }

    const stored = this.readStoredRoom();
    if (!stored) {
      ws.send(JSON.stringify({ type: "ERROR", error: "Room not initialized" }));
      return;
    }

    const current = stored.state;
    let next: MatchState = current;
    let nextSeating = stored.sessionSeating;
    let eventCue: RoomSnapshotPayload["eventCue"];

    try {
      switch (action.type) {
        case "ADJUST_LORE": {
          next = adjustLore(current, action.playerId, action.delta, { reason: action.reason });
          eventCue = next.status === "victory" && current.status !== "victory" ? "victory" : "lore";
          break;
        }
        case "ADJUST_POISON": {
          next = adjustPoison(current, action.playerId, action.delta);
          eventCue = next.status === "victory" && current.status !== "victory" ? "victory" : "lore";
          break;
        }
        case "ADJUST_COMMANDER_DAMAGE": {
          next = adjustCommanderDamage(
            current,
            action.targetPlayerId,
            action.sourcePlayerId,
            action.delta,
            { alsoAdjustLife: action.alsoAdjustLife },
          );
          eventCue = next.status === "victory" && current.status !== "victory" ? "victory" : "lore";
          break;
        }
        case "TOGGLE_MONARCH": {
          next = toggleMonarch(current, action.playerId);
          break;
        }
        case "ATTACH_EFFECT": {
          next = attachEffect(current, action.effect);
          break;
        }
        case "REMOVE_EFFECT": {
          next = removeEffect(current, action.effectId);
          break;
        }
        case "TRIGGER_REMINDER": {
          next = triggerReminderEffect(current, action.effectId);
          eventCue =
            next.status === "victory" && current.status !== "victory" ? "victory" : "trigger";
          break;
        }
        case "PASS_TURN": {
          const transition = beginTurnTransition(current);
          next = transition.state;
          eventCue = transition.hasPendingTriggers ? "trigger" : "turn";
          break;
        }
        case "RESOLVE_TRIGGERS": {
          next = resolvePendingTriggers(current, action.decisions);
          eventCue = next.status === "victory" && current.status !== "victory" ? "victory" : "turn";
          break;
        }
        case "CANCEL_TRIGGERS": {
          next = cancelPendingTransition(current);
          break;
        }
        case "UNDO": {
          next = undo(current);
          break;
        }
        case "REDO": {
          next = redo(current);
          break;
        }
        case "CONTINUE_AFTER_VICTORY": {
          next = continueAfterVictory(current);
          break;
        }
        case "FINISH_MATCH": {
          next = finishMatch(current);
          break;
        }
        case "TIMER_START": {
          next = updateMatchTimer(current, startTimer(current.timer));
          break;
        }
        case "TIMER_PAUSE": {
          next = updateMatchTimer(current, pauseTimer(current.timer));
          break;
        }
        case "TIMER_RESET": {
          next = updateMatchTimer(current, resetTimer(current.timer, action.durationSeconds));
          break;
        }
        case "TIMER_TICK": {
          const ticked = tickTimer(current.timer, action.elapsedSeconds);
          if (ticked.events.includes("warning")) eventCue = "timerWarning";
          if (ticked.events.includes("expired")) eventCue = "timerExpired";
          next = updateMatchTimer(current, ticked.timer, {
            logExtraTurnsStarted:
              ticked.events.includes("expired") && ticked.timer.extraTurnsActive,
          });
          break;
        }
        case "SWAP_SEATS": {
          next = swapMatchSeats(current, action.indexA, action.indexB);
          nextSeating = buildSessionSeatingFromState(next, true);
          break;
        }
        case "SHUFFLE_SEATS": {
          next = shuffleMatchSeats(current);
          nextSeating = buildSessionSeatingFromState(next, true);
          break;
        }
        case "SET_TURN_DIRECTION": {
          next = setMatchTurnDirection(current, action.direction);
          nextSeating = buildSessionSeatingFromState(next, true);
          break;
        }
        case "SET_TABLE_SHAPE": {
          next = setMatchTableShape(current, action.shape);
          nextSeating = buildSessionSeatingFromState(next, true);
          break;
        }
        case "SET_STARTING_PLAYER": {
          next = setMatchStartingPlayer(current, action.startingPlayerIndex, "clockwise");
          break;
        }
      }
    } catch (err) {
      ws.send(
        JSON.stringify({
          type: "ERROR",
          error: err instanceof Error ? err.message : "Action failed",
        }),
      );
      return;
    }

    // Persist first, then broadcast authoritative snapshot
    this.persistRoom(stored.roomCode, stored.groupId, next, nextSeating, stored.matchNumber);
    this.broadcast({
      roomCode: stored.roomCode,
      groupId: stored.groupId,
      state: next,
      sessionSeating: nextSeating,
      matchNumber: stored.matchNumber,
      connectedCount: this.ctx.getWebSockets().length,
      eventCue,
    });
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close(1000, "Client closed");
    } catch {
      // ignore
    }
    const stored = this.readStoredRoom();
    if (stored) {
      const remaining = this.ctx.getWebSockets().filter((sock) => sock !== ws).length;
      this.broadcast({
        roomCode: stored.roomCode,
        groupId: stored.groupId,
        state: stored.state,
        sessionSeating: stored.sessionSeating,
        matchNumber: stored.matchNumber,
        connectedCount: remaining,
      });
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, "Socket error");
    } catch {
      // ignore
    }
  }
}
