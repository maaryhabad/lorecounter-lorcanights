import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import { App } from "../../src/client/App.tsx";
import { soundEngine } from "../../src/client/audio/soundEngine.ts";
import { setAppLocale } from "../../src/client/i18n/index.ts";
import { useMatchStore } from "../../src/client/store/matchStore.ts";

describe("UI Components & A11y (WCAG)", () => {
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

  it("renders SetupScreen with zero critical axe violations, supports 2-5 players and EN/PT-BR switch", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    expect(screen.getByRole("heading", { name: /Lorcanights/i })).toBeInTheDocument();

    // Switch to 5 players
    await user.click(screen.getByRole("button", { name: "5" }));
    expect(screen.getAllByPlaceholderText(/Jogador \d/)).toHaveLength(5);

    // Switch language via App Settings modal (EN and back to PT-BR)
    await user.click(screen.getByRole("button", { name: /Configurações/i }));
    await user.click(await screen.findByTestId("settings-locale-en"));
    expect(screen.getByRole("button", { name: /Start Match/i })).toBeInTheDocument();

    await user.click(screen.getByTestId("settings-locale-pt"));
    await user.click(screen.getByRole("button", { name: /Fechar/i }));
    expect(screen.getByRole("button", { name: /Iniciar Partida/i })).toBeInTheDocument();

    // Run axe-core WCAG accessibility check
    const results = await axe(container);
    expect(results.violations).toEqual([]);
  });

  it("plays a match with bilingual card search, semi-automatic trigger alert + sound, undo/redo, and victory", async () => {
    const user = userEvent.setup();
    const playSpy = vi.spyOn(soundEngine, "play");

    const { container } = render(<App />);

    // Set Lore goal to 15 and start a 3-player match
    await user.click(screen.getByRole("button", { name: "3" }));
    await user.click(screen.getByRole("button", { name: "15" }));
    await user.click(screen.getByRole("button", { name: /Iniciar Partida/i }));

    // Verify 3 player panels are rendered
    expect(screen.getByTestId("player-panel-1")).toBeInTheDocument();
    expect(screen.getByTestId("player-panel-2")).toBeInTheDocument();
    expect(screen.getByTestId("player-panel-3")).toBeInTheDocument();

    // Open EffectPickerModal for Player 2 and search in Portuguese ("Castelo da Rainha")
    const panel2 = screen.getByTestId("player-panel-2");
    await user.click(within(panel2).getByRole("button", { name: /Efeito/i }));

    const searchInput = screen.getByRole("searchbox");
    await user.type(searchInput, "Castelo da Rainha");

    const attachButtons = await screen.findAllByRole("button", { name: /Anexar Efeito/i });
    const firstAttach = attachButtons[0];
    expect(firstAttach).toBeDefined();
    if (firstAttach) {
      await user.click(firstAttach);
    }

    // Pass Turn from Player 1 -> Player 2 should fire trigger sound and open TriggerModal
    playSpy.mockClear();
    await user.click(screen.getByRole("button", { name: /Passar Turno/i }));
    expect(playSpy).toHaveBeenCalledWith("trigger");

    const triggerDialog = screen.getByRole("dialog", { name: /Triggers na Virada de Turno/i });
    expect(triggerDialog).toBeInTheDocument();
    expect(within(triggerDialog).getByText(/Castelo da Rainha/i)).toBeInTheDocument();

    // Confirm all triggers with 1 tap (+2 Lore to Player 2)
    await user.click(within(triggerDialog).getByRole("button", { name: /Confirmar Todos/i }));
    expect(screen.getByTestId("lore-value-2")).toHaveTextContent("2");

    // Test Undo & Redo
    await user.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(screen.getByTestId("lore-value-2")).toHaveTextContent("0");

    await user.click(screen.getByRole("button", { name: "Refazer" }));
    expect(screen.getByTestId("lore-value-2")).toHaveTextContent("2");

    // Score Player 2 up to 15 Lore (victory!) using quick +5 buttons
    const plus5 = within(screen.getByTestId("player-panel-2")).getByRole("button", {
      name: /\+5 Lore/i,
    });
    await user.click(plus5); // 7
    await user.click(plus5); // 12
    await user.click(plus5); // 17 -> Victory!

    expect(playSpy).toHaveBeenCalledWith("victory");
    const victoryDialog = screen.getByRole("dialog", { name: /Vitória!/i });
    expect(victoryDialog).toBeInTheDocument();

    // Continue playing after victory
    await user.click(within(victoryDialog).getByRole("button", { name: /Continuar Jogando/i }));
    expect(screen.queryByRole("dialog", { name: /Vitória!/i })).not.toBeInTheDocument();

    // Run axe-core WCAG check on active GameBoard
    const results = await axe(container);
    expect(results.violations).toEqual([]);
  });
});
