import { create } from "zustand";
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
  formatRoomCode,
  pauseTimer,
  redo,
  removeEffect,
  resetTimer,
  resolvePendingTriggers,
  setMatchStartingPlayer,
  setMatchTableShape,
  setMatchTurnDirection,
  setPlayerRotation,
  shuffleMatchSeats,
  startTimer,
  swapMatchSeats,
  tickTimer,
  toggleMonarch,
  triggerReminderEffect,
  undo,
  updateMatchTimer,
} from "../../domain/index.ts";
import type { SaveGroupMatchInput } from "../../domain/realtime.ts";
import type {
  AttachEffectInput,
  CatalogCard,
  InkColor,
  ManaColor,
  MatchConfig,
  MatchState,
  PlayerDeck,
  SeatRotation,
  TableShape,
  TriggerResolutionDecision,
  TurnDirection,
} from "../../domain/types.ts";
import { soundEngine } from "../audio/soundEngine.ts";
import { type RoomConnectionStatus, RoomWebSocketClient } from "../realtime/roomClient.ts";
import {
  getBundledSeedCatalog,
  loadActiveMatch,
  loadCachedCatalog,
  saveActiveMatch,
  syncCatalogFromApi,
} from "../storage/catalogDb.ts";
import {
  flushPendingMatches,
  getPendingSyncCount,
  saveOrQueueGroupMatch,
} from "../storage/syncQueue.ts";

export type BoardLayoutMode = "tabletop3d" | "focus" | "tabletop" | "compact";

export interface GroupDraftPlayer {
  groupPlayerId: string;
  name: string;
  inks: InkColor[];
  deckId?: string | null;
  deckName?: string | null;
  deckNickname?: string | null;
  decks?: PlayerDeck[];
}

export interface GroupDraftLoad {
  groupId: string;
  groupName: string;
  editPin?: string;
  players: GroupDraftPlayer[];
}

interface MatchStoreState {
  match: MatchState | null;
  savedMatch: MatchState | null;
  catalog: CatalogCard[];
  catalogReady: boolean;
  soundMuted: boolean;
  soundVolume: number;
  layoutMode: BoardLayoutMode;
  effectPickerPlayerId: string | null;
  historyOpen: boolean;

  // Phase 2 & 5: Real-time Session Room (Durable Objects — 1 QR per session)
  roomCode: string | null;
  roomStatus: RoomConnectionStatus;
  connectedPeers: number;
  roomShareOpen: boolean;
  roomError: string | null;
  sessionSeatingConfigured: boolean;

  // Phase 2 & 4: Recurring Groups, Player Decks, Multi-Round Sessions & Sync Queue
  activeGroupId: string | null;
  activeGroupName: string | null;
  activeGroupEditPin: string | null;
  groupPlayerMap: Record<string, string>; // playerName lowercase -> groupPlayerId
  groupPlayerDecks: Record<string, PlayerDeck[]>; // groupPlayerId -> saved decks
  activeSessionId: string | null;
  activeSessionRound: number;
  pendingGroupDraft: GroupDraftLoad | null;
  groupsModalOpen: boolean;
  pendingSyncCount: number;
  lastSaveResult: "idle" | "synced" | "queued";

  hydrate: () => Promise<void>;
  startNewMatch: (config: MatchConfig) => void;
  createOnlineRoom: (config: MatchConfig) => Promise<boolean>;
  joinOnlineRoom: (code: string) => Promise<boolean>;
  resumeSavedMatch: () => void;
  exitToSetup: () => void;

  changeLore: (playerId: string, delta: number, reason?: string) => void;
  changePoison: (playerId: string, delta: number) => void;
  changeCommanderDamage: (
    targetPlayerId: string,
    sourcePlayerId: string,
    delta: number,
    alsoAdjustLife?: boolean,
  ) => void;
  togglePlayerMonarch: (playerId: string) => void;
  attachEffectToMatch: (input: AttachEffectInput) => void;
  removeEffectFromMatch: (effectId: string) => void;
  fireReminderEffect: (effectId: string) => void;

  passTurn: () => void;
  resolveTriggers: (decisions: readonly TriggerResolutionDecision[]) => void;
  cancelTriggers: () => void;

  undoAction: () => void;
  redoAction: () => void;

  continuePlaying: () => void;
  finishAndExit: () => void;
  saveMatchToActiveGroup: () => Promise<{ synced: boolean; queued: boolean }>;

  rotateSeat: (playerId: string) => void;
  swapSeats: (indexA: number, indexB: number) => void;
  shuffleSeats: () => void;
  setTurnDirection: (direction: TurnDirection) => void;
  setTableShape: (shape: TableShape) => void;
  setStartingPlayer: (startingPlayerIndex: number) => void;
  setLayoutMode: (mode: BoardLayoutMode) => void;
  seatingModalOpen: boolean;
  setSeatingModalOpen: (open: boolean) => void;

  startMatchTimer: () => void;
  pauseMatchTimer: () => void;
  resetMatchTimer: (seconds?: number) => void;
  tickMatchTimer: (deltaSeconds?: number) => void;

  toggleMute: () => void;
  setVolume: (volume: number) => void;

  openEffectPicker: (playerId: string) => void;
  closeEffectPicker: () => void;
  setHistoryOpen: (open: boolean) => void;
  setRoomShareOpen: (open: boolean) => void;
  setGroupsModalOpen: (open: boolean) => void;
  applyGroupDraft: (draft: GroupDraftLoad) => void;
  clearPendingGroupDraft: () => void;
  unlinkActiveGroup: () => void;
  refreshActiveGroupDecks: () => Promise<void>;
  addPlayerDeckToActiveGroup: (
    groupPlayerId: string,
    input: {
      name: string;
      nickname?: string | null;
      inks: InkColor[];
      isDefault?: boolean;
      editPin?: string;
    },
  ) => Promise<PlayerDeck | null>;
  startRematchWithDecks: (
    selections: Array<{
      playerId: string;
      deckId: string | null;
      deckName: string | null;
      deckNickname?: string | null;
      inks: InkColor[];
      manaColors?: ManaColor[];
    }>,
    options?: { startingPlayerIndex?: number },
  ) => Promise<void>;
}

const ROTATION_STEPS: readonly SeatRotation[] = [0, 90, 180, 270];

function persistMatch(match: MatchState | null): void {
  void saveActiveMatch(match);
}

function updateRoomUrlParam(roomCode: string | null): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.delete("room");
  if (roomCode) {
    url.searchParams.set("session", roomCode);
  } else {
    url.searchParams.delete("session");
  }
  window.history.replaceState({}, "", url.toString());
}

let roomClient: RoomWebSocketClient | null = null;

function getRoomClient(): RoomWebSocketClient {
  if (!roomClient) {
    roomClient = new RoomWebSocketClient({
      onSync: (payload) => {
        if (payload.eventCue) {
          soundEngine.play(payload.eventCue);
        }
        const prevMatchId = useMatchStore.getState().match?.id;
        const isNewMatchInSession = prevMatchId && prevMatchId !== payload.state.id;
        useMatchStore.setState({
          match: payload.state,
          roomCode: payload.roomCode,
          connectedPeers: payload.connectedCount,
          activeGroupId: payload.groupId ?? useMatchStore.getState().activeGroupId,
          activeSessionRound:
            payload.matchNumber ??
            payload.state.sessionRoundNumber ??
            useMatchStore.getState().activeSessionRound,
          sessionSeatingConfigured: payload.sessionSeating?.configured ?? true,
          lastSaveResult: isNewMatchInSession ? "idle" : useMatchStore.getState().lastSaveResult,
          roomError: null,
        });
      },
      onStatus: (status) => {
        useMatchStore.setState({ roomStatus: status });
      },
      onError: (message) => {
        useMatchStore.setState({ roomError: message });
      },
    });
  }
  return roomClient;
}

let hasHydrated = false;

export const useMatchStore = create<MatchStoreState>((set, get) => ({
  match: null,
  savedMatch: null,
  catalog: getBundledSeedCatalog(),
  catalogReady: false,
  soundMuted: false,
  soundVolume: 0.7,
  layoutMode: "tabletop3d",
  seatingModalOpen: false,
  effectPickerPlayerId: null,
  historyOpen: false,

  roomCode: null,
  roomStatus: "disconnected",
  connectedPeers: 0,
  roomShareOpen: false,
  roomError: null,
  sessionSeatingConfigured: false,

  activeGroupId: null,
  activeGroupName: null,
  activeGroupEditPin: null,
  groupPlayerMap: {},
  groupPlayerDecks: {},
  activeSessionId: null,
  activeSessionRound: 1,
  pendingGroupDraft: null,
  groupsModalOpen: false,
  pendingSyncCount: 0,
  lastSaveResult: "idle",

  hydrate: async () => {
    if (hasHydrated) return;
    hasHydrated = true;
    const params =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const initialRoomFromUrl = params?.get("session") ?? params?.get("room") ?? null;

    const [cachedCatalog, saved, pendingCount] = await Promise.all([
      loadCachedCatalog(),
      loadActiveMatch(),
      getPendingSyncCount(),
    ]);
    set({
      catalog: cachedCatalog.length > 0 ? cachedCatalog : getBundledSeedCatalog(),
      catalogReady: true,
      savedMatch: saved && saved.status !== "finished" ? saved : null,
      pendingSyncCount: pendingCount,
    });

    // Register online listener to flush offline match queue automatically
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => {
        void flushPendingMatches().then(({ remaining }) => {
          set({ pendingSyncCount: remaining });
        });
      });

      // Auto-join room from initial ?room=LORC-XXXX invite link
      if (initialRoomFromUrl && !get().roomCode && !get().match) {
        void get().joinOnlineRoom(initialRoomFromUrl);
      }
    }

    // Background API hydration (non-blocking for offline mode)
    void Promise.allSettled([
      syncCatalogFromApi().then((synced) => {
        if (synced && synced.length > 0) {
          set({ catalog: synced });
        }
      }),
      flushPendingMatches().then(({ remaining }) => {
        set({ pendingSyncCount: remaining });
      }),
    ]);
  },

  startNewMatch: (config) => {
    soundEngine.unlock();
    getRoomClient().disconnect();
    updateRoomUrlParam(null);
    const match = createMatch({ ...config, mode: "single_device" });
    persistMatch(match);
    set({
      match,
      savedMatch: null,
      roomCode: null,
      roomStatus: "disconnected",
      connectedPeers: 0,
      roomShareOpen: false,
      roomError: null,
      sessionSeatingConfigured: true,
      effectPickerPlayerId: null,
      historyOpen: false,
      lastSaveResult: "idle",
      layoutMode: typeof window !== "undefined" && window.innerWidth < 640 ? "focus" : "tabletop3d",
    });
  },

  createOnlineRoom: async (config) => {
    soundEngine.unlock();
    set({ roomError: null });
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: { ...config, mode: "multi_device" },
          groupId: get().activeGroupId,
        }),
      });
      if (!res.ok) {
        set({ roomError: "Failed to create room" });
        return false;
      }
      const payload = (await res.json()) as {
        roomCode: string;
        state: MatchState;
        connectedCount: number;
        matchNumber?: number;
      };
      updateRoomUrlParam(payload.roomCode);
      set({
        match: payload.state,
        roomCode: payload.roomCode,
        connectedPeers: Math.max(1, payload.connectedCount),
        activeSessionRound: payload.matchNumber ?? 1,
        sessionSeatingConfigured: true,
        roomShareOpen: true,
        roomError: null,
        lastSaveResult: "idle",
        layoutMode:
          typeof window !== "undefined" && window.innerWidth < 640 ? "focus" : "tabletop3d",
      });
      getRoomClient().connect(payload.roomCode);
      return true;
    } catch {
      set({ roomError: "Network error creating room" });
      return false;
    }
  },

  joinOnlineRoom: async (rawCode) => {
    soundEngine.unlock();
    const code = formatRoomCode(rawCode);
    set({ roomError: null });
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
      if (!res.ok) {
        set({ roomError: res.status === 404 ? "ROOM_NOT_FOUND" : "ROOM_ERROR" });
        return false;
      }
      const payload = (await res.json()) as {
        roomCode: string;
        groupId: string | null;
        state: MatchState;
        connectedCount: number;
        matchNumber?: number;
      };
      updateRoomUrlParam(payload.roomCode);
      set({
        match: payload.state,
        roomCode: payload.roomCode,
        activeGroupId: payload.groupId ?? get().activeGroupId,
        connectedPeers: Math.max(1, payload.connectedCount),
        activeSessionRound: payload.matchNumber ?? payload.state.sessionRoundNumber ?? 1,
        sessionSeatingConfigured: true,
        roomShareOpen: false,
        roomError: null,
        lastSaveResult: "idle",
        layoutMode:
          typeof window !== "undefined" && window.innerWidth < 640 ? "focus" : "tabletop3d",
      });
      getRoomClient().connect(payload.roomCode);
      return true;
    } catch {
      set({ roomError: "ROOM_ERROR" });
      return false;
    }
  },

  resumeSavedMatch: () => {
    soundEngine.unlock();
    const saved = get().savedMatch;
    if (!saved) return;
    set({ match: saved, savedMatch: null, sessionSeatingConfigured: true });
  },

  exitToSetup: () => {
    getRoomClient().disconnect();
    updateRoomUrlParam(null);
    persistMatch(null);
    set({
      match: null,
      savedMatch: null,
      roomCode: null,
      roomStatus: "disconnected",
      connectedPeers: 0,
      roomShareOpen: false,
      sessionSeatingConfigured: false,
      effectPickerPlayerId: null,
      historyOpen: false,
      lastSaveResult: "idle",
    });
  },

  changeLore: (playerId, delta, reason) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    soundEngine.unlock();
    if (roomCode) {
      getRoomClient().send({ type: "ADJUST_LORE", playerId, delta, reason });
      return;
    }
    const prevStatus = current.status;
    const next = adjustLore(current, playerId, delta, { reason });
    if (next === current) return;

    if (next.status === "victory" && prevStatus !== "victory") {
      soundEngine.play("victory");
    } else {
      soundEngine.play("lore");
    }
    persistMatch(next);
    set({ match: next });
  },

  changePoison: (playerId, delta) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    soundEngine.unlock();
    if (roomCode) {
      getRoomClient().send({ type: "ADJUST_POISON", playerId, delta });
      return;
    }
    const prevStatus = current.status;
    const next = adjustPoison(current, playerId, delta);
    if (next === current) return;

    if (next.status === "victory" && prevStatus !== "victory") {
      soundEngine.play("victory");
    } else {
      soundEngine.play("lore");
    }
    persistMatch(next);
    set({ match: next });
  },

  changeCommanderDamage: (targetPlayerId, sourcePlayerId, delta, alsoAdjustLife = true) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    soundEngine.unlock();
    if (roomCode) {
      getRoomClient().send({
        type: "ADJUST_COMMANDER_DAMAGE",
        targetPlayerId,
        sourcePlayerId,
        delta,
        alsoAdjustLife,
      });
      return;
    }
    const prevStatus = current.status;
    const next = adjustCommanderDamage(current, targetPlayerId, sourcePlayerId, delta, {
      alsoAdjustLife,
    });
    if (next === current) return;

    if (next.status === "victory" && prevStatus !== "victory") {
      soundEngine.play("victory");
    } else {
      soundEngine.play("lore");
    }
    persistMatch(next);
    set({ match: next });
  },

  togglePlayerMonarch: (playerId) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    soundEngine.unlock();
    if (roomCode) {
      getRoomClient().send({ type: "TOGGLE_MONARCH", playerId });
      return;
    }
    const next = toggleMonarch(current, playerId);
    if (next === current) return;
    soundEngine.play("trigger");
    persistMatch(next);
    set({ match: next });
  },

  attachEffectToMatch: (input) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    soundEngine.unlock();
    if (roomCode) {
      getRoomClient().send({
        type: "ATTACH_EFFECT",
        effect: {
          ...input,
          description: input.description ?? "",
        },
      });
      set({ effectPickerPlayerId: null });
      return;
    }
    const next = attachEffect(current, input);
    persistMatch(next);
    set({ match: next, effectPickerPlayerId: null });
  },

  removeEffectFromMatch: (effectId) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "REMOVE_EFFECT", effectId });
      return;
    }
    const next = removeEffect(current, effectId);
    persistMatch(next);
    set({ match: next });
  },

  fireReminderEffect: (effectId) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    soundEngine.unlock();
    if (roomCode) {
      getRoomClient().send({ type: "TRIGGER_REMINDER", effectId });
      return;
    }
    const prevStatus = current.status;
    const next = triggerReminderEffect(current, effectId);
    if (next.status === "victory" && prevStatus !== "victory") {
      soundEngine.play("victory");
    } else {
      soundEngine.play("trigger");
    }
    persistMatch(next);
    set({ match: next });
  },

  passTurn: () => {
    const { match: current, roomCode } = get();
    if (!current) return;
    soundEngine.unlock();
    if (roomCode) {
      getRoomClient().send({ type: "PASS_TURN" });
      return;
    }
    const result = beginTurnTransition(current);
    if (result.hasPendingTriggers) {
      soundEngine.play("trigger");
      set({ match: result.state });
      return;
    }
    soundEngine.play("turn");
    persistMatch(result.state);
    set({ match: result.state });
  },

  resolveTriggers: (decisions) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "RESOLVE_TRIGGERS", decisions: [...decisions] });
      return;
    }
    const prevStatus = current.status;
    const next = resolvePendingTriggers(current, decisions);
    if (next.status === "victory" && prevStatus !== "victory") {
      soundEngine.play("victory");
    } else {
      soundEngine.play("turn");
    }
    persistMatch(next);
    set({ match: next });
  },

  cancelTriggers: () => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "CANCEL_TRIGGERS" });
      return;
    }
    set({ match: cancelPendingTransition(current) });
  },

  undoAction: () => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "UNDO" });
      return;
    }
    const next = undo(current);
    persistMatch(next);
    set({ match: next });
  },

  redoAction: () => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "REDO" });
      return;
    }
    const next = redo(current);
    persistMatch(next);
    set({ match: next });
  },

  continuePlaying: () => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "CONTINUE_AFTER_VICTORY" });
      return;
    }
    const next = continueAfterVictory(current);
    persistMatch(next);
    set({ match: next });
  },

  finishAndExit: () => {
    const { match: current, roomCode, activeGroupId, lastSaveResult } = get();
    if (current) {
      if (activeGroupId && lastSaveResult === "idle" && current.status !== "active") {
        void get().saveMatchToActiveGroup();
      }
      if (roomCode) {
        getRoomClient().send({ type: "FINISH_MATCH" });
      } else {
        finishMatch(current);
      }
    }
    get().exitToSetup();
  },

  saveMatchToActiveGroup: async () => {
    const { match, activeGroupId, groupPlayerMap } = get();
    if (!match || !activeGroupId) {
      return { synced: false, queued: false };
    }
    const finishedAt = new Date().toISOString();
    const durationSeconds = Math.max(
      0,
      Math.floor((Date.parse(finishedAt) - Date.parse(match.startedAt)) / 1000),
    );
    const sorted = [...match.players].sort((a, b) => b.lore - a.lore);
    const resolvedWinnerId = match.winnerId ?? sorted[0]?.id ?? null;

    const effectsSummary = [
      ...new Set(match.log.filter((l) => l.effectTitle).map((l) => l.effectTitle as string)),
    ].slice(0, 30);

    const payload: SaveGroupMatchInput = {
      id: match.id,
      mode: match.mode,
      targetLore: match.targetLore,
      totalRounds: match.roundNumber,
      durationSeconds,
      sessionId: match.sessionId ?? get().activeSessionId ?? null,
      sessionRoundNumber:
        match.sessionRoundNumber ?? (get().activeSessionId ? get().activeSessionRound : null),
      startedAt: match.startedAt,
      finishedAt,
      effectsSummary,
      participants: match.players.map((p) => ({
        id: `${match.id}_${p.id}`,
        groupPlayerId: p.groupPlayerId ?? groupPlayerMap[p.name.trim().toLowerCase()] ?? null,
        playerName: p.name,
        inks: p.inks,
        deckId: p.deckId ?? null,
        deckName: p.deckName ?? null,
        deckNickname: p.deckNickname ?? null,
        finalLore: p.lore,
        seatOrder: p.seatOrder,
        isWinner: p.id === resolvedWinnerId,
      })),
    };

    const result = await saveOrQueueGroupMatch(activeGroupId, payload);
    const pendingCount = await getPendingSyncCount();
    set({
      pendingSyncCount: pendingCount,
      lastSaveResult: result.synced ? "synced" : result.queued ? "queued" : "idle",
    });
    return result;
  },

  rotateSeat: (playerId) => {
    const current = get().match;
    if (!current) return;
    const player = current.players.find((p) => p.id === playerId);
    if (!player) return;
    const idx = ROTATION_STEPS.indexOf(player.rotation);
    const nextRot = ROTATION_STEPS[(idx + 1) % ROTATION_STEPS.length] ?? 0;
    const next = setPlayerRotation(current, playerId, nextRot);
    if (!get().roomCode) {
      persistMatch(next);
    }
    set({ match: next });
  },

  swapSeats: (indexA, indexB) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "SWAP_SEATS", indexA, indexB });
      return;
    }
    const next = swapMatchSeats(current, indexA, indexB);
    persistMatch(next);
    set({ match: next });
  },

  shuffleSeats: () => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "SHUFFLE_SEATS" });
      return;
    }
    const next = shuffleMatchSeats(current);
    persistMatch(next);
    set({ match: next });
  },

  setTurnDirection: (direction) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "SET_TURN_DIRECTION", direction });
      return;
    }
    const next = setMatchTurnDirection(current, direction);
    persistMatch(next);
    set({ match: next });
  },

  setTableShape: (shape) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "SET_TABLE_SHAPE", shape });
      return;
    }
    const next = setMatchTableShape(current, shape);
    persistMatch(next);
    set({ match: next });
  },

  setStartingPlayer: (startingPlayerIndex) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "SET_STARTING_PLAYER", startingPlayerIndex });
      return;
    }
    const next = setMatchStartingPlayer(current, startingPlayerIndex, "clockwise");
    persistMatch(next);
    set({ match: next });
  },

  setLayoutMode: (layoutMode) => set({ layoutMode }),
  setSeatingModalOpen: (seatingModalOpen) => set({ seatingModalOpen }),

  startMatchTimer: () => {
    const { match: current, roomCode } = get();
    if (!current) return;
    soundEngine.unlock();
    if (roomCode) {
      getRoomClient().send({ type: "TIMER_START" });
      return;
    }
    const next = updateMatchTimer(current, startTimer(current.timer));
    persistMatch(next);
    set({ match: next });
  },

  pauseMatchTimer: () => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "TIMER_PAUSE" });
      return;
    }
    const next = updateMatchTimer(current, pauseTimer(current.timer));
    persistMatch(next);
    set({ match: next });
  },

  resetMatchTimer: (seconds) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    if (roomCode) {
      getRoomClient().send({ type: "TIMER_RESET", durationSeconds: seconds });
      return;
    }
    const next = updateMatchTimer(current, resetTimer(current.timer, seconds));
    persistMatch(next);
    set({ match: next });
  },

  tickMatchTimer: (deltaSeconds = 1) => {
    const { match: current, roomCode } = get();
    if (!current) return;
    const { timer, events } = tickTimer(current.timer, deltaSeconds);
    if (events.includes("warning")) {
      soundEngine.play("timerWarning");
    }
    if (events.includes("expired")) {
      soundEngine.play("timerExpired");
    }
    if (roomCode && events.length > 0) {
      getRoomClient().send({ type: "TIMER_TICK", elapsedSeconds: deltaSeconds });
    }
    const next = updateMatchTimer(current, timer, {
      logExtraTurnsStarted: events.includes("expired") && timer.extraTurnsActive,
    });
    set({ match: next });
  },

  toggleMute: () => {
    const nextMuted = !get().soundMuted;
    soundEngine.setMuted(nextMuted);
    set({ soundMuted: nextMuted });
  },

  setVolume: (volume) => {
    const clamped = Math.min(1, Math.max(0, volume));
    soundEngine.setVolume(clamped);
    if (clamped > 0 && get().soundMuted) {
      soundEngine.setMuted(false);
      set({ soundMuted: false, soundVolume: clamped });
      return;
    }
    set({ soundVolume: clamped });
  },

  openEffectPicker: (playerId) => set({ effectPickerPlayerId: playerId }),
  closeEffectPicker: () => set({ effectPickerPlayerId: null }),
  setHistoryOpen: (historyOpen) => set({ historyOpen }),
  setRoomShareOpen: (roomShareOpen) => set({ roomShareOpen }),
  setGroupsModalOpen: (groupsModalOpen) => set({ groupsModalOpen }),

  applyGroupDraft: (draft) => {
    const map: Record<string, string> = {};
    const decksMap: Record<string, PlayerDeck[]> = {};
    for (const p of draft.players) {
      map[p.name.trim().toLowerCase()] = p.groupPlayerId;
      if (p.decks) {
        decksMap[p.groupPlayerId] = p.decks;
      }
    }
    set({
      activeGroupId: draft.groupId,
      activeGroupName: draft.groupName,
      activeGroupEditPin: draft.editPin?.trim() || get().activeGroupEditPin,
      groupPlayerMap: map,
      groupPlayerDecks: decksMap,
      activeSessionId: null,
      activeSessionRound: 1,
      pendingGroupDraft: draft,
      groupsModalOpen: false,
    });
  },

  clearPendingGroupDraft: () => set({ pendingGroupDraft: null }),

  unlinkActiveGroup: () =>
    set({
      activeGroupId: null,
      activeGroupName: null,
      activeGroupEditPin: null,
      groupPlayerMap: {},
      groupPlayerDecks: {},
      activeSessionId: null,
      activeSessionRound: 1,
    }),

  refreshActiveGroupDecks: async () => {
    const groupId = get().activeGroupId;
    if (!groupId) return;
    try {
      const res = await fetch(`/api/groups/${encodeURIComponent(groupId)}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        group?: {
          players?: Array<{ id: string; displayName: string; decks?: PlayerDeck[] }>;
        };
      };
      const decksMap: Record<string, PlayerDeck[]> = {};
      const playerMap: Record<string, string> = { ...get().groupPlayerMap };
      for (const p of data.group?.players ?? []) {
        decksMap[p.id] = p.decks ?? [];
        playerMap[p.displayName.trim().toLowerCase()] = p.id;
      }
      set({ groupPlayerDecks: decksMap, groupPlayerMap: playerMap });
    } catch {
      // Offline — keep cached decks
    }
  },

  addPlayerDeckToActiveGroup: async (groupPlayerId, input) => {
    const groupId = get().activeGroupId;
    if (!groupId) return null;
    const pin = input.editPin?.trim() || get().activeGroupEditPin;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (pin) headers["X-Group-Pin"] = pin;

    try {
      const res = await fetch(
        `/api/groups/${encodeURIComponent(groupId)}/players/${encodeURIComponent(groupPlayerId)}/decks`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            name: input.name.trim(),
            nickname: input.nickname?.trim() || null,
            inks: input.inks,
            isDefault: Boolean(input.isDefault),
          }),
        },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { deck?: PlayerDeck };
      if (!data.deck) return null;
      const prevDecks = get().groupPlayerDecks[groupPlayerId] ?? [];
      const nextDecks = input.isDefault
        ? [data.deck, ...prevDecks.map((d) => ({ ...d, isDefault: false }))]
        : [...prevDecks, data.deck];
      set({
        activeGroupEditPin: pin ?? get().activeGroupEditPin,
        groupPlayerDecks: {
          ...get().groupPlayerDecks,
          [groupPlayerId]: nextDecks,
        },
      });
      return data.deck;
    } catch {
      return null;
    }
  },

  startRematchWithDecks: async (selections, options = {}) => {
    const { match: prevMatch, activeGroupId, lastSaveResult, roomCode } = get();
    if (!prevMatch) return;

    // Ensure session ID exists for multi-round tracking if a group is linked
    let sessionId = prevMatch.sessionId ?? get().activeSessionId;
    const currentRound = prevMatch.sessionRoundNumber ?? get().activeSessionRound ?? 1;

    if (activeGroupId && !sessionId) {
      try {
        const res = await fetch(`/api/groups/${encodeURIComponent(activeGroupId)}/sessions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        if (res.ok) {
          const data = (await res.json()) as { session?: { id: string } };
          sessionId = data.session?.id ?? null;
        }
      } catch {
        // Offline fallback session id
        sessionId = `ses_local_${Date.now()}`;
      }
      if (sessionId) {
        set({
          activeSessionId: sessionId,
          activeSessionRound: currentRound,
          match: {
            ...prevMatch,
            sessionId,
            sessionRoundNumber: currentRound,
          },
        });
      }
    }

    // Auto-save finished match to group if linked and not yet saved
    if (activeGroupId && lastSaveResult === "idle") {
      await get().saveMatchToActiveGroup();
    }

    const selectionMap = new Map(selections.map((s) => [s.playerId, s]));
    const nextRoundNumber = currentRound + 1;

    // Session seating (tableShape, turnDirection, rotations) is preserved once per session!
    const nextConfig: MatchConfig = {
      gameType: prevMatch.gameType ?? "lorcana",
      magicFormat: prevMatch.magicFormat ?? null,
      startingLife: prevMatch.startingLife,
      commanderDamageEnabled: prevMatch.commanderDamageEnabled,
      mode: roomCode ? "multi_device" : "single_device",
      targetLore: prevMatch.targetLore,
      startingPlayerIndex:
        options.startingPlayerIndex !== undefined
          ? options.startingPlayerIndex
          : (prevMatch.startingPlayerIndex + 1) % prevMatch.players.length,
      turnDirection: prevMatch.turnDirection ?? "clockwise",
      tableShape: prevMatch.tableShape ?? "rectangular",
      sessionId: sessionId ?? null,
      sessionRoundNumber: nextRoundNumber,
      timerDurationSeconds: prevMatch.timer.durationSeconds,
      timerWarningSeconds: prevMatch.timer.warningThresholdSeconds,
      extraTurnsEnabled: prevMatch.timer.extraTurnsEnabled,
      extraTurnsMax: prevMatch.timer.extraTurnsMax,
      players: prevMatch.players.map((p) => {
        const chosen = selectionMap.get(p.id);
        return {
          name: p.name,
          inks: chosen ? chosen.inks : p.inks,
          manaColors: chosen?.manaColors ?? p.manaColors,
          rotation: p.rotation,
          groupPlayerId:
            p.groupPlayerId ?? get().groupPlayerMap[p.name.trim().toLowerCase()] ?? null,
          deckId: chosen ? chosen.deckId : (p.deckId ?? null),
          deckName: chosen ? chosen.deckName : (p.deckName ?? null),
          deckNickname: chosen ? (chosen.deckNickname ?? null) : (p.deckNickname ?? null),
        };
      }),
    };

    set({
      activeSessionId: sessionId ?? null,
      activeSessionRound: nextRoundNumber,
      lastSaveResult: "idle",
      sessionSeatingConfigured: true,
    });

    if (roomCode) {
      // Reuse the EXACT SAME session roomCode & QR link!
      const sentViaWs = getRoomClient().send({
        type: "START_NEXT_MATCH",
        config: nextConfig,
      });
      if (!sentViaWs) {
        try {
          const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/next-match`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ config: nextConfig }),
          });
          if (res.ok) {
            const payload = (await res.json()) as {
              roomCode: string;
              state: MatchState;
              connectedCount: number;
              matchNumber?: number;
            };
            set({
              match: payload.state,
              connectedPeers: Math.max(1, payload.connectedCount),
              activeSessionRound: payload.matchNumber ?? nextRoundNumber,
            });
          }
        } catch {
          set({ roomError: "Failed to start next match in session" });
        }
      }
    } else {
      get().startNewMatch(nextConfig);
    }
  },
}));
