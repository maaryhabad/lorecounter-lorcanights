import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AdSlot } from "../../src/client/ads/AdSlot.tsx";
import { setAdFreeUser } from "../../src/client/ads/adConfig.ts";
import "../../src/client/i18n/index.ts";

describe("AdSlot — Decoupled Monetization Component", () => {
  afterEach(() => {
    globalThis.__LORCANIGHTS_ADS_CONFIG__ = undefined;
    setAdFreeUser(false);
  });

  it("renders nothing when ads are disabled (default)", () => {
    const { container } = render(<AdSlot placement="setup_footer_banner" />);
    expect(container.firstChild).toBeNull();
  });

  it("renders non-intrusive mock banner when mock provider is enabled", () => {
    globalThis.__LORCANIGHTS_ADS_CONFIG__ = {
      enabled: true,
      provider: "mock",
      testMode: true,
    };
    render(<AdSlot placement="setup_footer_banner" />);
    expect(screen.getByTestId("ad-slot-setup_footer_banner")).toBeInTheDocument();
  });

  it("renders nothing when user has Pro / ad-free flag enabled", () => {
    globalThis.__LORCANIGHTS_ADS_CONFIG__ = {
      enabled: true,
      provider: "mock",
      testMode: true,
    };
    setAdFreeUser(true);
    const { container } = render(<AdSlot placement="post_match_banner" />);
    expect(container.firstChild).toBeNull();
  });

  it("renders AdSense ins unit with data-adtest when adsense is configured in test mode", () => {
    globalThis.__LORCANIGHTS_ADS_CONFIG__ = {
      enabled: true,
      provider: "adsense",
      testMode: true,
      adsenseClientId: "ca-pub-1234567890123456",
      slots: {
        setup_footer_banner: "1111111111",
        post_match_banner: "2222222222",
      },
    };
    const { container } = render(<AdSlot placement="setup_footer_banner" />);
    const ins = container.querySelector("ins.adsbygoogle");
    expect(ins).not.toBeNull();
    expect(ins?.getAttribute("data-ad-client")).toBe("ca-pub-1234567890123456");
    expect(ins?.getAttribute("data-ad-slot")).toBe("1111111111");
    expect(ins?.getAttribute("data-adtest")).toBe("on");
  });
});
