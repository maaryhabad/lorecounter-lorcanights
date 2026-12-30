import { Check, Copy, Sparkles, Users, Wifi, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMatchStore } from "../store/matchStore.ts";

export function RoomShareModal() {
  const { t } = useTranslation();
  const roomCode = useMatchStore((s) => s.roomCode);
  const open = useMatchStore((s) => s.roomShareOpen);
  const connectedPeers = useMatchStore((s) => s.connectedPeers);
  const roomStatus = useMatchStore((s) => s.roomStatus);
  const activeSessionRound = useMatchStore((s) => s.activeSessionRound);
  const setRoomShareOpen = useMatchStore((s) => s.setRoomShareOpen);

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Session-level QR URL: multiple matches run under the exact same link!
  const shareUrl =
    typeof window !== "undefined" && roomCode
      ? `${window.location.origin}/?session=${encodeURIComponent(roomCode)}`
      : "";

  useEffect(() => {
    if (!open || !shareUrl) return;
    let active = true;
    void import("qrcode")
      .then((QRCode) =>
        QRCode.default.toDataURL(shareUrl, {
          width: 220,
          margin: 2,
          color: {
            dark: "#090b10",
            light: "#f8fafc",
          },
        }),
      )
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [open, shareUrl]);

  if (!open || !roomCode) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored in restricted contexts
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-share-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="surface-vellum w-full max-w-md rounded-2xl border border-amber-400/45 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="room-share-title" className="font-display text-base font-bold text-amber-200">
              {t("sessionRoom.title")}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">{t("sessionRoom.multiMatchHint")}</p>
          </div>
          <button
            type="button"
            onClick={() => setRoomShareOpen(false)}
            aria-label={t("history.close")}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-black/30 text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#0b0f17] p-5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
              {t("sessionRoom.codeLabel")}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
              <Sparkles className="h-3 w-3" />
              {t("sessionRoom.matchBadge", { round: activeSessionRound })}
            </span>
          </div>

          <span
            data-testid="room-code-display"
            className="font-mono text-3xl font-bold tracking-widest text-amber-300"
          >
            {roomCode}
          </span>

          <div className="flex h-48 w-48 items-center justify-center rounded-xl border-4 border-white bg-white shadow-lg">
            {qrDataUrl && (
              <img src={qrDataUrl} alt={`QR Code ${roomCode}`} className="h-full w-full" />
            )}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-2.5 py-1 text-emerald-200">
              <Wifi className="h-3.5 w-3.5" />
              {roomStatus === "connected"
                ? t("room.connected")
                : roomStatus === "reconnecting"
                  ? t("room.reconnecting")
                  : t("room.connecting")}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1">
              <Users className="h-3.5 w-3.5 text-amber-300" />
              {t("room.peers", { count: connectedPeers })}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? t("room.copied") : t("room.copyLink")}
        </button>
      </div>
    </div>
  );
}
