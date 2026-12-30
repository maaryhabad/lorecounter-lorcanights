import { Crown, Minus, Plus, RotateCw, Sparkles, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ActiveEffect, Player, TableShape } from "../../domain/types.ts";
import { useMatchStore } from "../store/matchStore.ts";
import { getPlayerPanelGradient, INK_THEMES } from "../styles/inks.ts";

interface PlayerPanelProps {
  player: Player;
  isActiveTurn: boolean;
  turnRank?: number;
  targetLore: number;
  effects: ActiveEffect[];
  allowRotation: boolean;
  compact?: boolean;
  is3d?: boolean;
  tableShape?: TableShape;
  className?: string;
}

/**
 * Ornate Lorcana Art-Deco corner filigree flourish (purely decorative).
 */
function CornerFiligree({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 36 36"
      fill="none"
      className={`pointer-events-none absolute h-7 w-7 text-amber-300/40 sm:h-8 sm:w-8 ${className}`}
    >
      <path
        d="M2 22 C2 10 10 2 22 2 M6 14 C6 9 9 6 14 6 M2 28 L2 22 M28 2 L22 2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="9.5" cy="9.5" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function PlayerPanel({
  player,
  isActiveTurn,
  turnRank,
  targetLore,
  effects,
  allowRotation,
  compact = false,
  is3d = false,
  tableShape = "rectangular",
  className = "",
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

  const progressRatio = Math.min(1, Math.max(0, player.lore / Math.max(1, targetLore)));
  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressRatio);

  // Rotate inner content cleanly for 180deg without distorting grid cell bounding box
  const effectiveRotation = allowRotation && !compact ? player.rotation : 0;
  const isSideways = effectiveRotation === 90 || effectiveRotation === 270;
  const contentRotationStyle =
    effectiveRotation === 180
      ? { transform: "rotate(180deg)" }
      : isSideways
        ? { transform: `rotate(${effectiveRotation}deg) scale(0.86)` }
        : undefined;

  const primaryInkHex = player.inks[0] ? INK_THEMES[player.inks[0]].hex : "#e5b34b";
  const roundedShell = tableShape === "round" && !compact ? "rounded-[2rem]" : "rounded-[1.5rem]";
  const mat3dClasses =
    is3d && !compact ? (isActiveTurn ? "player-mat-3d-active" : "player-mat-3d") : "";

  return (
    <section
      data-testid={`player-panel-${player.seatOrder + 1}`}
      aria-label={player.name}
      style={{
        background: getPlayerPanelGradient(player.inks),
      }}
      className={`relative flex h-full min-h-0 flex-col overflow-hidden border transition-all duration-300 ${roundedShell} ${mat3dClasses} ${
        isActiveTurn
          ? "active-turn-aura border-amber-300/80"
          : "border-amber-200/15 shadow-[inset_0_1px_0_rgba(248,216,124,0.12),0_12px_28px_-10px_rgba(0,0,0,0.75)]"
      } ${className}`}
    >
      {/* Ornate Lorcana Corner Filigrees */}
      {!compact && (
        <>
          <CornerFiligree className="left-1.5 top-1.5" />
          <CornerFiligree className="right-1.5 top-1.5 rotate-90" />
          <CornerFiligree className="bottom-1.5 right-1.5 rotate-180" />
          <CornerFiligree className="bottom-1.5 left-1.5 -rotate-90" />
        </>
      )}

      {/* Subtle Luminous Ink Halo behind Lore Medallion */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-opacity duration-500"
        style={{
          backgroundColor: isActiveTurn ? "#e5b34b" : primaryInkHex,
          opacity: isActiveTurn ? 0.2 : 0.11,
        }}
      />

      {/* Rotatable Inner Content */}
      <div
        style={contentRotationStyle}
        className={`relative z-10 flex h-full min-h-0 flex-1 flex-col justify-between ${
          compact ? "gap-2 p-3" : "gap-1.5 p-3 sm:p-4"
        }`}
      >
        {/* High-Contrast Magical Nameplate Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-amber-200/25 bg-[#070a14]/82 px-3 py-1 shadow-md backdrop-blur-md">
              {turnRank !== undefined && (
                <span
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                    isActiveTurn ? "bg-amber-400 text-slate-950" : "bg-white/10 text-amber-200"
                  }`}
                >
                  {turnRank}º
                </span>
              )}
              <h2 className="truncate font-display text-base font-bold tracking-wide text-amber-50 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] sm:text-lg md:text-xl">
                {player.name}
              </h2>
              {isActiveTurn && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-950 shadow-sm">
                  <Crown className="h-3 w-3" />
                  <span className="hidden sm:inline">{t("board.activeTurn")}</span>
                </span>
              )}
            </div>

            {/* Deck Name / Nickname & Ink Gems Row */}
            {(player.inks.length > 0 || player.deckName || player.deckNickname) && (
              <div className="flex flex-wrap items-center gap-1.5 pl-1">
                {(player.deckNickname || player.deckName) && (
                  <span className="inline-flex items-center rounded-full border border-amber-300/30 bg-[#070a14]/75 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 shadow-sm">
                    {player.deckNickname
                      ? player.deckName
                        ? `${player.deckNickname} • ${player.deckName}`
                        : player.deckNickname
                      : player.deckName}
                  </span>
                )}
                {player.inks.map((ink) => {
                  const theme = INK_THEMES[ink];
                  return (
                    <span
                      key={ink}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm ${theme.badgeClass}`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full ring-1 ring-white/40"
                        style={{
                          backgroundColor: theme.hex,
                          boxShadow: `0 0 8px ${theme.hex}`,
                        }}
                      />
                      <span className="hidden sm:inline">{t(`inks.${ink}`)}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Seat Controls: Rotate & Magic Effects */}
          <div className="flex shrink-0 items-center gap-1.5">
            {allowRotation && !compact && (
              <button
                type="button"
                onClick={() => rotateSeat(player.id)}
                aria-label={`${t("board.rotateSeat")} ${player.name}`}
                title={t("board.rotateSeat")}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/15 bg-[#070a14]/70 text-slate-300 backdrop-blur-md transition hover:border-amber-300/50 hover:text-amber-100"
              >
                <RotateCw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => openEffectPicker(player.id)}
              aria-label={`${t("board.addEffect")} — ${player.name}`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-100 backdrop-blur-md transition hover:bg-amber-500/25"
            >
              <Sparkles className="h-4 w-4 text-amber-300" />
              <span className="hidden sm:inline">{t("board.addEffect")}</span>
            </button>
          </div>
        </div>

        {/* Centerpiece: Curved -1 / Ornate Lore Medallion / +1 */}
        <div className="flex flex-1 items-center justify-center gap-2.5 sm:gap-4">
          <button
            type="button"
            disabled={player.lore === 0}
            onClick={() => handleLoreDelta(-1)}
            aria-label={`-1 Lore (${player.name})`}
            className="inline-flex h-13 w-13 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#070a14]/75 text-slate-200 shadow-lg backdrop-blur-md transition hover:border-rose-400/50 hover:bg-rose-500/20 active:scale-95 disabled:opacity-30 sm:h-15 sm:w-15 md:h-16 md:w-16"
          >
            <Minus className="h-6 w-6" />
          </button>

          {/* Ornate Circular Lore Crest */}
          <div className="relative flex h-28 w-28 shrink-0 flex-col items-center justify-center sm:h-32 sm:w-32 md:h-36 md:w-36">
            {/* Circular Progress Ring SVG */}
            <svg
              aria-hidden="true"
              viewBox="0 0 104 104"
              className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
            >
              <circle
                cx="52"
                cy="52"
                r={ringRadius}
                fill="rgba(7, 10, 20, 0.72)"
                stroke="rgba(248, 216, 124, 0.14)"
                strokeWidth="3.5"
              />
              <circle
                cx="52"
                cy="52"
                r={ringRadius}
                fill="none"
                stroke={isActiveTurn ? "#f5cd70" : primaryInkHex}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-300"
              />
            </svg>

            {transientDelta !== 0 && (
              <span
                data-testid={`delta-badge-${player.seatOrder + 1}`}
                className={`animate-delta-pop absolute -top-2 z-20 rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold shadow-md ${
                  transientDelta > 0
                    ? "border-emerald-300/50 bg-emerald-500/30 text-emerald-100"
                    : "border-rose-300/50 bg-rose-500/30 text-rose-100"
                }`}
              >
                {transientDelta > 0 ? `+${transientDelta}` : transientDelta}
              </span>
            )}

            <span
              data-testid={`lore-value-${player.seatOrder + 1}`}
              className={`lore-numeral relative z-10 font-bold leading-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] ${
                compact ? "text-4xl" : "text-4xl sm:text-5xl md:text-6xl"
              } ${isActiveTurn ? "text-amber-200" : "text-slate-50"}`}
            >
              {player.lore}
            </span>
            <span className="relative z-10 mt-0.5 text-[10px] font-semibold tracking-wider text-amber-200/70 sm:text-[11px]">
              {t("board.loreOf", { target: targetLore })}
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleLoreDelta(1)}
            aria-label={`+1 Lore (${player.name})`}
            className="inline-flex h-13 w-13 shrink-0 items-center justify-center rounded-full border border-amber-300/45 bg-gradient-to-b from-amber-500/25 to-amber-600/15 text-amber-100 shadow-lg backdrop-blur-md transition hover:border-amber-300 hover:bg-amber-500/30 active:scale-95 sm:h-15 sm:w-15 md:h-16 md:w-16"
          >
            <Plus className="h-6 w-6" />
          </button>
        </div>

        {/* Bottom: Quick Quest Runes (+2, +3, +5) + Active Effects */}
        <div className="space-y-1.5">
          <div className="mx-auto flex max-w-xs items-center justify-center gap-2">
            {[2, 3, 5].map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => handleLoreDelta(amount)}
                aria-label={`+${amount} Lore (${player.name})`}
                className="min-h-10 flex-1 rounded-full border border-amber-200/20 bg-[#070a14]/75 font-mono text-xs font-bold text-amber-100/90 shadow-sm backdrop-blur-md transition hover:border-amber-300/60 hover:bg-amber-500/20 active:scale-95 sm:min-h-11"
              >
                +{amount}
              </button>
            ))}
          </div>

          {/* Active Effects Badges */}
          {effects.length > 0 && (
            <div className="flex max-h-16 flex-wrap justify-center gap-1.5 overflow-y-auto pt-1">
              {effects.map((effect) => {
                const isManualTrigger = effect.triggerPhase === "ON_EVENT";
                const deltaText =
                  effect.loreDelta !== 0
                    ? `${effect.loreDelta > 0 ? "+" : ""}${effect.loreDelta} Lore`
                    : null;
                return (
                  <div
                    key={effect.id}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-[#070a14]/90 py-0.5 pl-2.5 pr-1 text-[11px] text-slate-100 shadow-sm"
                  >
                    {isManualTrigger ? (
                      <button
                        type="button"
                        onClick={() => fireReminderEffect(effect.id)}
                        title={t("board.tapToTrigger")}
                        className="inline-flex min-h-7 items-center gap-1 text-left font-medium text-amber-200 hover:text-amber-100"
                      >
                        <Zap className="h-3 w-3 shrink-0 text-amber-400" />
                        <span className="max-w-32 truncate">{effect.title}</span>
                        {deltaText && (
                          <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                            {deltaText}
                          </span>
                        )}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <span className="max-w-32 truncate font-medium">{effect.title}</span>
                        {deltaText && (
                          <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                            {deltaText}
                          </span>
                        )}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeEffectFromMatch(effect.id)}
                      aria-label={`${t("board.banishEffect")}: ${effect.title}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
