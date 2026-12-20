import {
  ArrowRightCircle,
  Globe,
  History,
  LayoutGrid,
  List,
  LogOut,
  QrCode,
  Redo2,
  RotateCcw,
  RotateCw,
  Sun,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { canRedo, canUndo, getActivePlayer } from "../../domain/engine.ts";
import { computeTurnOrderIndices } from "../../domain/seating.ts";
import type { TableShape } from "../../domain/types.ts";
import { useTimerTick } from "../hooks/useTimerTick.ts";
import { useWakeLock } from "../hooks/useWakeLock.ts";
import { type SupportedLocale, setAppLocale } from "../i18n/index.ts";
import { useMatchStore } from "../store/matchStore.ts";
import { EffectPickerModal } from "./EffectPickerModal.tsx";
import { HistoryDrawer } from "./HistoryDrawer.tsx";
import { PlayerPanel } from "./PlayerPanel.tsx";
import { RoomShareModal } from "./RoomShareModal.tsx";
import { TableSeatingModal } from "./TableSeatingModal.tsx";
import { TimerBar } from "./TimerBar.tsx";
import { TriggerModal } from "./TriggerModal.tsx";
import { VictoryModal } from "./VictoryModal.tsx";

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
  const { t, i18n } = useTranslation();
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
  const setHistoryOpen = useMatchStore((s) => s.setHistoryOpen);
  const seatingModalOpen = useMatchStore((s) => s.seatingModalOpen);
  const setSeatingModalOpen = useMatchStore((s) => s.setSeatingModalOpen);
  const swapSeats = useMatchStore((s) => s.swapSeats);
  const shuffleSeats = useMatchStore((s) => s.shuffleSeats);
  const setTurnDirection = useMatchStore((s) => s.setTurnDirection);
  const setTableShape = useMatchStore((s) => s.setTableShape);
  const setStartingPlayer = useMatchStore((s) => s.setStartingPlayer);
  const exitToSetup = useMatchStore((s) => s.exitToSetup);

  if (!match) return null;

  const activePlayer = getActivePlayer(match);
  const currentLocale = (i18n.language === "en" ? "en" : "pt-BR") as SupportedLocale;
  const isCompact = layoutMode === "compact";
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

  const handleExit = () => {
    if (window.confirm(t("board.confirmNewMatch"))) {
      exitToSetup();
    }
  };

  return (
    <div
      className={`lorcana-arena-bg flex w-full flex-col ${
        isCompact ? "min-h-dvh" : "min-h-dvh sm:h-dvh sm:overflow-hidden"
      }`}
    >
      {/* Sleek Single-Row Magical Top HUD */}
      <header className="sticky top-0 z-30 shrink-0 border-b border-amber-300/15 bg-[#070a14]/90 px-3 py-2 backdrop-blur-md sm:px-4">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
          {/* Round / Turn & Active Player */}
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.svg"
              alt=""
              className="h-8 w-8 rounded-xl border border-amber-400/35 shadow-sm shadow-amber-500/20"
            />
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="font-display text-sm font-bold tracking-wide text-amber-200 sm:text-base">
                  {t("board.round", { round: match.roundNumber })}
                </h1>
                <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-200">
                  {t("board.turn", { turn: match.turnNumber })}
                </span>
                {match.sessionRoundNumber && (
                  <span
                    data-testid="session-round-badge"
                    className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200"
                  >
                    {t("decks.sessionRound", { round: match.sessionRoundNumber })}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {t("board.activeTurn")}:{" "}
                <strong className="font-display text-amber-200">{activePlayer.name}</strong>
              </p>
            </div>
          </div>

          {/* Real-time Room Pill */}
          {roomCode && (
            <button
              type="button"
              data-testid="room-hud-badge"
              onClick={() => setRoomShareOpen(true)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition ${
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
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-white/10 bg-[#121829] text-slate-200 transition hover:border-amber-400/45 disabled:opacity-35"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!canRedo(match)}
              onClick={redoAction}
              aria-label={t("board.redo")}
              title={t("board.redo")}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-white/10 bg-[#121829] text-slate-200 transition hover:border-amber-400/45 disabled:opacity-35"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label={t("board.log")}
              title={t("board.log")}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-white/10 bg-[#121829] text-slate-200 transition hover:border-amber-400/45"
            >
              <History className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={soundMuted ? t("board.unmute") : t("board.mute")}
              title={soundMuted ? t("board.unmute") : t("board.mute")}
              className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border transition ${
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
                className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border transition ${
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
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/12 text-amber-200 transition hover:bg-amber-500/22"
            >
              <Users className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode(isCompact ? "tabletop" : "compact")}
              aria-label={isCompact ? t("board.layoutTable") : t("board.layoutCompact")}
              title={isCompact ? t("board.layoutTable") : t("board.layoutCompact")}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-white/10 bg-[#121829] text-slate-200 transition hover:border-amber-400/45"
            >
              {isCompact ? <LayoutGrid className="h-4 w-4" /> : <List className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setAppLocale(currentLocale === "pt-BR" ? "en" : "pt-BR")}
              aria-label="Toggle language"
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-white/10 bg-[#121829] px-2 text-xs font-semibold text-slate-200 hover:border-amber-400/45"
            >
              <Globe className="h-3.5 w-3.5 text-amber-300" />
              {currentLocale === "pt-BR" ? "PT" : "EN"}
            </button>
            <button
              type="button"
              onClick={handleExit}
              aria-label={t("board.newMatch")}
              title={t("board.newMatch")}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-white/10 bg-[#121829] text-slate-300 transition hover:border-rose-400/40 hover:text-rose-200"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Enchanted Tabletop Arena — Exact 1:1 Physical Seat Layout */}
      <main
        className={`relative mx-auto flex w-full max-w-[1600px] flex-1 flex-col p-2.5 sm:min-h-0 sm:p-3.5 ${
          isCompact ? "pb-24" : ""
        }`}
      >
        {/* Subtle Luminous Round Table Ring Backdrop */}
        {!isCompact && tableShape === "round" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 hidden h-[76%] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-300/18 bg-[radial-gradient(circle,rgba(229,179,75,0.06)_0%,transparent_70%)] shadow-[0_0_60px_-15px_rgba(229,179,75,0.2)] sm:block"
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
              <div className="flex h-36 w-36 flex-col items-center justify-center rounded-full border border-amber-300/30 bg-[#070a14]/80 text-center shadow-[0_0_40px_-10px_rgba(229,179,75,0.35)] backdrop-blur-md">
                {turnDirection === "clockwise" ? (
                  <RotateCw className="h-7 w-7 text-amber-300/75" />
                ) : (
                  <RotateCcw className="h-7 w-7 text-amber-300/75" />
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
                tableShape={tableShape}
                className={placementClasses}
              />
            );
          })}
        </div>
      </main>

      {/* Compact Floating-Feel Bottom Pass Turn Bar */}
      <footer
        className={`z-30 shrink-0 border-t border-amber-300/15 bg-[#070a14]/92 px-4 py-2.5 backdrop-blur-md ${
          isCompact ? "fixed inset-x-0 bottom-0" : "sticky bottom-0 sm:static"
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
