import {
  BookOpen,
  BookUser,
  Box,
  ChevronLeft,
  ChevronRight,
  FolderHeart,
  Mail,
  QrCode,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

interface TutorialModalProps {
  open: boolean;
  onClose: () => void;
}

const TUTORIAL_STEPS = [
  {
    key: "auth",
    icon: Mail,
    accent: "text-amber-300 border-amber-400/35 bg-amber-500/15",
  },
  {
    key: "contacts",
    icon: BookUser,
    accent: "text-emerald-300 border-emerald-400/35 bg-emerald-500/15",
  },
  {
    key: "communities",
    icon: FolderHeart,
    accent: "text-purple-300 border-purple-400/35 bg-purple-500/15",
  },
  {
    key: "sessionQr",
    icon: QrCode,
    accent: "text-sky-300 border-sky-400/35 bg-sky-500/15",
  },
  {
    key: "seating3d",
    icon: Box,
    accent: "text-amber-200 border-amber-400/35 bg-amber-500/15",
  },
  {
    key: "gameplay",
    icon: Sparkles,
    accent: "text-rose-300 border-rose-400/35 bg-rose-500/15",
  },
] as const;

export function TutorialModal({ open, onClose }: TutorialModalProps) {
  const { t } = useTranslation();
  const [stepIdx, setStepIdx] = useState(0);

  if (!open) return null;

  const current = TUTORIAL_STEPS[stepIdx] ?? TUTORIAL_STEPS[0];
  const Icon = current.icon;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TUTORIAL_STEPS.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-modal-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4"
    >
      <div className="surface-vellum flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-amber-400/45 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-amber-300" />
            <div>
              <h2
                id="tutorial-modal-title"
                className="font-display text-base font-bold text-amber-200 sm:text-lg"
              >
                {t("tutorial.title")}
              </h2>
              <p className="text-xs text-slate-400">
                {t("tutorial.stepCounter", {
                  current: stepIdx + 1,
                  total: TUTORIAL_STEPS.length,
                })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("history.close")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step Pills */}
        <div className="flex items-center justify-center gap-1.5 border-b border-white/5 bg-[#0a0e18] px-4 py-2.5">
          {TUTORIAL_STEPS.map((s, i) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setStepIdx(i)}
              aria-label={`Step ${i + 1}`}
              className={`h-2 rounded-full transition-all ${
                i === stepIdx ? "w-8 bg-amber-400" : "w-2 bg-white/20 hover:bg-white/40"
              }`}
            />
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${current.accent}`}
            >
              <Icon className="h-6 w-6" />
            </div>
            <h3 className="font-display text-lg font-bold text-slate-100">
              {t(`tutorial.steps.${current.key}.title`)}
            </h3>
          </div>

          <p className="text-sm leading-relaxed text-slate-300">
            {t(`tutorial.steps.${current.key}.desc`)}
          </p>

          <div className="rounded-xl border border-amber-400/25 bg-amber-500/[0.07] p-3.5 text-xs leading-relaxed text-amber-100">
            <strong className="font-semibold text-amber-300">{t("tutorial.tipLabel")}: </strong>
            {t(`tutorial.steps.${current.key}.tip`)}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <Users className="h-3.5 w-3.5 shrink-0 text-amber-300/70" />
            <span>{t("tutorial.mobileHint")}</span>
          </div>
        </div>

        {/* Footer Navigation */}
        <div className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-3.5 sm:px-5">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/10 bg-[#141926] px-4 text-xs font-semibold text-slate-200 transition hover:border-amber-400/40 disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
            {t("tutorial.prev")}
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-5 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
            >
              {t("tutorial.finish")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-5 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
            >
              {t("tutorial.next")}
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
