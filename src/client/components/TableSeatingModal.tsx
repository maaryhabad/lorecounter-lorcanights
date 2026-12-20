import { ArrowLeftRight, Crown, RotateCcw, RotateCw, Shuffle, Users, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { computeTurnOrderIndices, getTableSeatSlots } from "../../domain/seating.ts";
import type { InkColor, TurnDirection } from "../../domain/types.ts";
import { INK_THEMES } from "../styles/inks.ts";

export interface SeatingPlayerItem {
  id: string;
  name: string;
  inks: InkColor[];
  deckName?: string | null;
}

interface TableSeatingModalProps {
  open: boolean;
  players: readonly SeatingPlayerItem[];
  startingPlayerIndex: number;
  activePlayerIndex?: number;
  turnDirection: TurnDirection;
  canPickStarter?: boolean;
  onSwapSeats: (indexA: number, indexB: number) => void;
  onShuffleSeats: () => void;
  onToggleDirection: (direction: TurnDirection) => void;
  onSelectStarter?: (index: number) => void;
  onClose: () => void;
}

export function TableSeatingModal({
  open,
  players,
  startingPlayerIndex,
  activePlayerIndex,
  turnDirection,
  canPickStarter = false,
  onSwapSeats,
  onShuffleSeats,
  onToggleDirection,
  onSelectStarter,
  onClose,
}: TableSeatingModalProps) {
  const { t } = useTranslation();
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);

  if (!open) return null;

  const slots = getTableSeatSlots(players.length);
  const turnOrder = computeTurnOrderIndices(players.length, startingPlayerIndex, turnDirection);
  const rankBySeat = new Map<number, number>();
  turnOrder.forEach((seatIdx, orderPos) => {
    rankBySeat.set(seatIdx, orderPos + 1);
  });

  const handleSeatClick = (index: number) => {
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
              onClose();
            }}
            aria-label={t("effects.close")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Quick Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              id="seating-direction-btn"
              onClick={() =>
                onToggleDirection(turnDirection === "clockwise" ? "counterclockwise" : "clockwise")
              }
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-[#141926] px-3.5 text-xs font-semibold text-slate-200 hover:border-amber-400/40"
            >
              {turnDirection === "clockwise" ? (
                <RotateCw className="h-4 w-4 text-amber-300" />
              ) : (
                <RotateCcw className="h-4 w-4 text-amber-300" />
              )}
              <span>
                {turnDirection === "clockwise"
                  ? t("seating.clockwise")
                  : t("seating.counterclockwise")}
              </span>
            </button>

            <button
              type="button"
              id="seating-shuffle-btn"
              onClick={() => {
                setSelectedSeat(null);
                onShuffleSeats();
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              <Shuffle className="h-4 w-4" />
              <span>{t("seating.shuffleSeats")}</span>
            </button>
          </div>

          {/* Interactive Tabletop Map */}
          <div className="relative mx-auto h-72 w-full max-w-xl rounded-2xl border border-white/10 bg-[#0b0f17] p-4 sm:h-80">
            {/* Table surface */}
            <div className="absolute inset-x-[18%] inset-y-[26%] flex flex-col items-center justify-center rounded-3xl border border-amber-400/25 bg-gradient-to-br from-[#162033] to-[#0f1624] shadow-inner">
              {turnDirection === "clockwise" ? (
                <RotateCw className="h-7 w-7 text-amber-400/60" />
              ) : (
                <RotateCcw className="h-7 w-7 text-amber-400/60" />
              )}
              <span className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t("seating.tableCenter")}
              </span>
              {selectedSeat !== null && (
                <span className="mt-1 flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  <ArrowLeftRight className="h-3 w-3" />
                  {t("seating.tapToSwap")}
                </span>
              )}
            </div>

            {/* Seat Nodes */}
            {players.map((player, idx) => {
              const slot = slots[idx];
              if (!slot) return null;
              const isSelected = selectedSeat === idx;
              const isStarter = idx === startingPlayerIndex;
              const isActive = activePlayerIndex !== undefined && idx === activePlayerIndex;
              const turnRank = rankBySeat.get(idx) ?? idx + 1;

              return (
                <button
                  key={player.id}
                  type="button"
                  data-testid={`seat-node-${idx}`}
                  onClick={() => handleSeatClick(idx)}
                  style={{
                    left: `${slot.xPercent}%`,
                    top: `${slot.yPercent}%`,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 min-w-28 max-w-36 rounded-xl border px-2.5 py-2 text-left transition ${
                    isSelected
                      ? "z-20 scale-105 border-amber-400 bg-amber-500/25 shadow-lg shadow-amber-500/20"
                      : isActive
                        ? "z-10 border-emerald-400/70 bg-emerald-500/15"
                        : "z-10 border-white/15 bg-[#141926] hover:border-amber-400/45"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/20 font-mono text-[10px] font-bold text-amber-200">
                      {turnRank}º
                    </span>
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
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {turnOrder.map((seatIdx, pos) => {
                const p = players[seatIdx];
                if (!p) return null;
                return (
                  <div key={p.id} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canPickStarter || !onSelectStarter}
                      onClick={() => onSelectStarter?.(seatIdx)}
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
            {canPickStarter && (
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
              onClose();
            }}
            className="min-h-12 w-full rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            {t("seating.done")}
          </button>
        </div>
      </div>
    </div>
  );
}
