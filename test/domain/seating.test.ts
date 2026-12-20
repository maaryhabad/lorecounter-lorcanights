import { describe, expect, it } from "vitest";
import {
  beginTurnTransition,
  computeTurnOrderIndices,
  createMatch,
  getNextTurnPlayerIndex,
  getTableSeatSlots,
  setMatchStartingPlayer,
  setMatchTableShape,
  setMatchTurnDirection,
  shuffleArray,
  shuffleMatchSeats,
  swapArrayItems,
  swapMatchSeats,
} from "../../src/domain/index.ts";

describe("Table Seating & Turn Direction domain logic", () => {
  it("provides physical tabletop coordinates for 2 to 5 players in rectangular and round shapes", () => {
    expect(getTableSeatSlots(2, "rectangular")).toHaveLength(2);
    expect(getTableSeatSlots(3, "rectangular")).toHaveLength(3);
    expect(getTableSeatSlots(4, "rectangular")).toHaveLength(4);
    expect(getTableSeatSlots(5, "rectangular")).toHaveLength(5);
    expect(getTableSeatSlots(1, "rectangular")).toHaveLength(1);
    expect(getTableSeatSlots(0, "rectangular")).toHaveLength(0);
    expect(getTableSeatSlots(4, "rectangular")[0]?.defaultRotation).toBe(180);
    expect(getTableSeatSlots(4, "rectangular")[2]?.defaultRotation).toBe(0);

    // Round table places seat 0 at 12 o'clock (top) and distributes evenly clockwise
    const round4 = getTableSeatSlots(4, "round");
    expect(round4).toHaveLength(4);
    expect(round4[0]?.edge).toBe("top");
    expect(round4[1]?.edge).toBe("right");
    expect(round4[2]?.edge).toBe("bottom");
    expect(round4[3]?.edge).toBe("left");
    expect(getTableSeatSlots(5, "round")).toHaveLength(5);
    expect(getTableSeatSlots(0, "round")).toHaveLength(0);
  });

  it("swaps array items safely and ignores invalid indices", () => {
    expect(swapArrayItems(["A", "B", "C"], 0, 2)).toEqual(["C", "B", "A"]);
    expect(swapArrayItems(["A", "B"], 0, 0)).toEqual(["A", "B"]);
    expect(swapArrayItems(["A", "B"], -1, 1)).toEqual(["A", "B"]);
    expect(swapArrayItems(["A", "B"], 0, 5)).toEqual(["A", "B"]);
  });

  it("shuffles arrays deterministically with injected rng", () => {
    const seq = [0.1, 0.9, 0.2, 0.5];
    let i = 0;
    const rng = () => seq[i++ % seq.length] ?? 0;
    const result = shuffleArray(["A", "B", "C", "D"], rng);
    expect(result).toHaveLength(4);
    expect([...result].sort()).toEqual(["A", "B", "C", "D"]);
  });

  it("computes clockwise and counterclockwise turn order indices", () => {
    expect(getNextTurnPlayerIndex(0, 4, "clockwise")).toBe(1);
    expect(getNextTurnPlayerIndex(0, 4, "counterclockwise")).toBe(3);
    expect(getNextTurnPlayerIndex(0, 0, "clockwise")).toBe(0);

    expect(computeTurnOrderIndices(4, 1, "clockwise")).toEqual([1, 2, 3, 0]);
    expect(computeTurnOrderIndices(4, 1, "counterclockwise")).toEqual([1, 0, 3, 2]);
    expect(computeTurnOrderIndices(0, 0, "clockwise")).toEqual([]);
  });

  it("advances turns in counterclockwise order when configured", () => {
    const match = createMatch({
      players: [
        { id: "p1", name: "Alice", inks: ["amber"] },
        { id: "p2", name: "Bruno", inks: ["ruby"] },
        { id: "p3", name: "Carla", inks: ["steel"] },
      ],
      startingPlayerIndex: 0,
      turnDirection: "counterclockwise",
    });

    const t1 = beginTurnTransition(match);
    expect(t1.state.players[t1.state.activePlayerIndex]?.name).toBe("Carla");
    const t2 = beginTurnTransition(t1.state);
    expect(t2.state.players[t2.state.activePlayerIndex]?.name).toBe("Bruno");
    const t3 = beginTurnTransition(t2.state);
    expect(t3.state.players[t3.state.activePlayerIndex]?.name).toBe("Alice");
    expect(t3.state.roundNumber).toBe(2);
  });

  it("swaps, shuffles, switches table shape, and reorganizes turns clockwise when drawing starter", () => {
    const match = createMatch({
      players: [
        { id: "p1", name: "Alice", inks: ["amber"] },
        { id: "p2", name: "Bruno", inks: ["ruby"] },
        { id: "p3", name: "Carla", inks: ["steel"] },
        { id: "p4", name: "Diego", inks: ["emerald"] },
      ],
      startingPlayerIndex: 1,
    });

    // No-op on invalid swap
    expect(swapMatchSeats(match, 0, 0)).toBe(match);
    expect(swapMatchSeats(match, -1, 2)).toBe(match);

    const swapped = swapMatchSeats(match, 1, 3);
    expect(swapped.players[1]?.id).toBe("p4");
    expect(swapped.players[3]?.id).toBe("p2");
    expect(swapped.players[3]?.seatOrder).toBe(3);
    // Bruno was active & starting at index 1, now at index 3
    expect(swapped.activePlayerIndex).toBe(3);
    expect(swapped.startingPlayerIndex).toBe(3);

    const preservedRot = swapMatchSeats(swapped, 0, 2, false);
    expect(preservedRot.players[0]?.id).toBe("p3");

    const shuffled = shuffleMatchSeats(swapped, () => 0.25);
    expect(shuffled.players[shuffled.activePlayerIndex]?.id).toBe("p2");
    expect(shuffled.players[shuffled.startingPlayerIndex]?.id).toBe("p2");

    // Table shape switching
    expect(setMatchTableShape(shuffled, "rectangular")).toBe(shuffled);
    const roundMatch = setMatchTableShape(shuffled, "round");
    expect(roundMatch.tableShape).toBe("round");

    // Reversed then drawing a new starter forces clockwise turn progression from that seat
    const reversed = setMatchTurnDirection(roundMatch, "counterclockwise");
    expect(reversed.turnDirection).toBe("counterclockwise");
    expect(setMatchTurnDirection(reversed, "counterclockwise")).toBe(reversed);

    expect(setMatchStartingPlayer(reversed, -1)).toBe(reversed);
    const drawn = setMatchStartingPlayer(reversed, 2);
    expect(drawn.startingPlayerIndex).toBe(2);
    expect(drawn.activePlayerIndex).toBe(2);
    expect(drawn.turnDirection).toBe("clockwise");

    const nextTurn = beginTurnTransition(drawn);
    expect(nextTurn.state.activePlayerIndex).toBe(3);
  });
});
