import { expect, test } from "@playwright/test";

test.describe("Lorcanights Phase 2 — Real-Time Multi-Device & Recurring Groups", () => {
  test("syncs Lore and turn changes in real time across 2 browser tabs via Durable Objects", async ({
    context,
    page: pageA,
  }) => {
    const pageB = await context.newPage();

    try {
      await pageA.goto("/");
      await pageA.locator("#mode-multi-device-btn").click();
      await pageA.locator("#start-match-btn").click();

      // RoomShareModal opens with generated LORC-XXXX code
      const codeEl = pageA.getByTestId("room-code-display");
      await expect(codeEl).toBeVisible();
      const roomCode = (await codeEl.textContent())?.trim() ?? "";
      expect(roomCode).toMatch(/^LORC-[A-Z0-9]{4}$/);

      // Close QR modal on Tab A
      await pageA.getByRole("button", { name: "Fechar" }).click();

      // Tab B joins via direct invite link ?room=LORC-XXXX and completes WebSocket handshake
      await pageB.goto(`/?room=${encodeURIComponent(roomCode)}`);
      await expect(pageB.getByTestId("room-hud-badge")).toContainText(roomCode);
      await expect(pageB.getByTestId("room-hud-badge")).toHaveClass(/emerald/);
      await expect(pageA.getByTestId("room-hud-badge")).toHaveClass(/emerald/);

      // Tab A adds +3 Lore to Player 1 -> Tab B updates automatically!
      const panel1A = pageA.getByTestId("player-panel-1");
      await panel1A.getByRole("button", { name: /\+3 Lore/i }).click();

      await expect(pageA.getByTestId("lore-value-1")).toHaveText("3");
      await expect(pageB.getByTestId("lore-value-1")).toHaveText("3");

      // Tab B passes turn -> Tab A receives turn change live!
      await pageB.locator("#pass-turn-btn").click();
      await expect(pageA.getByText("Turno 2", { exact: true })).toBeVisible();
    } finally {
      await pageB.close();
    }
  });

  test("creates a recurring group, loads players in 1 tap, saves match, and displays group stats", async ({
    page,
  }) => {
    await page.goto("/");

    // Open Groups & Stats modal
    await page.locator("#open-groups-btn").click();
    await expect(page.getByRole("dialog")).toBeVisible();

    // Create a recurring group
    await page.getByLabel("Nome do Grupo").fill("Lorcanights E2E");
    await page.getByRole("button", { name: "Criar Grupo" }).click();

    // Add 2 recurring players
    await page.getByLabel("Nome do jogador recorrente").fill("Marina");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await expect(page.getByText("Marina")).toBeVisible();

    await page.getByLabel("Nome do jogador recorrente").fill("Lucas");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await expect(page.getByText("Lucas")).toBeVisible();

    // Load both into match setup with 1 tap
    await page.getByRole("button", { name: /Carregar 2 na Partida/i }).click();

    // Verify linked group banner & start 15-lore match
    await expect(page.getByText(/Grupo vinculado: Lorcanights E2E/i)).toBeVisible();
    await page.getByRole("button", { name: "15", exact: true }).click();
    await page.locator("#start-match-btn").click();

    // Score Player 1 to victory (15 Lore)
    const p1Plus5 = page.getByTestId("player-panel-1").getByRole("button", { name: /\+5 Lore/i });
    await p1Plus5.click();
    await p1Plus5.click();
    await p1Plus5.click();

    // Save finished match to group
    await expect(page.getByRole("dialog", { name: /Vitória!/i })).toBeVisible();
    await page.locator("#save-match-group-btn").click();
    await expect(page.getByText(/Partida salva no grupo!/i)).toBeVisible();

    // Return to setup and inspect group statistics
    await page.getByRole("button", { name: /Finalizar e Nova Partida/i }).click();
    await page.locator("#open-groups-btn").click();
    await page.getByRole("button", { name: /Lorcanights E2E/i }).click();
    await page.getByRole("tab", { name: "Estatísticas" }).click();

    await expect(page.getByText("100%")).toBeVisible();
  });
});
