import { BellRing, Check, CheckCheck, SkipForward, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { isMagicMatch } from "../../domain/engine.ts";
import type { TriggerResolutionAction } from "../../domain/types.ts";
import { useMatchStore } from "../store/matchStore.ts";

export function TriggerModal() {
  const { t } = useTranslation();
  const match = useMatchStore((s) => s.match);
  const resolveTriggers = useMatchStore((s) => s.resolveTriggers);
  const cancelTriggers = useMatchStore((s) => s.cancelTriggers);

  const pending = match?.pendingTransition ?? null;
  const [choices, setChoices] = useState<Record<string, TriggerResolutionAction>>({});

  useEffect(() => {
    if (!pending) return;
    const initial: Record<string, TriggerResolutionAction> = {};
    for (const trig of pending.triggers) {
      initial[trig.effectId] = "apply";
    }
    setChoices(initial);
  }, [pending]);

  if (!match || !pending) return null;

  const fromName = match.players.find((p) => p.id === pending.outgoingPlayerId)?.name ?? "";
  const toName = match.players.find((p) => p.id === pending.incomingPlayerId)?.name ?? "";

  const handleConfirmAll = () => {
    resolveTriggers(
      pending.triggers.map((trig) => ({
        effectId: trig.effectId,
        action: "apply",
      })),
    );
  };

  const handleConfirmChoices = () => {
    resolveTriggers(
      pending.triggers.map((trig) => ({
        effectId: trig.effectId,
        action: choices[trig.effectId] ?? "apply",
      })),
    );
  };

  const setChoice = (effectId: string, action: TriggerResolutionAction) => {
    setChoices((prev) => ({ ...prev, [effectId]: action }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trigger-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="surface-vellum w-full max-w-lg rounded-2xl border border-amber-400/45 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <h2 id="trigger-modal-title" className="text-base font-bold text-amber-200">
                {t("triggers.title")}
              </h2>
              <p className="text-xs text-slate-300">
                {t("triggers.subtitle", { from: fromName, to: toName })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelTriggers}
            aria-label={t("triggers.cancel")}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-black/30 text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ul className="mt-4 max-h-[55vh] space-y-2.5 overflow-y-auto pr-1">
          {pending.triggers.map((trig) => {
            const currentAction = choices[trig.effectId] ?? "apply";
            const affectedNames = trig.affectedPlayerIds
              .map((id) => match.players.find((p) => p.id === id)?.name)
              .filter(Boolean)
              .join(", ");
            const phaseLabel =
              trig.triggerPhase === "END_OF_TURN"
                ? t("triggers.endOfTurn")
                : t("triggers.startOfTurn");

            return (
              <li
                key={trig.effectId}
                className="rounded-xl border border-white/10 bg-[#0b0f17] p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                      {phaseLabel}
                    </span>
                    <p className="mt-1 font-semibold text-slate-100">{trig.title}</p>
                    {trig.description && (
                      <p className="mt-0.5 text-xs text-slate-400">{trig.description}</p>
                    )}
                    <p className="mt-1 text-[11px] text-slate-400">
                      {t("triggers.affects", { players: affectedNames })}
                    </p>
                  </div>
                  {trig.loreDelta !== 0 && (
                    <span
                      className={`shrink-0 rounded-lg px-2.5 py-1 font-mono text-sm font-bold ${
                        trig.loreDelta > 0
                          ? "bg-emerald-500/20 text-emerald-200"
                          : "bg-rose-500/20 text-rose-200"
                      }`}
                    >
                      {trig.loreDelta > 0 ? `+${trig.loreDelta}` : trig.loreDelta}{" "}
                      {isMagicMatch(match) ? t("magic.lifeUnit") : "Lore"}
                    </span>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    aria-pressed={currentAction === "apply"}
                    onClick={() => setChoice(trig.effectId, "apply")}
                    className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border text-xs font-semibold transition ${
                      currentAction === "apply"
                        ? "border-emerald-400/60 bg-emerald-500/25 text-emerald-100"
                        : "border-white/10 bg-[#131824] text-slate-400"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {t("triggers.apply")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={currentAction === "skip"}
                    onClick={() => setChoice(trig.effectId, "skip")}
                    className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border text-xs font-semibold transition ${
                      currentAction === "skip"
                        ? "border-slate-300/50 bg-slate-500/25 text-slate-100"
                        : "border-white/10 bg-[#131824] text-slate-400"
                    }`}
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    {t("triggers.skip")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={currentAction === "banish"}
                    onClick={() => setChoice(trig.effectId, "banish")}
                    className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border text-xs font-semibold transition ${
                      currentAction === "banish"
                        ? "border-rose-400/60 bg-rose-500/25 text-rose-100"
                        : "border-white/10 bg-[#131824] text-slate-400"
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t("triggers.banish")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            id="confirm-all-triggers-btn"
            onClick={handleConfirmAll}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
          >
            <CheckCheck className="h-4 w-4" />
            {t("triggers.applyAll", { count: pending.triggers.length })}
          </button>
          <button
            type="button"
            onClick={handleConfirmChoices}
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/15 bg-[#141926] px-4 text-sm font-semibold text-slate-100 transition hover:border-amber-400/40"
          >
            {t("triggers.confirmSelected")}
          </button>
        </div>
      </div>
    </div>
  );
}
