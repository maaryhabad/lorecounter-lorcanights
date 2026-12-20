import { type AdConfig, type AdPlacement, getAdConfig, isAdFreeUser } from "./adConfig.ts";

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

let adsenseScriptPromise: Promise<void> | null = null;

export function shouldRenderAd(placement: AdPlacement, config: AdConfig = getAdConfig()): boolean {
  if (!config.enabled || config.provider === "none") return false;
  if (isAdFreeUser()) return false;
  if (config.provider === "mock") return true;
  if (config.provider === "adsense") {
    return Boolean(config.adsenseClientId && config.slots[placement]);
  }
  return false;
}

export function loadAdSenseScript(clientId: string): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  if (adsenseScriptPromise) return adsenseScriptPromise;

  const existing = document.querySelector<HTMLScriptElement>(
    `script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]`,
  );
  if (existing) {
    adsenseScriptPromise = Promise.resolve();
    return adsenseScriptPromise;
  }

  adsenseScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
    script.onload = () => resolve();
    script.onerror = () => {
      adsenseScriptPromise = null;
      reject(new Error("Failed to load AdSense script"));
    };
    document.head.appendChild(script);
  });

  return adsenseScriptPromise;
}

export function requestAdSenseFill(): void {
  if (typeof window === "undefined") return;
  try {
    window.adsbygoogle = window.adsbygoogle ?? [];
    window.adsbygoogle.push({});
  } catch {
    // Ignore adblocker or duplicate fill errors gracefully
  }
}
