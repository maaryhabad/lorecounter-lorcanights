export type AdProviderKind = "none" | "mock" | "adsense";

export type AdPlacement = "setup_footer_banner" | "post_match_banner";

export interface AdConfig {
  enabled: boolean;
  provider: AdProviderKind;
  testMode: boolean;
  adsenseClientId: string | null;
  slots: Record<AdPlacement, string | null>;
}

const AD_FREE_STORAGE_KEY = "lorcanights_ad_free";

declare global {
  // Optional test/preview override hook
  // eslint-disable-next-line no-var
  var __LORCANIGHTS_ADS_CONFIG__: Partial<AdConfig> | undefined;
}

function parseProvider(raw: string | undefined, enabled: boolean): AdProviderKind {
  if (!enabled) return "none";
  if (raw === "mock" || raw === "adsense" || raw === "none") {
    return raw;
  }
  return "none";
}

export function isAdFreeUser(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(AD_FREE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function setAdFreeUser(adFree: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (adFree) {
      window.localStorage.setItem(AD_FREE_STORAGE_KEY, "true");
    } else {
      window.localStorage.removeItem(AD_FREE_STORAGE_KEY);
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

export function getAdConfig(): AdConfig {
  const env = import.meta.env as Record<string, string | undefined>;
  const enabled = env.VITE_ADS_ENABLED === "true";
  const provider = parseProvider(env.VITE_ADS_PROVIDER, enabled);
  const testMode = env.VITE_ADS_TEST_MODE !== "false";

  const base: AdConfig = {
    enabled,
    provider,
    testMode,
    adsenseClientId: env.VITE_ADSENSE_CLIENT_ID?.trim() || null,
    slots: {
      setup_footer_banner: env.VITE_ADSENSE_SLOT_SETUP_BANNER?.trim() || null,
      post_match_banner: env.VITE_ADSENSE_SLOT_POST_MATCH?.trim() || null,
    },
  };

  const override = globalThis.__LORCANIGHTS_ADS_CONFIG__;
  if (!override) return base;

  return {
    ...base,
    ...override,
    slots: {
      ...base.slots,
      ...(override.slots ?? {}),
    },
  };
}
