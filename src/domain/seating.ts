import { cryptoRng, type Rng } from "./rng.ts";
import type { SeatRotation, TableShape, TurnDirection } from "./types.ts";

export type TableEdge = "top" | "bottom" | "left" | "right";

export interface TableSeatSlot {
  seatIndex: number;
  /** Horizontal position in percent (0-100) on the tabletop canvas */
  xPercent: number;
  /** Vertical position in percent (0-100) on the tabletop canvas */
  yPercent: number;
  edge: TableEdge;
  defaultRotation: SeatRotation;
}

function getRoundTableSeatSlots(playerCount: number): TableSeatSlot[] {
  if (playerCount <= 0) return [];
  const radiusX = 36;
  const radiusY = 36;
  return Array.from({ length: playerCount }, (_, idx) => {
    // Start at top (12 o'clock = -90 deg) and move clockwise around the circle
    const angleDeg = -90 + (360 / playerCount) * idx;
    const angleRad = (angleDeg * Math.PI) / 180;
    const xPercent = Math.round(50 + radiusX * Math.cos(angleRad));
    const yPercent = Math.round(50 + radiusY * Math.sin(angleRad));

    let edge: TableEdge = "bottom";
    let defaultRotation: SeatRotation = 0;
    if (yPercent <= 32) {
      edge = "top";
      defaultRotation = 180;
    } else if (yPercent >= 68) {
      edge = "bottom";
      defaultRotation = 0;
    } else if (xPercent > 50) {
      edge = "right";
      defaultRotation = 270;
    } else {
      edge = "left";
      defaultRotation = 90;
    }

    return {
      seatIndex: idx,
      xPercent,
      yPercent,
      edge,
      defaultRotation,
    };
  });
}

/**
 * Physical seating coordinates arranged in clockwise order around a tabletop
 * for 2 to 5 players, supporting both rectangular and round tables.
 */
export function getTableSeatSlots(
  playerCount: number,
  shape: TableShape = "rectangular",
): TableSeatSlot[] {
  if (shape === "round") {
    return getRoundTableSeatSlots(playerCount);
  }

  switch (playerCount) {
    case 2:
      return [
        { seatIndex: 0, xPercent: 50, yPercent: 14, edge: "top", defaultRotation: 180 },
        { seatIndex: 1, xPercent: 50, yPercent: 86, edge: "bottom", defaultRotation: 0 },
      ];
    case 3:
      return [
        { seatIndex: 0, xPercent: 50, yPercent: 14, edge: "top", defaultRotation: 180 },
        { seatIndex: 1, xPercent: 80, yPercent: 82, edge: "bottom", defaultRotation: 0 },
        { seatIndex: 2, xPercent: 20, yPercent: 82, edge: "bottom", defaultRotation: 0 },
      ];
    case 4:
      return [
        { seatIndex: 0, xPercent: 26, yPercent: 16, edge: "top", defaultRotation: 180 },
        { seatIndex: 1, xPercent: 74, yPercent: 16, edge: "top", defaultRotation: 180 },
        { seatIndex: 2, xPercent: 74, yPercent: 84, edge: "bottom", defaultRotation: 0 },
        { seatIndex: 3, xPercent: 26, yPercent: 84, edge: "bottom", defaultRotation: 0 },
      ];
    case 5:
      return [
        { seatIndex: 0, xPercent: 26, yPercent: 16, edge: "top", defaultRotation: 180 },
        { seatIndex: 1, xPercent: 74, yPercent: 16, edge: "top", defaultRotation: 180 },
        { seatIndex: 2, xPercent: 86, yPercent: 54, edge: "right", defaultRotation: 270 },
        { seatIndex: 3, xPercent: 68, yPercent: 86, edge: "bottom", defaultRotation: 0 },
        { seatIndex: 4, xPercent: 24, yPercent: 86, edge: "bottom", defaultRotation: 0 },
      ];
    default:
      return Array.from({ length: Math.max(0, playerCount) }, (_, idx) => ({
        seatIndex: idx,
        xPercent: 50,
        yPercent: 50,
        edge: "bottom" as TableEdge,
        defaultRotation: 0 as SeatRotation,
      }));
  }
}

export function swapArrayItems<T>(items: readonly T[], indexA: number, indexB: number): T[] {
  if (
    indexA === indexB ||
    indexA < 0 ||
    indexB < 0 ||
    indexA >= items.length ||
    indexB >= items.length
  ) {
    return [...items];
  }
  const next = [...items];
  const a = next[indexA];
  const b = next[indexB];
  if (a === undefined || b === undefined) return [...items];
  next[indexA] = b;
  next[indexB] = a;
  return next;
}

export function shuffleArray<T>(items: readonly T[], rng: Rng = cryptoRng): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.min(Math.max(rng(), 0), 0.999999) * (i + 1));
    const tmp = next[i];
    const swapItem = next[j];
    if (tmp !== undefined && swapItem !== undefined) {
      next[i] = swapItem;
      next[j] = tmp;
    }
  }
  return next;
}

export function getNextTurnPlayerIndex(
  activePlayerIndex: number,
  playerCount: number,
  direction: TurnDirection = "clockwise",
): number {
  if (playerCount <= 0) return 0;
  if (direction === "counterclockwise") {
    return (activePlayerIndex - 1 + playerCount) % playerCount;
  }
  return (activePlayerIndex + 1) % playerCount;
}

/**
 * Returns the sequence of seat indices in turn order starting from `startingIndex`.
 */
export function computeTurnOrderIndices(
  playerCount: number,
  startingIndex: number,
  direction: TurnDirection = "clockwise",
): number[] {
  if (playerCount <= 0) return [];
  const safeStart = ((startingIndex % playerCount) + playerCount) % playerCount;
  const order: number[] = [];
  let cursor = safeStart;
  for (let i = 0; i < playerCount; i++) {
    order.push(cursor);
    cursor = getNextTurnPlayerIndex(cursor, playerCount, direction);
  }
  return order;
}
