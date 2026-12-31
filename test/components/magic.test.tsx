import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";
import { App } from "../../src/client/App.tsx";
import { setAppLocale } from "../../src/client/i18n/index.ts";
import { useMatchStore } from "../../src/client/store/matchStore.ts";

describe("Magic: The Gathering Mode UI & A11y", () => {
  beforeEach(() => {
    setAppLocale("pt-BR");
    useMatchStore.setState({
      match: null,
      savedMatch: null,
      soundMuted: false,
      soundVolume: 0.7,
      layoutMode: "tabletop",
      effectPickerPlayerId: null,
      historyOpen: false,
    });
  });

  it("sets up and plays a Magic Commander match with life, poison, commander damage, monarch, and quick triggers", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    // Select Magic: The Gathering
    await user.click(screen.getByTestId("game-type-magic"));
    expect(screen.getByText(/Contador de Vida • Magic: The Gathering/i)).toBeInTheDocument();

    // Switch to 3 players (auto-selects Commander 40 life & commander damage)
    await user.click(screen.getByRole("button", { name: "3" }));
    expect(screen.getByTestId("magic-life-40")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("commander-damage-toggle")).toBeChecked();

    // Start match
    await user.click(screen.getByRole("button", { name: /Iniciar Partida/i }));

    // Verify MTG Commander badge and 40 starting life
    expect(screen.getByTestId("magic-mode-badge")).toHaveTextContent(/MTG • Commander/i);
    expect(screen.getByTestId("lore-value-1")).toHaveTextContent("40");
    expect(screen.getByTestId("lore-value-2")).toHaveTextContent("40");
    expect(screen.getByTestId("lore-value-3")).toHaveTextContent("40");

    // Adjust Player 1 life by -5
    const panel1 = screen.getByTestId("player-panel-1");
    await user.click(within(panel1).getByRole("button", { name: /-5 Vida/i }));
    expect(screen.getByTestId("lore-value-1")).toHaveTextContent("35");

    // Increment Player 2 poison
    const panel2 = screen.getByTestId("player-panel-2");
    await user.click(within(panel2).getByRole("button", { name: /\+1 Veneno/i }));
    expect(screen.getByTestId("poison-value-2")).toHaveTextContent("1");

    // Toggle Monarch for Player 1
    await user.click(screen.getByTestId("monarch-toggle-1"));
    expect(screen.getByTestId("monarch-badge-1")).toBeInTheDocument();

    // Open Commander Damage panel for Player 2 and deal +1 commander damage from Player 1
    await user.click(screen.getByTestId("cmdr-toggle-2"));
    const cmdrPanel2 = screen.getByTestId("cmdr-panel-2");
    const plusCmdrBtn = within(cmdrPanel2).getByRole("button", {
      name: /\+1 Cmdr Jogador 1 -> Jogador 2/i,
    });
    await user.click(plusCmdrBtn);
    expect(screen.getByTestId("cmdr-dmg-2-1")).toHaveTextContent("1/21");
    // Commander damage also reduces Player 2 life from 40 -> 39
    expect(screen.getByTestId("lore-value-2")).toHaveTextContent("39");

    // Attach a Magic Quick Trigger (Phyrexian Arena) to Player 1
    await user.click(within(panel1).getByRole("button", { name: /Efeito/i }));
    expect(screen.getByText("Phyrexian Arena")).toBeInTheDocument();
    const attachBtns = screen.getAllByRole("button", { name: /Anexar Efeito/i });
    const firstAttachBtn = attachBtns[0];
    expect(firstAttachBtn).toBeDefined();
    if (firstAttachBtn) {
      await user.click(firstAttachBtn);
    }
    expect(within(panel1).getByText("Phyrexian Arena")).toBeInTheDocument();

    // Accessibility check
    const results = await axe(container);
    expect(results.violations).toEqual([]);
  });
});
