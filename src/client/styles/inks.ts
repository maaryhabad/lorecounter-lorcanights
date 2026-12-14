import type { InkColor } from "../../domain/types.ts";

export interface InkTheme {
  id: InkColor;
  hex: string;
  softBg: string;
  badgeClass: string;
  ringClass: string;
  dotClass: string;
}

export const INK_THEMES: Record<InkColor, InkTheme> = {
  amber: {
    id: "amber",
    hex: "#d99b26",
    softBg: "rgba(217, 155, 38, 0.13)",
    badgeClass: "bg-amber-500/18 text-amber-200 border-amber-400/35",
    ringClass: "ring-amber-400/50",
    dotClass: "bg-amber-400",
  },
  amethyst: {
    id: "amethyst",
    hex: "#9d5bd2",
    softBg: "rgba(157, 91, 210, 0.13)",
    badgeClass: "bg-purple-500/18 text-purple-200 border-purple-400/35",
    ringClass: "ring-purple-400/50",
    dotClass: "bg-purple-400",
  },
  emerald: {
    id: "emerald",
    hex: "#2ea873",
    softBg: "rgba(46, 168, 115, 0.13)",
    badgeClass: "bg-emerald-500/18 text-emerald-200 border-emerald-400/35",
    ringClass: "ring-emerald-400/50",
    dotClass: "bg-emerald-400",
  },
  ruby: {
    id: "ruby",
    hex: "#d64550",
    softBg: "rgba(214, 69, 80, 0.14)",
    badgeClass: "bg-rose-500/18 text-rose-200 border-rose-400/35",
    ringClass: "ring-rose-400/50",
    dotClass: "bg-rose-400",
  },
  sapphire: {
    id: "sapphire",
    hex: "#2e7dd1",
    softBg: "rgba(46, 125, 209, 0.14)",
    badgeClass: "bg-sky-500/18 text-sky-200 border-sky-400/35",
    ringClass: "ring-sky-400/50",
    dotClass: "bg-sky-400",
  },
  steel: {
    id: "steel",
    hex: "#8c9bb0",
    softBg: "rgba(140, 155, 176, 0.14)",
    badgeClass: "bg-slate-400/18 text-slate-200 border-slate-300/35",
    ringClass: "ring-slate-300/50",
    dotClass: "bg-slate-300",
  },
};

export function getPlayerPanelGradient(inks: readonly InkColor[]): string {
  const first = inks[0] ? INK_THEMES[inks[0]].softBg : "rgba(229, 179, 75, 0.08)";
  const second = inks[1] ? INK_THEMES[inks[1]].softBg : "rgba(15, 23, 42, 0.02)";
  return `radial-gradient(circle at 12% 8%, ${first}, transparent 58%), radial-gradient(circle at 88% 92%, ${second}, transparent 55%), linear-gradient(180deg, #141926 0%, #0d111a 100%)`;
}
