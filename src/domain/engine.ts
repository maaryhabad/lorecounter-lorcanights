import { createId, cryptoRng, type Rng } from "./rng.ts";
import { attachEffectInputSchema, matchConfigSchema } from "./schemas.ts";
import {
  getNextTurnPlayerIndex,
  getTableSeatSlots,
  shuffleArray,
  swapArrayItems,
} from "./seating.ts";
import { advanceExtraTurn, createTimer } from "./timer.ts";
import type {
  ActiveEffect,
  AttachEffectInput,
  LogEntry,
  MatchConfig,
  MatchSnapshot,
  MatchState,
  PendingTrigger,
  Player,
  RoundLoreSnapshot,
  SeatRotation,
  TableShape,
  TargetScope,
  TriggerResolutionDecision,
  TurnDirection,
} from "./types.ts";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
export const DEFAULT_TARGET_LORE = 20;
export const TARGET_LORE_PRESETS = [15, 20, 25, 40] as const;
export const MAGIC_LIFE_PRESETS = [20, 25, 30, 40] as const;
export const MAGIC_POISON_LETHAL = 10;
export const MAGIC_COMMANDER_DAMAGE_LETHAL = 21;

export function isMagicMatch(state: Pick<MatchState, "gameType">): boolean {
  return state.gameType === "magic";
}

export function isPlayerEliminated(
  state: Pick<MatchState, "gameType" | "commanderDamageEnabled">,
  player: Player,
): boolean {
  if (!isMagicMatch(state)) {
    return false;
  }
  if (player.lore <= 0) {
    return true;
  }
  if ((player.poison ?? 0) >= MAGIC_POISON_LETHAL) {
    return true;
  }
  if (state.commanderDamageEnabled && player.commanderDamage) {
    for (const dmg of Object.values(player.commanderDamage)) {
      if (dmg >= MAGIC_COMMANDER_DAMAGE_LETHAL) {
        return true;
      }
    }
  }
  return false;
}

function clonePlayer(p: Player): Player {
  return {
    ...p,
    inks: [...p.inks],
    ...(p.manaColors ? { manaColors: [...p.manaColors] } : {}),
    ...(p.commanderDamage ? { commanderDamage: { ...p.commanderDamage } } : {}),
  };
}

function evaluateMagicVictory(
  state: Pick<
    MatchState,
    "gameType" | "commanderDamageEnabled" | "status" | "winnerId" | "continuedAfterVictory"
  >,
  nextPlayers: readonly Player[],
): { status: MatchState["status"]; winnerId: string | null; justWon: boolean } {
  if (!isMagicMatch(state) || state.status !== "active" || state.continuedAfterVictory) {
    return { status: state.status, winnerId: state.winnerId, justWon: false };
  }
  const alive = nextPlayers.filter((p) => !isPlayerEliminated(state, p));
  if (alive.length === 1 && alive[0]) {
    return { status: "victory", winnerId: alive[0].id, justWon: true };
  }
  return { status: state.status, winnerId: state.winnerId, justWon: false };
}

export function getDefaultSeatRotations(playerCount: number): SeatRotation[] {
  switch (playerCount) {
    case 2:
      return [180, 0];
    case 3:
      return [180, 0, 0];
    case 4:
      return [180, 180, 0, 0];
    case 5:
      return [180, 180, 0, 0, 0];
    default:
      return Array.from({ length: playerCount }, () => 0 as SeatRotation);
  }
}

function captureSnapshot(state: MatchState): MatchSnapshot {
  return {
    players: state.players.map(clonePlayer),
    activePlayerIndex: state.activePlayerIndex,
    startingPlayerIndex: state.startingPlayerIndex,
    turnDirection: state.turnDirection ?? "clockwise",
    tableShape: state.tableShape ?? "rectangular",
    turnNumber: state.turnNumber,
    roundNumber: state.roundNumber,
    activeEffects: state.activeEffects.map((e) => ({ ...e })),
    pendingTransition: state.pendingTransition
      ? {
          ...state.pendingTransition,
          triggers: state.pendingTransition.triggers.map((t) => ({
            ...t,
            affectedPlayerIds: [...t.affectedPlayerIds],
          })),
        }
      : null,
    log: state.log.map((l) => ({ ...l })),
    roundHistory: state.roundHistory.map((r) => ({
      roundNumber: r.roundNumber,
      loreByPlayerId: { ...r.loreByPlayerId },
    })),
    status: state.status,
    winnerId: state.winnerId,
    continuedAfterVictory: state.continuedAfterVictory,
    finishedAt: state.finishedAt,
    timer: { ...state.timer },
  };
}

function withUndoCheckpoint(state: MatchState, next: MatchSnapshot): MatchState {
  const prevSnapshot = captureSnapshot(state);
  return {
    ...state,
    ...next,
    past: [...state.past, prevSnapshot],
    future: [],
  };
}

function makeRoundSnapshot(roundNumber: number, players: Player[]): RoundLoreSnapshot {
  const loreByPlayerId: Record<string, number> = {};
  for (const player of players) {
    loreByPlayerId[player.id] = player.lore;
  }
  return { roundNumber, loreByPlayerId };
}

function upsertRoundSnapshot(
  history: RoundLoreSnapshot[],
  roundNumber: number,
  players: Player[],
): RoundLoreSnapshot[] {
  const snapshot = makeRoundSnapshot(roundNumber, players);
  const idx = history.findIndex((entry) => entry.roundNumber === roundNumber);
  if (idx === -1) {
    return [...history, snapshot];
  }
  return history.map((entry, i) => (i === idx ? snapshot : entry));
}

export function resolveAffectedPlayerIds(
  players: readonly Player[],
  sourcePlayerId: string,
  targetScope: TargetScope,
  targetPlayerId: string | null,
): string[] {
  switch (targetScope) {
    case "OWNER":
      return players.some((p) => p.id === sourcePlayerId) ? [sourcePlayerId] : [];
    case "SPECIFIC_PLAYER":
      if (targetPlayerId && players.some((p) => p.id === targetPlayerId)) {
        return [targetPlayerId];
      }
      return players.some((p) => p.id === sourcePlayerId) ? [sourcePlayerId] : [];
    case "ALL_OPPONENTS":
      return players.filter((p) => p.id !== sourcePlayerId).map((p) => p.id);
    case "ALL_PLAYERS":
      return players.map((p) => p.id);
  }
}

export function createMatch(
  rawConfig: MatchConfig,
  rng: Rng = cryptoRng,
  nowIso?: string,
): MatchState {
  const parsed = matchConfigSchema.parse(rawConfig);
  const timestamp = nowIso ?? parsed.startedAt ?? new Date().toISOString();
  const defaultRotations = getDefaultSeatRotations(parsed.players.length);
  const isMagic = parsed.gameType === "magic";
  const startingLife = isMagic ? (parsed.startingLife ?? parsed.targetLore ?? 20) : 0;
  const resolvedMagicFormat = isMagic
    ? (parsed.magicFormat ??
      (startingLife === 40
        ? "commander"
        : startingLife === 25
          ? "brawl"
          : startingLife === 30
            ? "two_headed_giant"
            : startingLife === 20
              ? "standard"
              : "custom"))
    : null;
  const commanderDamageEnabled = isMagic
    ? (parsed.commanderDamageEnabled ?? resolvedMagicFormat === "commander")
    : false;

  const players: Player[] = parsed.players.map((p, index) => ({
    id: p.id ?? createId(`p${index + 1}`, rng),
    name: p.name.trim(),
    inks: [...p.inks],
    ...(isMagic
      ? {
          manaColors: [...(p.manaColors ?? [])],
          poison: 0,
          commanderDamage: {},
          isMonarch: false,
        }
      : {}),
    lore: isMagic ? startingLife : 0,
    seatOrder: index,
    rotation: p.rotation ?? defaultRotations[index] ?? 0,
    groupPlayerId: p.groupPlayerId ?? null,
    deckId: p.deckId ?? null,
    deckName: p.deckName ?? null,
    deckNickname: p.deckNickname ?? null,
  }));

  const startingPlayerIndex =
    parsed.startingPlayerIndex !== undefined &&
    parsed.startingPlayerIndex >= 0 &&
    parsed.startingPlayerIndex < players.length
      ? parsed.startingPlayerIndex
      : 0;

  const startingPlayer = players[startingPlayerIndex];

  const initialLog: LogEntry[] = [
    {
      id: createId("log", rng),
      timestamp,
      turnNumber: 1,
      roundNumber: 1,
      type: "MATCH_STARTED",
      playerId: startingPlayer?.id ?? null,
      reason: startingPlayer ? `${startingPlayer.name} starts` : undefined,
    },
  ];

  return {
    id: parsed.id ?? createId("match", rng),
    gameType: parsed.gameType,
    ...(isMagic
      ? {
          magicFormat: resolvedMagicFormat,
          startingLife,
          commanderDamageEnabled,
        }
      : {}),
    mode: parsed.mode,
    targetLore: isMagic ? startingLife : parsed.targetLore,
    startedAt: timestamp,
    sessionId: parsed.sessionId ?? null,
    sessionRoundNumber: parsed.sessionRoundNumber ?? null,
    players,
    activePlayerIndex: startingPlayerIndex,
    startingPlayerIndex,
    turnDirection: parsed.turnDirection ?? "clockwise",
    tableShape: parsed.tableShape ?? "rectangular",
    turnNumber: 1,
    roundNumber: 1,
    activeEffects: [],
    pendingTransition: null,
    log: initialLog,
    roundHistory: [makeRoundSnapshot(1, players)],
    status: "active",
    winnerId: null,
    continuedAfterVictory: false,
    finishedAt: null,
    timer: createTimer({
      durationSeconds: parsed.timerDurationSeconds,
      warningThresholdSeconds: parsed.timerWarningSeconds,
      extraTurnsEnabled: parsed.extraTurnsEnabled,
      extraTurnsMax: parsed.extraTurnsMax,
    }),
    past: [],
    future: [],
  };
}

export function getActivePlayer(state: MatchState): Player {
  const active = state.players[state.activePlayerIndex];
  if (!active) {
    throw new Error(`Invalid activePlayerIndex: ${state.activePlayerIndex}`);
  }
  return active;
}

export function getPlayerById(state: MatchState, playerId: string): Player | undefined {
  return state.players.find((p) => p.id === playerId);
}

export function adjustLore(
  state: MatchState,
  playerId: string,
  delta: number,
  options: { reason?: string; effectTitle?: string; nowIso?: string; rng?: Rng } = {},
): MatchState {
  if (!Number.isInteger(delta) || delta === 0) {
    return state;
  }

  const target = state.players.find((p) => p.id === playerId);
  if (!target) {
    throw new Error(`Player not found: ${playerId}`);
  }

  const isMagic = isMagicMatch(state);
  const nextLore = isMagic
    ? Math.max(-999, Math.min(9999, target.lore + delta))
    : Math.max(0, target.lore + delta);
  const appliedDelta = nextLore - target.lore;
  if (appliedDelta === 0) {
    return state;
  }

  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();

  const nextPlayers = state.players.map((p) =>
    p.id === playerId ? { ...clonePlayer(p), lore: nextLore } : clonePlayer(p),
  );

  const nextLog: LogEntry[] = [
    ...state.log,
    {
      id: createId("log", rng),
      timestamp,
      turnNumber: state.turnNumber,
      roundNumber: state.roundNumber,
      type: "LORE_CHANGE",
      playerId,
      loreDelta: appliedDelta,
      effectTitle: options.effectTitle,
      reason: options.reason,
    },
  ];

  let nextStatus = state.status;
  let nextWinnerId = state.winnerId;

  if (isMagic) {
    const magicResult = evaluateMagicVictory(state, nextPlayers);
    if (magicResult.justWon && magicResult.winnerId) {
      nextStatus = magicResult.status;
      nextWinnerId = magicResult.winnerId;
      const winner = nextPlayers.find((p) => p.id === magicResult.winnerId);
      nextLog.push({
        id: createId("log", rng),
        timestamp,
        turnNumber: state.turnNumber,
        roundNumber: state.roundNumber,
        type: "VICTORY_REACHED",
        playerId: magicResult.winnerId,
        reason: `${winner?.name ?? ""} won the match`,
      });
    }
  } else if (
    nextLore >= state.targetLore &&
    state.status === "active" &&
    !state.continuedAfterVictory
  ) {
    nextStatus = "victory";
    nextWinnerId = playerId;
    nextLog.push({
      id: createId("log", rng),
      timestamp,
      turnNumber: state.turnNumber,
      roundNumber: state.roundNumber,
      type: "VICTORY_REACHED",
      playerId,
      reason: `${target.name} reached ${nextLore} Lore`,
    });
  }

  const nextSnapshot: MatchSnapshot = {
    ...captureSnapshot(state),
    players: nextPlayers,
    log: nextLog,
    roundHistory: upsertRoundSnapshot(state.roundHistory, state.roundNumber, nextPlayers),
    status: nextStatus,
    winnerId: nextWinnerId,
  };

  return withUndoCheckpoint(state, nextSnapshot);
}

export function adjustPoison(
  state: MatchState,
  playerId: string,
  delta: number,
  options: { nowIso?: string; rng?: Rng } = {},
): MatchState {
  if (!isMagicMatch(state) || !Number.isInteger(delta) || delta === 0) {
    return state;
  }

  const target = state.players.find((p) => p.id === playerId);
  if (!target) {
    throw new Error(`Player not found: ${playerId}`);
  }

  const currentPoison = target.poison ?? 0;
  const nextPoison = Math.max(0, Math.min(99, currentPoison + delta));
  const appliedDelta = nextPoison - currentPoison;
  if (appliedDelta === 0) {
    return state;
  }

  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();

  const nextPlayers = state.players.map((p) =>
    p.id === playerId ? { ...clonePlayer(p), poison: nextPoison } : clonePlayer(p),
  );

  const nextLog: LogEntry[] = [
    ...state.log,
    {
      id: createId("log", rng),
      timestamp,
      turnNumber: state.turnNumber,
      roundNumber: state.roundNumber,
      type: "POISON_CHANGE",
      playerId,
      loreDelta: appliedDelta,
      reason: `${nextPoison}/${MAGIC_POISON_LETHAL}`,
    },
  ];

  let nextStatus = state.status;
  let nextWinnerId = state.winnerId;
  const magicResult = evaluateMagicVictory(state, nextPlayers);
  if (magicResult.justWon && magicResult.winnerId) {
    nextStatus = magicResult.status;
    nextWinnerId = magicResult.winnerId;
    const winner = nextPlayers.find((p) => p.id === magicResult.winnerId);
    nextLog.push({
      id: createId("log", rng),
      timestamp,
      turnNumber: state.turnNumber,
      roundNumber: state.roundNumber,
      type: "VICTORY_REACHED",
      playerId: magicResult.winnerId,
      reason: `${winner?.name ?? ""} won the match`,
    });
  }

  const nextSnapshot: MatchSnapshot = {
    ...captureSnapshot(state),
    players: nextPlayers,
    log: nextLog,
    status: nextStatus,
    winnerId: nextWinnerId,
  };

  return withUndoCheckpoint(state, nextSnapshot);
}

export function adjustCommanderDamage(
  state: MatchState,
  targetPlayerId: string,
  sourcePlayerId: string,
  delta: number,
  options: { alsoAdjustLife?: boolean; nowIso?: string; rng?: Rng } = {},
): MatchState {
  if (!isMagicMatch(state) || !Number.isInteger(delta) || delta === 0) {
    return state;
  }
  if (targetPlayerId === sourcePlayerId) {
    return state;
  }

  const target = state.players.find((p) => p.id === targetPlayerId);
  const source = state.players.find((p) => p.id === sourcePlayerId);
  if (!target || !source) {
    throw new Error(`Player not found: ${!target ? targetPlayerId : sourcePlayerId}`);
  }

  const currentDamage = target.commanderDamage?.[sourcePlayerId] ?? 0;
  const nextDamage = Math.max(0, Math.min(999, currentDamage + delta));
  const appliedDelta = nextDamage - currentDamage;
  if (appliedDelta === 0) {
    return state;
  }

  const alsoAdjustLife = options.alsoAdjustLife ?? true;
  const nextLife = alsoAdjustLife
    ? Math.max(-999, Math.min(9999, target.lore - appliedDelta))
    : target.lore;

  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();

  const nextPlayers = state.players.map((p) => {
    if (p.id !== targetPlayerId) return clonePlayer(p);
    const cloned = clonePlayer(p);
    return {
      ...cloned,
      lore: nextLife,
      commanderDamage: {
        ...(cloned.commanderDamage ?? {}),
        [sourcePlayerId]: nextDamage,
      },
    };
  });

  const nextLog: LogEntry[] = [
    ...state.log,
    {
      id: createId("log", rng),
      timestamp,
      turnNumber: state.turnNumber,
      roundNumber: state.roundNumber,
      type: "COMMANDER_DAMAGE",
      playerId: targetPlayerId,
      loreDelta: appliedDelta,
      effectTitle: source.name,
      reason: `${nextDamage}/${MAGIC_COMMANDER_DAMAGE_LETHAL}`,
    },
  ];

  let nextStatus = state.status;
  let nextWinnerId = state.winnerId;
  const magicResult = evaluateMagicVictory(state, nextPlayers);
  if (magicResult.justWon && magicResult.winnerId) {
    nextStatus = magicResult.status;
    nextWinnerId = magicResult.winnerId;
    const winner = nextPlayers.find((p) => p.id === magicResult.winnerId);
    nextLog.push({
      id: createId("log", rng),
      timestamp,
      turnNumber: state.turnNumber,
      roundNumber: state.roundNumber,
      type: "VICTORY_REACHED",
      playerId: magicResult.winnerId,
      reason: `${winner?.name ?? ""} won the match`,
    });
  }

  const nextSnapshot: MatchSnapshot = {
    ...captureSnapshot(state),
    players: nextPlayers,
    log: nextLog,
    roundHistory: upsertRoundSnapshot(state.roundHistory, state.roundNumber, nextPlayers),
    status: nextStatus,
    winnerId: nextWinnerId,
  };

  return withUndoCheckpoint(state, nextSnapshot);
}

export function toggleMonarch(
  state: MatchState,
  playerId: string,
  options: { nowIso?: string; rng?: Rng } = {},
): MatchState {
  if (!isMagicMatch(state)) {
    return state;
  }
  const target = state.players.find((p) => p.id === playerId);
  if (!target) {
    throw new Error(`Player not found: ${playerId}`);
  }

  const willBeMonarch = !target.isMonarch;
  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();

  const nextPlayers = state.players.map((p) => ({
    ...clonePlayer(p),
    isMonarch: p.id === playerId ? willBeMonarch : false,
  }));

  const nextSnapshot: MatchSnapshot = {
    ...captureSnapshot(state),
    players: nextPlayers,
    log: [
      ...state.log,
      {
        id: createId("log", rng),
        timestamp,
        turnNumber: state.turnNumber,
        roundNumber: state.roundNumber,
        type: "MONARCH_CHANGED",
        playerId,
        reason: willBeMonarch ? `${target.name}` : undefined,
      },
    ],
  };

  return withUndoCheckpoint(state, nextSnapshot);
}

export function attachEffect(
  state: MatchState,
  rawInput: AttachEffectInput,
  options: { nowIso?: string; rng?: Rng } = {},
): MatchState {
  const input = attachEffectInputSchema.parse(rawInput);
  const sourcePlayer = state.players.find((p) => p.id === input.sourcePlayerId);
  if (!sourcePlayer) {
    throw new Error(`Source player not found: ${input.sourcePlayerId}`);
  }
  if (
    input.targetScope === "SPECIFIC_PLAYER" &&
    input.targetPlayerId &&
    !state.players.some((p) => p.id === input.targetPlayerId)
  ) {
    throw new Error(`Target player not found: ${input.targetPlayerId}`);
  }

  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();

  const effect: ActiveEffect = {
    id: input.id ?? createId("eff", rng),
    cardId: input.cardId ?? null,
    title: input.title,
    description: input.description,
    sourcePlayerId: input.sourcePlayerId,
    targetScope: input.targetScope,
    targetPlayerId: input.targetPlayerId ?? null,
    triggerPhase: input.triggerPhase,
    durationType: input.durationType,
    effectKind: input.effectKind,
    loreDelta: input.loreDelta,
    appliedOnTurn: state.turnNumber,
    appliedOnRound: state.roundNumber,
  };

  const nextSnapshot: MatchSnapshot = {
    ...captureSnapshot(state),
    activeEffects: [...state.activeEffects, effect],
    log: [
      ...state.log,
      {
        id: createId("log", rng),
        timestamp,
        turnNumber: state.turnNumber,
        roundNumber: state.roundNumber,
        type: "EFFECT_ATTACHED",
        playerId: input.sourcePlayerId,
        effectTitle: effect.title,
        reason: effect.description || undefined,
      },
    ],
  };

  return withUndoCheckpoint(state, nextSnapshot);
}

export function removeEffect(
  state: MatchState,
  effectId: string,
  options: { reason?: string; nowIso?: string; rng?: Rng } = {},
): MatchState {
  const existing = state.activeEffects.find((e) => e.id === effectId);
  if (!existing) {
    return state;
  }

  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();

  const nextSnapshot: MatchSnapshot = {
    ...captureSnapshot(state),
    activeEffects: state.activeEffects.filter((e) => e.id !== effectId),
    log: [
      ...state.log,
      {
        id: createId("log", rng),
        timestamp,
        turnNumber: state.turnNumber,
        roundNumber: state.roundNumber,
        type: "EFFECT_REMOVED",
        playerId: existing.sourcePlayerId,
        effectTitle: existing.title,
        reason: options.reason,
      },
    ],
  };

  return withUndoCheckpoint(state, nextSnapshot);
}

export function triggerReminderEffect(
  state: MatchState,
  effectId: string,
  options: { nowIso?: string; rng?: Rng } = {},
): MatchState {
  const effect = state.activeEffects.find((e) => e.id === effectId);
  if (!effect) {
    return state;
  }

  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();
  const affectedIds = resolveAffectedPlayerIds(
    state.players,
    effect.sourcePlayerId,
    effect.targetScope,
    effect.targetPlayerId,
  );

  const isMagic = isMagicMatch(state);
  let nextPlayers = state.players.map(clonePlayer);
  const newLogs: LogEntry[] = [];
  let nextStatus = state.status;
  let nextWinnerId = state.winnerId;

  if (effect.loreDelta !== 0) {
    for (const pid of affectedIds) {
      const player = nextPlayers.find((p) => p.id === pid);
      if (!player) continue;
      const nextLore = isMagic
        ? Math.max(-999, Math.min(9999, player.lore + effect.loreDelta))
        : Math.max(0, player.lore + effect.loreDelta);
      const appliedDelta = nextLore - player.lore;
      nextPlayers = nextPlayers.map((p) => (p.id === pid ? { ...p, lore: nextLore } : p));
      newLogs.push({
        id: createId("log", rng),
        timestamp,
        turnNumber: state.turnNumber,
        roundNumber: state.roundNumber,
        type: "EFFECT_TRIGGERED",
        playerId: pid,
        loreDelta: appliedDelta,
        effectTitle: effect.title,
        reason: effect.description || undefined,
      });

      if (
        !isMagic &&
        nextLore >= state.targetLore &&
        nextStatus === "active" &&
        !state.continuedAfterVictory
      ) {
        nextStatus = "victory";
        nextWinnerId = pid;
        newLogs.push({
          id: createId("log", rng),
          timestamp,
          turnNumber: state.turnNumber,
          roundNumber: state.roundNumber,
          type: "VICTORY_REACHED",
          playerId: pid,
          reason: `${player.name} reached ${nextLore} Lore`,
        });
      }
    }

    if (isMagic) {
      const magicResult = evaluateMagicVictory(
        { ...state, status: nextStatus, winnerId: nextWinnerId },
        nextPlayers,
      );
      if (magicResult.justWon && magicResult.winnerId) {
        nextStatus = magicResult.status;
        nextWinnerId = magicResult.winnerId;
        const winner = nextPlayers.find((p) => p.id === magicResult.winnerId);
        newLogs.push({
          id: createId("log", rng),
          timestamp,
          turnNumber: state.turnNumber,
          roundNumber: state.roundNumber,
          type: "VICTORY_REACHED",
          playerId: magicResult.winnerId,
          reason: `${winner?.name ?? ""} won the match`,
        });
      }
    }
  } else {
    newLogs.push({
      id: createId("log", rng),
      timestamp,
      turnNumber: state.turnNumber,
      roundNumber: state.roundNumber,
      type: "EFFECT_TRIGGERED",
      playerId: effect.sourcePlayerId,
      effectTitle: effect.title,
      reason: effect.description || undefined,
    });
  }

  const nextSnapshot: MatchSnapshot = {
    ...captureSnapshot(state),
    players: nextPlayers,
    log: [...state.log, ...newLogs],
    roundHistory: upsertRoundSnapshot(state.roundHistory, state.roundNumber, nextPlayers),
    status: nextStatus,
    winnerId: nextWinnerId,
  };

  return withUndoCheckpoint(state, nextSnapshot);
}

export function collectTransitionTriggers(
  state: MatchState,
  outgoingPlayerId: string,
  incomingPlayerId: string,
): PendingTrigger[] {
  const triggers: PendingTrigger[] = [];

  for (const effect of state.activeEffects) {
    if (effect.triggerPhase === "END_OF_TURN" && effect.sourcePlayerId === outgoingPlayerId) {
      triggers.push({
        effectId: effect.id,
        cardId: effect.cardId,
        title: effect.title,
        description: effect.description,
        triggerPhase: "END_OF_TURN",
        effectKind: effect.effectKind,
        sourcePlayerId: effect.sourcePlayerId,
        affectedPlayerIds: resolveAffectedPlayerIds(
          state.players,
          effect.sourcePlayerId,
          effect.targetScope,
          effect.targetPlayerId,
        ),
        loreDelta: effect.loreDelta,
      });
    }
  }

  for (const effect of state.activeEffects) {
    if (effect.triggerPhase === "START_OF_TURN" && effect.sourcePlayerId === incomingPlayerId) {
      // Effects expiring at the start of incoming player's turn (e.g. UNTIL_NEXT_TURN / FULL_ROUND)
      // expire before/on their turn start rather than triggering again unless persistent or still active.
      if (
        shouldEffectExpireOnTurnAdvance(
          effect,
          state.turnNumber,
          state.players.length,
          incomingPlayerId,
        )
      ) {
        continue;
      }
      triggers.push({
        effectId: effect.id,
        cardId: effect.cardId,
        title: effect.title,
        description: effect.description,
        triggerPhase: "START_OF_TURN",
        effectKind: effect.effectKind,
        sourcePlayerId: effect.sourcePlayerId,
        affectedPlayerIds: resolveAffectedPlayerIds(
          state.players,
          effect.sourcePlayerId,
          effect.targetScope,
          effect.targetPlayerId,
        ),
        loreDelta: effect.loreDelta,
      });
    }
  }

  return triggers;
}

function shouldEffectExpireOnTurnAdvance(
  effect: ActiveEffect,
  currentTurnNumber: number,
  playerCount: number,
  incomingPlayerId: string,
): boolean {
  switch (effect.durationType) {
    case "THIS_TURN":
      return true;
    case "UNTIL_NEXT_TURN":
      return (
        effect.sourcePlayerId === incomingPlayerId && currentTurnNumber >= effect.appliedOnTurn
      );
    case "FULL_ROUND":
      return (
        effect.sourcePlayerId === incomingPlayerId &&
        currentTurnNumber + 1 - effect.appliedOnTurn >= playerCount
      );
    case "PERSISTENT":
    case "EVENT_REMINDER":
      return false;
  }
}

function finalizeTurnAdvance(
  state: MatchState,
  incomingPlayerIndex: number,
  decisions: readonly TriggerResolutionDecision[],
  options: { nowIso?: string; rng?: Rng } = {},
): MatchState {
  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();
  const incomingPlayer = state.players[incomingPlayerIndex];
  if (!incomingPlayer) {
    throw new Error(`Invalid incomingPlayerIndex: ${incomingPlayerIndex}`);
  }

  const decisionMap = new Map<string, TriggerResolutionDecision["action"]>();
  for (const d of decisions) {
    decisionMap.set(d.effectId, d.action);
  }

  const triggers = state.pendingTransition?.triggers ?? [];
  const isMagic = isMagicMatch(state);
  let nextPlayers = state.players.map(clonePlayer);
  const newLogs: LogEntry[] = [];
  const banishedIds = new Set<string>();
  let nextStatus = state.status;
  let nextWinnerId = state.winnerId;

  const nextTurnNumber = state.turnNumber + 1;
  const wrapsRound = incomingPlayerIndex === state.startingPlayerIndex;
  const nextRoundNumber = wrapsRound ? state.roundNumber + 1 : state.roundNumber;

  for (const trigger of triggers) {
    const action = decisionMap.get(trigger.effectId) ?? "skip";
    const logTurn = trigger.triggerPhase === "END_OF_TURN" ? state.turnNumber : nextTurnNumber;
    const logRound = trigger.triggerPhase === "END_OF_TURN" ? state.roundNumber : nextRoundNumber;

    if (action === "banish") {
      banishedIds.add(trigger.effectId);
      newLogs.push({
        id: createId("log", rng),
        timestamp,
        turnNumber: logTurn,
        roundNumber: logRound,
        type: "EFFECT_REMOVED",
        playerId: trigger.sourcePlayerId,
        effectTitle: trigger.title,
        reason: "Banished during trigger resolution",
      });
      continue;
    }

    if (action === "apply") {
      if (trigger.loreDelta !== 0) {
        for (const pid of trigger.affectedPlayerIds) {
          const player = nextPlayers.find((p) => p.id === pid);
          if (!player) continue;
          const nextLore = isMagic
            ? Math.max(-999, Math.min(9999, player.lore + trigger.loreDelta))
            : Math.max(0, player.lore + trigger.loreDelta);
          const appliedDelta = nextLore - player.lore;
          nextPlayers = nextPlayers.map((p) => (p.id === pid ? { ...p, lore: nextLore } : p));
          newLogs.push({
            id: createId("log", rng),
            timestamp,
            turnNumber: logTurn,
            roundNumber: logRound,
            type: "EFFECT_TRIGGERED",
            playerId: pid,
            loreDelta: appliedDelta,
            effectTitle: trigger.title,
            reason: trigger.description || undefined,
          });

          if (
            !isMagic &&
            nextLore >= state.targetLore &&
            nextStatus === "active" &&
            !state.continuedAfterVictory
          ) {
            nextStatus = "victory";
            nextWinnerId = pid;
            newLogs.push({
              id: createId("log", rng),
              timestamp,
              turnNumber: logTurn,
              roundNumber: logRound,
              type: "VICTORY_REACHED",
              playerId: pid,
              reason: `${player.name} reached ${nextLore} Lore`,
            });
          }
        }

        if (isMagic) {
          const magicResult = evaluateMagicVictory(
            { ...state, status: nextStatus, winnerId: nextWinnerId },
            nextPlayers,
          );
          if (magicResult.justWon && magicResult.winnerId) {
            nextStatus = magicResult.status;
            nextWinnerId = magicResult.winnerId;
            const winner = nextPlayers.find((p) => p.id === magicResult.winnerId);
            newLogs.push({
              id: createId("log", rng),
              timestamp,
              turnNumber: logTurn,
              roundNumber: logRound,
              type: "VICTORY_REACHED",
              playerId: magicResult.winnerId,
              reason: `${winner?.name ?? ""} won the match`,
            });
          }
        }
      } else {
        newLogs.push({
          id: createId("log", rng),
          timestamp,
          turnNumber: logTurn,
          roundNumber: logRound,
          type: "EFFECT_TRIGGERED",
          playerId: trigger.sourcePlayerId,
          effectTitle: trigger.title,
          reason: trigger.description || undefined,
        });
      }
    }
  }

  const remainingEffects: ActiveEffect[] = [];
  for (const effect of state.activeEffects) {
    if (banishedIds.has(effect.id)) {
      continue;
    }
    if (
      shouldEffectExpireOnTurnAdvance(
        effect,
        state.turnNumber,
        state.players.length,
        incomingPlayer.id,
      )
    ) {
      newLogs.push({
        id: createId("log", rng),
        timestamp,
        turnNumber: nextTurnNumber,
        roundNumber: nextRoundNumber,
        type: "EFFECT_EXPIRED",
        playerId: effect.sourcePlayerId,
        effectTitle: effect.title,
      });
      continue;
    }
    remainingEffects.push({ ...effect });
  }

  const extraTurnResult = advanceExtraTurn(state.timer);

  newLogs.push({
    id: createId("log", rng),
    timestamp,
    turnNumber: nextTurnNumber,
    roundNumber: nextRoundNumber,
    type: "TURN_CHANGED",
    playerId: incomingPlayer.id,
    reason: extraTurnResult.timer.extraTurnsActive
      ? `Extra Turn ${extraTurnResult.timer.currentExtraTurn}/${extraTurnResult.timer.extraTurnsMax}`
      : undefined,
  });

  let nextRoundHistory = upsertRoundSnapshot(state.roundHistory, state.roundNumber, nextPlayers);
  if (wrapsRound) {
    nextRoundHistory = upsertRoundSnapshot(nextRoundHistory, nextRoundNumber, nextPlayers);
  }

  const nextSnapshot: MatchSnapshot = {
    ...captureSnapshot(state),
    players: nextPlayers,
    activePlayerIndex: incomingPlayerIndex,
    turnNumber: nextTurnNumber,
    roundNumber: nextRoundNumber,
    activeEffects: remainingEffects,
    pendingTransition: null,
    log: [...state.log, ...newLogs],
    roundHistory: nextRoundHistory,
    status: nextStatus,
    winnerId: nextWinnerId,
    timer: extraTurnResult.timer,
  };

  return withUndoCheckpoint(state, nextSnapshot);
}

export function beginTurnTransition(
  state: MatchState,
  options: { nowIso?: string; rng?: Rng } = {},
): { state: MatchState; hasPendingTriggers: boolean } {
  const outgoingPlayer = getActivePlayer(state);
  const direction = state.turnDirection ?? "clockwise";
  let incomingPlayerIndex = getNextTurnPlayerIndex(
    state.activePlayerIndex,
    state.players.length,
    direction,
  );
  if (isMagicMatch(state)) {
    for (let step = 0; step < state.players.length; step++) {
      const candidate = state.players[incomingPlayerIndex];
      if (candidate && !isPlayerEliminated(state, candidate)) {
        break;
      }
      incomingPlayerIndex = getNextTurnPlayerIndex(
        incomingPlayerIndex,
        state.players.length,
        direction,
      );
    }
  }
  const incomingPlayer = state.players[incomingPlayerIndex];
  if (!incomingPlayer) {
    throw new Error(`Invalid incomingPlayerIndex: ${incomingPlayerIndex}`);
  }

  const triggers = collectTransitionTriggers(state, outgoingPlayer.id, incomingPlayer.id);
  if (triggers.length === 0) {
    return {
      state: finalizeTurnAdvance(state, incomingPlayerIndex, [], options),
      hasPendingTriggers: false,
    };
  }

  return {
    state: {
      ...state,
      pendingTransition: {
        outgoingPlayerId: outgoingPlayer.id,
        incomingPlayerId: incomingPlayer.id,
        incomingPlayerIndex,
        triggers,
      },
    },
    hasPendingTriggers: true,
  };
}

export function resolvePendingTriggers(
  state: MatchState,
  decisions: readonly TriggerResolutionDecision[],
  options: { nowIso?: string; rng?: Rng } = {},
): MatchState {
  if (!state.pendingTransition) {
    return state;
  }
  return finalizeTurnAdvance(
    state,
    state.pendingTransition.incomingPlayerIndex,
    decisions,
    options,
  );
}

export function cancelPendingTransition(state: MatchState): MatchState {
  if (!state.pendingTransition) {
    return state;
  }
  return {
    ...state,
    pendingTransition: null,
  };
}

export function undo(state: MatchState): MatchState {
  if (state.past.length === 0) {
    return state;
  }
  const previous = state.past[state.past.length - 1];
  if (!previous) {
    return state;
  }
  const currentSnapshot = captureSnapshot(state);
  return {
    ...state,
    ...previous,
    pendingTransition: null,
    past: state.past.slice(0, -1),
    future: [currentSnapshot, ...state.future],
  };
}

export function redo(state: MatchState): MatchState {
  if (state.future.length === 0) {
    return state;
  }
  const next = state.future[0];
  if (!next) {
    return state;
  }
  const currentSnapshot = captureSnapshot(state);
  return {
    ...state,
    ...next,
    pendingTransition: null,
    past: [...state.past, currentSnapshot],
    future: state.future.slice(1),
  };
}

export function continueAfterVictory(
  state: MatchState,
  options: { nowIso?: string; rng?: Rng } = {},
): MatchState {
  if (state.status !== "victory") {
    return state;
  }
  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();

  const nextSnapshot: MatchSnapshot = {
    ...captureSnapshot(state),
    status: "active",
    continuedAfterVictory: true,
    log: [
      ...state.log,
      {
        id: createId("log", rng),
        timestamp,
        turnNumber: state.turnNumber,
        roundNumber: state.roundNumber,
        type: "MATCH_CONTINUED",
        playerId: state.winnerId,
      },
    ],
  };
  return withUndoCheckpoint(state, nextSnapshot);
}

export function finishMatch(
  state: MatchState,
  options: { nowIso?: string; rng?: Rng } = {},
): MatchState {
  if (state.status === "finished") {
    return state;
  }
  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();

  const candidates = isMagicMatch(state)
    ? (() => {
        const alive = state.players.filter((p) => !isPlayerEliminated(state, p));
        return alive.length > 0 ? alive : state.players;
      })()
    : state.players;
  const sortedByLore = [...candidates].sort((a, b) => b.lore - a.lore);
  const resolvedWinnerId = state.winnerId ?? sortedByLore[0]?.id ?? null;

  const nextSnapshot: MatchSnapshot = {
    ...captureSnapshot(state),
    status: "finished",
    winnerId: resolvedWinnerId,
    finishedAt: timestamp,
    pendingTransition: null,
    log: [
      ...state.log,
      {
        id: createId("log", rng),
        timestamp,
        turnNumber: state.turnNumber,
        roundNumber: state.roundNumber,
        type: "MATCH_FINISHED",
        playerId: resolvedWinnerId,
      },
    ],
  };

  return withUndoCheckpoint(state, nextSnapshot);
}

export function setPlayerRotation(
  state: MatchState,
  playerId: string,
  rotation: SeatRotation,
): MatchState {
  return {
    ...state,
    players: state.players.map((p) => (p.id === playerId ? { ...p, rotation } : p)),
  };
}

function reapplySeatIndicesAndRotations(
  state: MatchState,
  reorderedPlayers: Player[],
  applyDefaultRotations: boolean,
  shapeOverride?: TableShape,
): MatchState {
  const activePlayerId = state.players[state.activePlayerIndex]?.id;
  const startingPlayerId = state.players[state.startingPlayerIndex]?.id;
  const shape = shapeOverride ?? state.tableShape ?? "rectangular";
  const slots = getTableSeatSlots(reorderedPlayers.length, shape);

  const normalizedPlayers = reorderedPlayers.map((player, index) => ({
    ...player,
    seatOrder: index,
    rotation: applyDefaultRotations
      ? (slots[index]?.defaultRotation ?? player.rotation)
      : player.rotation,
  }));

  const nextActiveIndex = Math.max(
    0,
    normalizedPlayers.findIndex((p) => p.id === activePlayerId),
  );
  const nextStartingIndex = Math.max(
    0,
    normalizedPlayers.findIndex((p) => p.id === startingPlayerId),
  );

  return {
    ...state,
    tableShape: shape,
    players: normalizedPlayers,
    activePlayerIndex: nextActiveIndex,
    startingPlayerIndex: nextStartingIndex,
  };
}

export function swapMatchSeats(
  state: MatchState,
  indexA: number,
  indexB: number,
  applyDefaultRotations = true,
): MatchState {
  if (
    indexA === indexB ||
    indexA < 0 ||
    indexB < 0 ||
    indexA >= state.players.length ||
    indexB >= state.players.length
  ) {
    return state;
  }
  const swapped = swapArrayItems(state.players, indexA, indexB);
  return reapplySeatIndicesAndRotations(state, swapped, applyDefaultRotations);
}

export function shuffleMatchSeats(
  state: MatchState,
  rng: Rng = cryptoRng,
  applyDefaultRotations = true,
): MatchState {
  const shuffled = shuffleArray(state.players, rng);
  return reapplySeatIndicesAndRotations(state, shuffled, applyDefaultRotations);
}

export function setMatchTurnDirection(state: MatchState, direction: TurnDirection): MatchState {
  if ((state.turnDirection ?? "clockwise") === direction) return state;
  return {
    ...state,
    turnDirection: direction,
  };
}

export function setMatchTableShape(state: MatchState, shape: TableShape): MatchState {
  if ((state.tableShape ?? "rectangular") === shape) return state;
  return reapplySeatIndicesAndRotations(state, state.players, true, shape);
}

/**
 * Sets the starting player (e.g., after drawing who goes first) and automatically
 * reorganizes turn progression in clockwise order from that seat.
 */
export function setMatchStartingPlayer(
  state: MatchState,
  startingPlayerIndex: number,
  direction: TurnDirection = "clockwise",
): MatchState {
  if (startingPlayerIndex < 0 || startingPlayerIndex >= state.players.length) {
    return state;
  }
  return {
    ...state,
    startingPlayerIndex,
    activePlayerIndex: startingPlayerIndex,
    turnDirection: direction,
  };
}

export function updateMatchTimer(
  state: MatchState,
  timer: MatchState["timer"],
  options: { logExtraTurnsStarted?: boolean; nowIso?: string; rng?: Rng } = {},
): MatchState {
  if (!options.logExtraTurnsStarted) {
    return { ...state, timer };
  }
  const rng = options.rng ?? cryptoRng;
  const timestamp = options.nowIso ?? new Date().toISOString();
  return {
    ...state,
    timer,
    log: [
      ...state.log,
      {
        id: createId("log", rng),
        timestamp,
        turnNumber: state.turnNumber,
        roundNumber: state.roundNumber,
        type: "EXTRA_TURNS_STARTED",
        playerId: getActivePlayer(state).id,
        reason: `Time called — ${timer.extraTurnsMax} extra turns`,
      },
    ],
  };
}

export function canUndo(state: MatchState): boolean {
  return state.past.length > 0;
}

export function canRedo(state: MatchState): boolean {
  return state.future.length > 0;
}
