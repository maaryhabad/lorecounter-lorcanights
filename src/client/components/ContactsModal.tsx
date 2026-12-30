import {
  BookUser,
  Camera,
  Check,
  Copy,
  Layers,
  Mail,
  Plus,
  QrCode,
  ScanLine,
  Star,
  Trash2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ALL_INKS,
  buildContactQrUrl,
  type ContactQrPayload,
  parseContactQrInput,
} from "../../domain/index.ts";
import type { InkColor } from "../../domain/types.ts";
import { useAuthStore } from "../store/authStore.ts";
import { INK_THEMES } from "../styles/inks.ts";

type ContactsTab = "list" | "scan" | "myqr";

export function ContactsModal() {
  const { t } = useTranslation();
  const open = useAuthStore((s) => s.contactsModalOpen);
  const user = useAuthStore((s) => s.user);
  const contacts = useAuthStore((s) => s.contacts);
  const myDecks = useAuthStore((s) => s.myDecks);
  const contactsLoading = useAuthStore((s) => s.contactsLoading);
  const pendingQrContact = useAuthStore((s) => s.pendingQrContact);
  const setContactsModalOpen = useAuthStore((s) => s.setContactsModalOpen);
  const setMyDecksModalOpen = useAuthStore((s) => s.setMyDecksModalOpen);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const setPendingQrContact = useAuthStore((s) => s.setPendingQrContact);
  const fetchContacts = useAuthStore((s) => s.fetchContacts);
  const createContact = useAuthStore((s) => s.createContact);
  const importContactFromQr = useAuthStore((s) => s.importContactFromQr);
  const deleteContact = useAuthStore((s) => s.deleteContact);
  const addContactDeck = useAuthStore((s) => s.addContactDeck);
  const updateContactDeck = useAuthStore((s) => s.updateContactDeck);
  const deleteContactDeck = useAuthStore((s) => s.deleteContactDeck);

  const [tab, setTab] = useState<ContactsTab>("list");

  // Manual contact + deck forms
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newInks, setNewInks] = useState<InkColor[]>(["amethyst", "ruby"]);
  const [addingDeckForId, setAddingDeckForId] = useState<string | null>(null);
  const [deckName, setDeckName] = useState("");
  const [deckNickname, setDeckNickname] = useState("");
  const [deckInks, setDeckInks] = useState<InkColor[]>(["ruby", "amethyst"]);

  // My QR Code customization
  const [myQrInks, setMyQrInks] = useState<InkColor[]>(["amber", "amethyst"]);
  const [myQrDeckName, setMyQrDeckName] = useState("");
  const [myQrDeckNickname, setMyQrDeckNickname] = useState("");
  const [myQrDataUrl, setMyQrDataUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // QR Scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [pasteInput, setPasteInput] = useState("");
  const [savingQr, setSavingQr] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (open && user) {
      void fetchContacts();
    }
    if (open && pendingQrContact) {
      setTab("scan");
    }
    if (!open) {
      stopCamera();
      setScanError(null);
      setSavedToast(null);
    }
  }, [open, user, fetchContacts, pendingQrContact, stopCamera]);

  useEffect(() => {
    if (tab !== "scan") {
      stopCamera();
    }
  }, [tab, stopCamera]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  // Build My Contact QR Code URL + PNG data URL (auto-includes saved My Decks)
  const bundledDecks = [
    ...myDecks.slice(0, 6).map((d) => ({
      name: d.name,
      nickname: d.nickname ?? null,
      inks: d.inks,
      isDefault: d.isDefault,
    })),
    ...(myQrDeckName.trim()
      ? [
          {
            name: myQrDeckName.trim(),
            nickname: myQrDeckNickname.trim() || null,
            inks: myQrInks.length > 0 ? myQrInks : (["amber"] as InkColor[]),
            isDefault: myDecks.length === 0,
          },
        ]
      : []),
  ];
  const primaryQrInks = myDecks.find((d) => d.isDefault)?.inks ?? myDecks[0]?.inks ?? myQrInks;

  const myQrShareUrl =
    typeof window !== "undefined" && user
      ? buildContactQrUrl(window.location.origin, {
          v: 1,
          name: user.displayName,
          email: user.email,
          inks: primaryQrInks,
          decks: bundledDecks,
        })
      : "";

  useEffect(() => {
    if (!open || tab !== "myqr" || !myQrShareUrl) return;
    let active = true;
    void import("qrcode")
      .then((QRCode) =>
        QRCode.default.toDataURL(myQrShareUrl, {
          width: 240,
          margin: 2,
          color: { dark: "#090b10", light: "#f8fafc" },
        }),
      )
      .then((url) => {
        if (active) setMyQrDataUrl(url);
      })
      .catch(() => {
        if (active) setMyQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [open, tab, myQrShareUrl]);

  if (!open) return null;

  const toggleInk = (
    ink: InkColor,
    setter: React.Dispatch<React.SetStateAction<InkColor[]>>,
    minOne = false,
  ) => {
    setter((prev) => {
      if (prev.includes(ink)) {
        if (minOne && prev.length <= 1) return prev;
        return prev.filter((i) => i !== ink);
      }
      if (prev.length >= 2) {
        const second = prev[1];
        return second ? [second, ink] : [ink];
      }
      return [...prev, ink];
    });
  };

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await createContact({
      displayName: newName.trim(),
      email: newEmail.trim() || null,
      defaultInks: newInks,
    });
    if (created) {
      setNewName("");
      setNewEmail("");
    }
  };

  const handleAddDeck = async (e: React.FormEvent, contactId: string) => {
    e.preventDefault();
    if (!deckName.trim() || deckInks.length === 0) return;
    const contact = contacts.find((c) => c.id === contactId);
    const created = await addContactDeck(contactId, {
      name: deckName.trim(),
      nickname: deckNickname.trim() || null,
      inks: deckInks,
      isDefault: (contact?.decks.length ?? 0) === 0,
    });
    if (created) {
      setDeckName("");
      setDeckNickname("");
      setAddingDeckForId(null);
    }
  };

  const handleDecodedQrText = (rawText: string) => {
    const parsed = parseContactQrInput(rawText);
    if (!parsed) {
      setScanError(t("contacts.invalidQr"));
      return false;
    }
    setScanError(null);
    setPendingQrContact(parsed);
    stopCamera();
    return true;
  };

  const handleStartCamera = async () => {
    setScanError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setScanError(t("contacts.cameraError"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      const { default: jsQR } = await import("jsqr");

      // Attach stream once video element mounts
      window.setTimeout(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play();

        const scanFrame = () => {
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (!v || !canvas || !streamRef.current) return;

          if (v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                const ok = handleDecodedQrText(decoded.data);
                if (ok) return;
              }
            }
          }
          rafRef.current = window.requestAnimationFrame(scanFrame);
        };
        rafRef.current = window.requestAnimationFrame(scanFrame);
      }, 60);
    } catch {
      setScanError(t("contacts.cameraError"));
      stopCamera();
    }
  };

  const handleUploadQrImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);

    try {
      const { default: jsQR } = await import("jsqr");
      const imgUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) {
            setScanError(t("contacts.invalidQr"));
            return;
          }
          ctx.drawImage(img, 0, 0);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(data.data, data.width, data.height);
          if (!decoded?.data || !handleDecodedQrText(decoded.data)) {
            setScanError(t("contacts.invalidQr"));
          }
        } finally {
          URL.revokeObjectURL(imgUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(imgUrl);
        setScanError(t("contacts.invalidQr"));
      };
      img.src = imgUrl;
    } catch {
      setScanError(t("contacts.invalidQr"));
    }
  };

  const handleParsePastedLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteInput.trim()) return;
    if (handleDecodedQrText(pasteInput.trim())) {
      setPasteInput("");
    }
  };

  const handleConfirmImportQr = async (payload: ContactQrPayload) => {
    setSavingQr(true);
    const saved = await importContactFromQr(payload);
    setSavingQr(false);
    if (saved) {
      setSavedToast(t("contacts.savedQrSuccess", { name: saved.displayName }));
      setTab("list");
      window.setTimeout(() => setSavedToast(null), 3000);
    }
  };

  const handleCopyMyLink = async () => {
    if (!myQrShareUrl) return;
    try {
      await navigator.clipboard.writeText(myQrShareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="contacts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4"
    >
      <div className="surface-vellum flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/40 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <BookUser className="h-5 w-5 text-amber-300" />
            <div>
              <h2
                id="contacts-modal-title"
                className="font-display text-lg font-bold text-amber-200"
              >
                {t("contacts.title")}
              </h2>
              <p className="text-xs text-slate-400">{t("contacts.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setContactsModalOpen(false)}
            aria-label={t("history.close")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs (when logged in) */}
        {user && (
          <div className="grid grid-cols-3 gap-1 border-b border-white/10 bg-[#0a0e18] p-2">
            <button
              type="button"
              data-testid="contacts-tab-list"
              onClick={() => setTab("list")}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
                tab === "list"
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-300 hover:bg-white/5 hover:text-amber-200"
              }`}
            >
              <BookUser className="h-3.5 w-3.5" />
              <span>{t("contacts.tabList")}</span>
            </button>
            <button
              type="button"
              data-testid="contacts-tab-scan"
              onClick={() => setTab("scan")}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
                tab === "scan"
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-300 hover:bg-white/5 hover:text-amber-200"
              }`}
            >
              <ScanLine className="h-3.5 w-3.5" />
              <span>{t("contacts.tabScanQr")}</span>
            </button>
            <button
              type="button"
              data-testid="contacts-tab-myqr"
              onClick={() => setTab("myqr")}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
                tab === "myqr"
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-300 hover:bg-white/5 hover:text-amber-200"
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>{t("contacts.tabMyQr")}</span>
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {!user ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-6 text-center">
              <Mail className="h-8 w-8 text-amber-300" />
              <p className="max-w-sm text-sm text-amber-100">{t("contacts.loginRequired")}</p>
              <button
                type="button"
                onClick={() => {
                  setContactsModalOpen(false);
                  setAuthModalOpen(true);
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-950 hover:bg-amber-400"
              >
                <Mail className="h-4 w-4" />
                {t("auth.loginButton")}
              </button>
            </div>
          ) : tab === "scan" ? (
            /* SCAN QR CODE TAB */
            <div className="space-y-4">
              {pendingQrContact && (
                <div
                  data-testid="qr-contact-preview"
                  className="space-y-3 rounded-2xl border border-emerald-400/50 bg-emerald-500/10 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                      {t("contacts.qrFoundTitle")}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingQrContact(null)}
                      aria-label={t("history.close")}
                      className="rounded-lg p-1 text-slate-400 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-bold text-slate-100">{pendingQrContact.name}</p>
                    {pendingQrContact.email && (
                      <p className="text-xs text-slate-300">{pendingQrContact.email}</p>
                    )}
                    {pendingQrContact.inks.length > 0 && (
                      <div className="flex gap-1.5 pt-1">
                        {pendingQrContact.inks.map((ink) => (
                          <span
                            key={ink}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] ${INK_THEMES[ink].badgeClass}`}
                          >
                            {t(`inks.${ink}`)}
                          </span>
                        ))}
                      </div>
                    )}
                    {pendingQrContact.decks.length > 0 && (
                      <div className="space-y-1 pt-2">
                        {pendingQrContact.decks.map((d) => (
                          <div
                            key={`${d.name}-${d.nickname ?? ""}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-xs text-amber-100"
                          >
                            <Layers className="h-3.5 w-3.5 text-amber-300" />
                            <span>{d.nickname ? `${d.nickname} (${d.name})` : d.name}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={savingQr}
                    data-testid="confirm-qr-contact-btn"
                    onClick={() => void handleConfirmImportQr(pendingQrContact)}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" />
                    {t("contacts.confirmSaveQr")}
                  </button>
                </div>
              )}

              <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0b0f17] p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-200">
                  <ScanLine className="h-4 w-4" />
                  {t("contacts.scanTitle")}
                </h3>
                <p className="text-xs text-slate-400">{t("contacts.scanHint")}</p>

                {scanError && (
                  <p className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                    {scanError}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  {cameraActive ? (
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 text-xs font-bold text-rose-200"
                    >
                      <X className="h-4 w-4" />
                      {t("contacts.stopCamera")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleStartCamera()}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      <Camera className="h-4 w-4" />
                      {t("contacts.startCamera")}
                    </button>
                  )}

                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-[#141926] px-4 text-xs font-semibold text-slate-200 hover:border-amber-400/40">
                    <Upload className="h-4 w-4 text-amber-300" />
                    <span>{t("contacts.uploadQrImage")}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleUploadQrImage(e)}
                      className="sr-only"
                    />
                  </label>
                </div>

                {cameraActive && (
                  <div className="relative overflow-hidden rounded-2xl border border-amber-400/45 bg-black">
                    <video ref={videoRef} playsInline muted className="h-64 w-full object-cover" />
                    <canvas ref={canvasRef} className="hidden" />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="h-44 w-44 rounded-2xl border-2 border-amber-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                    </div>
                  </div>
                )}

                <form onSubmit={handleParsePastedLink} className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={pasteInput}
                    onChange={(e) => setPasteInput(e.target.value)}
                    placeholder={t("contacts.pasteLinkPlaceholder")}
                    data-testid="qr-paste-input"
                    className="min-h-11 flex-1 rounded-xl border border-white/15 bg-[#141926] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="qr-parse-btn"
                    className="min-h-11 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    {t("contacts.readLinkBtn")}
                  </button>
                </form>
              </div>
            </div>
          ) : tab === "myqr" ? (
            /* MY CONTACT QR CODE TAB */
            <div className="space-y-4">
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-amber-400/35 bg-[#0b0f17] p-5 text-center">
                <p className="max-w-md text-xs text-slate-300">{t("contacts.myQrHint")}</p>

                <div
                  data-testid="my-contact-qr-box"
                  className="flex h-52 w-52 items-center justify-center rounded-2xl border-4 border-white bg-white p-1 shadow-xl"
                >
                  {myQrDataUrl && (
                    <img
                      src={myQrDataUrl}
                      alt={`QR Code ${user.displayName}`}
                      className="h-full w-full"
                    />
                  )}
                </div>

                <div>
                  <p className="font-display text-base font-bold text-amber-200">
                    {user.displayName}
                  </p>
                  <p className="text-xs text-slate-400">{user.email}</p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold text-amber-200">
                    <Layers className="h-3.5 w-3.5" />
                    {t("myDecks.countBadge", { count: myDecks.length })}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setContactsModalOpen(false);
                      setMyDecksModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold text-slate-200 hover:border-amber-400/40 hover:text-amber-200"
                  >
                    {t("myDecks.button")}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyMyLink()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copiedLink ? t("room.copied") : t("contacts.copyContactLink")}
                </button>
              </div>

              {/* Optional Deck & Inks bundled into My QR */}
              <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#0b0f17] p-4">
                <p className="text-xs font-semibold text-amber-200">
                  {t("contacts.includeDeckHint")}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={myQrDeckName}
                    onChange={(e) => setMyQrDeckName(e.target.value)}
                    placeholder={t("decks.deckNamePlaceholder")}
                    className="min-h-10 rounded-lg border border-white/15 bg-[#141926] px-2.5 text-xs text-slate-100"
                  />
                  <input
                    type="text"
                    maxLength={60}
                    value={myQrDeckNickname}
                    onChange={(e) => setMyQrDeckNickname(e.target.value)}
                    placeholder={t("decks.deckNicknamePlaceholder")}
                    className="min-h-10 rounded-lg border border-white/15 bg-[#141926] px-2.5 text-xs text-slate-100"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {ALL_INKS.map((ink) => (
                    <button
                      key={ink}
                      type="button"
                      aria-pressed={myQrInks.includes(ink)}
                      onClick={() => toggleInk(ink, setMyQrInks)}
                      className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 text-[11px] ${
                        myQrInks.includes(ink)
                          ? INK_THEMES[ink].badgeClass
                          : "border-white/10 bg-[#141926] text-slate-400"
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`} />
                      {t(`inks.${ink}`)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* CONTACTS LIST TAB */
            <>
              {savedToast && (
                <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200">
                  {savedToast}
                </div>
              )}

              {/* Add Contact Form */}
              <form
                onSubmit={(e) => void handleCreateContact(e)}
                className="space-y-3 rounded-2xl border border-white/10 bg-[#0b0f17] p-4"
              >
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-200">
                  <UserPlus className="h-3.5 w-3.5" />
                  {t("contacts.addContactTitle")}
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={t("contacts.namePlaceholder")}
                    className="min-h-11 rounded-xl border border-white/15 bg-[#141926] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    type="email"
                    maxLength={160}
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder={t("contacts.emailPlaceholder")}
                    className="min-h-11 rounded-xl border border-white/15 bg-[#141926] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {ALL_INKS.map((ink) => (
                      <button
                        key={ink}
                        type="button"
                        aria-pressed={newInks.includes(ink)}
                        onClick={() => toggleInk(ink, setNewInks)}
                        className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 text-[11px] ${
                          newInks.includes(ink)
                            ? INK_THEMES[ink].badgeClass
                            : "border-white/10 bg-[#141926] text-slate-400"
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`} />
                        {t(`inks.${ink}`)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t("contacts.addContactBtn")}
                  </button>
                </div>
              </form>

              {/* Contacts List */}
              {contactsLoading ? (
                <p className="py-6 text-center text-xs text-slate-400">...</p>
              ) : contacts.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/15 py-8 text-center text-xs text-slate-400">
                  {t("contacts.noContacts")}
                </p>
              ) : (
                <div className="space-y-3">
                  {contacts.map((contact) => {
                    const isAddingDeck = addingDeckForId === contact.id;
                    return (
                      <div
                        key={contact.id}
                        className="space-y-2.5 rounded-2xl border border-white/10 bg-[#0b0f17] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-slate-950"
                              style={{ backgroundColor: contact.avatarColor }}
                            >
                              {contact.displayName.slice(0, 2).toUpperCase()}
                            </span>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-slate-100">
                                  {contact.displayName}
                                </span>
                                <span className="flex gap-1">
                                  {contact.defaultInks.map((ink) => (
                                    <span
                                      key={ink}
                                      className={`h-2.5 w-2.5 rounded-full ${INK_THEMES[ink].dotClass}`}
                                    />
                                  ))}
                                </span>
                              </div>
                              {contact.email && (
                                <p className="text-[11px] text-slate-400">{contact.email}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setAddingDeckForId(isAddingDeck ? null : contact.id);
                                setDeckName("");
                                setDeckNickname("");
                                setDeckInks(
                                  contact.defaultInks.length > 0
                                    ? contact.defaultInks
                                    : ["ruby", "amethyst"],
                                );
                              }}
                              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {t("decks.addDeck")}
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteContact(contact.id)}
                              aria-label={`Remove ${contact.displayName}`}
                              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141926] text-slate-400 hover:border-rose-400/40 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Contact Decks */}
                        {contact.decks.length > 0 && (
                          <div className="space-y-1.5 pl-1">
                            {contact.decks.map((deck) => (
                              <div
                                key={deck.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#141926] px-3 py-2"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <Layers className="h-3.5 w-3.5 text-amber-300" />
                                  <div className="flex flex-col">
                                    <span className="text-xs font-semibold text-slate-100">
                                      {deck.nickname ? `"${deck.nickname}"` : deck.name}
                                    </span>
                                    {deck.nickname && (
                                      <span className="text-[10px] text-slate-400">
                                        {deck.name}
                                      </span>
                                    )}
                                  </div>
                                  <span className="flex gap-1">
                                    {deck.inks.map((ink) => (
                                      <span
                                        key={ink}
                                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] ${INK_THEMES[ink].badgeClass}`}
                                      >
                                        {t(`inks.${ink}`)}
                                      </span>
                                    ))}
                                  </span>
                                  {deck.isDefault && (
                                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                                      {t("decks.defaultBadge")}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1">
                                  {!deck.isDefault && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void updateContactDeck(contact.id, deck.id, {
                                          isDefault: true,
                                        })
                                      }
                                      title={t("decks.setDefault")}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:border-amber-400/40 hover:text-amber-300"
                                    >
                                      <Star className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void deleteContactDeck(contact.id, deck.id)}
                                    aria-label={`Delete ${deck.name}`}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:border-rose-400/40 hover:text-rose-300"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Inline Add Deck with Name + Nickname */}
                        {isAddingDeck && (
                          <form
                            onSubmit={(e) => void handleAddDeck(e, contact.id)}
                            className="space-y-2 rounded-xl border border-amber-400/30 bg-[#141926] p-3"
                          >
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                required
                                maxLength={60}
                                value={deckName}
                                onChange={(e) => setDeckName(e.target.value)}
                                placeholder={t("decks.deckNamePlaceholder")}
                                className="min-h-10 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 text-xs text-slate-100"
                              />
                              <input
                                type="text"
                                maxLength={60}
                                value={deckNickname}
                                onChange={(e) => setDeckNickname(e.target.value)}
                                placeholder={t("decks.deckNicknamePlaceholder")}
                                className="min-h-10 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 text-xs text-slate-100"
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-1">
                                {ALL_INKS.map((ink) => (
                                  <button
                                    key={ink}
                                    type="button"
                                    aria-pressed={deckInks.includes(ink)}
                                    onClick={() => toggleInk(ink, setDeckInks, true)}
                                    className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2 text-[11px] ${
                                      deckInks.includes(ink)
                                        ? INK_THEMES[ink].badgeClass
                                        : "border-white/10 bg-[#0b0f17] text-slate-400"
                                    }`}
                                  >
                                    <span
                                      className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`}
                                    />
                                    {t(`inks.${ink}`)}
                                  </button>
                                ))}
                              </div>
                              <button
                                type="submit"
                                className="min-h-9 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                              >
                                {t("decks.saveDeck")}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
