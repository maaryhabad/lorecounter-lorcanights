import { describe, expect, it } from "vitest";
import {
  createId,
  cryptoRng,
  randomInt,
  rollDie,
  selectFirstPlayerIndex,
} from "../../src/domain/rng.ts";

describe("domain/rng — Fair Random & Deterministic Helpers", () => {
  it("produces values in [0, 1) with cryptoRng", () => {
    for (let i = 0; i < 20; i++) {
      const value = cryptoRng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("generates bounded integers and validates bounds", () => {
    expect(randomInt(0, 4, () => 0)).toBe(0);
    expect(randomInt(0, 4, () => 0.999999)).toBe(4);
    expect(randomInt(1, 6, () => 0.5)).toBe(4);

    expect(() => randomInt(1.2, 5)).toThrow();
    expect(() => randomInt(5, 2)).toThrow();
  });

  it("selects first player index for 2-5 players and rejects invalid counts", () => {
    expect(selectFirstPlayerIndex(5, () => 0.8)).toBe(4);
    expect(selectFirstPlayerIndex(2, () => 0.1)).toBe(0);
    expect(() => selectFirstPlayerIndex(1)).toThrow();
    expect(() => selectFirstPlayerIndex(6)).toThrow();
  });

  it("rolls dice within bounds and rejects invalid sides", () => {
    expect(rollDie(6, () => 0)).toBe(1);
    expect(rollDie(20, () => 0.99)).toBe(20);
    expect(() => rollDie(1)).toThrow();
    expect(() => rollDie(101)).toThrow();
  });

  it("creates prefixed deterministic IDs", () => {
    const id = createId("match", () => 0.5);
    expect(id.startsWith("match_")).toBe(true);
    expect(id.length).toBeGreaterThan(12);
  });
});
