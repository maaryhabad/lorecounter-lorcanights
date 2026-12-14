import { create } from "zustand";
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
  setPlayerRotation,
  startTimer,
  tickTimer,
  triggerReminderEffect,
  undo,
  updateMatchTimer,
} from "../../domain/index.ts";
import type {
  AttachEffectInput,
  CatalogCard,
  MatchConfig,
  MatchState,
  SeatRotation,
  TriggerResolutionDecision,
} from "../../domain/types.ts";
import { soundEngine } from "../audio/soundEngine.ts";
import {
  getBundledSeedCatalog,
  loadActiveMatch,
  loadCachedCatalog,
  saveActiveMatch,
  syncCatalogFromApi,
} from "../storage/catalogDb.ts";

export type BoardLayoutMode = "tabletop" | "compact";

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

  hydrate: () => Promise<void>;
  startNewMatch: (config: MatchConfig) => void;
  resumeSavedMatch: () => void;
  exitToSetup: () => void;

  changeLore: (playerId: string, delta: number, reason?: string) => void;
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

  rotateSeat: (playerId: string) => void;
  setLayoutMode: (mode: BoardLayoutMode) => void;

  startMatchTimer: () => void;
  pauseMatchTimer: () => void;
  resetMatchTimer: (seconds?: number) => void;
  tickMatchTimer: (deltaSeconds?: number) => void;

  toggleMute: () => void;
  setVolume: (volume: number) => void;

  openEffectPicker: (playerId: string) => void;
  closeEffectPicker: () => void;
  setHistoryOpen: (open: boolean) => void;
}

const ROTATION_STEPS: readonly SeatRotation[] = [0, 90, 180, 270];

function persistMatch(match: MatchState | null): void {
  void saveActiveMatch(match);
}

export const useMatchStore = create<MatchStoreState>((set, get) => ({
  match: null,
  savedMatch: null,
  catalog: getBundledSeedCatalog(),
  catalogReady: false,
  soundMuted: false,
  soundVolume: 0.7,
  layoutMode: "tabletop",
  effectPickerPlayerId: null,
  historyOpen: false,

  hydrate: async () => {
    const [cachedCatalog, saved] = await Promise.all([loadCachedCatalog(), loadActiveMatch()]);
    set({
      catalog: cachedCatalog.length > 0 ? cachedCatalog : getBundledSeedCatalog(),
      catalogReady: true,
      savedMatch: saved && saved.status !== "finished" ? saved : null,
    });

    // Background ETag-validated sync from Cloudflare Worker API (non-blocking for offline mode)
    const synced = await syncCatalogFromApi();
    if (synced && synced.length > 0) {
      set({ catalog: synced });
    }
  },

  startNewMatch: (config) => {
    soundEngine.unlock();
    const match = createMatch(config);
    persistMatch(match);
    set({
      match,
      savedMatch: null,
      effectPickerPlayerId: null,
      historyOpen: false,
      layoutMode:
        match.players.length === 5 && typeof window !== "undefined" && window.innerWidth < 640
          ? "compact"
          : "tabletop",
    });
  },

  resumeSavedMatch: () => {
    soundEngine.unlock();
    const saved = get().savedMatch;
    if (!saved) return;
    set({ match: saved, savedMatch: null });
  },

  exitToSetup: () => {
    persistMatch(null);
    set({ match: null, savedMatch: null, effectPickerPlayerId: null, historyOpen: false });
  },

  changeLore: (playerId, delta, reason) => {
    const current = get().match;
    if (!current) return;
    soundEngine.unlock();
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

  attachEffectToMatch: (input) => {
    const current = get().match;
    if (!current) return;
    soundEngine.unlock();
    const next = attachEffect(current, input);
    persistMatch(next);
    set({ match: next, effectPickerPlayerId: null });
  },

  removeEffectFromMatch: (effectId) => {
    const current = get().match;
    if (!current) return;
    const next = removeEffect(current, effectId);
    persistMatch(next);
    set({ match: next });
  },

  fireReminderEffect: (effectId) => {
    const current = get().match;
    if (!current) return;
    soundEngine.unlock();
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
    const current = get().match;
    if (!current) return;
    soundEngine.unlock();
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
    const current = get().match;
    if (!current) return;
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
    const current = get().match;
    if (!current) return;
    set({ match: cancelPendingTransition(current) });
  },

  undoAction: () => {
    const current = get().match;
    if (!current) return;
    const next = undo(current);
    persistMatch(next);
    set({ match: next });
  },

  redoAction: () => {
    const current = get().match;
    if (!current) return;
    const next = redo(current);
    persistMatch(next);
    set({ match: next });
  },

  continuePlaying: () => {
    const current = get().match;
    if (!current) return;
    const next = continueAfterVictory(current);
    persistMatch(next);
    set({ match: next });
  },

  finishAndExit: () => {
    const current = get().match;
    if (current) {
      finishMatch(current);
    }
    persistMatch(null);
    set({ match: null, savedMatch: null, effectPickerPlayerId: null, historyOpen: false });
  },

  rotateSeat: (playerId) => {
    const current = get().match;
    if (!current) return;
    const player = current.players.find((p) => p.id === playerId);
    if (!player) return;
    const idx = ROTATION_STEPS.indexOf(player.rotation);
    const nextRot = ROTATION_STEPS[(idx + 1) % ROTATION_STEPS.length] ?? 0;
    const next = setPlayerRotation(current, playerId, nextRot);
    persistMatch(next);
    set({ match: next });
  },

  setLayoutMode: (layoutMode) => set({ layoutMode }),

  startMatchTimer: () => {
    const current = get().match;
    if (!current) return;
    soundEngine.unlock();
    const next = updateMatchTimer(current, startTimer(current.timer));
    persistMatch(next);
    set({ match: next });
  },

  pauseMatchTimer: () => {
    const current = get().match;
    if (!current) return;
    const next = updateMatchTimer(current, pauseTimer(current.timer));
    persistMatch(next);
    set({ match: next });
  },

  resetMatchTimer: (seconds) => {
    const current = get().match;
    if (!current) return;
    const next = updateMatchTimer(current, resetTimer(current.timer, seconds));
    persistMatch(next);
    set({ match: next });
  },

  tickMatchTimer: (deltaSeconds = 1) => {
    const current = get().match;
    if (!current) return;
    const { timer, events } = tickTimer(current.timer, deltaSeconds);
    if (events.includes("warning")) {
      soundEngine.play("timerWarning");
    }
    if (events.includes("expired")) {
      soundEngine.play("timerExpired");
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
}));
