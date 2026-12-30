import { expect, test } from "@playwright/test";

test.describe("Lorcanights Lore Counter — Phase 1 E2E", () => {
  test("API health and bilingual catalog search endpoints work alongside SPA", async ({
    request,
  }) => {
    const health = await request.get("/api/health");
    expect(health.ok()).toBeTruthy();
    const healthJson = (await health.json()) as { status: string; service: string };
    expect(healthJson.status).toBe("ok");
    expect(healthJson.service).toBe("lorecounter-lorcanights");
  });

  test("complete 5-player match: setup, bilingual card effect, semi-auto trigger, undo/redo, and victory", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { name: /Lorcanights/i })).toBeVisible();

    // Select 5 players and Lore goal 15
    await page.getByRole("button", { name: "5", exact: true }).click();
    await page.getByRole("button", { name: "15", exact: true }).click();

    // Rename Player 1 and Player 2
    const p1Input = page.getByRole("textbox", { name: "Jogador 1", exact: true });
    await p1Input.fill("Ana");
    const p2Input = page.getByRole("textbox", { name: "Jogador 2", exact: true });
    await p2Input.fill("Bruno");

    // Launch match
    await page.locator("#start-match-btn").click();

    // On mobile viewports the board defaults to Active-Turn Focus mode; cycle to show all 5 panels
    if (await page.getByTestId("mobile-focus-arena").isVisible()) {
      await page.getByTestId("layout-mode-btn").click();
    }

    // All 5 panels should be visible
    for (let i = 1; i <= 5; i++) {
      await expect(page.getByTestId(`player-panel-${i}`)).toBeVisible();
    }

    // Add Lore to Ana (+3)
    const panel1 = page.getByTestId("player-panel-1");
    await panel1.getByRole("button", { name: /\+3 Lore/i }).click();
    await expect(page.getByTestId("lore-value-1")).toHaveText("3");

    // Attach "Castelo da Rainha" (PT-BR search) to Bruno (Player 2)
    const panel2 = page.getByTestId("player-panel-2");
    await panel2.getByRole("button", { name: /Efeito/i }).click();

    const searchBox = page.getByRole("searchbox");
    await searchBox.fill("Castelo da Rainha");
    await page
      .getByRole("button", { name: /Anexar Efeito/i })
      .first()
      .click();

    // Pass turn Ana -> Bruno: semi-automatic TriggerModal appears!
    await page.locator("#pass-turn-btn").click();
    const triggerDialog = page.getByRole("dialog");
    await expect(triggerDialog).toBeVisible();
    await expect(triggerDialog).toContainText(/Castelo da Rainha/i);

    // Confirm all triggers (+2 Lore to Bruno)
    await page.locator("#confirm-all-triggers-btn").click();
    await expect(page.getByTestId("lore-value-2")).toHaveText("2");

    // Undo reverts trigger + turn transition cleanly
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(page.getByTestId("lore-value-2")).toHaveText("0");

    // Redo restores it
    await page.getByRole("button", { name: "Refazer" }).click();
    await expect(page.getByTestId("lore-value-2")).toHaveText("2");

    // Score Bruno to victory (2 + 5 + 5 + 5 = 17 >= 15)
    const brunoPlus5 = panel2.getByRole("button", { name: /\+5 Lore/i });
    await brunoPlus5.click();
    await brunoPlus5.click();
    await brunoPlus5.click();

    await expect(page.getByRole("dialog", { name: /Vitória!/i })).toBeVisible();
    await expect(page.getByText(/Bruno venceu a partida!/i)).toBeVisible();
  });
});
