import { describe, expect, it } from "vitest";
import {
  adjustLore,
  attachEffect,
  beginTurnTransition,
  cancelPendingTransition,
  canRedo,
  canUndo,
  continueAfterVictory,
  createMatch,
  finishMatch,
  getActivePlayer,
  getDefaultSeatRotations,
  getPlayerById,
  redo,
  removeEffect,
  resolveAffectedPlayerIds,
  resolvePendingTriggers,
  setPlayerRotation,
  triggerReminderEffect,
  undo,
  updateMatchTimer,
} from "../../src/domain/engine.ts";
import { createTimer, tickTimer } from "../../src/domain/timer.ts";

function makeDeterministicRng(seed = 0.123456): () => number {
  let current = seed;
  return () => {
    current = (current * 9301 + 49297) % 233280;
    return current / 233280;
  };
}

describe("domain/engine — Match Setup & 2-5 Players", () => {
  it("creates matches for 2, 3, 4, and 5 players with default seat rotations", () => {
    for (const count of [2, 3, 4, 5]) {
      const players = Array.from({ length: count }, (_, i) => ({
        name: `Player ${i + 1}`,
        inks: ["amber", "amethyst"] as const,
      }));
      const match = createMatch(
        {
          players: players.map((p) => ({ name: p.name, inks: [...p.inks] })),
          targetLore: 20,
        },
        makeDeterministicRng(),
        "2026-12-14T20:00:00.000Z",
      );

      expect(match.players).toHaveLength(count);
      expect(match.targetLore).toBe(20);
      expect(match.turnNumber).toBe(1);
      expect(match.roundNumber).toBe(1);
      expect(match.status).toBe("active");
      expect(match.log).toHaveLength(1);
      expect(match.log[0]?.type).toBe("MATCH_STARTED");
      expect(match.players.map((p) => p.rotation)).toEqual(getDefaultSeatRotations(count));
    }
  });

  it("returns flat default rotations for non-standard counts", () => {
    expect(getDefaultSeatRotations(1)).toEqual([0]);
  });

  it("rejects fewer than 2 or more than 5 players and more than 2 inks", () => {
    expect(() =>
      createMatch({
        players: [{ name: "Solo", inks: ["amber"] }],
      }),
    ).toThrow();

    expect(() =>
      createMatch({
        players: Array.from({ length: 6 }, (_, i) => ({
          name: `P${i + 1}`,
          inks: ["ruby"],
        })),
      }),
    ).toThrow();

    expect(() =>
      createMatch({
        players: [
          { name: "A", inks: ["amber", "ruby", "steel"] as unknown as ["amber"] },
          { name: "B", inks: ["sapphire"] },
        ],
      }),
    ).toThrow();
  });

  it("supports custom starting player index and player rotation updates", () => {
    const rng = makeDeterministicRng();
    const match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["amethyst"] },
          { id: "p2", name: "Bruno", inks: ["ruby", "steel"] },
          { id: "p3", name: "Carla", inks: ["emerald"] },
        ],
        startingPlayerIndex: 1,
        targetLore: 25,
      },
      rng,
      "2026-12-14T20:00:00.000Z",
    );

    expect(getActivePlayer(match).id).toBe("p2");
    expect(getPlayerById(match, "p3")?.name).toBe("Carla");
    expect(getPlayerById(match, "missing")).toBeUndefined();

    const rotated = setPlayerRotation(match, "p3", 90);
    expect(getPlayerById(rotated, "p3")?.rotation).toBe(90);
  });

  it("throws when activePlayerIndex is corrupted", () => {
    const match = createMatch({
      players: [
        { id: "p1", name: "Ana", inks: ["amber"] },
        { id: "p2", name: "Bruno", inks: ["ruby"] },
      ],
    });
    expect(() => getActivePlayer({ ...match, activePlayerIndex: 99 })).toThrow();
  });
});

describe("domain/engine — Lore Adjustment, Clamp & Victory", () => {
  it("prevents negative lore and ignores zero or non-integer deltas", () => {
    const rng = makeDeterministicRng();
    let match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["amethyst"] },
          { id: "p2", name: "Bruno", inks: ["steel"] },
        ],
      },
      rng,
      "2026-12-14T20:00:00.000Z",
    );

    // Zero or non-integer delta is a no-op
    expect(adjustLore(match, "p1", 0)).toBe(match);
    expect(adjustLore(match, "p1", 1.5)).toBe(match);
    // Decrementing at 0 is clamped to 0 (no-op)
    expect(adjustLore(match, "p1", -3)).toBe(match);

    match = adjustLore(match, "p1", 5, {
      reason: "Quest",
      rng,
      nowIso: "2026-12-14T20:01:00.000Z",
    });
    expect(getPlayerById(match, "p1")?.lore).toBe(5);

    match = adjustLore(match, "p1", -10, { rng, nowIso: "2026-12-14T20:02:00.000Z" });
    expect(getPlayerById(match, "p1")?.lore).toBe(0);
    expect(match.log[match.log.length - 1]?.loreDelta).toBe(-5);

    expect(() => adjustLore(match, "unknown", 1)).toThrow(/Player not found/);
  });

  it("detects victory, allows continuing play, and finishes match", () => {
    const rng = makeDeterministicRng();
    let match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["amethyst"] },
          { id: "p2", name: "Bruno", inks: ["ruby"] },
        ],
        targetLore: 15,
      },
      rng,
      "2026-12-14T20:00:00.000Z",
    );

    // continueAfterVictory is a no-op before victory
    expect(continueAfterVictory(match)).toBe(match);

    match = adjustLore(match, "p1", 15, { rng, nowIso: "2026-12-14T20:05:00.000Z" });
    expect(match.status).toBe("victory");
    expect(match.winnerId).toBe("p1");
    expect(match.log.some((e) => e.type === "VICTORY_REACHED")).toBe(true);

    // Continue playing after victory (e.g., tiebreaker or pending effect)
    match = continueAfterVictory(match, { rng, nowIso: "2026-12-14T20:06:00.000Z" });
    expect(match.status).toBe("active");
    expect(match.continuedAfterVictory).toBe(true);

    // Reaching target again does not re-trigger modal once continued
    match = adjustLore(match, "p2", 16, { rng, nowIso: "2026-12-14T20:07:00.000Z" });
    expect(match.status).toBe("active");

    match = finishMatch(match, { rng, nowIso: "2026-12-14T20:08:00.000Z" });
    expect(match.status).toBe("finished");
    expect(match.finishedAt).toBe("2026-12-14T20:08:00.000Z");

    // Calling finishMatch twice is idempotent
    expect(finishMatch(match)).toBe(match);
  });

  it("resolves winner by highest lore when finishing manually without prior victory", () => {
    const rng = makeDeterministicRng();
    let match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["amber"] },
          { id: "p2", name: "Bruno", inks: ["steel"] },
        ],
      },
      rng,
    );
    match = adjustLore(match, "p2", 12, { rng });
    match = finishMatch(match, { rng });
    expect(match.winnerId).toBe("p2");
  });
});

describe("domain/engine — Turns, Rounds, Effects & Semi-Automatic Triggers", () => {
  it("advances turns and increments rounds after all players act", () => {
    const rng = makeDeterministicRng();
    let match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["amber"] },
          { id: "p2", name: "Bruno", inks: ["ruby"] },
          { id: "p3", name: "Carla", inks: ["emerald"] },
        ],
        startingPlayerIndex: 1,
      },
      rng,
    );

    // Turn 1 (p2) -> Turn 2 (p3), still Round 1
    let step = beginTurnTransition(match, { rng });
    expect(step.hasPendingTriggers).toBe(false);
    match = step.state;
    expect(getActivePlayer(match).id).toBe("p3");
    expect(match.turnNumber).toBe(2);
    expect(match.roundNumber).toBe(1);

    // Turn 2 (p3) -> Turn 3 (p1), still Round 1
    step = beginTurnTransition(match, { rng });
    match = step.state;
    expect(getActivePlayer(match).id).toBe("p1");
    expect(match.roundNumber).toBe(1);

    // Turn 3 (p1) -> Turn 4 (p2 = startingPlayer), Round 2!
    step = beginTurnTransition(match, { rng });
    match = step.state;
    expect(getActivePlayer(match).id).toBe("p2");
    expect(match.turnNumber).toBe(4);
    expect(match.roundNumber).toBe(2);
    expect(match.roundHistory).toHaveLength(2);
  });

  it("handles START_OF_TURN (Location) and END_OF_TURN triggers with apply, skip, banish, and cancel", () => {
    const rng = makeDeterministicRng();
    let match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["amethyst"] },
          { id: "p2", name: "Bruno", inks: ["ruby"] },
        ],
        targetLore: 20,
      },
      rng,
    );

    // p1 has an END_OF_TURN effect (all opponents lose 1 lore)
    match = adjustLore(match, "p2", 5, { rng });
    match = attachEffect(
      match,
      {
        id: "eff_end_p1",
        cardId: "card_end",
        title: "End Drain",
        description: "At end of turn, each opponent loses 1 lore",
        sourcePlayerId: "p1",
        targetScope: "ALL_OPPONENTS",
        triggerPhase: "END_OF_TURN",
        durationType: "PERSISTENT",
        effectKind: "LORE_LOSS",
        loreDelta: -1,
      },
      { rng },
    );

    // p2 has a Location (START_OF_TURN, +2 Lore, PERSISTENT)
    match = attachEffect(
      match,
      {
        id: "eff_castle_p2",
        cardId: "crd_castle",
        title: "The Queen's Castle",
        description: "Set phase: +2 Lore",
        sourcePlayerId: "p2",
        targetScope: "OWNER",
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        effectKind: "LORE_GAIN",
        loreDelta: 2,
      },
      { rng },
    );

    // p2 also has a 0-delta reminder START_OF_TURN
    match = attachEffect(
      match,
      {
        id: "eff_draw_p2",
        title: "Mirror Draw",
        description: "Draw 1 card for each character here",
        sourcePlayerId: "p2",
        targetScope: "OWNER",
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        effectKind: "REMINDER",
        loreDelta: 0,
      },
      { rng },
    );

    // Begin turn transition p1 -> p2
    const step = beginTurnTransition(match, { rng });
    expect(step.hasPendingTriggers).toBe(true);
    expect(step.state.pendingTransition?.triggers).toHaveLength(3);

    // Test cancelPendingTransition
    const cancelled = cancelPendingTransition(step.state);
    expect(cancelled.pendingTransition).toBeNull();
    expect(cancelPendingTransition(cancelled)).toBe(cancelled);
    expect(resolvePendingTriggers(cancelled, [])).toBe(cancelled);

    // Re-trigger transition and resolve: apply end_p1 (-1 to p2), apply castle (+2 to p2), banish draw_p2
    const step2 = beginTurnTransition(cancelled, { rng });
    match = resolvePendingTriggers(
      step2.state,
      [
        { effectId: "eff_end_p1", action: "apply" },
        { effectId: "eff_castle_p2", action: "apply" },
        { effectId: "eff_draw_p2", action: "banish" },
      ],
      { rng },
    );

    expect(match.pendingTransition).toBeNull();
    expect(getActivePlayer(match).id).toBe("p2");
    // p2 started at 5, -1 from eff_end_p1, +2 from castle => 6
    expect(getPlayerById(match, "p2")?.lore).toBe(6);
    expect(match.activeEffects.some((e) => e.id === "eff_draw_p2")).toBe(false);
    expect(match.activeEffects.some((e) => e.id === "eff_castle_p2")).toBe(true);
  });

  it("handles 0-delta trigger application and victory triggered by START_OF_TURN Location", () => {
    const rng = makeDeterministicRng();
    let match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["amethyst"] },
          { id: "p2", name: "Bruno", inks: ["sapphire"] },
        ],
        targetLore: 5,
      },
      rng,
    );
    match = adjustLore(match, "p2", 3, { rng });
    match = attachEffect(
      match,
      {
        id: "eff_loc",
        title: "McDuck Manor",
        sourcePlayerId: "p2",
        targetScope: "OWNER",
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        effectKind: "LORE_GAIN",
        loreDelta: 2,
      },
      { rng },
    );
    match = attachEffect(
      match,
      {
        id: "eff_rem",
        title: "Draw Reminder",
        sourcePlayerId: "p2",
        targetScope: "OWNER",
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        effectKind: "REMINDER",
        loreDelta: 0,
      },
      { rng },
    );

    const step = beginTurnTransition(match, { rng });
    match = resolvePendingTriggers(
      step.state,
      [
        { effectId: "eff_loc", action: "apply" },
        { effectId: "eff_rem", action: "apply" },
      ],
      { rng },
    );
    expect(match.status).toBe("victory");
    expect(match.winnerId).toBe("p2");
    expect(getPlayerById(match, "p2")?.lore).toBe(5);
  });

  it("expires THIS_TURN, UNTIL_NEXT_TURN, and FULL_ROUND effects accurately", () => {
    const rng = makeDeterministicRng();
    let match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["emerald"] },
          { id: "p2", name: "Bruno", inks: ["ruby"] },
          { id: "p3", name: "Carla", inks: ["steel"] },
        ],
      },
      rng,
    );

    match = attachEffect(
      match,
      {
        id: "e_this_turn",
        title: "Reckless (This Turn)",
        sourcePlayerId: "p1",
        targetScope: "SPECIFIC_PLAYER",
        targetPlayerId: "p2",
        triggerPhase: "PASSIVE",
        durationType: "THIS_TURN",
        effectKind: "RESTRICTION",
        loreDelta: 0,
      },
      { rng },
    );

    match = attachEffect(
      match,
      {
        id: "e_until_next",
        title: "Can't Quest (Until Next Turn)",
        sourcePlayerId: "p1",
        targetScope: "ALL_OPPONENTS",
        triggerPhase: "PASSIVE",
        durationType: "UNTIL_NEXT_TURN",
        effectKind: "RESTRICTION",
        loreDelta: 0,
      },
      { rng },
    );

    match = attachEffect(
      match,
      {
        id: "e_full_round",
        title: "Full Round Buff",
        sourcePlayerId: "p1",
        targetScope: "ALL_PLAYERS",
        triggerPhase: "START_OF_TURN",
        durationType: "FULL_ROUND",
        effectKind: "LORE_MODIFIER",
        loreDelta: 1,
      },
      { rng },
    );

    match = attachEffect(
      match,
      {
        id: "e_persistent",
        title: "RLS Legacy",
        sourcePlayerId: "p1",
        targetScope: "OWNER",
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        effectKind: "LORE_GAIN",
        loreDelta: 2,
      },
      { rng },
    );

    // Turn 1 (p1) -> Turn 2 (p2): THIS_TURN expires; UNTIL_NEXT_TURN, FULL_ROUND, PERSISTENT remain
    match = beginTurnTransition(match, { rng }).state;
    expect(match.activeEffects.map((e) => e.id)).toEqual([
      "e_until_next",
      "e_full_round",
      "e_persistent",
    ]);

    // Turn 2 (p2) -> Turn 3 (p3): UNTIL_NEXT_TURN and FULL_ROUND still active
    match = beginTurnTransition(match, { rng }).state;
    expect(match.activeEffects.map((e) => e.id)).toEqual([
      "e_until_next",
      "e_full_round",
      "e_persistent",
    ]);

    // Turn 3 (p3) -> Turn 4 (p1): only e_persistent triggers (e_full_round expires instead of triggering again)
    const stepBackToP1 = beginTurnTransition(match, { rng });
    expect(stepBackToP1.hasPendingTriggers).toBe(true);
    expect(stepBackToP1.state.pendingTransition?.triggers.map((t) => t.effectId)).toEqual([
      "e_persistent",
    ]);

    match = resolvePendingTriggers(
      stepBackToP1.state,
      [{ effectId: "e_persistent", action: "skip" }],
      { rng },
    );
    expect(match.activeEffects.map((e) => e.id)).toEqual(["e_persistent"]);
    expect(match.log.filter((l) => l.type === "EFFECT_EXPIRED")).toHaveLength(3);
  });

  it("supports 1-tap reminder effects (ON_EVENT), manual effect removal, and target scope resolution", () => {
    const rng = makeDeterministicRng();
    let match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["amber"] },
          { id: "p2", name: "Bruno", inks: ["ruby"] },
          { id: "p3", name: "Carla", inks: ["emerald"] },
        ],
        targetLore: 5,
      },
      rng,
    );

    expect(resolveAffectedPlayerIds(match.players, "p1", "OWNER", null)).toEqual(["p1"]);
    expect(resolveAffectedPlayerIds(match.players, "missing", "OWNER", null)).toEqual([]);
    expect(resolveAffectedPlayerIds(match.players, "p1", "SPECIFIC_PLAYER", "p3")).toEqual(["p3"]);
    expect(resolveAffectedPlayerIds(match.players, "p1", "SPECIFIC_PLAYER", null)).toEqual(["p1"]);
    expect(resolveAffectedPlayerIds(match.players, "missing", "SPECIFIC_PLAYER", null)).toEqual([]);
    expect(resolveAffectedPlayerIds(match.players, "p1", "ALL_OPPONENTS", null)).toEqual([
      "p2",
      "p3",
    ]);
    expect(resolveAffectedPlayerIds(match.players, "p1", "ALL_PLAYERS", null)).toEqual([
      "p1",
      "p2",
      "p3",
    ]);

    expect(() =>
      attachEffect(match, {
        title: "Invalid",
        sourcePlayerId: "nope",
        targetScope: "OWNER",
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        effectKind: "REMINDER",
        loreDelta: 0,
      }),
    ).toThrow(/Source player not found/);

    expect(() =>
      attachEffect(match, {
        title: "Invalid Target",
        sourcePlayerId: "p1",
        targetScope: "SPECIFIC_PLAYER",
        targetPlayerId: "nope",
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        effectKind: "REMINDER",
        loreDelta: 0,
      }),
    ).toThrow(/Target player not found/);

    // Attach 1-tap reminder with lore gain
    match = attachEffect(
      match,
      {
        id: "rem_aladdin",
        title: "Aladdin - Heroic Outlaw",
        description: "Gain 2 lore",
        sourcePlayerId: "p1",
        targetScope: "OWNER",
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        effectKind: "LORE_GAIN",
        loreDelta: 5,
      },
      { rng },
    );

    // Attach 0-delta reminder
    match = attachEffect(
      match,
      {
        id: "rem_note",
        title: "Ward Reminder",
        sourcePlayerId: "p1",
        targetScope: "OWNER",
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        effectKind: "REMINDER",
        loreDelta: 0,
      },
      { rng },
    );

    expect(triggerReminderEffect(match, "nonexistent")).toBe(match);
    match = triggerReminderEffect(match, "rem_note", { rng });
    match = triggerReminderEffect(match, "rem_aladdin", { rng });
    expect(getPlayerById(match, "p1")?.lore).toBe(5);
    expect(match.status).toBe("victory");

    // Manual removal
    expect(removeEffect(match, "nonexistent")).toBe(match);
    match = removeEffect(match, "rem_aladdin", { reason: "Banished", rng });
    expect(match.activeEffects.some((e) => e.id === "rem_aladdin")).toBe(false);
  });
});

describe("domain/engine — Unlimited Undo / Redo & Extra Turns", () => {
  it("supports multi-step undo and redo without corrupting effects or turns", () => {
    const rng = makeDeterministicRng();
    let match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["amethyst"] },
          { id: "p2", name: "Bruno", inks: ["steel"] },
        ],
      },
      rng,
    );

    expect(canUndo(match)).toBe(false);
    expect(canRedo(match)).toBe(false);
    expect(undo(match)).toBe(match);
    expect(redo(match)).toBe(match);

    match = adjustLore(match, "p1", 3, { rng });
    match = attachEffect(
      match,
      {
        id: "e1",
        title: "The Queen's Castle",
        sourcePlayerId: "p2",
        targetScope: "OWNER",
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        effectKind: "LORE_GAIN",
        loreDelta: 2,
      },
      { rng },
    );

    const step = beginTurnTransition(match, { rng });
    match = resolvePendingTriggers(step.state, [{ effectId: "e1", action: "apply" }], { rng });

    expect(getActivePlayer(match).id).toBe("p2");
    expect(getPlayerById(match, "p2")?.lore).toBe(2);
    expect(canUndo(match)).toBe(true);

    // Undo turn transition + trigger application in one step
    match = undo(match);
    expect(getActivePlayer(match).id).toBe("p1");
    expect(getPlayerById(match, "p2")?.lore).toBe(0);
    expect(match.activeEffects).toHaveLength(1);
    expect(canRedo(match)).toBe(true);

    // Undo effect attachment
    match = undo(match);
    expect(match.activeEffects).toHaveLength(0);

    // Redo effect attachment + turn transition
    match = redo(match);
    expect(match.activeEffects).toHaveLength(1);
    match = redo(match);
    expect(getActivePlayer(match).id).toBe("p2");
    expect(getPlayerById(match, "p2")?.lore).toBe(2);

    // New action clears redo stack
    match = undo(match);
    expect(canRedo(match)).toBe(true);
    match = adjustLore(match, "p1", 1, { rng });
    expect(canRedo(match)).toBe(false);
  });

  it("advances extra turns counter on turn transitions when Time Called is active", () => {
    const rng = makeDeterministicRng();
    let match = createMatch(
      {
        players: [
          { id: "p1", name: "Ana", inks: ["amber"] },
          { id: "p2", name: "Bruno", inks: ["ruby"] },
        ],
        timerDurationSeconds: 10,
        extraTurnsEnabled: true,
        extraTurnsMax: 5,
      },
      rng,
    );

    const runningTimer = { ...createTimer({ durationSeconds: 10 }), status: "running" as const };
    const expired = tickTimer(runningTimer, 10);
    match = updateMatchTimer(match, expired.timer, { logExtraTurnsStarted: true, rng });
    expect(match.timer.extraTurnsActive).toBe(true);
    expect(match.timer.currentExtraTurn).toBe(0);
    expect(match.log.some((e) => e.type === "EXTRA_TURNS_STARTED")).toBe(true);

    // Non-logged timer update
    match = updateMatchTimer(match, match.timer);

    // Advance turn -> Extra Turn 1
    match = beginTurnTransition(match, { rng }).state;
    expect(match.timer.currentExtraTurn).toBe(1);
    expect(match.log[match.log.length - 1]?.reason).toContain("Extra Turn 1/5");
  });
});
