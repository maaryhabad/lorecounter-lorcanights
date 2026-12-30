import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthModal } from "../../src/client/components/AuthModal.tsx";
import { ContactsModal } from "../../src/client/components/ContactsModal.tsx";
import { GameBoard } from "../../src/client/components/GameBoard.tsx";
import { MyDecksModal } from "../../src/client/components/MyDecksModal.tsx";
import { RoomShareModal } from "../../src/client/components/RoomShareModal.tsx";
import { TutorialModal } from "../../src/client/components/TutorialModal.tsx";
import { setAppLocale } from "../../src/client/i18n/index.ts";
import { useAuthStore } from "../../src/client/store/authStore.ts";
import { useMatchStore } from "../../src/client/store/matchStore.ts";
import { createMatch } from "../../src/domain/engine.ts";

describe("Phase 5 UI Components — Tutorial, Email OTP Auth, Contacts/Decks, 3D Tabletop, Mobile Focus & Session QR", () => {
  beforeEach(() => {
    setAppLocale("pt-BR");
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: null,
      authLoading: false,
      authModalOpen: false,
      contacts: [],
      contactsLoading: false,
      contactsModalOpen: false,
      myDecks: [],
      myDecksLoading: false,
      myDecksModalOpen: false,
    });
    useMatchStore.setState({
      match: null,
      savedMatch: null,
      layoutMode: "tabletop3d",
      roomCode: null,
      roomShareOpen: false,
      activeSessionRound: 1,
      seatingModalOpen: false,
      effectPickerPlayerId: null,
      historyOpen: false,
    });
  });

  it("navigates through all 6 steps of the interactive TutorialModal and closes cleanly", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<TutorialModal open onClose={onClose} />);

    expect(screen.getByText(/Passo 1 de 6/i)).toBeInTheDocument();
    expect(screen.getByText(/Login por Email/i)).toBeInTheDocument();

    // Advance through steps 2..6
    for (let step = 2; step <= 6; step++) {
      await user.click(screen.getByRole("button", { name: /Próximo/i }));
      expect(screen.getByText(new RegExp(`Passo ${step} de 6`, "i"))).toBeInTheDocument();
    }

    // Finish closes the modal
    await user.click(screen.getByRole("button", { name: /Começar a Jogar/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("completes Email OTP login flow in AuthModal using single-use code", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/auth/request-otp")) {
        return new Response(
          JSON.stringify({ ok: true, delivery: "dev_fallback", devCode: "654321" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/auth/verify-otp")) {
        return new Response(
          JSON.stringify({
            sessionToken: "tok_cached_1234567890abcdef",
            user: {
              id: "usr_1",
              email: "mary@lorcanights.test",
              displayName: "Mary",
              createdAt: "2026-12-30T00:00:00.000Z",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/contacts")) {
        return new Response(JSON.stringify({ contacts: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("{}", { status: 200 });
    });

    useAuthStore.setState({ authModalOpen: true });
    render(<AuthModal />);

    await user.type(screen.getByPlaceholderText(/voce@exemplo.com/i), "mary@lorcanights.test");
    await user.click(screen.getByTestId("send-otp-btn"));

    // Dev fallback banner appears with single-use code
    expect(await screen.findByTestId("dev-otp-banner")).toHaveTextContent("654321");

    await user.type(screen.getByPlaceholderText("000000"), "654321");
    await user.click(screen.getByTestId("verify-otp-btn"));

    expect(useAuthStore.getState().user?.email).toBe("mary@lorcanights.test");
    expect(window.localStorage.getItem("lorcanights_auth_token_v1")).toBe(
      "tok_cached_1234567890abcdef",
    );
    expect(window.localStorage.getItem("lorcanights_auth_user_v1")).toContain(
      "mary@lorcanights.test",
    );
    expect(fetchMock).toHaveBeenCalled();
  });

  it("manages contacts and decks with nicknames in ContactsModal", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/contacts" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify({ contacts: useAuthStore.getState().contacts }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/contacts" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            contact: {
              id: "cnt_1",
              displayName: "Lucas",
              email: "lucas@lorcanights.test",
              defaultInks: ["amethyst", "ruby"],
              avatarColor: "#d99b26",
              decks: [],
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/contacts/cnt_1/decks" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            deck: {
              id: "cdck_1",
              contactId: "cnt_1",
              name: "Ruby/Amethyst Bounce",
              nickname: "Malévola Turbo",
              inks: ["amethyst", "ruby"],
              isDefault: true,
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 200 });
    });

    useAuthStore.setState({
      user: {
        id: "usr_1",
        email: "mary@lorcanights.test",
        displayName: "Mary",
        createdAt: "2026-12-30T00:00:00.000Z",
      },
      contactsModalOpen: true,
    });

    render(<ContactsModal />);

    await user.type(screen.getByPlaceholderText(/Nome do jogador/i), "Lucas");
    await user.type(screen.getByPlaceholderText(/Email do jogador/i), "lucas@lorcanights.test");
    await user.click(screen.getByRole("button", { name: /Adicionar Contato/i }));

    expect(await screen.findByText("Lucas")).toBeInTheDocument();

    // Add deck with nickname (apelido)
    await user.click(screen.getByRole("button", { name: /Novo Deck/i }));
    await user.type(screen.getByPlaceholderText(/Nome do deck/i), "Ruby/Amethyst Bounce");
    await user.type(screen.getByPlaceholderText(/Apelido do deck/i), "Malévola Turbo");
    await user.click(screen.getByRole("button", { name: /Salvar Deck/i }));

    expect(await screen.findByText(/"Malévola Turbo"/)).toBeInTheDocument();
  });

  it("renders 3D tabletop by default and supports Mobile Active-Turn Focus mode with automatic turn snapping", async () => {
    const user = userEvent.setup();
    const match = createMatch({
      mode: "single_device",
      targetLore: 20,
      tableShape: "round",
      players: [
        {
          name: "Mary",
          inks: ["amber", "steel"],
          deckName: "Amber/Steel Songs",
          deckNickname: "Princesas",
        },
        {
          name: "Lucas",
          inks: ["ruby", "amethyst"],
          deckName: "Ruby/Amethyst Bounce",
          deckNickname: "Malévola Turbo",
        },
        {
          name: "Beto",
          inks: ["emerald", "sapphire"],
        },
      ],
    });

    useMatchStore.setState({ match, layoutMode: "tabletop3d" });
    render(<GameBoard />);

    // 1. Verify 3D Tabletop mode is active and deck nickname is shown
    const surface = screen.getByTestId("tabletop-surface-wrapper");
    expect(surface).toHaveAttribute("data-3d", "true");
    expect(screen.getByText(/Princesas • Amber\/Steel Songs/i)).toBeInTheDocument();

    // 2. Cycle layout to Mobile Active-Turn Focus mode
    await user.click(screen.getByTestId("layout-mode-btn"));
    const focusArena = screen.getByTestId("mobile-focus-arena");
    expect(focusArena).toBeInTheDocument();

    // Active player (Mary) is hero-focused; opponents (Lucas, Beto) have quick -1/+1 buttons
    expect(within(focusArena).getByTestId("player-panel-1")).toBeInTheDocument();
    expect(within(focusArena).queryByTestId("player-panel-2")).not.toBeInTheDocument();
    await user.click(within(focusArena).getByRole("button", { name: /\+1 Lore Lucas/i }));
    expect(useMatchStore.getState().match?.players[1]?.lore).toBe(1);

    // 3. Pass Turn -> focus automatically shifts to Lucas (player-panel-2)
    await user.click(screen.getByRole("button", { name: /Passar Turno/i }));
    expect(within(focusArena).getByTestId("player-panel-2")).toBeInTheDocument();
    expect(within(focusArena).queryByTestId("player-panel-1")).not.toBeInTheDocument();
  });

  it("renders RoomShareModal as a Session-level QR modal showing match number", () => {
    useMatchStore.setState({
      roomCode: "LORC-7788",
      roomShareOpen: true,
      roomStatus: "connected",
      connectedPeers: 3,
      activeSessionRound: 2,
    });

    render(<RoomShareModal />);

    expect(screen.getByTestId("room-code-display")).toHaveTextContent("LORC-7788");
    expect(screen.getByText(/Partida #2 da sessão/i)).toBeInTheDocument();
    expect(screen.getByText(/Este QR Code vale para toda a sessão/i)).toBeInTheDocument();
  });

  it("generates My Contact QR Code and imports a friend with decks & nickname from a Contact QR link", async () => {
    const user = userEvent.setup();
    const { buildContactQrUrl } = await import("../../src/domain/contactQr.ts");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/contacts" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify({ contacts: useAuthStore.getState().contacts }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/contacts" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            contact: {
              id: "cnt_qr_1",
              displayName: "Ana QR",
              email: "ana@lorcanights.test",
              defaultInks: ["emerald", "sapphire"],
              avatarColor: "#d99b26",
              decks: [],
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/contacts/cnt_qr_1/decks" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            deck: {
              id: "cdck_qr_1",
              contactId: "cnt_qr_1",
              name: "Emerald/Sapphire Items",
              nickname: "Bugigangas",
              inks: ["emerald", "sapphire"],
              isDefault: true,
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 200 });
    });

    useAuthStore.setState({
      user: {
        id: "usr_1",
        email: "mary@lorcanights.test",
        displayName: "Mary",
        createdAt: "2026-12-30T00:00:00.000Z",
      },
      contactsModalOpen: true,
      pendingQrContact: null,
    });

    render(<ContactsModal />);

    // 1. Open "Meu QR Code" tab
    await user.click(screen.getByTestId("contacts-tab-myqr"));
    expect(screen.getByTestId("my-contact-qr-box")).toBeInTheDocument();

    // 2. Open "Escanear QR" tab and paste a Contact QR URL
    await user.click(screen.getByTestId("contacts-tab-scan"));
    const qrLink = buildContactQrUrl("https://lorecounter-lorcanights.maryh-abad.workers.dev", {
      v: 1,
      name: "Ana QR",
      email: "ana@lorcanights.test",
      inks: ["emerald", "sapphire"],
      decks: [
        {
          name: "Emerald/Sapphire Items",
          nickname: "Bugigangas",
          inks: ["emerald", "sapphire"],
          isDefault: true,
        },
      ],
    });
    await user.type(screen.getByTestId("qr-paste-input"), qrLink);
    await user.click(screen.getByTestId("qr-parse-btn"));

    // Preview appears with contact & deck nickname
    expect(await screen.findByTestId("qr-contact-preview")).toHaveTextContent("Ana QR");
    expect(screen.getByTestId("qr-contact-preview")).toHaveTextContent("Bugigangas");

    // Confirm import -> saves contact + deck and switches back to Contacts list
    await user.click(screen.getByTestId("confirm-qr-contact-btn"));
    expect(await screen.findByText("Ana QR")).toBeInTheDocument();
    expect(screen.getByText(/"Bugigangas"/)).toBeInTheDocument();
  });

  it("lets a signed-in user add personal decks with nicknames in MyDecksModal", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/auth/me/decks" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify({ decks: useAuthStore.getState().myDecks }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/auth/me/decks" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            deck: {
              id: "udck_1",
              userId: "usr_1",
              name: "Amber/Steel Songs",
              nickname: "Princesas Cantoras",
              inks: ["ruby", "amethyst"],
              isDefault: true,
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 200 });
    });

    useAuthStore.setState({
      user: {
        id: "usr_1",
        email: "mary@lorcanights.test",
        displayName: "Mary",
        createdAt: "2026-12-30T00:00:00.000Z",
      },
      myDecksModalOpen: true,
      myDecks: [],
    });

    render(<MyDecksModal />);

    await user.type(screen.getByPlaceholderText(/Nome do deck/i), "Amber/Steel Songs");
    await user.type(screen.getByPlaceholderText(/Apelido do deck/i), "Princesas Cantoras");
    await user.click(screen.getByRole("button", { name: /Salvar Deck/i }));

    expect(await screen.findByText("Princesas Cantoras")).toBeInTheDocument();
    expect(screen.getByText(/\(Amber\/Steel Songs\)/i)).toBeInTheDocument();
  });

  it("displays legacy badge and supports deleting an old group in GroupsModal", async () => {
    const user = userEvent.setup();
    const { GroupsModal } = await import("../../src/client/components/GroupsModal.tsx");
    let groupsList = [
      {
        id: "grp_old",
        inviteCode: "GRP-OLD1",
        name: "Mesa Antiga",
        hasEditPin: false,
        createdAt: "2026-10-01T00:00:00.000Z",
        playerCount: 3,
        matchCount: 5,
        isLegacy: true,
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/groups") && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify({ groups: groupsList }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/groups/grp_old" && init?.method === "DELETE") {
        groupsList = [];
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("{}", { status: 200 });
    });

    useMatchStore.setState({ groupsModalOpen: true });
    render(<GroupsModal />);

    expect(await screen.findByText("Mesa Antiga")).toBeInTheDocument();
    expect(screen.getByText(/Grupo antigo/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Excluir Mesa Antiga/i }));
    expect(screen.getByTestId("confirm-delete-group-banner")).toBeInTheDocument();
    await user.click(screen.getByTestId("confirm-delete-group-btn"));

    expect(await screen.findByText(/Nenhuma comunidade salva ainda/i)).toBeInTheDocument();
  });
});
