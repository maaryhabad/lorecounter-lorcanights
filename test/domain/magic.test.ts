import { describe, expect, it } from "vitest";
import {
  adjustCommanderDamage,
  adjustLore,
  adjustPoison,
  attachEffect,
  beginTurnTransition,
  createMatch,
  finishMatch,
  isMagicMatch,
  isPlayerEliminated,
  redo,
  resolvePendingTriggers,
  toggleMonarch,
  triggerReminderEffect,
  undo,
} from "../../src/domain/index.ts";

function createSeededRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe("Magic: The Gathering Domain Engine", () => {
  it("creates a Standard 20-life 1v1 match and detects victory when opponent hits 0 or negative life", () => {
    const rng = createSeededRng(42);
    let state = createMatch(
      {
        gameType: "magic",
        magicFormat: "standard",
        startingLife: 20,
        players: [
          { name: "Chandra", inks: [], manaColors: ["red"] },
          { name: "Jace", inks: [], manaColors: ["blue"] },
        ],
      },
      rng,
    );

    expect(isMagicMatch(state)).toBe(true);
    expect(state.magicFormat).toBe("standard");
    expect(state.startingLife).toBe(20);
    expect(state.commanderDamageEnabled).toBe(false);
    expect(state.players[0]?.lore).toBe(20);
    expect(state.players[1]?.lore).toBe(20);

    const p1 = state.players[0];
    const p2 = state.players[1];
    if (!p1 || !p2) throw new Error("Expected 2 players");

    // Deal 23 damage -> -3 life -> Jace is eliminated, Chandra wins!
    state = adjustLore(state, p2.id, -23, { rng });
    const updatedP2 = state.players[1];
    expect(updatedP2?.lore).toBe(-3);
    expect(updatedP2 && isPlayerEliminated(state, updatedP2)).toBe(true);
    expect(state.status).toBe("victory");
    expect(state.winnerId).toBe(p1.id);

    // Undo restores active match at 20 life
    state = undo(state);
    expect(state.status).toBe("active");
    expect(state.players[1]?.lore).toBe(20);
    state = redo(state);
    expect(state.status).toBe("victory");
  });

  it("handles 3-player Commander (40 life), skips eliminated players on turn pass, and tracks commander damage", () => {
    const rng = createSeededRng(99);
    let state = createMatch(
      {
        gameType: "magic",
        startingLife: 40,
        players: [
          { name: "Atraxa", inks: [], manaColors: ["white", "blue", "black", "green"] },
          { name: "Krenko", inks: [], manaColors: ["red"] },
          { name: "Urza", inks: [], manaColors: ["blue"] },
        ],
      },
      rng,
    );

    expect(state.magicFormat).toBe("commander");
    expect(state.commanderDamageEnabled).toBe(true);
    const [p1, p2, p3] = state.players;
    if (!p1 || !p2 || !p3) throw new Error("Expected 3 players");

    // Deal 21 commander damage from Atraxa to Krenko (also reduces life 40 -> 19)
    state = adjustCommanderDamage(state, p2.id, p1.id, 21, { rng });
    const updatedP2 = state.players[1];
    expect(updatedP2?.lore).toBe(19);
    expect(updatedP2?.commanderDamage?.[p1.id]).toBe(21);
    expect(updatedP2 && isPlayerEliminated(state, updatedP2)).toBe(true);
    // Still 2 players standing -> match stays active
    expect(state.status).toBe("active");

    // Passing turn from Atraxa (index 0) should skip eliminated Krenko (index 1) -> Urza (index 2)!
    const turnRes = beginTurnTransition(state, { rng });
    state = turnRes.state;
    expect(state.activePlayerIndex).toBe(2);

    // Eliminate Urza via 10 poison counters -> Atraxa wins!
    state = adjustPoison(state, p3.id, 10, { rng });
    const updatedP3 = state.players[2];
    expect(updatedP3?.poison).toBe(10);
    expect(updatedP3 && isPlayerEliminated(state, updatedP3)).toBe(true);
    expect(state.status).toBe("victory");
    expect(state.winnerId).toBe(p1.id);
  });

  it("toggles Monarch exclusively and handles Magic life-loss triggers & finishMatch", () => {
    const rng = createSeededRng(7);
    let state = createMatch(
      {
        gameType: "magic",
        startingLife: 20,
        players: [
          { name: "Liliana", inks: [], manaColors: ["black"] },
          { name: "Gideon", inks: [], manaColors: ["white"] },
        ],
      },
      rng,
    );
    const [p1, p2] = state.players;
    if (!p1 || !p2) throw new Error("Expected 2 players");

    state = toggleMonarch(state, p1.id, { rng });
    expect(state.players[0]?.isMonarch).toBe(true);
    expect(state.players[1]?.isMonarch).toBe(false);

    // Stealing Monarch clears previous monarch
    state = toggleMonarch(state, p2.id, { rng });
    expect(state.players[0]?.isMonarch).toBe(false);
    expect(state.players[1]?.isMonarch).toBe(true);

    // Phyrexian Arena upkeep trigger (-1 life) reduces Gideon from 1 -> 0 -> Liliana wins!
    state = adjustLore(state, p2.id, -19, { rng });
    state = attachEffect(
      state,
      {
        title: "Phyrexian Arena",
        description: "Upkeep: lose 1 life",
        sourcePlayerId: p2.id,
        targetScope: "OWNER",
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        effectKind: "LORE_LOSS",
        loreDelta: -1,
      },
      { rng },
    );

    const transition = beginTurnTransition(state, { rng });
    expect(transition.hasPendingTriggers).toBe(true);
    const effId = transition.state.pendingTransition?.triggers[0]?.effectId;
    if (!effId) throw new Error("Expected pending trigger");
    state = resolvePendingTriggers(transition.state, [{ effectId: effId, action: "apply" }], {
      rng,
    });
    expect(state.players[1]?.lore).toBe(0);
    expect(state.status).toBe("victory");
    expect(state.winnerId).toBe(p1.id);

    // Also test reminder effect & finishMatch on a fresh match
    let state2 = createMatch(
      {
        gameType: "magic",
        startingLife: 20,
        players: [
          { name: "A", inks: [] },
          { name: "B", inks: [] },
        ],
      },
      rng,
    );
    const [a, b] = state2.players;
    if (!a || !b) throw new Error("Expected 2 players");
    state2 = adjustLore(state2, b.id, -19, { rng });
    state2 = attachEffect(
      state2,
      {
        title: "Shock",
        sourcePlayerId: a.id,
        targetScope: "ALL_OPPONENTS",
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        effectKind: "LORE_LOSS",
        loreDelta: -2,
      },
      { rng },
    );
    const shockId = state2.activeEffects[0]?.id;
    if (!shockId) throw new Error("Expected attached effect");
    state2 = triggerReminderEffect(state2, shockId, { rng });
    expect(state2.players[1]?.lore).toBe(-1);
    expect(state2.status).toBe("victory");

    const finished = finishMatch(state2, { rng });
    expect(finished.status).toBe("finished");
    expect(finished.winnerId).toBe(a.id);
  });

  it("covers Magic format inference, edge-case guards, and error handling", () => {
    const rng = createSeededRng(123);

    // Format inference from startingLife (25 -> brawl, 30 -> 2HG, 15 -> custom)
    const brawl = createMatch(
      {
        gameType: "magic",
        startingLife: 25,
        players: [
          { name: "P1", inks: [] },
          { name: "P2", inks: [] },
        ],
      },
      rng,
    );
    expect(brawl.magicFormat).toBe("brawl");

    const thg = createMatch(
      {
        gameType: "magic",
        startingLife: 30,
        players: [
          { name: "P1", inks: [] },
          { name: "P2", inks: [] },
        ],
      },
      rng,
    );
    expect(thg.magicFormat).toBe("two_headed_giant");

    const custom = createMatch(
      {
        gameType: "magic",
        startingLife: 15,
        players: [
          { name: "P1", inks: [] },
          { name: "P2", inks: [] },
        ],
      },
      rng,
    );
    expect(custom.magicFormat).toBe("custom");

    // Lorcana match ignores Magic-only actions
    const lorcana = createMatch(
      {
        players: [
          { name: "L1", inks: ["amber"] },
          { name: "L2", inks: ["ruby"] },
        ],
      },
      rng,
    );
    const [l1, l2] = lorcana.players;
    if (!l1 || !l2) throw new Error("Expected 2 players");
    expect(isPlayerEliminated(lorcana, l1)).toBe(false);
    expect(adjustPoison(lorcana, l1.id, 1)).toBe(lorcana);
    expect(adjustCommanderDamage(lorcana, l1.id, l2.id, 1)).toBe(lorcana);
    expect(toggleMonarch(lorcana, l1.id)).toBe(lorcana);

    // Edge cases on Magic match
    const [p1, p2] = custom.players;
    if (!p1 || !p2) throw new Error("Expected 2 players");

    // No-op when delta is 0 or clamping at 0
    expect(adjustPoison(custom, p1.id, 0)).toBe(custom);
    expect(adjustPoison(custom, p1.id, -1)).toBe(custom);
    expect(adjustCommanderDamage(custom, p1.id, p1.id, 2)).toBe(custom);
    expect(adjustCommanderDamage(custom, p1.id, p2.id, 0)).toBe(custom);
    expect(adjustCommanderDamage(custom, p1.id, p2.id, -1)).toBe(custom);

    // Invalid player throws
    expect(() => adjustPoison(custom, "missing", 1)).toThrow();
    expect(() => adjustCommanderDamage(custom, "missing", p2.id, 1)).toThrow();
    expect(() => adjustCommanderDamage(custom, p1.id, "missing", 1)).toThrow();
    expect(() => toggleMonarch(custom, "missing")).toThrow();

    // Commander damage with alsoAdjustLife: false keeps life unchanged
    const noLifeCmdr = adjustCommanderDamage(custom, p1.id, p2.id, 5, {
      alsoAdjustLife: false,
      rng,
    });
    expect(noLifeCmdr.players[0]?.lore).toBe(15);
    expect(noLifeCmdr.players[0]?.commanderDamage?.[p2.id]).toBe(5);

    // Toggling monarch off
    let monarchState = toggleMonarch(custom, p1.id, { rng });
    expect(monarchState.players[0]?.isMonarch).toBe(true);
    monarchState = toggleMonarch(monarchState, p1.id, { rng });
    expect(monarchState.players[0]?.isMonarch).toBe(false);

    // finishMatch when all players are eliminated falls back to highest life
    let allDead = adjustLore(custom, p1.id, -15, { rng });
    allDead = { ...allDead, status: "active", winnerId: null, continuedAfterVictory: true };
    allDead = adjustLore(allDead, p2.id, -20, { rng });
    const finishedDead = finishMatch(allDead, { rng });
    expect(finishedDead.winnerId).toBe(p1.id);
  });
});
