import { ArrowRight, Play, Trophy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatTimerSeconds } from "../../domain/timer.ts";
import { useMatchStore } from "../store/matchStore.ts";

export function VictoryModal() {
  const { t } = useTranslation();
  const match = useMatchStore((s) => s.match);
  const continuePlaying = useMatchStore((s) => s.continuePlaying);
  const finishAndExit = useMatchStore((s) => s.finishAndExit);

  if (match?.status !== "victory") return null;

  const winner = match.players.find((p) => p.id === match.winnerId) ?? match.players[0];
  const sortedPlayers = [...match.players].sort((a, b) => b.lore - a.lore);
  const elapsedSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(match.startedAt).getTime()) / 1000),
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="surface-vellum w-full max-w-lg rounded-2xl border border-amber-400/55 p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
            <Trophy className="h-8 w-8" />
          </div>
          <h2
            id="victory-modal-title"
            className="mt-3 font-display text-2xl font-bold text-amber-200"
          >
            {t("victory.title")}
          </h2>
          <p className="mt-1 text-sm text-slate-200">
            {t("victory.winnerSubtitle", { name: winner?.name ?? "" })}
          </p>
        </div>

        {/* Summary Stats */}
        <div className="mt-5 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-white/10 bg-[#0b0f17] p-3">
            <p className="text-[11px] text-slate-400">{t("victory.roundsPlayed")}</p>
            <p className="mt-0.5 font-mono text-lg font-bold text-slate-100">{match.roundNumber}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#0b0f17] p-3">
            <p className="text-[11px] text-slate-400">{t("victory.turnsPlayed")}</p>
            <p className="mt-0.5 font-mono text-lg font-bold text-slate-100">{match.turnNumber}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#0b0f17] p-3">
            <p className="text-[11px] text-slate-400">{t("victory.duration")}</p>
            <p className="mt-0.5 font-mono text-lg font-bold text-slate-100">
              {formatTimerSeconds(elapsedSec)}
            </p>
          </div>
        </div>

        {/* Final Scores */}
        <div className="mt-4 space-y-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            {t("victory.finalScores")}
          </h3>
          {sortedPlayers.map((p, idx) => (
            <div
              key={p.id}
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                p.id === winner?.id
                  ? "border-amber-400/45 bg-amber-500/12 text-amber-100"
                  : "border-white/10 bg-[#0b0f17] text-slate-200"
              }`}
            >
              <span className="text-sm font-semibold">
                {idx + 1}. {p.name}
              </span>
              <span className="lore-numeral text-xl font-bold">{p.lore}</span>
            </div>
          ))}
        </div>

        {/* Round Evolution Table */}
        {match.roundHistory.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t("victory.roundEvolution")}
            </h3>
            <div className="mt-1.5 max-h-28 overflow-x-auto overflow-y-auto rounded-xl border border-white/10 bg-[#0b0f17] p-2 text-xs">
              <table className="w-full text-left font-mono">
                <thead>
                  <tr className="text-slate-400">
                    <th className="px-2 py-1">R</th>
                    {match.players.map((p) => (
                      <th key={p.id} className="px-2 py-1 font-sans font-medium">
                        {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {match.roundHistory.map((snap) => (
                    <tr key={snap.roundNumber} className="border-t border-white/5 text-slate-200">
                      <td className="px-2 py-1 text-slate-400">{snap.roundNumber}</td>
                      {match.players.map((p) => (
                        <td key={p.id} className="px-2 py-1">
                          {snap.loreByPlayerId[p.id] ?? 0}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={continuePlaying}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#141926] px-4 text-sm font-semibold text-slate-100 hover:border-amber-400/40"
          >
            <Play className="h-4 w-4" />
            {t("victory.continuePlaying")}
          </button>
          <button
            type="button"
            onClick={finishAndExit}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            {t("victory.finishNewMatch")}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
