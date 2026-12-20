import { DurableObject } from "cloudflare:workers";
import {
  adjustLore,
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
  triggerReminderEffect,
  undo,
  updateMatchTimer,
} from "../../domain/index.ts";
import type { MatchConfig, MatchState } from "../../domain/types.ts";

export interface RoomSnapshotPayload {
  roomCode: string;
  groupId: string | null;
  state: MatchState;
  connectedCount: number;
  eventCue?: "trigger" | "turn" | "lore" | "timerWarning" | "timerExpired" | "victory";
}

interface StoredRoomRow extends Record<string, SqlStorageValue> {
  room_code: string;
  group_id: string | null;
  state_json: string;
  updated_at: string;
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
          updated_at TEXT NOT NULL
        )
      `);
    });
  }

  private readStoredRoom(): { roomCode: string; groupId: string | null; state: MatchState } | null {
    const rows = this.ctx.storage.sql
      .exec<StoredRoomRow>(
        "SELECT room_code, group_id, state_json, updated_at FROM room_state WHERE id = 1",
      )
      .toArray();
    const row = rows[0];
    if (!row) return null;
    return {
      roomCode: row.room_code,
      groupId: row.group_id,
      state: JSON.parse(row.state_json) as MatchState,
    };
  }

  private persistRoom(roomCode: string, groupId: string | null, state: MatchState): void {
    const now = new Date().toISOString();
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO room_state (id, room_code, group_id, state_json, updated_at)
       VALUES (1, ?, ?, ?, ?)`,
      roomCode,
      groupId,
      JSON.stringify(state),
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
   * RPC: Initialize a room with a new MatchState from a validated MatchConfig.
   */
  async initRoom(
    roomCode: string,
    config: MatchConfig,
    groupId: string | null = null,
  ): Promise<RoomSnapshotPayload> {
    const state = createMatch({
      ...config,
      mode: "multi_device",
    });
    this.persistRoom(roomCode, groupId, state);
    const payload: RoomSnapshotPayload = {
      roomCode,
      groupId,
      state,
      connectedCount: this.ctx.getWebSockets().length,
    };
    this.broadcast(payload);
    return payload;
  }

  /**
   * RPC: Read current authoritative room state (or null if room does not exist).
   */
  async getRoomState(): Promise<RoomSnapshotPayload | null> {
    const stored = this.readStoredRoom();
    if (!stored) return null;
    return {
      roomCode: stored.roomCode,
      groupId: stored.groupId,
      state: stored.state,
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

    const stored = this.readStoredRoom();
    if (!stored) {
      ws.send(JSON.stringify({ type: "ERROR", error: "Room not initialized" }));
      return;
    }

    const current = stored.state;
    let next: MatchState = current;
    let eventCue: RoomSnapshotPayload["eventCue"];

    try {
      switch (action.type) {
        case "ADJUST_LORE": {
          next = adjustLore(current, action.playerId, action.delta, { reason: action.reason });
          eventCue = next.status === "victory" && current.status !== "victory" ? "victory" : "lore";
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
          break;
        }
        case "SHUFFLE_SEATS": {
          next = shuffleMatchSeats(current);
          break;
        }
        case "SET_TURN_DIRECTION": {
          next = setMatchTurnDirection(current, action.direction);
          break;
        }
        case "SET_TABLE_SHAPE": {
          next = setMatchTableShape(current, action.shape);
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
    this.persistRoom(stored.roomCode, stored.groupId, next);
    this.broadcast({
      roomCode: stored.roomCode,
      groupId: stored.groupId,
      state: next,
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
