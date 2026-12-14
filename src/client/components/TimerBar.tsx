import { AlertTriangle, Pause, Play, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatTimerSeconds } from "../../domain/timer.ts";
import { useMatchStore } from "../store/matchStore.ts";

export function TimerBar() {
  const { t } = useTranslation();
  const timer = useMatchStore((s) => s.match?.timer);
  const startMatchTimer = useMatchStore((s) => s.startMatchTimer);
  const pauseMatchTimer = useMatchStore((s) => s.pauseMatchTimer);
  const resetMatchTimer = useMatchStore((s) => s.resetMatchTimer);

  if (!timer?.enabled) return null;

  const isWarning = timer.warningFired && !timer.expiredFired;
  const isExpired = timer.expiredFired;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 ${
        isExpired
          ? "border-rose-500/50 bg-rose-950/50 text-rose-100"
          : isWarning
            ? "border-amber-400/50 bg-amber-950/40 text-amber-100"
            : "border-white/10 bg-[#121622] text-slate-200"
      }`}
    >
      <div className="flex items-center gap-2.5">
        <span className="font-mono text-base font-bold tracking-wider" data-testid="timer-display">
          {formatTimerSeconds(timer.remainingSeconds)}
        </span>
        {isWarning && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            {t("timer.warning")}
          </span>
        )}
        {timer.extraTurnsActive && (
          <span
            data-testid="extra-turns-badge"
            className="inline-flex items-center gap-1 rounded-md bg-rose-500/25 px-2 py-0.5 text-xs font-bold text-rose-100"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {timer.currentExtraTurn >= timer.extraTurnsMax
              ? t("timer.extraTurnsDone")
              : t("timer.timeCalled", {
                  current: timer.currentExtraTurn,
                  max: timer.extraTurnsMax,
                })}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1">
        {timer.status === "running" ? (
          <button
            type="button"
            onClick={pauseMatchTimer}
            aria-label={t("timer.pause")}
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-white/15 bg-black/25 px-2.5 text-xs font-medium hover:bg-white/10"
          >
            <Pause className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={timer.status === "expired"}
            onClick={startMatchTimer}
            aria-label={t("timer.start")}
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-white/15 bg-black/25 px-2.5 text-xs font-medium hover:bg-white/10 disabled:opacity-40"
          >
            <Play className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => resetMatchTimer()}
          aria-label={t("timer.reset")}
          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-white/15 bg-black/25 px-2.5 text-xs font-medium hover:bg-white/10"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
