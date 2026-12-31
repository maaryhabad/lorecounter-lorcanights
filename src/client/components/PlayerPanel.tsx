import {
  Crown,
  Minus,
  Plus,
  RotateCw,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  isPlayerEliminated,
  MAGIC_COMMANDER_DAMAGE_LETHAL,
  MAGIC_POISON_LETHAL,
} from "../../domain/engine.ts";
import type { ActiveEffect, GameType, Player, TableShape } from "../../domain/types.ts";
import { useMatchStore } from "../store/matchStore.ts";
import { getPlayerPanelGradient, INK_THEMES } from "../styles/inks.ts";
import { getMagicPlayerPanelGradient, MANA_THEMES } from "../styles/mana.ts";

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
  gameType?: GameType;
  commanderDamageEnabled?: boolean;
  opponents?: Player[];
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
  gameType = "lorcana",
  commanderDamageEnabled = false,
  opponents = [],
  className = "",
}: PlayerPanelProps) {
  const { t } = useTranslation();
  const changeLore = useMatchStore((s) => s.changeLore);
  const changePoison = useMatchStore((s) => s.changePoison);
  const changeCommanderDamage = useMatchStore((s) => s.changeCommanderDamage);
  const togglePlayerMonarch = useMatchStore((s) => s.togglePlayerMonarch);
  const openEffectPicker = useMatchStore((s) => s.openEffectPicker);
  const removeEffectFromMatch = useMatchStore((s) => s.removeEffectFromMatch);
  const fireReminderEffect = useMatchStore((s) => s.fireReminderEffect);
  const rotateSeat = useMatchStore((s) => s.rotateSeat);

  const isMagic = gameType === "magic";
  const eliminated = isPlayerEliminated({ gameType, commanderDamageEnabled }, player);
  const poison = player.poison ?? 0;

  // Transient accumulated delta badge (RF-06)
  const [transientDelta, setTransientDelta] = useState<number>(0);
  const [cmdrOpen, setCmdrOpen] = useState<boolean>(false);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  const handleLoreDelta = (delta: number) => {
    if (!isMagic && delta < 0 && player.lore === 0) return;
    const effective = isMagic ? delta : Math.max(-player.lore, delta);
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

  const manaColors = player.manaColors ?? [];
  const primaryColorHex = isMagic
    ? manaColors[0]
      ? MANA_THEMES[manaColors[0]].hex
      : "#e0483e"
    : player.inks[0]
      ? INK_THEMES[player.inks[0]].hex
      : "#e5b34b";

  const ringStroke = isMagic
    ? eliminated || progressRatio <= 0.25
      ? "#f43f5e"
      : progressRatio <= 0.5
        ? "#f59e0b"
        : isActiveTurn
          ? "#fb7185"
          : primaryColorHex
    : isActiveTurn
      ? "#f5cd70"
      : primaryColorHex;

  const maxCommanderDamage = Object.values(player.commanderDamage ?? {}).reduce(
    (max, v) => Math.max(v, max),
    0,
  );

  const roundedShell = tableShape === "round" && !compact ? "rounded-[2rem]" : "rounded-[1.5rem]";
  const mat3dClasses =
    is3d && !compact ? (isActiveTurn ? "player-mat-3d-active" : "player-mat-3d") : "";

  const unitLabel = isMagic ? t("magic.lifeUnit") : "Lore";

  return (
    <section
      data-testid={`player-panel-${player.seatOrder + 1}`}
      aria-label={player.name}
      style={{
        background: isMagic
          ? getMagicPlayerPanelGradient(manaColors)
          : getPlayerPanelGradient(player.inks),
      }}
      className={`relative flex h-full min-h-0 flex-col overflow-hidden border transition-all duration-300 ${roundedShell} ${mat3dClasses} ${
        eliminated
          ? "border-rose-500/60 opacity-75"
          : isActiveTurn
            ? isMagic
              ? "active-turn-aura border-rose-400/80"
              : "active-turn-aura border-amber-300/80"
            : "border-amber-200/15 shadow-[inset_0_1px_0_rgba(248,216,124,0.12),0_12px_28px_-10px_rgba(0,0,0,0.75)]"
      } ${className}`}
    >
      {/* Ornate Corner Filigrees */}
      {!compact && (
        <>
          <CornerFiligree className="left-1.5 top-1.5" />
          <CornerFiligree className="right-1.5 top-1.5 rotate-90" />
          <CornerFiligree className="bottom-1.5 right-1.5 rotate-180" />
          <CornerFiligree className="bottom-1.5 left-1.5 -rotate-90" />
        </>
      )}

      {/* Subtle Luminous Halo behind Medallion */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-opacity duration-500"
        style={{
          backgroundColor: eliminated ? "#f43f5e" : isActiveTurn ? "#e5b34b" : primaryColorHex,
          opacity: isActiveTurn || eliminated ? 0.2 : 0.11,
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
              {eliminated ? (
                <span
                  data-testid={`eliminated-badge-${player.seatOrder + 1}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white shadow-sm"
                >
                  <Skull className="h-3 w-3" />
                  <span>{t("magic.eliminated")}</span>
                </span>
              ) : (
                isActiveTurn && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-950 shadow-sm">
                    <Crown className="h-3 w-3" />
                    <span className="hidden sm:inline">{t("board.activeTurn")}</span>
                  </span>
                )
              )}
              {isMagic && player.isMonarch && (
                <span
                  data-testid={`monarch-badge-${player.seatOrder + 1}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300/60 bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200"
                >
                  <Crown className="h-3 w-3 text-amber-300" />
                  <span className="hidden sm:inline">{t("magic.monarch")}</span>
                </span>
              )}
            </div>

            {/* Deck Name / Nickname & Ink or Mana Gems Row */}
            {((isMagic ? manaColors.length > 0 : player.inks.length > 0) ||
              player.deckName ||
              player.deckNickname) && (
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
                {isMagic
                  ? manaColors.map((color) => {
                      const theme = MANA_THEMES[color];
                      return (
                        <span
                          key={color}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm ${theme.badgeClass}`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full ring-1 ring-white/40"
                            style={{
                              backgroundColor: theme.hex,
                              boxShadow: `0 0 8px ${theme.hex}`,
                            }}
                          />
                          <span className="hidden sm:inline">{t(`magic.mana.${color}`)}</span>
                        </span>
                      );
                    })
                  : player.inks.map((ink) => {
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

          {/* Seat Controls: Rotate & Effects */}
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

        {/* Centerpiece: Curved -1 / Ornate Medallion / +1 */}
        <div className="flex flex-1 items-center justify-center gap-2.5 sm:gap-4">
          <button
            type="button"
            disabled={!isMagic && player.lore === 0}
            onClick={() => handleLoreDelta(-1)}
            aria-label={`-1 ${unitLabel} (${player.name})`}
            className="inline-flex h-13 w-13 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#070a14]/75 text-slate-200 shadow-lg backdrop-blur-md transition hover:border-rose-400/50 hover:bg-rose-500/20 active:scale-95 disabled:opacity-30 sm:h-15 sm:w-15 md:h-16 md:w-16"
          >
            <Minus className="h-6 w-6" />
          </button>

          {/* Ornate Circular Lore / Life Crest */}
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
                stroke={ringStroke}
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
              } ${
                eliminated ? "text-rose-400" : isActiveTurn ? "text-amber-200" : "text-slate-50"
              }`}
            >
              {player.lore}
            </span>
            <span className="relative z-10 mt-0.5 text-[10px] font-semibold tracking-wider text-amber-200/70 sm:text-[11px]">
              {isMagic ? t("magic.lifeUnit") : t("board.loreOf", { target: targetLore })}
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleLoreDelta(1)}
            aria-label={`+1 ${unitLabel} (${player.name})`}
            className="inline-flex h-13 w-13 shrink-0 items-center justify-center rounded-full border border-amber-300/45 bg-gradient-to-b from-amber-500/25 to-amber-600/15 text-amber-100 shadow-lg backdrop-blur-md transition hover:border-amber-300 hover:bg-amber-500/30 active:scale-95 sm:h-15 sm:w-15 md:h-16 md:w-16"
          >
            <Plus className="h-6 w-6" />
          </button>
        </div>

        {/* Bottom: Quick Buttons + Magic Counters + Active Effects */}
        <div className="space-y-1.5">
          {isMagic ? (
            <>
              {/* Magic Quick Life Adjust (-5, -2, +2, +5) */}
              <div className="mx-auto flex max-w-xs items-center justify-center gap-1.5">
                {[-5, -2, 2, 5].map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    onClick={() => handleLoreDelta(amount)}
                    aria-label={`${amount > 0 ? `+${amount}` : amount} ${unitLabel} (${player.name})`}
                    className={`min-h-9 flex-1 rounded-full border bg-[#070a14]/75 font-mono text-xs font-bold shadow-sm backdrop-blur-md transition active:scale-95 sm:min-h-10 ${
                      amount < 0
                        ? "border-rose-400/30 text-rose-200 hover:border-rose-400/70 hover:bg-rose-500/20"
                        : "border-emerald-400/30 text-emerald-200 hover:border-emerald-400/70 hover:bg-emerald-500/20"
                    }`}
                  >
                    {amount > 0 ? `+${amount}` : amount}
                  </button>
                ))}
              </div>

              {/* Magic Secondary Counters Strip: Poison, Commander Damage, Monarch */}
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {/* Poison Pill */}
                <div
                  className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm ${
                    poison >= MAGIC_POISON_LETHAL
                      ? "border-rose-400/70 bg-rose-500/25 text-rose-100"
                      : poison > 0
                        ? "border-lime-400/50 bg-lime-500/18 text-lime-200"
                        : "border-white/15 bg-[#070a14]/80 text-slate-300"
                  }`}
                >
                  <button
                    type="button"
                    disabled={poison <= 0}
                    onClick={() => changePoison(player.id, -1)}
                    aria-label={`-1 ${t("magic.poison")} (${player.name})`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-30"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span
                    data-testid={`poison-value-${player.seatOrder + 1}`}
                    className="inline-flex items-center gap-1 px-1 font-mono"
                    title={t("magic.poison")}
                  >
                    <Skull className="h-3 w-3" />
                    {poison}
                  </span>
                  <button
                    type="button"
                    onClick={() => changePoison(player.id, 1)}
                    aria-label={`+1 ${t("magic.poison")} (${player.name})`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>

                {/* Commander Damage Toggle */}
                {commanderDamageEnabled && opponents.length > 0 && (
                  <button
                    type="button"
                    data-testid={`cmdr-toggle-${player.seatOrder + 1}`}
                    aria-expanded={cmdrOpen}
                    onClick={() => setCmdrOpen((prev) => !prev)}
                    className={`inline-flex min-h-7 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm transition ${
                      maxCommanderDamage >= MAGIC_COMMANDER_DAMAGE_LETHAL
                        ? "border-rose-400/70 bg-rose-500/25 text-rose-100"
                        : maxCommanderDamage > 0
                          ? "border-orange-400/55 bg-orange-500/20 text-orange-100"
                          : "border-white/15 bg-[#070a14]/80 text-slate-300 hover:border-amber-300/40"
                    }`}
                  >
                    <Swords className="h-3 w-3" />
                    <span>{t("magic.commanderShort")}</span>
                    {maxCommanderDamage > 0 && (
                      <span className="font-mono font-bold">
                        {maxCommanderDamage}/{MAGIC_COMMANDER_DAMAGE_LETHAL}
                      </span>
                    )}
                  </button>
                )}

                {/* Monarch Toggle */}
                <button
                  type="button"
                  data-testid={`monarch-toggle-${player.seatOrder + 1}`}
                  aria-pressed={Boolean(player.isMonarch)}
                  onClick={() => togglePlayerMonarch(player.id)}
                  aria-label={`${t("magic.monarch")} (${player.name})`}
                  title={t("magic.monarch")}
                  className={`inline-flex min-h-7 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm transition ${
                    player.isMonarch
                      ? "border-amber-300/70 bg-amber-400/25 text-amber-100"
                      : "border-white/15 bg-[#070a14]/80 text-slate-400 hover:border-amber-300/40 hover:text-amber-200"
                  }`}
                >
                  <Crown className="h-3 w-3" />
                  <span className="hidden sm:inline">{t("magic.monarch")}</span>
                </button>
              </div>

              {/* Inline Commander Damage Breakdown */}
              {commanderDamageEnabled && cmdrOpen && opponents.length > 0 && (
                <div
                  data-testid={`cmdr-panel-${player.seatOrder + 1}`}
                  className="mx-auto max-w-sm space-y-1 rounded-xl border border-orange-400/35 bg-[#070a14]/92 p-2 text-xs shadow-lg backdrop-blur-md"
                >
                  <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-orange-200/90">
                    <span className="inline-flex items-center gap-1">
                      <ShieldAlert className="h-3 w-3" />
                      {t("magic.commanderDamageTitle")}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCmdrOpen(false)}
                      aria-label={t("history.close")}
                      className="rounded p-0.5 text-slate-400 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  {opponents.map((opp) => {
                    const dmg = player.commanderDamage?.[opp.id] ?? 0;
                    const lethal = dmg >= MAGIC_COMMANDER_DAMAGE_LETHAL;
                    return (
                      <div
                        key={opp.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1"
                      >
                        <span className="truncate text-[11px] font-medium text-slate-200">
                          {opp.name}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={dmg <= 0}
                            onClick={() => changeCommanderDamage(player.id, opp.id, -1, true)}
                            aria-label={`-1 ${t("magic.commanderShort")} ${opp.name} -> ${player.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-black/40 text-slate-200 disabled:opacity-30"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span
                            data-testid={`cmdr-dmg-${player.seatOrder + 1}-${opp.seatOrder + 1}`}
                            className={`w-10 text-center font-mono text-xs font-bold ${
                              lethal ? "text-rose-400" : "text-orange-200"
                            }`}
                          >
                            {dmg}/{MAGIC_COMMANDER_DAMAGE_LETHAL}
                          </span>
                          <button
                            type="button"
                            onClick={() => changeCommanderDamage(player.id, opp.id, 1, true)}
                            aria-label={`+1 ${t("magic.commanderShort")} ${opp.name} -> ${player.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-orange-400/40 bg-orange-500/20 text-orange-100"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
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
          )}

          {/* Active Effects Badges */}
          {effects.length > 0 && (
            <div className="flex max-h-16 flex-wrap justify-center gap-1.5 overflow-y-auto pt-1">
              {effects.map((effect) => {
                const isManualTrigger = effect.triggerPhase === "ON_EVENT";
                const deltaText =
                  effect.loreDelta !== 0
                    ? `${effect.loreDelta > 0 ? "+" : ""}${effect.loreDelta} ${unitLabel}`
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
