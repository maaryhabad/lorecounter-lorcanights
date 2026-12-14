/**
 * Injectable random number generator interface returning a float in [0, 1).
 * Keeps domain logic deterministic in tests while using Web Crypto in production.
 */
export type Rng = () => number;

export const cryptoRng: Rng = () => {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  const value = array[0] ?? 0;
  return value / 0x1_0000_0000;
};

export function randomInt(
  minInclusive: number,
  maxInclusive: number,
  rng: Rng = cryptoRng,
): number {
  if (!Number.isInteger(minInclusive) || !Number.isInteger(maxInclusive)) {
    throw new RangeError("randomInt bounds must be integers");
  }
  if (maxInclusive < minInclusive) {
    throw new RangeError("maxInclusive must be >= minInclusive");
  }
  const span = maxInclusive - minInclusive + 1;
  const raw = Math.min(Math.max(rng(), 0), 0.999999999999);
  return minInclusive + Math.floor(raw * span);
}

export function selectFirstPlayerIndex(playerCount: number, rng: Rng = cryptoRng): number {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 5) {
    throw new RangeError("playerCount must be an integer between 2 and 5");
  }
  return randomInt(0, playerCount - 1, rng);
}

export function rollDie(sides = 6, rng: Rng = cryptoRng): number {
  if (!Number.isInteger(sides) || sides < 2 || sides > 100) {
    throw new RangeError("sides must be an integer between 2 and 100");
  }
  return randomInt(1, sides, rng);
}

export function createId(prefix: string, rng: Rng = cryptoRng): string {
  const bytes = Math.floor(Math.min(Math.max(rng(), 0), 0.999999999999) * 0xffffffff)
    .toString(36)
    .padStart(7, "0");
  const bytes2 = Math.floor(Math.min(Math.max(rng(), 0), 0.999999999999) * 0xffffffff)
    .toString(36)
    .padStart(7, "0");
  return `${prefix}_${bytes}${bytes2}`;
}
