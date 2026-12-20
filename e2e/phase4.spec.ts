import { expect, test } from "@playwright/test";

test.describe("Phase 4 E2E — Table Seating, Player Decks, Post-Match Rematch & Decoupled Ads", () => {
  test("organizes table seating in Setup and during active match", async ({ page }) => {
    await page.goto("/");

    // Switch to 3 players and open Table Seating modal
    await page.getByRole("button", { name: "3", exact: true }).click();
    await page.locator("#setup-seating-btn").click();
    await expect(page.getByRole("dialog")).toBeVisible();

    const seat0Before = await page.getByTestId("seat-node-0").innerText();
    const seat2Before = await page.getByTestId("seat-node-2").innerText();

    // Tap seat 0 then seat 2 to swap physical seats
    await page.getByTestId("seat-node-0").click();
    await page.getByTestId("seat-node-2").click();

    const seat0After = await page.getByTestId("seat-node-0").innerText();
    expect(seat0After).toContain(seat2Before.split("\n")[1] ?? "");
    expect(seat0After).not.toBe(seat0Before);

    // Toggle turn direction to counterclockwise
    await page.locator("#seating-direction-btn").click();
    await page.getByRole("button", { name: /Concluir|Done/i }).click();

    // Start match and verify seating modal opens from GameBoard HUD too
    await page.locator("#start-match-btn").click();
    await page.locator("#board-seating-btn").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: /Concluir|Done/i }).click();
  });

  test("creates saved decks in a group, plays Round 1, and switches deck in Rematch Round 2", async ({
    page,
  }) => {
    await page.goto("/");

    // Open Groups modal and create a new group
    await page.locator("#open-groups-btn").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    const groupName = `Deck Night ${Date.now()}`;
    await page.getByLabel("Nome do Grupo").fill(groupName);
    await page.getByRole("button", { name: "Criar Grupo" }).click();
    await expect(page.getByText(groupName)).toBeVisible();

    // Add 2 players: Clara & Lucas
    const playerInput = page.getByLabel("Nome do jogador recorrente");
    await playerInput.fill("Clara");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await expect(page.getByText("Clara")).toBeVisible();

    await playerInput.fill("Lucas");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await expect(page.getByText("Lucas")).toBeVisible();

    // Add 2 saved decks for Clara
    const newDeckBtns = page.getByRole("button", { name: /Novo Deck/i });
    await newDeckBtns.first().click();
    await page.getByPlaceholder(/Ruby\/Amethyst Bounce/i).fill("Bounce Control");
    await page.getByRole("button", { name: /Salvar Deck/i }).click();
    await expect(page.getByText("Bounce Control")).toBeVisible();

    await newDeckBtns.first().click();
    await page.getByPlaceholder(/Ruby\/Amethyst Bounce/i).fill("Sapphire Ramp");
    await page.getByRole("button", { name: /Salvar Deck/i }).click();
    await expect(page.getByText("Sapphire Ramp")).toBeVisible();

    // Load both players into match (Clara has Sapphire Ramp selected)
    await page.getByRole("button", { name: /Carregar 2 na Partida/i }).click();

    // Start Round 1 match
    await page.locator("#start-match-btn").click();
    await expect(page.getByText("Sapphire Ramp")).toBeVisible();

    // Clara reaches 20 lore -> Victory Modal
    const claraPanel = page.getByTestId("player-panel-1");
    const plus5Btn = claraPanel.getByRole("button", { name: /\+5 Lore/i });
    for (let i = 0; i < 4; i++) {
      await plus5Btn.click();
    }
    await expect(page.getByRole("heading", { name: /Vitória!/i })).toBeVisible();

    // Click Rematch / Next Round -> switch Clara's deck to Bounce Control -> Start Round 2
    await page.locator("#rematch-same-group-btn").click();
    await expect(page.getByRole("heading", { name: /Próxima Rodada/i })).toBeVisible();

    const claraDeckSelect = page.getByLabel(/Decks — Clara/i);
    const options = await claraDeckSelect.locator("option").allTextContents();
    const bounceOpt = options.find((o) => o.includes("Bounce Control"));
    expect(bounceOpt).toBeTruthy();
    if (bounceOpt) {
      await claraDeckSelect.selectOption({ label: bounceOpt });
    }

    await page.locator("#confirm-rematch-btn").click();

    // Verify Round 2 started with Bounce Control and session round badge
    await expect(page.getByTestId("session-round-badge")).toContainText("2");
    await expect(page.getByText("Bounce Control")).toBeVisible();
  });

  test("renders mock ad banner only on Setup/Post-Match and never during active GameBoard", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (globalThis as Record<string, unknown>).__LORCANIGHTS_ADS_CONFIG__ = {
        enabled: true,
        provider: "mock",
        testMode: true,
      };
    });

    await page.goto("/");
    await expect(page.getByTestId("ad-slot-setup_footer_banner")).toBeVisible();

    // Start match -> no ad slots anywhere during active gameplay
    await page.locator("#start-match-btn").click();
    await expect(page.getByTestId("ad-slot-setup_footer_banner")).toHaveCount(0);
    await expect(page.getByTestId("ad-slot-post_match_banner")).toHaveCount(0);
  });
});
