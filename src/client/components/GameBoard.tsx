import {
  ArrowRightCircle,
  Box,
  Crown,
  Flame,
  Focus,
  HelpCircle,
  History,
  LayoutGrid,
  List,
  LogOut,
  Minus,
  Plus,
  QrCode,
  Redo2,
  RotateCcw,
  RotateCw,
  Skull,
  Sun,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  canRedo,
  canUndo,
  getActivePlayer,
  isMagicMatch,
  isPlayerEliminated,
} from "../../domain/engine.ts";
import { computeTurnOrderIndices } from "../../domain/seating.ts";
import type { TableShape } from "../../domain/types.ts";
import { useTimerTick } from "../hooks/useTimerTick.ts";
import { useWakeLock } from "../hooks/useWakeLock.ts";
import { type BoardLayoutMode, useMatchStore } from "../store/matchStore.ts";
import { INK_THEMES } from "../styles/inks.ts";
import { MANA_THEMES } from "../styles/mana.ts";
import { EffectPickerModal } from "./EffectPickerModal.tsx";
import { HistoryDrawer } from "./HistoryDrawer.tsx";
import { PlayerPanel } from "./PlayerPanel.tsx";
import { RoomShareModal } from "./RoomShareModal.tsx";
import { TableSeatingModal } from "./TableSeatingModal.tsx";
import { TimerBar } from "./TimerBar.tsx";
import { TriggerModal } from "./TriggerModal.tsx";
import { TutorialModal } from "./TutorialModal.tsx";
import { VictoryModal } from "./VictoryModal.tsx";

const LAYOUT_CYCLE: readonly BoardLayoutMode[] = ["tabletop3d", "focus", "tabletop", "compact"];

/**
 * Returns Tailwind CSS Grid container classes that fill the iPad/tablet viewport
 * cleanly while matching the exact physical table shape and player count.
 */
function getArenaGridClasses(
  playerCount: number,
  tableShape: TableShape,
  compact: boolean,
): string {
  if (compact) {
    return "grid-cols-1 auto-rows-min";
  }
  switch (playerCount) {
    case 2:
      return "grid-cols-1 grid-rows-2";
    case 3:
      return "grid-cols-1 sm:grid-cols-2 sm:grid-rows-2";
    case 4:
      if (tableShape === "round") {
        return "grid-cols-1 sm:grid-cols-2 sm:grid-rows-2 lg:grid-cols-3 lg:grid-rows-3";
      }
      return "grid-cols-1 sm:grid-cols-2 sm:grid-rows-2";
    case 5:
      return "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 md:grid-rows-2";
    default:
      return "grid-cols-1 sm:grid-cols-2";
  }
}

/**
 * Maps each player's seat index (0..N-1) to its exact physical grid cell so the
 * in-game tabletop matches the clockwise arrangement configured in TableSeatingModal 1:1.
 */
function getSeatPlacementClasses(
  seatIndex: number,
  playerCount: number,
  tableShape: TableShape,
  compact: boolean,
): string {
  if (compact) return "";

  if (playerCount === 2) {
    // Seat 0: Top (across), Seat 1: Bottom (facing user)
    return seatIndex === 0 ? "row-start-1" : "row-start-2";
  }

  if (playerCount === 3) {
    // Clockwise: 0 (top center) -> 1 (bottom right) -> 2 (bottom left)
    switch (seatIndex) {
      case 0:
        return "sm:col-span-2 sm:row-start-1";
      case 1:
        return "sm:col-start-2 sm:row-start-2";
      case 2:
        return "sm:col-start-1 sm:row-start-2";
      default:
        return "";
    }
  }

  if (playerCount === 4) {
    if (tableShape === "round") {
      // On large/iPad landscape: true circular compass (top, right, bottom, left)
      // On smaller screens: exact clockwise 2x2 (top-left, top-right, bottom-right, bottom-left)
      switch (seatIndex) {
        case 0:
          return "sm:col-start-1 sm:row-start-1 lg:col-start-2 lg:row-start-1";
        case 1:
          return "sm:col-start-2 sm:row-start-1 lg:col-start-3 lg:row-start-2";
        case 2:
          return "sm:col-start-2 sm:row-start-2 lg:col-start-2 lg:row-start-3";
        case 3:
          return "sm:col-start-1 sm:row-start-2 lg:col-start-1 lg:row-start-2";
        default:
          return "";
      }
    }
    // Rectangular 2x2 clockwise: 0 (top-left) -> 1 (top-right) -> 2 (bottom-right) -> 3 (bottom-left)
    switch (seatIndex) {
      case 0:
        return "sm:col-start-1 sm:row-start-1";
      case 1:
        return "sm:col-start-2 sm:row-start-1";
      case 2:
        return "sm:col-start-2 sm:row-start-2";
      case 3:
        return "sm:col-start-1 sm:row-start-2";
      default:
        return "";
    }
  }

  if (playerCount === 5) {
    // Clockwise around tabletop: 0 (top-left) -> 1 (top-mid) -> 2 (right full height) -> 3 (bottom-mid) -> 4 (bottom-left)
    switch (seatIndex) {
      case 0:
        return "md:col-start-1 md:row-start-1";
      case 1:
        return "md:col-start-2 md:row-start-1";
      case 2:
        return "md:col-start-3 md:row-start-1 md:row-span-2";
      case 3:
        return "md:col-start-2 md:row-start-2";
      case 4:
        return "md:col-start-1 md:row-start-2";
      default:
        return "";
    }
  }

  return "";
}

export function GameBoard() {
  const { t } = useTranslation();
  useTimerTick();
  const wakeLock = useWakeLock();

  const match = useMatchStore((s) => s.match);
  const roomCode = useMatchStore((s) => s.roomCode);
  const roomStatus = useMatchStore((s) => s.roomStatus);
  const connectedPeers = useMatchStore((s) => s.connectedPeers);
  const setRoomShareOpen = useMatchStore((s) => s.setRoomShareOpen);
  const soundMuted = useMatchStore((s) => s.soundMuted);
  const layoutMode = useMatchStore((s) => s.layoutMode);
  const toggleMute = useMatchStore((s) => s.toggleMute);
  const setLayoutMode = useMatchStore((s) => s.setLayoutMode);
  const undoAction = useMatchStore((s) => s.undoAction);
  const redoAction = useMatchStore((s) => s.redoAction);
  const passTurn = useMatchStore((s) => s.passTurn);
  const changeLore = useMatchStore((s) => s.changeLore);
  const setHistoryOpen = useMatchStore((s) => s.setHistoryOpen);
  const seatingModalOpen = useMatchStore((s) => s.seatingModalOpen);
  const setSeatingModalOpen = useMatchStore((s) => s.setSeatingModalOpen);
  const swapSeats = useMatchStore((s) => s.swapSeats);
  const shuffleSeats = useMatchStore((s) => s.shuffleSeats);
  const setTurnDirection = useMatchStore((s) => s.setTurnDirection);
  const setTableShape = useMatchStore((s) => s.setTableShape);
  const setStartingPlayer = useMatchStore((s) => s.setStartingPlayer);
  const exitToSetup = useMatchStore((s) => s.exitToSetup);

  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);

  const activePlayerId = match ? getActivePlayer(match).id : null;

  // Automatically snap mobile focus back to the active player whenever the turn changes
  useEffect(() => {
    if (activePlayerId) {
      setInspectedPlayerId(null);
    }
  }, [activePlayerId]);

  if (!match) return null;

  const activePlayer = getActivePlayer(match);
  const isMagic = isMagicMatch(match);
  const isCompact = layoutMode === "compact";
  const isFocus = layoutMode === "focus";
  const is3d = layoutMode === "tabletop3d";
  const tableShape: TableShape = match.tableShape ?? "rectangular";
  const turnDirection = match.turnDirection ?? "clockwise";

  const turnOrder = computeTurnOrderIndices(
    match.players.length,
    match.startingPlayerIndex,
    turnDirection,
  );
  const rankBySeat = new Map<number, number>();
  turnOrder.forEach((seatIdx, pos) => {
    rankBySeat.set(seatIdx, pos + 1);
  });

  const handleCycleLayout = () => {
    const idx = LAYOUT_CYCLE.indexOf(layoutMode);
    const next = LAYOUT_CYCLE[(idx + 1) % LAYOUT_CYCLE.length] ?? "tabletop3d";
    setLayoutMode(next);
  };

  const layoutLabel =
    layoutMode === "tabletop3d"
      ? t("table3d.mode3d")
      : layoutMode === "focus"
        ? t("table3d.modeFocus")
        : layoutMode === "tabletop"
          ? t("table3d.mode2d")
          : t("table3d.modeCompact");

  const handleExit = () => {
    if (window.confirm(t("board.confirmNewMatch"))) {
      exitToSetup();
    }
  };

  const focusedPlayer =
    (inspectedPlayerId ? match.players.find((p) => p.id === inspectedPlayerId) : null) ??
    activePlayer;
  const focusedSeatIdx = match.players.findIndex((p) => p.id === focusedPlayer.id);
  const otherPlayers = match.players.filter((p) => p.id !== focusedPlayer.id);

  return (
    <div
      className={`lorcana-arena-bg flex w-full flex-col ${
        isCompact || isFocus ? "min-h-dvh" : "min-h-dvh sm:h-dvh sm:overflow-hidden"
      }`}
    >
      {/* Sleek Single-Row Magical Top HUD */}
      <header className="sticky top-0 z-30 shrink-0 border-b border-amber-300/15 bg-[#070a14]/92 px-2.5 py-2 backdrop-blur-md sm:px-4">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
          {/* Round / Turn & Active Player */}
          <div className="flex items-center gap-2">
            <img
              src="/favicon.svg"
              alt=""
              className="h-7 w-7 rounded-lg border border-amber-400/35 shadow-sm shadow-amber-500/20 sm:h-8 sm:w-8 sm:rounded-xl"
            />
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="font-display text-xs font-bold tracking-wide text-amber-200 sm:text-base">
                  {t("board.round", { round: match.roundNumber })}
                </h1>
                <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-200 sm:text-[11px]">
                  {t("board.turn", { turn: match.turnNumber })}
                </span>
                {isMagic && (
                  <span
                    data-testid="magic-mode-badge"
                    className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-200 sm:text-[11px]"
                  >
                    <Flame className="h-3 w-3 text-rose-400" />
                    <span>
                      MTG
                      {match.magicFormat ? ` • ${t(`magic.formats.${match.magicFormat}`)}` : ""}
                    </span>
                  </span>
                )}
                {match.sessionRoundNumber && (
                  <span
                    data-testid="session-round-badge"
                    className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 sm:text-[11px]"
                  >
                    {t("decks.sessionRound", { round: match.sessionRoundNumber })}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 sm:text-xs">
                {t("board.activeTurn")}:{" "}
                <strong className="font-display text-amber-200">{activePlayer.name}</strong>
              </p>
            </div>
          </div>

          {/* Real-time Session Pill */}
          {roomCode && (
            <button
              type="button"
              data-testid="room-hud-badge"
              onClick={() => setRoomShareOpen(true)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition sm:min-h-10 sm:gap-2 sm:px-3 ${
                roomStatus === "connected"
                  ? "border-emerald-400/40 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20"
                  : "border-amber-400/40 bg-amber-500/15 text-amber-200"
              }`}
            >
              {roomStatus === "connected" ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              <span className="font-mono font-bold">{roomCode}</span>
              <span className="rounded-full bg-black/35 px-1.5 py-0.5 text-[10px]">
                {connectedPeers}
              </span>
              <QrCode className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Tournament Timer */}
          <TimerBar />

          {/* Utility Controls */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              disabled={!canUndo(match)}
              onClick={undoAction}
              aria-label={t("board.undo")}
              title={t("board.undo")}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-white/10 bg-[#121829] text-slate-200 transition hover:border-amber-400/45 disabled:opacity-35 sm:min-h-10 sm:min-w-10"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!canRedo(match)}
              onClick={redoAction}
              aria-label={t("board.redo")}
              title={t("board.redo")}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-white/10 bg-[#121829] text-slate-200 transition hover:border-amber-400/45 disabled:opacity-35 sm:min-h-10 sm:min-w-10"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label={t("board.log")}
              title={t("board.log")}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-white/10 bg-[#121829] text-slate-200 transition hover:border-amber-400/45 sm:min-h-10 sm:min-w-10"
            >
              <History className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={soundMuted ? t("board.unmute") : t("board.mute")}
              title={soundMuted ? t("board.unmute") : t("board.mute")}
              className={`inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border transition sm:min-h-10 sm:min-w-10 ${
                soundMuted
                  ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                  : "border-white/10 bg-[#121829] text-slate-200 hover:border-amber-400/45"
              }`}
            >
              {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            {wakeLock.supported && (
              <button
                type="button"
                onClick={wakeLock.toggle}
                aria-pressed={wakeLock.active}
                aria-label={wakeLock.active ? t("board.wakeLockOn") : t("board.wakeLockOff")}
                title={wakeLock.active ? t("board.wakeLockOn") : t("board.wakeLockOff")}
                className={`inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border transition sm:min-h-10 sm:min-w-10 ${
                  wakeLock.active
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                    : "border-white/10 bg-[#121829] text-slate-400 hover:text-slate-200"
                }`}
              >
                <Sun className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              id="board-seating-btn"
              onClick={() => setSeatingModalOpen(true)}
              aria-label={t("seating.button")}
              title={t("seating.button")}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/12 text-amber-200 transition hover:bg-amber-500/22 sm:min-h-10 sm:min-w-10"
            >
              <Users className="h-4 w-4" />
            </button>
            <button
              type="button"
              data-testid="layout-mode-btn"
              onClick={handleCycleLayout}
              aria-label={layoutLabel}
              title={layoutLabel}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-amber-400/30 bg-[#121829] px-2 text-[11px] font-semibold text-amber-200 transition hover:border-amber-400/60 sm:min-h-10 sm:px-2.5"
            >
              {is3d ? (
                <Box className="h-4 w-4" />
              ) : isFocus ? (
                <Focus className="h-4 w-4" />
              ) : isCompact ? (
                <List className="h-4 w-4" />
              ) : (
                <LayoutGrid className="h-4 w-4" />
              )}
              <span className="hidden md:inline">{layoutLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => setTutorialOpen(true)}
              aria-label={t("tutorial.button")}
              title={t("tutorial.button")}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-white/10 bg-[#121829] text-amber-200 transition hover:border-amber-400/45 sm:min-h-10 sm:min-w-10"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleExit}
              aria-label={t("board.newMatch")}
              title={t("board.newMatch")}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-white/10 bg-[#121829] text-slate-300 transition hover:border-rose-400/40 hover:text-rose-200 sm:min-h-10 sm:min-w-10"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Arena: Mobile Active-Turn Focus Mode OR 3D / 2D / Compact Tabletop */}
      {isFocus ? (
        <main
          data-testid="mobile-focus-arena"
          className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 p-3 pb-24"
        >
          {/* Return to active player banner if inspecting an opponent */}
          {focusedPlayer.id !== activePlayer.id && (
            <button
              type="button"
              onClick={() => setInspectedPlayerId(null)}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 text-xs font-bold text-amber-100 shadow-sm"
            >
              <Crown className="h-4 w-4 text-amber-300" />
              <span>{t("table3d.backToActiveTurn", { name: activePlayer.name })}</span>
            </button>
          )}

          {/* Hero Active-Turn Player Panel */}
          <div className="flex-1">
            <PlayerPanel
              player={focusedPlayer}
              isActiveTurn={focusedPlayer.id === activePlayer.id}
              turnRank={rankBySeat.get(focusedSeatIdx)}
              targetLore={match.targetLore}
              effects={match.activeEffects.filter(
                (eff) =>
                  eff.sourcePlayerId === focusedPlayer.id ||
                  (eff.targetScope === "SPECIFIC_PLAYER" &&
                    eff.targetPlayerId === focusedPlayer.id),
              )}
              allowRotation={false}
              compact
              tableShape={tableShape}
              gameType={match.gameType ?? "lorcana"}
              commanderDamageEnabled={Boolean(match.commanderDamageEnabled)}
              opponents={match.players.filter((o) => o.id !== focusedPlayer.id)}
            />
          </div>

          {/* Other Players Quick Strip (tap to focus or use quick -1/+1) */}
          <section aria-label={t("table3d.otherPlayers")} className="space-y-2">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-widest text-slate-400">
              {t("table3d.otherPlayers")}
            </h2>
            <div className="grid grid-cols-1 gap-2 xs:grid-cols-2">
              {otherPlayers.map((p) => {
                const seatIdx = match.players.findIndex((item) => item.id === p.id);
                const isTurn = p.id === activePlayer.id;
                const rank = rankBySeat.get(seatIdx);
                const pEliminated = isPlayerEliminated(match, p);
                const unitLabel = isMagic ? t("magic.lifeUnit") : "Lore";
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-2 rounded-2xl border p-2.5 transition ${
                      pEliminated
                        ? "border-rose-500/40 bg-rose-950/20 opacity-70"
                        : isTurn
                          ? "border-amber-400/70 bg-amber-500/15"
                          : "border-white/10 bg-[#0d1323]/90"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setInspectedPlayerId(p.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      {rank !== undefined && (
                        <span
                          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                            isTurn ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
                          }`}
                        >
                          {rank}º
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-slate-100">
                            {p.name}
                          </span>
                          {pEliminated ? (
                            <Skull className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                          ) : (
                            isTurn && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1">
                          {isMagic
                            ? (p.manaColors ?? []).map((color) => (
                                <span
                                  key={color}
                                  className={`h-2 w-2 rounded-full ${MANA_THEMES[color].dotClass}`}
                                />
                              ))
                            : p.inks.map((ink) => (
                                <span
                                  key={ink}
                                  className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`}
                                />
                              ))}
                          {(p.deckNickname || p.deckName) && (
                            <span className="truncate text-[10px] text-amber-200/80">
                              {p.deckNickname ?? p.deckName}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => changeLore(p.id, -1)}
                        disabled={!isMagic && p.lore <= 0}
                        aria-label={`-1 ${unitLabel} ${p.name}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#141b2e] text-slate-200 active:scale-95 disabled:opacity-35"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="lore-numeral w-9 text-center text-xl font-extrabold text-amber-100">
                        {p.lore}
                      </span>
                      <button
                        type="button"
                        onClick={() => changeLore(p.id, 1)}
                        aria-label={`+1 ${unitLabel} ${p.name}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/20 text-amber-100 active:scale-95"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </main>
      ) : (
        <main
          className={`relative mx-auto flex w-full max-w-[1600px] flex-1 flex-col p-2.5 sm:min-h-0 sm:p-4 ${
            isCompact ? "pb-24" : ""
          } ${is3d ? "tabletop-3d-stage" : ""}`}
        >
          <div
            data-testid="tabletop-surface-wrapper"
            data-3d={is3d ? "true" : "false"}
            className={`relative flex flex-1 flex-col sm:min-h-0 ${
              is3d
                ? `tabletop-3d-surface p-3 sm:p-4 ${
                    tableShape === "round" ? "tabletop-3d-round" : "rounded-[2rem]"
                  }`
                : ""
            }`}
          >
            {/* Subtle Luminous Round Table Ring Backdrop */}
            {!isCompact && tableShape === "round" && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 hidden h-[76%] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-300/22 bg-[radial-gradient(circle,rgba(229,179,75,0.08)_0%,transparent_70%)] shadow-[0_0_60px_-15px_rgba(229,179,75,0.28)] sm:block"
              />
            )}

            <div
              data-testid="game-arena-grid"
              data-table-shape={tableShape}
              className={`relative z-10 grid flex-1 gap-2.5 sm:min-h-0 sm:gap-3.5 ${getArenaGridClasses(
                match.players.length,
                tableShape,
                isCompact,
              )}`}
            >
              {/* Decorative Inkwell Centerpiece for 4-player Round Table on iPad/Desktop */}
              {!isCompact && tableShape === "round" && match.players.length === 4 && (
                <div
                  aria-hidden="true"
                  className="hidden lg:col-start-2 lg:row-start-2 lg:flex lg:items-center lg:justify-center"
                >
                  <div className="flex h-36 w-36 flex-col items-center justify-center rounded-full border border-amber-300/35 bg-[#070a14]/85 text-center shadow-[0_0_40px_-10px_rgba(229,179,75,0.4)] backdrop-blur-md">
                    {turnDirection === "clockwise" ? (
                      <RotateCw className="h-7 w-7 text-amber-300/80" />
                    ) : (
                      <RotateCcw className="h-7 w-7 text-amber-300/80" />
                    )}
                    <span className="mt-1.5 font-display text-xs font-bold tracking-wider text-amber-200">
                      {t("board.round", { round: match.roundNumber })}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {t("board.turn", { turn: match.turnNumber })}
                    </span>
                  </div>
                </div>
              )}

              {match.players.map((player, idx) => {
                const playerEffects = match.activeEffects.filter(
                  (eff) =>
                    eff.sourcePlayerId === player.id ||
                    (eff.targetScope === "SPECIFIC_PLAYER" && eff.targetPlayerId === player.id),
                );
                const placementClasses = getSeatPlacementClasses(
                  idx,
                  match.players.length,
                  tableShape,
                  isCompact,
                );
                return (
                  <PlayerPanel
                    key={player.id}
                    player={player}
                    isActiveTurn={player.id === activePlayer.id}
                    turnRank={rankBySeat.get(idx)}
                    targetLore={match.targetLore}
                    effects={playerEffects}
                    allowRotation={!isCompact}
                    compact={isCompact}
                    is3d={is3d}
                    tableShape={tableShape}
                    gameType={match.gameType ?? "lorcana"}
                    commanderDamageEnabled={Boolean(match.commanderDamageEnabled)}
                    opponents={match.players.filter((o) => o.id !== player.id)}
                    className={placementClasses}
                  />
                );
              })}
            </div>
          </div>
        </main>
      )}

      {/* Compact Floating-Feel Bottom Pass Turn Bar */}
      <footer
        className={`z-30 shrink-0 border-t border-amber-300/15 bg-[#070a14]/94 px-4 py-2.5 backdrop-blur-md ${
          isCompact || isFocus ? "fixed inset-x-0 bottom-0" : "sticky bottom-0 sm:static"
        }`}
      >
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
            {turnDirection === "clockwise" ? (
              <RotateCw className="h-3.5 w-3.5 text-amber-300/80" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5 text-amber-300/80" />
            )}
            <span className="font-display font-semibold text-amber-200/90">
              {t("board.round", { round: match.roundNumber })} •{" "}
              {t("board.turn", { turn: match.turnNumber })}
            </span>
          </div>
          <button
            type="button"
            id="pass-turn-btn"
            onClick={passTurn}
            className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-400 px-7 font-display text-sm font-bold tracking-wide text-slate-950 shadow-[0_0_24px_-4px_rgba(229,179,75,0.55)] transition hover:brightness-110 active:scale-[0.98] sm:w-auto sm:min-w-64 sm:text-base"
          >
            <span>{t("board.passTurn")}</span>
            <ArrowRightCircle className="h-5 w-5" />
          </button>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <TriggerModal />
      <EffectPickerModal />
      <HistoryDrawer />
      <VictoryModal />
      <RoomShareModal />
      <TutorialModal open={tutorialOpen} onClose={() => setTutorialOpen(false)} />
      <TableSeatingModal
        open={seatingModalOpen}
        players={match.players}
        startingPlayerIndex={match.startingPlayerIndex}
        activePlayerIndex={match.activePlayerIndex}
        turnDirection={turnDirection}
        tableShape={tableShape}
        canPickStarter
        onSwapSeats={swapSeats}
        onShuffleSeats={shuffleSeats}
        onToggleDirection={setTurnDirection}
        onChangeTableShape={setTableShape}
        onSelectStarter={setStartingPlayer}
        onClose={() => setSeatingModalOpen(false)}
      />
    </div>
  );
}
