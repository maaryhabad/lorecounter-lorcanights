import { Check, Globe, Mail, Settings, User, Volume2, VolumeX, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { type SupportedLocale, setAppLocale } from "../i18n/index.ts";
import { useAuthStore } from "../store/authStore.ts";
import { useMatchStore } from "../store/matchStore.ts";

export function SettingsModal() {
  const { t, i18n } = useTranslation();
  const open = useAuthStore((s) => s.settingsModalOpen);
  const setSettingsModalOpen = useAuthStore((s) => s.setSettingsModalOpen);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const authUser = useAuthStore((s) => s.user);

  const soundMuted = useMatchStore((s) => s.soundMuted);
  const soundVolume = useMatchStore((s) => s.soundVolume);
  const toggleMute = useMatchStore((s) => s.toggleMute);
  const setVolume = useMatchStore((s) => s.setVolume);

  if (!open) return null;

  const currentLocale = (i18n.language === "en" ? "en" : "pt-BR") as SupportedLocale;

  const handleSelectLocale = (locale: SupportedLocale) => {
    setAppLocale(locale);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="surface-vellum w-full max-w-md rounded-2xl border border-amber-400/45 p-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="settings-modal-title"
                className="font-display text-base font-bold text-amber-200"
              >
                {t("settings.title")}
              </h2>
              <p className="text-xs text-slate-400">{t("settings.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(false)}
            aria-label={t("history.close")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-5">
          {/* Language Selection (only inside Settings) */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Globe className="h-4 w-4 text-amber-300" />
              <span>{t("settings.languageLabel")}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="settings-locale-pt"
                aria-pressed={currentLocale === "pt-BR"}
                onClick={() => handleSelectLocale("pt-BR")}
                className={`flex min-h-12 items-center justify-between rounded-xl border px-3.5 text-sm font-semibold transition ${
                  currentLocale === "pt-BR"
                    ? "border-amber-400 bg-amber-500/20 text-amber-100"
                    : "border-white/10 bg-[#0b0f17] text-slate-300 hover:border-white/25"
                }`}
              >
                <span>Português (BR)</span>
                {currentLocale === "pt-BR" && <Check className="h-4 w-4 text-amber-300" />}
              </button>
              <button
                type="button"
                data-testid="settings-locale-en"
                aria-pressed={currentLocale === "en"}
                onClick={() => handleSelectLocale("en")}
                className={`flex min-h-12 items-center justify-between rounded-xl border px-3.5 text-sm font-semibold transition ${
                  currentLocale === "en"
                    ? "border-amber-400 bg-amber-500/20 text-amber-100"
                    : "border-white/10 bg-[#0b0f17] text-slate-300 hover:border-white/25"
                }`}
              >
                <span>English</span>
                {currentLocale === "en" && <Check className="h-4 w-4 text-amber-300" />}
              </button>
            </div>
          </section>

          {/* Audio Preferences */}
          <section className="space-y-2.5 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                {t("settings.soundLabel")}
              </span>
              <button
                type="button"
                onClick={toggleMute}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
                  soundMuted
                    ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                    : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                }`}
              >
                {soundMuted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                <span>{soundMuted ? t("settings.soundOff") : t("settings.soundOn")}</span>
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={soundMuted ? 0 : soundVolume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label={t("settings.soundLabel")}
              className="w-full accent-amber-400"
            />
          </section>

          {/* Account Shortcut */}
          <section className="space-y-2 border-t border-white/10 pt-4">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              {t("settings.accountLabel")}
            </span>
            <button
              type="button"
              onClick={() => {
                setSettingsModalOpen(false);
                setAuthModalOpen(true);
              }}
              className="flex min-h-12 w-full items-center justify-between rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 text-left text-xs font-semibold text-amber-100 transition hover:bg-amber-500/20"
            >
              <span className="flex items-center gap-2">
                {authUser ? (
                  <User className="h-4 w-4 text-emerald-300" />
                ) : (
                  <Mail className="h-4 w-4 text-amber-300" />
                )}
                <span>
                  {authUser ? `${authUser.displayName} (${authUser.email})` : t("auth.loginButton")}
                </span>
              </span>
              <span className="text-amber-300">→</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
