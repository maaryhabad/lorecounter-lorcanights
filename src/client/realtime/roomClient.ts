import type { RoomClientAction } from "../../domain/realtime.ts";
import type { MatchState, SessionSeatingState } from "../../domain/types.ts";

export type RoomConnectionStatus = "disconnected" | "connecting" | "connected" | "reconnecting";

export interface RoomSyncEvent {
  roomCode: string;
  groupId: string | null;
  state: MatchState;
  connectedCount: number;
  sessionSeating?: SessionSeatingState;
  matchNumber?: number;
  eventCue?: "trigger" | "turn" | "lore" | "timerWarning" | "timerExpired" | "victory";
}

interface RoomClientCallbacks {
  onSync: (payload: RoomSyncEvent) => void;
  onStatus: (status: RoomConnectionStatus) => void;
  onError?: (message: string) => void;
}

export class RoomWebSocketClient {
  private ws: WebSocket | null = null;
  private roomCode: string | null = null;
  private callbacks: RoomClientCallbacks;
  private manualClose = false;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;

  constructor(callbacks: RoomClientCallbacks) {
    this.callbacks = callbacks;
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", () => {
        this.disconnect();
      });
    }
  }

  connect(roomCode: string): void {
    this.disconnect();
    this.roomCode = roomCode;
    this.manualClose = false;
    this.reconnectAttempt = 0;
    this.openSocket();
  }

  private openSocket(): void {
    if (!this.roomCode || typeof window === "undefined") return;
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${window.location.host}/api/rooms/${encodeURIComponent(this.roomCode)}/ws`;

    this.callbacks.onStatus(this.reconnectAttempt === 0 ? "connecting" : "reconnecting");

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.addEventListener("open", () => {
      this.reconnectAttempt = 0;
      this.callbacks.onStatus("connected");
      this.startPingLoop();
    });

    ws.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;
      try {
        const msg = JSON.parse(event.data) as {
          type?: string;
          error?: string;
        } & Partial<RoomSyncEvent>;
        if (msg.type === "STATE_SYNC" && msg.state && msg.roomCode) {
          this.callbacks.onSync({
            roomCode: msg.roomCode,
            groupId: msg.groupId ?? null,
            state: msg.state,
            connectedCount: msg.connectedCount ?? 1,
            sessionSeating: msg.sessionSeating,
            matchNumber: msg.matchNumber,
            eventCue: msg.eventCue,
          });
        } else if (msg.type === "ERROR" && msg.error) {
          this.callbacks.onError?.(msg.error);
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.addEventListener("close", () => {
      this.stopPingLoop();
      if (this.manualClose) {
        this.callbacks.onStatus("disconnected");
        return;
      }
      this.scheduleReconnect();
    });

    ws.addEventListener("error", () => {
      // close event will handle backoff reconnect
    });
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: "PING" }));
      }
    }, 25_000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    this.callbacks.onStatus("reconnecting");
    const delayMs = Math.min(10_000, 800 * 2 ** this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.openSocket();
    }, delayMs);
  }

  send(action: RoomClientAction): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(action));
    return true;
  }

  disconnect(): void {
    this.manualClose = true;
    this.stopPingLoop();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, "Client disconnected");
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.roomCode = null;
    this.callbacks.onStatus("disconnected");
  }
}
