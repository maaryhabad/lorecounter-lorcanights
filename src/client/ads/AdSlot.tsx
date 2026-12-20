import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { type AdPlacement, getAdConfig } from "./adConfig.ts";
import { loadAdSenseScript, requestAdSenseFill, shouldRenderAd } from "./adService.ts";

interface AdSlotProps {
  placement: AdPlacement;
  className?: string;
}

/**
 * Decoupled, non-intrusive ad slot component.
 * Returns null immediately when ads are disabled, when the user is ad-free (Pro),
 * or when required provider credentials are not configured.
 * Never mounted inside active gameplay (GameBoard).
 */
export function AdSlot({ placement, className = "" }: AdSlotProps) {
  const { t } = useTranslation();
  const config = getAdConfig();
  const visible = shouldRenderAd(placement, config);
  const pushedRef = useRef(false);

  const clientId = config.adsenseClientId;
  const slotId = config.slots[placement];

  useEffect(() => {
    if (!visible || config.provider !== "adsense" || !clientId || !slotId) return;
    if (pushedRef.current) return;
    pushedRef.current = true;

    void loadAdSenseScript(clientId)
      .then(() => {
        requestAdSenseFill();
      })
      .catch(() => {
        // Ad blocker or offline — fail silently without disturbing UX
      });
  }, [visible, config.provider, clientId, slotId]);

  if (!visible) return null;

  if (config.provider === "mock") {
    return (
      <aside
        data-testid={`ad-slot-${placement}`}
        aria-label={t("ads.sponsoredLabel")}
        className={`rounded-xl border border-dashed border-white/15 bg-[#0c1018]/80 px-4 py-3 text-center ${className}`}
      >
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          {t("ads.sponsoredLabel")} • {t("ads.testModeBadge")}
        </p>
        <p className="mt-0.5 text-xs text-slate-400">{t("ads.mockDescription")}</p>
      </aside>
    );
  }

  return (
    <aside
      data-testid={`ad-slot-${placement}`}
      aria-label={t("ads.sponsoredLabel")}
      className={`overflow-hidden rounded-xl border border-white/10 bg-[#0b0f17]/80 p-2 text-center ${className}`}
    >
      <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
        {t("ads.sponsoredLabel")}
      </p>
      <ins
        className="adsbygoogle block min-h-[60px] w-full"
        data-ad-client={clientId ?? undefined}
        data-ad-slot={slotId ?? undefined}
        data-ad-format="auto"
        data-full-width-responsive="true"
        data-adtest={config.testMode ? "on" : undefined}
      />
    </aside>
  );
}
