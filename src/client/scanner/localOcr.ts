export interface LocalOcrOutput {
  rawText: string;
  confidence: number; // 0..1
}

/**
 * Downscales and compresses an image source (HTMLVideoElement or File/Blob) to a JPEG Data URL
 * suitable for both local OCR and optional Cloudflare Workers AI fallback (<= 900px max edge).
 */
export async function imageSourceToDataUrl(
  source: HTMLVideoElement | File | Blob,
): Promise<string> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }

  let srcWidth = 0;
  let srcHeight = 0;
  let drawTarget: CanvasImageSource;

  if (source instanceof HTMLVideoElement) {
    srcWidth = source.videoWidth || 640;
    srcHeight = source.videoHeight || 480;
    drawTarget = source;
  } else {
    const imgUrl = URL.createObjectURL(source);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Failed to decode card image"));
        el.src = imgUrl;
      });
      srcWidth = img.naturalWidth || 640;
      srcHeight = img.naturalHeight || 480;
      drawTarget = img;
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  const maxEdge = 900;
  const scale = Math.min(1, maxEdge / Math.max(srcWidth, srcHeight));
  canvas.width = Math.max(1, Math.round(srcWidth * scale));
  canvas.height = Math.max(1, Math.round(srcHeight * scale));

  ctx.drawImage(drawTarget, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.86);
}

/**
 * Runs local client-side OCR via lazily-imported Tesseract.js (WASM).
 * Falls back gracefully if a test hook (__LORCANIGHTS_MOCK_OCR__) is injected.
 */
export async function runLocalCardOcr(imageDataUrl: string): Promise<LocalOcrOutput> {
  // Optional deterministic hook for automated E2E tests without downloading external traineddata over CDN
  const testHook = (
    window as unknown as {
      __LORCANIGHTS_MOCK_OCR__?: (dataUrl: string) => Promise<LocalOcrOutput> | LocalOcrOutput;
    }
  ).__LORCANIGHTS_MOCK_OCR__;
  if (typeof testHook === "function") {
    return await testHook(imageDataUrl);
  }

  const Tesseract = await import("tesseract.js");
  const worker = await Tesseract.createWorker("eng");
  try {
    const result = await worker.recognize(imageDataUrl);
    const confidence = Math.min(1, Math.max(0, (result.data.confidence ?? 0) / 100));
    return {
      rawText: result.data.text ?? "",
      confidence,
    };
  } finally {
    await worker.terminate();
  }
}
