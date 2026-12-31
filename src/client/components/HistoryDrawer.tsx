import { Redo2, Undo2, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { canRedo, canUndo, isMagicMatch } from "../../domain/engine.ts";
import { useMatchStore } from "../store/matchStore.ts";

export function HistoryDrawer() {
  const { t } = useTranslation();
  const match = useMatchStore((s) => s.match);
  const open = useMatchStore((s) => s.historyOpen);
  const setHistoryOpen = useMatchStore((s) => s.setHistoryOpen);
  const undoAction = useMatchStore((s) => s.undoAction);
  const redoAction = useMatchStore((s) => s.redoAction);

  if (!match || !open) return null;

  const isMagic = isMagicMatch(match);
  const reversed = [...match.log].reverse();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
    >
      <div className="surface-vellum flex h-full w-full max-w-md flex-col border-l border-white/15 p-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 id="history-drawer-title" className="text-base font-bold text-amber-200">
            {t("history.title")}
          </h2>
          <button
            type="button"
            onClick={() => setHistoryOpen(false)}
            aria-label={t("history.close")}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-black/30 text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!canUndo(match)}
            onClick={undoAction}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0d111a] text-sm font-semibold text-slate-200 transition hover:border-amber-400/40 disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
            {t("board.undo")}
          </button>
          <button
            type="button"
            disabled={!canRedo(match)}
            onClick={redoAction}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0d111a] text-sm font-semibold text-slate-200 transition hover:border-amber-400/40 disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4" />
            {t("board.redo")}
          </button>
        </div>

        <ol className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
          {reversed.length === 0 ? (
            <li className="py-8 text-center text-sm text-slate-400">{t("history.empty")}</li>
          ) : (
            reversed.map((entry) => {
              const playerName = match.players.find((p) => p.id === entry.playerId)?.name ?? "";
              const deltaFormatted =
                entry.loreDelta !== undefined
                  ? `${entry.loreDelta > 0 ? "+" : ""}${entry.loreDelta}`
                  : "";
              const eventKey =
                isMagic && entry.type === "LORE_CHANGE"
                  ? "history.events.LIFE_CHANGE"
                  : isMagic && entry.type === "VICTORY_REACHED"
                    ? "history.events.MAGIC_VICTORY"
                    : `history.events.${entry.type}`;
              const label = t(eventKey, {
                player: playerName,
                delta: deltaFormatted,
                effect: entry.effectTitle ?? "",
              });
              const timeStr = entry.timestamp.slice(11, 19);

              return (
                <li
                  key={entry.id}
                  className="rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-mono">
                      R{entry.roundNumber} • T{entry.turnNumber}
                    </span>
                    <span className="font-mono">{timeStr}</span>
                  </div>
                  <p className="mt-1 font-medium text-slate-100">{label}</p>
                  {entry.reason && (
                    <p className="mt-0.5 text-[11px] text-slate-400">{entry.reason}</p>
                  )}
                </li>
              );
            })
          )}
        </ol>
      </div>
    </div>
  );
}
