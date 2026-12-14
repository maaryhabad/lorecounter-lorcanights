import { AlertTriangle, Camera, Flashlight, Loader2, Plus, Sparkles, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type CardScanMatchResult, matchOcrTextToCatalog } from "../../domain/ocrParser.ts";
import type { CardEffectTemplate, CatalogCard } from "../../domain/types.ts";
import { imageSourceToDataUrl, runLocalCardOcr } from "../scanner/localOcr.ts";
import { useMatchStore } from "../store/matchStore.ts";
import { INK_THEMES } from "../styles/inks.ts";

interface CardScannerPanelProps {
  onAttachTemplate: (card: CatalogCard, tpl: CardEffectTemplate) => void;
  onAttachGeneric: (card: CatalogCard) => void;
}

const LOW_CONFIDENCE_THRESHOLD = 0.72;

export function CardScannerPanel({ onAttachTemplate, onAttachGeneric }: CardScannerPanelProps) {
  const { t, i18n } = useTranslation();
  const catalog = useMatchStore((s) => s.catalog);
  const isPt = i18n.language !== "en";

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [scanningMode, setScanningMode] = useState<"idle" | "ocr" | "ai">("idle");
  const [rawOcrText, setRawOcrText] = useState<string>("");
  const [resultSource, setResultSource] = useState<"ocr" | "workers_ai">("ocr");
  const [scanResult, setScanResult] = useState<CardScanMatchResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleOpenCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(t("scanner.cameraError"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const track = stream.getVideoTracks()[0];
      const capabilities = track?.getCapabilities?.() as { torch?: boolean } | undefined;
      setTorchSupported(Boolean(capabilities?.torch));
      setCameraActive(true);
    } catch {
      setCameraError(t("scanner.cameraError"));
    }
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const processDataUrlWithLocalOcr = async (dataUrl: string) => {
    setCapturedDataUrl(dataUrl);
    setAiError(null);
    setScanResult(null);
    setScanningMode("ocr");
    try {
      const ocr = await runLocalCardOcr(dataUrl);
      setRawOcrText(ocr.rawText.trim());
      const matched = matchOcrTextToCatalog(catalog, ocr.rawText, ocr.confidence);
      setResultSource("ocr");
      setScanResult(matched);
    } catch {
      setResultSource("ocr");
      setScanResult({
        bestMatch: null,
        candidates: [],
        confidence: 0,
        parsed: { collectorNumber: null, setCode: null, cleanedTitle: "", rawLines: [] },
      });
    } finally {
      setScanningMode("idle");
    }
  };

  const handleCaptureFromCamera = async () => {
    if (!videoRef.current) return;
    const dataUrl = await imageSourceToDataUrl(videoRef.current);
    stopCamera();
    await processDataUrlWithLocalOcr(dataUrl);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    const dataUrl = await imageSourceToDataUrl(file);
    await processDataUrlWithLocalOcr(dataUrl);
  };

  const handleWorkersAiFallback = async () => {
    if (!capturedDataUrl) return;
    setScanningMode("ai");
    setAiError(null);
    try {
      const res = await fetch("/api/vision/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl: capturedDataUrl,
          ocrHint: rawOcrText || undefined,
        }),
      });
      const payload = (await res.json()) as {
        code?: string;
        error?: string;
        rawHint?: string;
        bestMatch?: CatalogCard | null;
        candidates?: CatalogCard[];
        confidence?: number;
      };
      if (res.status === 429 && payload.code === "AI_DAILY_QUOTA_REACHED") {
        setAiError(t("scanner.aiQuotaReached"));
        return;
      }
      if (!res.ok) {
        setAiError(payload.error ?? "Workers AI error");
        return;
      }
      setResultSource("workers_ai");
      setRawOcrText(payload.rawHint ?? rawOcrText);
      setScanResult({
        bestMatch: payload.bestMatch ?? null,
        candidates: payload.candidates ?? [],
        confidence: payload.confidence ?? 0,
        parsed: {
          collectorNumber: null,
          setCode: null,
          cleanedTitle: payload.rawHint ?? "",
          rawLines: [],
        },
      });
    } catch {
      setAiError(t("modes.roomError"));
    } finally {
      setScanningMode("idle");
    }
  };

  const showAiFallback =
    Boolean(capturedDataUrl) &&
    scanningMode === "idle" &&
    (!scanResult?.bestMatch || scanResult.confidence < LOW_CONFIDENCE_THRESHOLD);

  const matchedCard = scanResult?.bestMatch ?? null;

  return (
    <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
      <p className="text-xs text-slate-300">{t("scanner.hint")}</p>

      {/* Camera Viewport with Lorcana Framing Overlay */}
      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#07090e]">
        {cameraActive ? (
          <div className="relative aspect-[4/3] w-full">
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
            {/* Guided Frame: Title Band + Footer Collector Code */}
            <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-amber-400/70">
              <div className="mx-3 mt-3 h-10 rounded-md border border-dashed border-amber-300/80 bg-amber-400/10" />
              <div className="absolute bottom-3 left-3 h-7 w-28 rounded-md border border-dashed border-emerald-300/80 bg-emerald-400/10" />
            </div>
          </div>
        ) : capturedDataUrl ? (
          <img
            src={capturedDataUrl}
            alt="Captured card preview"
            className="mx-auto max-h-48 w-full object-contain bg-black/50"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 py-8 text-slate-400">
            <Camera className="h-9 w-9 text-amber-300/75" />
            <span className="text-xs">{t("scanner.title")}</span>
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-2">
        {!cameraActive ? (
          <button
            type="button"
            onClick={() => void handleOpenCamera()}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 sm:text-sm"
          >
            <Camera className="h-4 w-4" />
            {t("scanner.openCamera")}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void handleCaptureFromCamera()}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 sm:text-sm"
            >
              <Camera className="h-4 w-4" />
              {t("scanner.capture")}
            </button>
            {torchSupported && (
              <button
                type="button"
                aria-pressed={torchOn}
                onClick={() => void handleToggleTorch()}
                className={`inline-flex min-h-12 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                  torchOn
                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                    : "border-white/15 bg-[#141926] text-slate-300"
                }`}
              >
                <Flashlight className="h-4 w-4" />
                {t("scanner.toggleTorch")}
              </button>
            )}
          </>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          data-testid="card-scanner-file-input"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#141926] px-4 text-xs font-semibold text-slate-100 hover:border-amber-400/40 sm:text-sm"
        >
          <Upload className="h-4 w-4 text-amber-300" />
          {t("scanner.uploadImage")}
        </button>
      </div>

      {cameraError && (
        <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          {cameraError}
        </p>
      )}

      {scanningMode !== "idle" && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#0b0f17] p-4 text-xs text-amber-200">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{scanningMode === "ocr" ? t("scanner.scanningOcr") : t("scanner.scanningAi")}</span>
        </div>
      )}

      {/* Low Confidence / Workers AI Optional Fallback */}
      {showAiFallback && (
        <div className="space-y-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{t("scanner.lowConfidence")}</span>
          </div>
          <p className="text-[11px] text-slate-300">{t("scanner.aiPrivacyNote")}</p>
          <button
            type="button"
            id="workers-ai-fallback-btn"
            onClick={() => void handleWorkersAiFallback()}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            <Sparkles className="h-4 w-4" />
            {t("scanner.tryWorkersAi")}
          </button>
        </div>
      )}

      {aiError && (
        <p className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
          {aiError}
        </p>
      )}

      {/* Matched Card 1-Tap Confirmation */}
      {matchedCard && scanningMode === "idle" && (
        <div
          data-testid="scanner-matched-card"
          className="rounded-xl border border-emerald-400/45 bg-emerald-500/10 p-3.5"
        >
          <p className="text-[11px] font-semibold text-emerald-200">
            {t("scanner.detectedCard", {
              source: resultSource === "workers_ai" ? "Workers AI" : "OCR Local",
              confidence: Math.round((scanResult?.confidence ?? 0) * 100),
            })}
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-slate-100">
                {isPt && matchedCard.namePt ? matchedCard.namePt : matchedCard.nameEn}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                  {matchedCard.setCode}/{matchedCard.collectorNumber}
                </span>
                {matchedCard.inkColors.map((ink) => (
                  <span
                    key={ink}
                    className={`rounded border px-1.5 py-0.5 text-[10px] ${INK_THEMES[ink].badgeClass}`}
                  >
                    {t(`inks.${ink}`)}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {matchedCard.effectTemplates.length > 0 ? (
            <div className="mt-3 space-y-1.5">
              {matchedCard.effectTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onAttachTemplate(matchedCard, tpl)}
                  className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg bg-amber-500 px-3 text-left text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <span>{isPt ? tpl.summaryPt : tpl.summaryEn}</span>
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <Plus className="h-4 w-4" />
                    {t("effects.attachTemplate")}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAttachGeneric(matchedCard)}
              className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              {t("effects.attachAsReminder")}
            </button>
          )}
        </div>
      )}

      {rawOcrText && scanningMode === "idle" && (
        <p className="truncate font-mono text-[11px] text-slate-500">
          {t("scanner.ocrText", { text: rawOcrText.replace(/\s+/g, " ").slice(0, 120) })}
        </p>
      )}
    </div>
  );
}
