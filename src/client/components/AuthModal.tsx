import { Check, KeyRound, LogOut, Mail, RefreshCw, User, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "../store/authStore.ts";

export function AuthModal() {
  const { t } = useTranslation();
  const open = useAuthStore((s) => s.authModalOpen);
  const user = useAuthStore((s) => s.user);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const requestOtp = useAuthStore((s) => s.requestOtp);
  const verifyOtp = useAuthStore((s) => s.verifyOtp);
  const updateDisplayName = useAuthStore((s) => s.updateDisplayName);
  const logout = useAuthStore((s) => s.logout);

  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profileName, setProfileName] = useState("");
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    if (open && user) {
      setProfileName(user.displayName);
      setProfileSaved(false);
    }
    if (!open) {
      setError(null);
      setCode("");
      setDevCode(null);
      setStep("email");
    }
  }, [open, user]);

  if (!open) return null;

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError(null);
    const result = await requestOtp(email.trim());
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Failed to send code");
      return;
    }
    setDevCode(result.devCode ?? null);
    setStep("code");
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length !== 6) return;
    setBusy(true);
    setError(null);
    const result = await verifyOtp(email.trim(), code.trim(), displayName.trim() || undefined);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Invalid code");
      return;
    }
    setAuthModalOpen(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    setBusy(true);
    const ok = await updateDisplayName(profileName.trim());
    setBusy(false);
    if (ok) {
      setProfileSaved(true);
      window.setTimeout(() => setProfileSaved(false), 2000);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    await logout();
    setBusy(false);
    setAuthModalOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="surface-vellum w-full max-w-md rounded-2xl border border-amber-400/45 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
              {user ? <User className="h-5 w-5" /> : <Mail className="h-5 w-5" />}
            </div>
            <div>
              <h2 id="auth-modal-title" className="font-display text-base font-bold text-amber-200">
                {user ? t("auth.profileTitle") : t("auth.title")}
              </h2>
              <p className="text-xs text-slate-400">{user ? user.email : t("auth.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            aria-label={t("history.close")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {user ? (
          <div className="mt-5 space-y-4">
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-300">
                  {t("auth.displayNameLabel")}
                </span>
                <input
                  type="text"
                  required
                  maxLength={48}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
              >
                {profileSaved ? <Check className="h-4 w-4" /> : null}
                {profileSaved ? t("auth.savedName") : t("auth.saveName")}
              </button>
            </form>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLogout()}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
            >
              <LogOut className="h-4 w-4" />
              {t("auth.logout")}
            </button>
          </div>
        ) : step === "email" ? (
          <form onSubmit={(e) => void handleRequestOtp(e)} className="mt-5 space-y-3.5">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">{t("auth.emailLabel")}</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("auth.emailPlaceholder")}
                className="min-h-12 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              data-testid="send-otp-btn"
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {busy ? t("auth.sending") : t("auth.sendCode")}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleVerifyOtp(e)} className="mt-5 space-y-3.5">
            <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
              {t("auth.codeSentHint", { email })}
            </p>

            {devCode && (
              <div
                data-testid="dev-otp-banner"
                className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100"
              >
                {t("auth.devCodeNotice", { code: devCode })}
              </div>
            )}

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">{t("auth.codeLabel")}</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={t("auth.codePlaceholder")}
                className="min-h-12 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3.5 text-center font-mono text-xl font-bold tracking-[0.3em] text-amber-200 placeholder:text-slate-600 focus:border-amber-400 focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">
                {t("auth.displayNameLabel")}
              </span>
              <input
                type="text"
                maxLength={48}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={t("auth.displayNamePlaceholder")}
                className="min-h-11 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={busy || code.length !== 6}
              data-testid="verify-otp-btn"
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              {busy ? t("auth.verifying") : t("auth.verifyBtn")}
            </button>

            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setDevCode(null);
                  setError(null);
                }}
                className="text-slate-400 hover:text-amber-200"
              >
                {t("auth.changeEmail")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={(e) => void handleRequestOtp(e)}
                className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200"
              >
                <RefreshCw className="h-3 w-3" />
                {t("auth.resendCode")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
