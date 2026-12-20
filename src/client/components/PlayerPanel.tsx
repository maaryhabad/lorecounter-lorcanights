import { Minus, Plus, RotateCw, Sparkles, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ActiveEffect, Player } from "../../domain/types.ts";
import { useMatchStore } from "../store/matchStore.ts";
import { getPlayerPanelGradient, INK_THEMES } from "../styles/inks.ts";

interface PlayerPanelProps {
  player: Player;
  isActiveTurn: boolean;
  targetLore: number;
  effects: ActiveEffect[];
  allowRotation: boolean;
  compact?: boolean;
}

export function PlayerPanel({
  player,
  isActiveTurn,
  targetLore,
  effects,
  allowRotation,
  compact = false,
}: PlayerPanelProps) {
  const { t } = useTranslation();
  const changeLore = useMatchStore((s) => s.changeLore);
  const openEffectPicker = useMatchStore((s) => s.openEffectPicker);
  const removeEffectFromMatch = useMatchStore((s) => s.removeEffectFromMatch);
  const fireReminderEffect = useMatchStore((s) => s.fireReminderEffect);
  const rotateSeat = useMatchStore((s) => s.rotateSeat);

  // Transient accumulated delta badge (RF-06)
  const [transientDelta, setTransientDelta] = useState<number>(0);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  const handleLoreDelta = (delta: number) => {
    if (delta < 0 && player.lore === 0) return;
    const effective = Math.max(-player.lore, delta);
    changeLore(player.id, delta);
    if (effective !== 0) {
      setTransientDelta((prev) => prev + effective);
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
      clearTimerRef.current = window.setTimeout(() => {
        setTransientDelta(0);
        clearTimerRef.current = null;
      }, 1500);
    }
  };

  const progressPct = Math.min(100, Math.round((player.lore / Math.max(1, targetLore)) * 100));
  const rotationStyle =
    allowRotation && !compact && player.rotation !== 0
      ? { transform: `rotate(${player.rotation}deg)` }
      : undefined;

  return (
    <section
      data-testid={`player-panel-${player.seatOrder + 1}`}
      aria-label={player.name}
      style={{
        background: getPlayerPanelGradient(player.inks),
        ...rotationStyle,
      }}
      className={`relative flex flex-col justify-between overflow-hidden rounded-2xl border p-3.5 transition-all sm:p-4 ${
        isActiveTurn
          ? "border-amber-400/75 shadow-[0_0_24px_-6px_rgba(229,179,75,0.35)]"
          : "border-white/10"
      }`}
    >
      {/* Top Progress Strip */}
      <div className="absolute inset-x-0 top-0 h-1 bg-white/5" aria-hidden="true">
        <div
          className={`h-full transition-all duration-300 ${
            isActiveTurn ? "bg-amber-400" : "bg-slate-400/60"
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Player Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-bold text-slate-100 sm:text-lg">
              {player.name}
            </h2>
            {isActiveTurn && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-950">
                {t("board.activeTurn")}
              </span>
            )}
          </div>
          {(player.inks.length > 0 || player.deckName) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {player.deckName && (
                <span className="inline-flex items-center rounded-md border border-amber-400/30 bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                  {player.deckName}
                </span>
              )}
              {player.inks.map((ink) => {
                const theme = INK_THEMES[ink];
                return (
                  <span
                    key={ink}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${theme.badgeClass}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${theme.dotClass}`} />
                    {t(`inks.${ink}`)}
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {allowRotation && !compact && (
            <button
              type="button"
              onClick={() => rotateSeat(player.id)}
              aria-label={`${t("board.rotateSeat")} ${player.name}`}
              title={t("board.rotateSeat")}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-black/25 text-slate-300 transition hover:border-white/25 hover:text-white"
            >
              <RotateCw className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => openEffectPicker(player.id)}
            aria-label={`${t("board.addEffect")} — ${player.name}`}
            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/22"
          >
            <Sparkles className="h-4 w-4" />
            <span>{t("board.addEffect")}</span>
          </button>
        </div>
      </div>

      {/* Main Lore Counter Row */}
      <div
        className={`my-3 flex items-center justify-between gap-2 ${compact ? "my-2" : "sm:my-4"}`}
      >
        <button
          type="button"
          disabled={player.lore === 0}
          onClick={() => handleLoreDelta(-1)}
          aria-label={`-1 Lore (${player.name})`}
          className="inline-flex min-h-14 min-w-14 flex-1 items-center justify-center rounded-2xl border border-white/10 bg-black/30 text-slate-200 transition hover:border-rose-400/40 hover:bg-rose-500/15 active:scale-95 disabled:opacity-30 sm:min-h-16"
        >
          <Minus className="h-6 w-6" />
        </button>

        <div className="relative flex min-w-24 flex-col items-center justify-center px-2 sm:min-w-28">
          {transientDelta !== 0 && (
            <span
              data-testid={`delta-badge-${player.seatOrder + 1}`}
              className={`animate-delta-pop absolute -top-5 rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${
                transientDelta > 0
                  ? "bg-emerald-500/25 text-emerald-200"
                  : "bg-rose-500/25 text-rose-200"
              }`}
            >
              {transientDelta > 0 ? `+${transientDelta}` : transientDelta}
            </span>
          )}
          <span
            data-testid={`lore-value-${player.seatOrder + 1}`}
            className={`lore-numeral font-bold leading-none ${
              compact ? "text-4xl" : "text-5xl sm:text-6xl"
            } ${isActiveTurn ? "text-amber-300" : "text-slate-100"}`}
          >
            {player.lore}
          </span>
          <span className="mt-1 text-[11px] font-medium text-slate-400">
            {t("board.loreOf", { target: targetLore })}
          </span>
        </div>

        <button
          type="button"
          onClick={() => handleLoreDelta(1)}
          aria-label={`+1 Lore (${player.name})`}
          className="inline-flex min-h-14 min-w-14 flex-1 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/15 text-amber-200 transition hover:bg-amber-500/25 active:scale-95 sm:min-h-16"
        >
          <Plus className="h-6 w-6" />
        </button>
      </div>

      {/* Quick Multi-Quest Strip */}
      <div className="flex items-center justify-center gap-2">
        {[2, 3, 5].map((amount) => (
          <button
            key={amount}
            type="button"
            onClick={() => handleLoreDelta(amount)}
            aria-label={`+${amount} Lore (${player.name})`}
            className="min-h-12 flex-1 rounded-xl border border-white/10 bg-[#0d111a]/80 font-mono text-xs font-bold text-slate-200 transition hover:border-amber-400/40 hover:text-amber-200 active:scale-95"
          >
            +{amount}
          </button>
        ))}
      </div>

      {/* Active Effects Badges */}
      {effects.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/10 pt-2.5">
          {effects.map((effect) => {
            const isManualTrigger = effect.triggerPhase === "ON_EVENT";
            const deltaText =
              effect.loreDelta !== 0
                ? `${effect.loreDelta > 0 ? "+" : ""}${effect.loreDelta} Lore`
                : null;
            return (
              <div
                key={effect.id}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/25 bg-[#0b0f17]/90 pl-2.5 pr-1 py-1 text-xs text-slate-200"
              >
                {isManualTrigger ? (
                  <button
                    type="button"
                    onClick={() => fireReminderEffect(effect.id)}
                    title={t("board.tapToTrigger")}
                    className="inline-flex min-h-8 items-center gap-1.5 text-left font-medium text-amber-200 hover:text-amber-100"
                  >
                    <Zap className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span className="max-w-36 truncate">{effect.title}</span>
                    {deltaText && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                        {deltaText}
                      </span>
                    )}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="max-w-36 truncate font-medium">{effect.title}</span>
                    {deltaText && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                        {deltaText}
                      </span>
                    )}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removeEffectFromMatch(effect.id)}
                  aria-label={`${t("board.banishEffect")}: ${effect.title}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
