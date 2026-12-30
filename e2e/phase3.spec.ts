import { expect, test } from "@playwright/test";

// Minimal 1x1 PNG buffer used as a valid uploaded card image fixture in E2E
const CARD_FIXTURE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("Lorcanights Phase 3 — Camera OCR Card Scanner & 100% Offline Mode", () => {
  test("scans a card image fixture via local OCR and attaches pre-filled effect in 1 tap", async ({
    page,
  }) => {
    // Inject deterministic OCR hook so test runs 100% locally without CDN traineddata download
    await page.addInitScript(() => {
      (
        globalThis as unknown as {
          __LORCANIGHTS_MOCK_OCR__: () => { rawText: string; confidence: number };
        }
      ).__LORCANIGHTS_MOCK_OCR__ = () => ({
        rawText: "THE QUEEN'S CASTLE\nMirror Chamber\n67/204 • EN • 3",
        confidence: 0.91,
      });
    });

    await page.goto("/");
    await page.locator("#start-match-btn").click();

    // In mobile focus mode, tap Jogador 2 from the quick strip to inspect and attach an effect
    if (await page.getByTestId("mobile-focus-arena").isVisible()) {
      await page.getByRole("button", { name: /Jogador 2/i }).click();
    }

    // Open Effect Picker for Player 2 and switch to "Escanear Carta" tab
    const panel2 = page.getByTestId("player-panel-2");
    await panel2.getByRole("button", { name: /Efeito/i }).click();
    await page.getByRole("tab", { name: /Escanear Carta/i }).click();

    // Upload card fixture image
    await page.getByTestId("card-scanner-file-input").setInputFiles({
      name: "queens-castle.png",
      mimeType: "image/png",
      buffer: CARD_FIXTURE_PNG,
    });

    // Verify card identified and attach template in 1 tap
    const matchBox = page.getByTestId("scanner-matched-card");
    await expect(matchBox).toBeVisible();
    await expect(matchBox).toContainText(/Castelo da Rainha/i);
    await matchBox.getByRole("button", { name: /Anexar Efeito/i }).click();

    // Passing turn to Player 2 triggers the scanned Location (+2 Lore)
    await page.locator("#pass-turn-btn").click();
    await expect(page.getByRole("dialog")).toContainText(/Castelo da Rainha/i);
    await page.locator("#confirm-all-triggers-btn").click();
    await expect(page.getByTestId("lore-value-2")).toHaveText("2");
  });

  test("runs a complete single-device match 100% offline without any network calls", async ({
    context,
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Lorcanights/i })).toBeVisible();

    // Cut network completely
    await context.setOffline(true);

    try {
      await page.getByRole("button", { name: "15", exact: true }).click();
      await page.locator("#start-match-btn").click();

      // Adjust lore, search local offline catalog in PT-BR, attach effect, pass turn, and reach victory
      const panel1 = page.getByTestId("player-panel-1");
      await panel1.getByRole("button", { name: /\+5 Lore/i }).click();
      await expect(page.getByTestId("lore-value-1")).toHaveText("5");

      if (await page.getByTestId("mobile-focus-arena").isVisible()) {
        await page.getByRole("button", { name: /Jogador 2/i }).click();
      }
      const panel2 = page.getByTestId("player-panel-2");
      await panel2.getByRole("button", { name: /Efeito/i }).click();
      await page.getByRole("searchbox").fill("Mansao Patinhas");
      await page
        .getByRole("button", { name: /Anexar Efeito/i })
        .first()
        .click();

      await page.locator("#pass-turn-btn").click();
      await page.locator("#confirm-all-triggers-btn").click();
      await expect(page.getByTestId("lore-value-2")).toHaveText("2");
    } finally {
      await context.setOffline(false);
    }
  });
});
