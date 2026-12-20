import {
  ArrowRightCircle,
  Globe,
  History,
  LayoutGrid,
  List,
  LogOut,
  QrCode,
  Redo2,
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

function getGridClasses(playerCount: number, compact: boolean): string {
  if (compact) {
    return "grid-cols-1";
  }
  switch (playerCount) {
    case 2:
      return "grid-cols-1 md:grid-cols-2";
    case 3:
      return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";
    case 4:
      return "grid-cols-1 sm:grid-cols-2";
    case 5:
      return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";
    default:
      return "grid-cols-1 sm:grid-cols-2";
  }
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

  const handleExit = () => {
    if (window.confirm(t("board.confirmNewMatch"))) {
      exitToSetup();
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#090b10]">
      {/* Top HUD Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090b10]/95 px-3 py-2.5 backdrop-blur-md sm:px-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          {/* Round / Turn & Active Player */}
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.svg"
              alt=""
              className="h-8 w-8 rounded-lg border border-amber-400/25"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-sm font-bold text-amber-200 sm:text-base">
                  {t("board.round", { round: match.roundNumber })}
                </h1>
                <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-300">
                  {t("board.turn", { turn: match.turnNumber })}
                </span>
                {match.sessionRoundNumber && (
                  <span
                    data-testid="session-round-badge"
                    className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200"
                  >
                    {t("decks.sessionRound", { round: match.sessionRoundNumber })}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {t("board.activeTurn")}:{" "}
                <strong className="text-amber-200">{activePlayer.name}</strong>
              </p>
            </div>
          </div>

          {/* Real-time Room Pill */}
          {roomCode && (
            <button
              type="button"
              data-testid="room-hud-badge"
              onClick={() => setRoomShareOpen(true)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${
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
              <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px]">
                {connectedPeers}
              </span>
              <QrCode className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Tournament Timer */}
          <TimerBar />

          {/* Utility Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!canUndo(match)}
              onClick={undoAction}
              aria-label={t("board.undo")}
              title={t("board.undo")}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-200 transition hover:border-amber-400/40 disabled:opacity-35"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!canRedo(match)}
              onClick={redoAction}
              aria-label={t("board.redo")}
              title={t("board.redo")}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-200 transition hover:border-amber-400/40 disabled:opacity-35"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label={t("board.log")}
              title={t("board.log")}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-200 transition hover:border-amber-400/40"
            >
              <History className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={soundMuted ? t("board.unmute") : t("board.mute")}
              title={soundMuted ? t("board.unmute") : t("board.mute")}
              className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border transition ${
                soundMuted
                  ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                  : "border-white/10 bg-[#141926] text-slate-200 hover:border-amber-400/40"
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
                className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border transition ${
                  wakeLock.active
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                    : "border-white/10 bg-[#141926] text-slate-400 hover:text-slate-200"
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
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-200 transition hover:border-amber-400/40"
            >
              <Users className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode(isCompact ? "tabletop" : "compact")}
              aria-label={isCompact ? t("board.layoutTable") : t("board.layoutCompact")}
              title={isCompact ? t("board.layoutTable") : t("board.layoutCompact")}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-200 transition hover:border-amber-400/40"
            >
              {isCompact ? <LayoutGrid className="h-4 w-4" /> : <List className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setAppLocale(currentLocale === "pt-BR" ? "en" : "pt-BR")}
              aria-label="Toggle language"
              className="inline-flex min-h-12 items-center gap-1 rounded-xl border border-white/10 bg-[#141926] px-2.5 text-xs font-semibold text-slate-200 hover:border-amber-400/40"
            >
              <Globe className="h-3.5 w-3.5 text-amber-300" />
              {currentLocale === "pt-BR" ? "PT" : "EN"}
            </button>
            <button
              type="button"
              onClick={handleExit}
              aria-label={t("board.newMatch")}
              title={t("board.newMatch")}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 transition hover:border-rose-400/40 hover:text-rose-200"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Adaptive Player Grid */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col p-3 pb-24 sm:p-5 sm:pb-28">
        <div
          className={`grid flex-1 gap-3 sm:gap-4 ${getGridClasses(match.players.length, isCompact)}`}
        >
          {match.players.map((player) => {
            const playerEffects = match.activeEffects.filter(
              (eff) =>
                eff.sourcePlayerId === player.id ||
                (eff.targetScope === "SPECIFIC_PLAYER" && eff.targetPlayerId === player.id),
            );
            return (
              <PlayerPanel
                key={player.id}
                player={player}
                isActiveTurn={player.id === activePlayer.id}
                targetLore={match.targetLore}
                effects={playerEffects}
                allowRotation={!isCompact}
                compact={isCompact}
              />
            );
          })}
        </div>
      </main>

      {/* Bottom Sticky Pass Turn Action Bar */}
      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#090b10]/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="hidden text-xs text-slate-400 sm:block">
            {t("board.round", { round: match.roundNumber })} •{" "}
            {t("board.turn", { turn: match.turnNumber })}
          </div>
          <button
            type="button"
            id="pass-turn-btn"
            onClick={passTurn}
            className="flex min-h-13 w-full items-center justify-center gap-2.5 rounded-2xl bg-amber-500 px-6 text-base font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 active:scale-[0.99] sm:w-auto sm:min-w-64"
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
        turnDirection={match.turnDirection ?? "clockwise"}
        tableShape={match.tableShape ?? "rectangular"}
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
