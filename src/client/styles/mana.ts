import type { ManaColor } from "../../domain/types.ts";

export interface ManaTheme {
  id: ManaColor;
  symbol: string;
  hex: string;
  softBg: string;
  badgeClass: string;
  ringClass: string;
  dotClass: string;
}

export const MANA_THEMES: Record<ManaColor, ManaTheme> = {
  white: {
    id: "white",
    symbol: "W",
    hex: "#f3e5b8",
    softBg: "rgba(243, 229, 184, 0.14)",
    badgeClass: "bg-amber-100/18 text-amber-100 border-amber-200/40",
    ringClass: "ring-amber-200/50",
    dotClass: "bg-amber-100",
  },
  blue: {
    id: "blue",
    symbol: "U",
    hex: "#2f82db",
    softBg: "rgba(47, 130, 219, 0.15)",
    badgeClass: "bg-sky-500/20 text-sky-200 border-sky-400/40",
    ringClass: "ring-sky-400/50",
    dotClass: "bg-sky-400",
  },
  black: {
    id: "black",
    symbol: "B",
    hex: "#8b5fbf",
    softBg: "rgba(139, 95, 191, 0.16)",
    badgeClass: "bg-purple-500/20 text-purple-200 border-purple-400/40",
    ringClass: "ring-purple-400/50",
    dotClass: "bg-purple-400",
  },
  red: {
    id: "red",
    symbol: "R",
    hex: "#e0483e",
    softBg: "rgba(224, 72, 62, 0.15)",
    badgeClass: "bg-rose-500/20 text-rose-200 border-rose-400/40",
    ringClass: "ring-rose-400/50",
    dotClass: "bg-rose-400",
  },
  green: {
    id: "green",
    symbol: "G",
    hex: "#2ea865",
    softBg: "rgba(46, 168, 101, 0.15)",
    badgeClass: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
    ringClass: "ring-emerald-400/50",
    dotClass: "bg-emerald-400",
  },
  colorless: {
    id: "colorless",
    symbol: "C",
    hex: "#94a3b8",
    softBg: "rgba(148, 163, 184, 0.15)",
    badgeClass: "bg-slate-400/20 text-slate-200 border-slate-300/40",
    ringClass: "ring-slate-300/50",
    dotClass: "bg-slate-300",
  },
};

export function getMagicPlayerPanelGradient(manaColors: readonly ManaColor[]): string {
  const primaryHex = manaColors[0] ? MANA_THEMES[manaColors[0]].hex : "#e0483e";
  const secondaryHex = manaColors[1] ? MANA_THEMES[manaColors[1]].hex : primaryHex;
  return [
    `radial-gradient(ellipse at 18% 12%, ${primaryHex}36 0%, transparent 56%)`,
    `radial-gradient(ellipse at 85% 88%, ${secondaryHex}30 0%, transparent 58%)`,
    "radial-gradient(circle at 50% 50%, rgba(224, 72, 62, 0.05) 0%, transparent 65%)",
    "linear-gradient(165deg, #171826 0%, #0e101c 52%, #090b14 100%)",
  ].join(", ");
}
