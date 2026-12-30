import {
  ArrowLeftRight,
  Circle,
  Crown,
  Dices,
  GripVertical,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Shuffle,
  Users,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { selectFirstPlayerIndex } from "../../domain/rng.ts";
import { computeTurnOrderIndices, getTableSeatSlots } from "../../domain/seating.ts";
import type { InkColor, TableShape, TurnDirection } from "../../domain/types.ts";
import { INK_THEMES } from "../styles/inks.ts";

export interface SeatingPlayerItem {
  id: string;
  name: string;
  inks: InkColor[];
  deckName?: string | null;
}

interface DragState {
  fromIndex: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  isDragging: boolean;
  overIndex: number | null;
}

interface TableSeatingModalProps {
  open: boolean;
  players: readonly SeatingPlayerItem[];
  startingPlayerIndex: number;
  activePlayerIndex?: number;
  turnDirection: TurnDirection;
  tableShape: TableShape;
  canPickStarter?: boolean;
  onSwapSeats: (indexA: number, indexB: number) => void;
  onShuffleSeats: () => void;
  onToggleDirection: (direction: TurnDirection) => void;
  onChangeTableShape: (shape: TableShape) => void;
  onSelectStarter?: (index: number) => void;
  onClose: () => void;
}

const DRAG_THRESHOLD_PX = 8;

export function TableSeatingModal({
  open,
  players,
  startingPlayerIndex,
  activePlayerIndex,
  turnDirection,
  tableShape,
  canPickStarter = true,
  onSwapSeats,
  onShuffleSeats,
  onToggleDirection,
  onChangeTableShape,
  onSelectStarter,
  onClose,
}: TableSeatingModalProps) {
  const { t } = useTranslation();
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [drawnStarterName, setDrawnStarterName] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const seatRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const suppressClickRef = useRef(false);

  if (!open) return null;

  const slots = getTableSeatSlots(players.length, tableShape);
  const turnOrder = computeTurnOrderIndices(players.length, startingPlayerIndex, turnDirection);
  const rankBySeat = new Map<number, number>();
  turnOrder.forEach((seatIdx, orderPos) => {
    rankBySeat.set(seatIdx, orderPos + 1);
  });

  const findSeatIndexAtPoint = (
    clientX: number,
    clientY: number,
    excludeIndex: number,
  ): number | null => {
    for (let i = 0; i < players.length; i++) {
      if (i === excludeIndex) continue;
      const el = seatRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      // Slightly generous hit area (+10px) for comfortable drag & drop on touchscreens
      if (
        clientX >= rect.left - 10 &&
        clientX <= rect.right + 10 &&
        clientY >= rect.top - 10 &&
        clientY <= rect.bottom + 10
      ) {
        return i;
      }
    }
    return null;
  };

  const handlePointerDown = (index: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      fromIndex: index,
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
      isDragging: false,
      overIndex: null,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    setDrag((prev) => {
      if (!prev) return null;
      const dx = e.clientX - prev.startX;
      const dy = e.clientY - prev.startY;
      const movedEnough = prev.isDragging || Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX;
      const overIndex = movedEnough
        ? findSeatIndexAtPoint(e.clientX, e.clientY, prev.fromIndex)
        : null;
      return {
        ...prev,
        currentX: e.clientX,
        currentY: e.clientY,
        isDragging: movedEnough,
        overIndex,
      };
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!drag) return;
    if (drag.isDragging) {
      suppressClickRef.current = true;
      const dropIdx = drag.overIndex ?? findSeatIndexAtPoint(e.clientX, e.clientY, drag.fromIndex);
      if (dropIdx !== null && dropIdx !== drag.fromIndex) {
        onSwapSeats(drag.fromIndex, dropIdx);
        setSelectedSeat(null);
      }
    }
    setDrag(null);
  };

  const handleSeatClick = (index: number) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (selectedSeat === null) {
      setSelectedSeat(index);
      return;
    }
    if (selectedSeat === index) {
      setSelectedSeat(null);
      return;
    }
    onSwapSeats(selectedSeat, index);
    setSelectedSeat(null);
  };

  const handleDrawFirstPlayer = () => {
    if (!onSelectStarter || players.length < 2) return;
    const drawnIdx = selectFirstPlayerIndex(players.length);
    // Ensure clockwise order automatically after drawing the 1st player
    if (turnDirection !== "clockwise") {
      onToggleDirection("clockwise");
    }
    onSelectStarter(drawnIdx);
    const chosen = players[drawnIdx];
    setDrawnStarterName(chosen?.name ?? null);
    setSelectedSeat(null);
  };

  const handleSelectStarterDirect = (seatIdx: number) => {
    if (!canPickStarter || !onSelectStarter) return;
    if (turnDirection !== "clockwise") {
      onToggleDirection("clockwise");
    }
    onSelectStarter(seatIdx);
    setDrawnStarterName(null);
  };

  const draggedPlayer = drag?.isDragging ? players[drag.fromIndex] : null;
  const isRound = tableShape === "round";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="seating-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4"
    >
      <div className="surface-vellum flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/40 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-amber-300" />
            <div>
              <h2
                id="seating-modal-title"
                className="font-display text-lg font-bold text-amber-200"
              >
                {t("seating.title")}
              </h2>
              <p className="text-xs text-slate-400">{t("seating.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedSeat(null);
              setDrag(null);
              onClose();
            }}
            aria-label={t("effects.close")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto p-4 sm:p-5">
          {/* Table Shape Selector + Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Shape Toggle: Rectangular vs Round */}
            <fieldset className="inline-flex rounded-xl border border-white/10 bg-[#0b0f17] p-1">
              <button
                type="button"
                id="table-shape-rectangular"
                aria-pressed={!isRound}
                onClick={() => onChangeTableShape("rectangular")}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                  !isRound ? "bg-amber-500 text-slate-950" : "text-slate-300 hover:text-amber-200"
                }`}
              >
                <RectangleHorizontal className="h-3.5 w-3.5" />
                <span>{t("seating.rectangular")}</span>
              </button>
              <button
                type="button"
                id="table-shape-round"
                aria-pressed={isRound}
                onClick={() => onChangeTableShape("round")}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                  isRound ? "bg-amber-500 text-slate-950" : "text-slate-300 hover:text-amber-200"
                }`}
              >
                <Circle className="h-3.5 w-3.5" />
                <span>{t("seating.round")}</span>
              </button>
            </fieldset>

            {/* Draw 1st Player + Shuffle + Direction */}
            <div className="flex flex-wrap items-center gap-1.5">
              {canPickStarter && onSelectStarter && (
                <button
                  type="button"
                  id="seating-draw-starter-btn"
                  onClick={handleDrawFirstPlayer}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 text-xs font-bold text-amber-100 hover:bg-amber-500/30"
                >
                  <Dices className="h-4 w-4" />
                  <span>{t("seating.drawFirstPlayer")}</span>
                </button>
              )}

              <button
                type="button"
                id="seating-shuffle-btn"
                onClick={() => {
                  setSelectedSeat(null);
                  setDrawnStarterName(null);
                  onShuffleSeats();
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-3 text-xs font-semibold text-slate-200 hover:border-amber-400/40"
              >
                <Shuffle className="h-3.5 w-3.5 text-amber-300" />
                <span>{t("seating.shuffleSeats")}</span>
              </button>

              <button
                type="button"
                id="seating-direction-btn"
                onClick={() =>
                  onToggleDirection(
                    turnDirection === "clockwise" ? "counterclockwise" : "clockwise",
                  )
                }
                aria-label={
                  turnDirection === "clockwise"
                    ? t("seating.clockwise")
                    : t("seating.counterclockwise")
                }
                title={
                  turnDirection === "clockwise"
                    ? t("seating.clockwise")
                    : t("seating.counterclockwise")
                }
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-2.5 text-xs font-semibold text-slate-200 hover:border-amber-400/40"
              >
                {turnDirection === "clockwise" ? (
                  <RotateCw className="h-4 w-4 text-amber-300" />
                ) : (
                  <RotateCcw className="h-4 w-4 text-amber-300" />
                )}
              </button>
            </div>
          </div>

          {drawnStarterName && (
            <div
              data-testid="seating-drawn-banner"
              className="flex items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200"
            >
              <Crown className="h-4 w-4 text-amber-300" />
              <span>{t("seating.drawnBanner", { name: drawnStarterName })}</span>
            </div>
          )}

          {/* Session-once Seating Notice */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/[0.08] px-3 py-2 text-xs text-amber-100">
            <span className="font-semibold text-amber-200">{t("seating.sessionOnceBadge")}</span>
            <span className="text-[11px] text-slate-300">{t("seating.sessionOnceHint")}</span>
          </div>

          {/* Interactive 3D Tabletop Map (Drag & Drop + Tap-to-Swap) */}
          <div
            data-testid="table-seating-canvas"
            data-table-shape={tableShape}
            className="seating-stage-3d relative mx-auto h-80 w-full max-w-xl select-none rounded-2xl border border-amber-400/20 bg-[radial-gradient(ellipse_at_50%_40%,rgba(229,179,75,0.09),#090d16_75%)] p-4 sm:h-88"
          >
            {/* 3D Table Surface: Rectangular vs Round */}
            <div
              data-testid="table-surface"
              className={`seating-table-3d absolute flex flex-col items-center justify-center border-2 border-amber-400/40 transition-all duration-300 ${
                isRound
                  ? "left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full sm:h-48 sm:w-48"
                  : "inset-x-[18%] inset-y-[26%] rounded-3xl"
              }`}
            >
              {turnDirection === "clockwise" ? (
                <RotateCw className="h-7 w-7 text-amber-400/75" />
              ) : (
                <RotateCcw className="h-7 w-7 text-amber-400/75" />
              )}
              <span className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-amber-100/80">
                {isRound ? t("seating.round") : t("seating.rectangular")}
              </span>
              {selectedSeat !== null && !drag?.isDragging && (
                <span className="mt-1 flex items-center gap-1 rounded-full bg-amber-500/25 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  <ArrowLeftRight className="h-3 w-3" />
                  {t("seating.tapToSwap")}
                </span>
              )}
              {drag?.isDragging && (
                <span className="mt-1 rounded-full bg-amber-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  {t("seating.dropHere")}
                </span>
              )}
            </div>

            {/* Seat Nodes */}
            {players.map((player, idx) => {
              const slot = slots[idx];
              if (!slot) return null;
              const isSelected = selectedSeat === idx;
              const isBeingDragged = drag?.isDragging && drag.fromIndex === idx;
              const isDropTarget = drag?.isDragging && drag.overIndex === idx;
              const isStarter = idx === startingPlayerIndex;
              const isActive = activePlayerIndex !== undefined && idx === activePlayerIndex;
              const turnRank = rankBySeat.get(idx) ?? idx + 1;

              return (
                <button
                  key={player.id}
                  ref={(el) => {
                    seatRefs.current[idx] = el;
                  }}
                  type="button"
                  data-testid={`seat-node-${idx}`}
                  onPointerDown={(e) => handlePointerDown(idx, e)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={() => setDrag(null)}
                  onClick={() => handleSeatClick(idx)}
                  style={{
                    left: `${slot.xPercent}%`,
                    top: `${slot.yPercent}%`,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 touch-none cursor-grab active:cursor-grabbing min-w-28 max-w-36 rounded-xl border px-2.5 py-2 text-left transition ${
                    isBeingDragged
                      ? "z-10 scale-95 border-dashed border-amber-400/50 bg-amber-500/10 opacity-45"
                      : isDropTarget
                        ? "z-20 scale-110 border-emerald-400 bg-emerald-500/25 shadow-lg shadow-emerald-500/25 ring-2 ring-emerald-400/60"
                        : isSelected
                          ? "z-20 scale-105 border-amber-400 bg-amber-500/25 shadow-lg shadow-amber-500/20"
                          : isActive
                            ? "z-10 border-emerald-400/70 bg-emerald-500/15"
                            : "z-10 border-white/15 bg-[#141926] hover:border-amber-400/45"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1">
                      <GripVertical className="h-3 w-3 text-slate-500" />
                      <span
                        data-testid={`seat-rank-${idx}`}
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                          turnRank === 1
                            ? "bg-amber-500 text-slate-950"
                            : "bg-amber-500/20 text-amber-200"
                        }`}
                      >
                        {turnRank}º
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {player.inks.map((ink) => (
                        <span
                          key={ink}
                          className="h-2.5 w-2.5 rounded-full border border-white/25"
                          style={{ backgroundColor: INK_THEMES[ink].hex }}
                        />
                      ))}
                      {isStarter && <Crown className="h-3.5 w-3.5 text-amber-300" />}
                    </div>
                  </div>
                  <p className="mt-1 truncate text-xs font-bold text-slate-100">{player.name}</p>
                  {player.deckName && (
                    <p className="truncate text-[10px] text-slate-400">{player.deckName}</p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Turn Order Strip */}
          <div className="rounded-xl border border-white/10 bg-[#0b0f17] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t("seating.turnOrderLabel")}
            </p>
            <div
              data-testid="seating-turn-order"
              className="mt-2 flex flex-wrap items-center gap-1.5"
            >
              {turnOrder.map((seatIdx, pos) => {
                const p = players[seatIdx];
                if (!p) return null;
                return (
                  <div key={p.id} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canPickStarter || !onSelectStarter}
                      onClick={() => handleSelectStarterDirect(seatIdx)}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${
                        seatIdx === startingPlayerIndex
                          ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                          : "border-white/10 bg-[#141926] text-slate-200"
                      } disabled:cursor-default`}
                    >
                      <span className="font-mono text-[10px] text-slate-400">{pos + 1}º</span>
                      <span>{p.name}</span>
                    </button>
                    {pos < turnOrder.length - 1 && (
                      <span className="text-xs text-slate-500">→</span>
                    )}
                  </div>
                );
              })}
            </div>
            {canPickStarter && onSelectStarter && (
              <p className="mt-1.5 text-[11px] text-slate-500">{t("seating.starterHint")}</p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-white/10 px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={() => {
              setSelectedSeat(null);
              setDrag(null);
              onClose();
            }}
            className="min-h-12 w-full rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            {t("seating.done")}
          </button>
        </div>
      </div>

      {/* Floating Drag Ghost */}
      {drag?.isDragging && draggedPlayer && (
        <div
          style={{
            left: drag.currentX,
            top: drag.currentY,
          }}
          className="pointer-events-none fixed z-[80] -translate-x-1/2 -translate-y-1/2 min-w-28 rounded-xl border border-amber-400 bg-[#182135]/95 px-3 py-2 shadow-2xl shadow-amber-500/30"
        >
          <div className="flex items-center gap-1.5">
            <GripVertical className="h-3 w-3 text-amber-300" />
            <span className="truncate text-xs font-bold text-amber-100">{draggedPlayer.name}</span>
          </div>
        </div>
      )}
    </div>
  );
}
