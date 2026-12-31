import {
  ArrowDown,
  ArrowUp,
  BookUser,
  Clock,
  CloudOff,
  Dices,
  Flame,
  FolderHeart,
  HelpCircle,
  Layers,
  Mail,
  Play,
  RotateCcw,
  Settings,
  Shuffle,
  Smartphone,
  Sparkles,
  Swords,
  User,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ALL_INKS,
  ALL_MANA_COLORS,
  MAGIC_LIFE_PRESETS,
  rollDie,
  selectFirstPlayerIndex,
  shuffleArray,
  swapArrayItems,
  TARGET_LORE_PRESETS,
  TIMER_PRESETS_SECONDS,
} from "../../domain/index.ts";
import type {
  GameType,
  InkColor,
  MagicFormat,
  ManaColor,
  MatchMode,
  TableShape,
  TurnDirection,
} from "../../domain/types.ts";
import { AdSlot } from "../ads/AdSlot.tsx";
import { useAuthStore } from "../store/authStore.ts";
import { useMatchStore } from "../store/matchStore.ts";
import { INK_THEMES } from "../styles/inks.ts";
import { MANA_THEMES } from "../styles/mana.ts";
import { TableSeatingModal } from "./TableSeatingModal.tsx";
import { TutorialModal } from "./TutorialModal.tsx";

interface DraftPlayer {
  id: string;
  name: string;
  inks: InkColor[];
  manaColors: ManaColor[];
  groupPlayerId?: string | null;
  deckId?: string | null;
  deckName?: string | null;
  deckNickname?: string | null;
}

const INITIAL_DRAFT_PLAYERS: DraftPlayer[] = [
  { id: "draft-1", name: "Jogador 1", inks: ["amethyst", "ruby"], manaColors: ["red", "black"] },
  { id: "draft-2", name: "Jogador 2", inks: ["amber", "steel"], manaColors: ["white", "blue"] },
  {
    id: "draft-3",
    name: "Jogador 3",
    inks: ["emerald", "sapphire"],
    manaColors: ["green", "blue"],
  },
  { id: "draft-4", name: "Jogador 4", inks: ["ruby", "sapphire"], manaColors: ["red", "green"] },
  { id: "draft-5", name: "Jogador 5", inks: ["amber", "emerald"], manaColors: ["white", "black"] },
];

const MAGIC_FORMAT_BY_LIFE: Record<number, MagicFormat> = {
  20: "standard",
  25: "brawl",
  30: "two_headed_giant",
  40: "commander",
};

export function SetupScreen() {
  const { t } = useTranslation();
  const startNewMatch = useMatchStore((s) => s.startNewMatch);
  const createOnlineRoom = useMatchStore((s) => s.createOnlineRoom);
  const joinOnlineRoom = useMatchStore((s) => s.joinOnlineRoom);
  const savedMatch = useMatchStore((s) => s.savedMatch);
  const resumeSavedMatch = useMatchStore((s) => s.resumeSavedMatch);
  const roomError = useMatchStore((s) => s.roomError);
  const setGroupsModalOpen = useMatchStore((s) => s.setGroupsModalOpen);
  const activeGroupName = useMatchStore((s) => s.activeGroupName);
  const groupPlayerDecks = useMatchStore((s) => s.groupPlayerDecks);
  const unlinkActiveGroup = useMatchStore((s) => s.unlinkActiveGroup);
  const pendingGroupDraft = useMatchStore((s) => s.pendingGroupDraft);
  const clearPendingGroupDraft = useMatchStore((s) => s.clearPendingGroupDraft);
  const pendingSyncCount = useMatchStore((s) => s.pendingSyncCount);

  const authUser = useAuthStore((s) => s.user);
  const contacts = useAuthStore((s) => s.contacts);
  const myDecks = useAuthStore((s) => s.myDecks);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const setSettingsModalOpen = useAuthStore((s) => s.setSettingsModalOpen);
  const setContactsModalOpen = useAuthStore((s) => s.setContactsModalOpen);
  const setMyDecksModalOpen = useAuthStore((s) => s.setMyDecksModalOpen);

  const [gameType, setGameType] = useState<GameType>("lorcana");
  const [magicFormat, setMagicFormat] = useState<MagicFormat>("standard");
  const [startingLife, setStartingLife] = useState<number>(20);
  const [commanderDamageEnabled, setCommanderDamageEnabled] = useState<boolean>(false);

  const [mode, setMode] = useState<MatchMode>("single_device");
  const [joinRoomCode, setJoinRoomCode] = useState("");
  const [joiningRoom, setJoiningRoom] = useState(false);

  const [playerCount, setPlayerCount] = useState<number>(2);
  const [draftPlayers, setDraftPlayers] = useState<DraftPlayer[]>(INITIAL_DRAFT_PLAYERS);
  const [targetLore, setTargetLore] = useState<number>(20);
  const [customLoreMode, setCustomLoreMode] = useState<boolean>(false);
  const [timerSeconds, setTimerSeconds] = useState<number>(3000);
  const [extraTurnsEnabled, setExtraTurnsEnabled] = useState<boolean>(true);
  const [startingIndex, setStartingIndex] = useState<number>(0);
  const [turnDirection, setTurnDirection] = useState<TurnDirection>("clockwise");
  const [tableShape, setTableShape] = useState<TableShape>("rectangular");
  const [seatingOpen, setSeatingOpen] = useState<boolean>(false);
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(false);
  const [drawnLabel, setDrawnLabel] = useState<string | null>(null);
  const [dieRoll, setDieRoll] = useState<number | null>(null);

  const isMagic = gameType === "magic";

  useEffect(() => {
    if (!pendingGroupDraft) return;
    const loaded = pendingGroupDraft.players;
    setPlayerCount(Math.min(5, Math.max(2, loaded.length)));
    setDraftPlayers((prev) =>
      prev.map((slot, idx) => {
        const gp = loaded[idx];
        return gp
          ? {
              ...slot,
              name: gp.name,
              inks: gp.inks,
              groupPlayerId: gp.groupPlayerId,
              deckId: gp.deckId ?? null,
              deckName: gp.deckName ?? null,
              deckNickname: gp.deckNickname ?? null,
            }
          : slot;
      }),
    );
    setStartingIndex(0);
    clearPendingGroupDraft();
  }, [pendingGroupDraft, clearPendingGroupDraft]);

  const activePlayers = draftPlayers.slice(0, playerCount);

  const handleSelectGameType = (nextType: GameType) => {
    setGameType(nextType);
    setCustomLoreMode(false);
    if (nextType === "magic" && playerCount >= 3 && magicFormat === "standard") {
      setMagicFormat("commander");
      setStartingLife(40);
      setCommanderDamageEnabled(true);
    }
  };

  const handlePlayerCountChange = (count: number) => {
    setPlayerCount(count);
    if (startingIndex >= count) {
      setStartingIndex(0);
    }
    if (isMagic && count >= 3 && magicFormat === "standard" && !customLoreMode) {
      setMagicFormat("commander");
      setStartingLife(40);
      setCommanderDamageEnabled(true);
    }
  };

  const handleSelectMagicLifePreset = (life: number) => {
    const fmt = MAGIC_FORMAT_BY_LIFE[life] ?? "custom";
    setCustomLoreMode(false);
    setStartingLife(life);
    setMagicFormat(fmt);
    setCommanderDamageEnabled(fmt === "commander");
  };

  const handleNameChange = (index: number, value: string) => {
    setDraftPlayers((prev) => prev.map((p, idx) => (idx === index ? { ...p, name: value } : p)));
  };

  const handleToggleInk = (playerIdx: number, ink: InkColor) => {
    setDraftPlayers((prev) =>
      prev.map((p, idx) => {
        if (idx !== playerIdx) return p;
        if (p.inks.includes(ink)) {
          return { ...p, inks: p.inks.filter((i) => i !== ink) };
        }
        if (p.inks.length >= 2) {
          const secondInk = p.inks[1];
          return { ...p, inks: secondInk ? [secondInk, ink] : [ink] };
        }
        return { ...p, inks: [...p.inks, ink] };
      }),
    );
  };

  const handleToggleMana = (playerIdx: number, color: ManaColor) => {
    setDraftPlayers((prev) =>
      prev.map((p, idx) => {
        if (idx !== playerIdx) return p;
        if (p.manaColors.includes(color)) {
          return { ...p, manaColors: p.manaColors.filter((c) => c !== color) };
        }
        return { ...p, manaColors: [...p.manaColors, color] };
      }),
    );
  };

  const handleMovePlayer = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= playerCount) return;
    setDraftPlayers((prev) => {
      const next = [...prev];
      const currentItem = next[index];
      const targetItem = next[targetIdx];
      if (!currentItem || !targetItem) return prev;
      next[index] = targetItem;
      next[targetIdx] = currentItem;
      return next;
    });
  };

  const handleDrawFirstPlayer = () => {
    const idx = selectFirstPlayerIndex(playerCount);
    setStartingIndex(idx);
    setTurnDirection("clockwise");
    const chosen = activePlayers[idx];
    setDrawnLabel(chosen?.name.trim() || t("setup.playerPlaceholder", { index: idx + 1 }));
  };

  const handleRollDie = () => {
    setDieRoll(rollDie(20));
  };

  const handleSwapDraftSeats = (indexA: number, indexB: number) => {
    setDraftPlayers((prev) => {
      const active = prev.slice(0, playerCount);
      const swapped = swapArrayItems(active, indexA, indexB);
      return [...swapped, ...prev.slice(playerCount)];
    });
    if (startingIndex === indexA) setStartingIndex(indexB);
    else if (startingIndex === indexB) setStartingIndex(indexA);
  };

  const handleShuffleDraftSeats = () => {
    setDraftPlayers((prev) => {
      const active = prev.slice(0, playerCount);
      const shuffled = shuffleArray(active);
      return [...shuffled, ...prev.slice(playerCount)];
    });
    setStartingIndex(0);
  };

  const buildMatchConfig = () => {
    const cleanedPlayers = activePlayers.map((p, idx) => ({
      name: p.name.trim() || t("setup.playerPlaceholder", { index: idx + 1 }),
      inks: p.inks,
      ...(isMagic ? { manaColors: p.manaColors } : {}),
      groupPlayerId: p.groupPlayerId ?? null,
      deckId: p.deckId ?? null,
      deckName: p.deckName ?? null,
      deckNickname: p.deckNickname ?? null,
    }));
    const clampedStartingLife = Math.max(1, Math.min(200, startingLife || 20));
    return {
      gameType,
      ...(isMagic
        ? {
            magicFormat: customLoreMode ? ("custom" as MagicFormat) : magicFormat,
            startingLife: clampedStartingLife,
            commanderDamageEnabled,
          }
        : {}),
      mode,
      players: cleanedPlayers,
      targetLore: isMagic ? clampedStartingLife : Math.max(1, Math.min(200, targetLore || 20)),
      startingPlayerIndex: startingIndex,
      turnDirection,
      tableShape,
      timerDurationSeconds: timerSeconds,
      extraTurnsEnabled,
    };
  };

  const handleSelectDraftDeck = (
    playerIdx: number,
    deck: { id: string; name: string; nickname?: string | null; inks: InkColor[] } | null,
  ) => {
    setDraftPlayers((prev) =>
      prev.map((p, idx) => {
        if (idx !== playerIdx) return p;
        if (!deck) {
          return { ...p, deckId: null, deckName: null, deckNickname: null };
        }
        return {
          ...p,
          deckId: deck.id,
          deckName: deck.name,
          deckNickname: deck.nickname ?? null,
          inks: [...deck.inks],
        };
      }),
    );
  };

  const handleStart = async () => {
    const cfg = buildMatchConfig();
    if (mode === "multi_device") {
      setJoiningRoom(true);
      await createOnlineRoom(cfg);
      setJoiningRoom(false);
      return;
    }
    startNewMatch(cfg);
  };

  const handleJoinRoomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinRoomCode.trim()) return;
    setJoiningRoom(true);
    await joinOnlineRoom(joinRoomCode.trim());
    setJoiningRoom(false);
  };

  return (
    <main className="min-h-screen px-4 py-6 sm:px-6 md:py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-5">
          <div className="flex items-center gap-3.5">
            <img
              src="/favicon.svg"
              alt=""
              className="h-11 w-11 rounded-xl border border-amber-400/25"
            />
            <div>
              <h1 className="font-display text-2xl font-bold tracking-wide text-amber-200 sm:text-3xl">
                {t("app.title")}
              </h1>
              <p className="text-xs text-slate-400 sm:text-sm">
                {isMagic ? t("magic.subtitle") : t("app.subtitle")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="open-auth-btn"
              onClick={() => setAuthModalOpen(true)}
              className={`inline-flex min-h-12 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition sm:text-sm ${
                authUser
                  ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25"
                  : "border-amber-300 bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 shadow-md shadow-amber-500/25 hover:brightness-110"
              }`}
            >
              {authUser ? <User className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
              <span className="max-w-[130px] truncate">
                {authUser ? authUser.displayName : t("auth.loginButton")}
              </span>
            </button>

            <button
              type="button"
              id="open-my-decks-btn"
              onClick={() => setMyDecksModalOpen(true)}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 text-xs font-bold text-amber-100 transition hover:bg-amber-500/25 sm:text-sm"
            >
              <Layers className="h-4 w-4 text-amber-300" />
              <span>{t("myDecks.button")}</span>
              {authUser && myDecks.length > 0 && (
                <span className="rounded-full bg-amber-400/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                  {myDecks.length}
                </span>
              )}
            </button>

            <button
              type="button"
              id="open-contacts-btn"
              onClick={() => setContactsModalOpen(true)}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/15 bg-[#141926] px-3.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400/40 hover:text-amber-200 sm:text-sm"
            >
              <BookUser className="h-4 w-4 text-amber-300" />
              <span>{t("contacts.button")}</span>
            </button>

            <button
              type="button"
              id="open-groups-btn"
              onClick={() => setGroupsModalOpen(true)}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20 sm:text-sm"
            >
              <FolderHeart className="h-4 w-4" />
              <span>{t("groups.button")}</span>
            </button>

            <button
              type="button"
              id="open-tutorial-btn"
              onClick={() => setTutorialOpen(true)}
              aria-label={t("tutorial.button")}
              title={t("tutorial.button")}
              className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-white/15 bg-[#141926] px-3 text-xs font-semibold text-amber-200 transition hover:border-amber-400/40 sm:text-sm"
            >
              <HelpCircle className="h-4 w-4 text-amber-300" />
              <span className="hidden sm:inline">{t("tutorial.button")}</span>
            </button>

            <button
              type="button"
              id="open-settings-btn"
              onClick={() => setSettingsModalOpen(true)}
              aria-label={t("settings.button")}
              title={t("settings.button")}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/15 bg-[#141926] text-slate-200 transition hover:border-amber-400/40 hover:text-amber-200"
            >
              <Settings className="h-4 w-4 text-amber-300" />
            </button>
          </div>
        </header>

        {/* Game Selector: Lorcana vs Magic */}
        <section className="space-y-3" aria-labelledby="game-type-heading">
          <h2
            id="game-type-heading"
            className="text-xs font-semibold uppercase tracking-widest text-slate-400"
          >
            {t("magic.gameSelectTitle")}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              data-testid="game-type-lorcana"
              aria-pressed={!isMagic}
              onClick={() => handleSelectGameType("lorcana")}
              className={`surface-vellum rounded-2xl border p-4 text-left transition ${
                !isMagic
                  ? "border-amber-400/75 bg-amber-500/[0.08] shadow-sm"
                  : "border-white/10 opacity-75 hover:border-white/25"
              }`}
            >
              <div className="flex items-center gap-2.5 text-amber-200">
                <Sparkles className="h-5 w-5" />
                <span className="font-display font-bold">{t("magic.lorcanaName")}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                {t("magic.lorcanaDesc")}
              </p>
            </button>

            <button
              type="button"
              data-testid="game-type-magic"
              aria-pressed={isMagic}
              onClick={() => handleSelectGameType("magic")}
              className={`surface-vellum rounded-2xl border p-4 text-left transition ${
                isMagic
                  ? "border-rose-400/75 bg-rose-500/[0.09] shadow-sm"
                  : "border-white/10 opacity-75 hover:border-white/25"
              }`}
            >
              <div className="flex items-center gap-2.5 text-rose-200">
                <Flame className="h-5 w-5 text-rose-400" />
                <span className="font-display font-bold">{t("magic.magicName")}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">{t("magic.magicDesc")}</p>
            </button>
          </div>
        </section>

        {/* Prominent Login / Account Hero Card */}
        <section
          data-testid="login-highlight-card"
          className={`surface-vellum flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 transition ${
            authUser
              ? "border-emerald-400/35 bg-emerald-500/[0.06]"
              : "border-amber-400/55 bg-gradient-to-r from-amber-500/[0.14] via-amber-500/[0.06] to-transparent shadow-[0_0_28px_-8px_rgba(229,179,75,0.3)]"
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                authUser
                  ? "border-emerald-400/45 bg-emerald-500/20 text-emerald-200"
                  : "border-amber-400/50 bg-amber-500/20 text-amber-200"
              }`}
            >
              {authUser ? <User className="h-5 w-5" /> : <Mail className="h-5 w-5" />}
            </div>
            <div>
              <p className="font-display text-sm font-bold text-amber-100 sm:text-base">
                {authUser ? authUser.displayName : t("auth.bannerTitle")}
              </p>
              <p className="text-xs text-slate-300">
                {authUser
                  ? `${authUser.email} • ${t("auth.loggedInBadge")}`
                  : t("auth.bannerSubtitle")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {authUser && (
              <button
                type="button"
                onClick={() => setMyDecksModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3.5 text-xs font-bold text-amber-100 transition hover:bg-amber-500/25 sm:text-sm"
              >
                <Layers className="h-4 w-4 text-amber-300" />
                {t("myDecks.button")}
              </button>
            )}
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-xs font-bold transition sm:text-sm ${
                authUser
                  ? "border border-emerald-400/40 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25"
                  : "bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 hover:bg-amber-400"
              }`}
            >
              {authUser ? t("auth.profileTitle") : t("auth.loginButton")}
            </button>
          </div>
        </section>

        {/* Pending Offline Sync Indicator */}
        {pendingSyncCount > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <CloudOff className="h-4 w-4 shrink-0" />
            <span>{t("groups.pendingSync", { count: pendingSyncCount })}</span>
          </div>
        )}

        {/* Saved match banner */}
        {savedMatch && (
          <section className="surface-vellum flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 p-4">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-amber-200">{t("setup.resumeMatch")}</p>
              <p className="text-xs text-slate-400">
                {savedMatch.players.map((p) => `${p.name} (${p.lore})`).join(" • ")}
              </p>
            </div>
            <button
              type="button"
              onClick={resumeSavedMatch}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              <RotateCcw className="h-4 w-4" />
              {t("setup.resumeMatch")}
            </button>
          </section>
        )}

        {/* Match Mode */}
        <section className="space-y-3" aria-labelledby="mode-heading">
          <h2
            id="mode-heading"
            className="text-xs font-semibold uppercase tracking-widest text-slate-400"
          >
            {t("modes.title")}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              aria-pressed={mode === "single_device"}
              onClick={() => setMode("single_device")}
              className={`surface-vellum rounded-2xl border p-4 text-left transition ${
                mode === "single_device"
                  ? "border-amber-400/70 shadow-sm"
                  : "border-white/10 opacity-80 hover:border-white/25"
              }`}
            >
              <div className="flex items-center gap-2.5 text-amber-200">
                <Users className="h-5 w-5" />
                <span className="font-semibold">{t("modes.singleDevice")}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {t("modes.singleDeviceDesc")}
              </p>
            </button>

            <button
              type="button"
              id="mode-multi-device-btn"
              aria-pressed={mode === "multi_device"}
              onClick={() => setMode("multi_device")}
              className={`surface-vellum rounded-2xl border p-4 text-left transition ${
                mode === "multi_device"
                  ? "border-amber-400/70 shadow-sm"
                  : "border-white/10 opacity-80 hover:border-white/25"
              }`}
            >
              <div className="flex items-center gap-2.5 text-amber-200">
                <Smartphone className="h-5 w-5" />
                <span className="font-semibold">{t("modes.multiDevice")}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {t("modes.multiDeviceDesc")}
              </p>
            </button>
          </div>

          {/* Join Existing Room Bar (Multi-device mode) */}
          {mode === "multi_device" && (
            <form
              onSubmit={(e) => void handleJoinRoomSubmit(e)}
              className="surface-vellum flex flex-wrap items-center gap-2 rounded-2xl border border-amber-400/25 p-3.5"
            >
              <input
                type="text"
                value={joinRoomCode}
                onChange={(e) => setJoinRoomCode(e.target.value)}
                placeholder={t("modes.roomCodePlaceholder")}
                aria-label={t("modes.joinRoom")}
                className="min-h-12 flex-1 rounded-xl border border-white/15 bg-[#0b0f17] px-3.5 font-mono text-sm uppercase text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={joiningRoom}
                className="min-h-12 rounded-xl border border-amber-400/45 bg-amber-500/15 px-5 text-sm font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
              >
                {t("modes.joinRoom")}
              </button>
              {roomError && (
                <p className="w-full text-xs text-rose-300">
                  {roomError === "ROOM_NOT_FOUND" ? t("modes.roomNotFound") : t("modes.roomError")}
                </p>
              )}
            </form>
          )}
        </section>

        {/* Active Linked Group Chip */}
        {activeGroupName && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <span className="font-semibold">
              {t("groups.linkedGroup", { name: activeGroupName })}
            </span>
            <button
              type="button"
              onClick={unlinkActiveGroup}
              aria-label={t("groups.unlinkGroup")}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Players Configuration */}
        <section className="surface-vellum space-y-4 rounded-2xl border border-white/10 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                {t("setup.players")}
              </h2>
              <button
                type="button"
                id="setup-seating-btn"
                onClick={() => setSeatingOpen(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
              >
                <Users className="h-3.5 w-3.5" />
                <span>{t("seating.button")}</span>
              </button>
            </div>
            <fieldset className="flex gap-1.5 border-0 p-0" aria-label={t("setup.players")}>
              {[2, 3, 4, 5].map((count) => {
                const selected = playerCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handlePlayerCountChange(count)}
                    className={`min-h-12 min-w-12 rounded-xl px-3.5 text-sm font-bold transition ${
                      selected
                        ? "bg-amber-500 text-slate-950 shadow-sm"
                        : "border border-white/10 bg-[#0d111a] text-slate-300 hover:border-white/25"
                    }`}
                  >
                    {count}
                  </button>
                );
              })}
            </fieldset>
          </div>

          <div className="space-y-3">
            {activePlayers.map((player, index) => {
              const isStarter = startingIndex === index;
              const groupDecks = player.groupPlayerId
                ? (groupPlayerDecks[player.groupPlayerId] ?? [])
                : [];
              const matchingContact = contacts.find(
                (c) => c.displayName.trim().toLowerCase() === player.name.trim().toLowerCase(),
              );
              const isOwnPlayerSlot =
                Boolean(authUser) &&
                myDecks.length > 0 &&
                (player.name.trim().toLowerCase() === authUser?.displayName.trim().toLowerCase() ||
                  (index === 0 && !player.groupPlayerId && !matchingContact));
              const availableDecks: Array<{
                id: string;
                name: string;
                nickname?: string | null;
                inks: InkColor[];
              }> =
                groupDecks.length > 0
                  ? groupDecks
                  : isOwnPlayerSlot
                    ? myDecks
                    : (matchingContact?.decks ?? []);

              return (
                <div
                  key={player.id}
                  className={`rounded-xl border p-3.5 transition ${
                    isStarter
                      ? "border-amber-400/50 bg-amber-500/[0.06]"
                      : "border-white/10 bg-[#0c1018]"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setStartingIndex(index)}
                      aria-label={`${t("setup.firstPlayer")}: ${player.name}`}
                      className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border text-xs font-bold transition ${
                        isStarter
                          ? "border-amber-400 bg-amber-500 text-slate-950"
                          : "border-white/10 bg-[#141926] text-slate-400 hover:border-amber-400/40"
                      }`}
                    >
                      {isStarter ? "1º" : `#${index + 1}`}
                    </button>

                    <input
                      type="text"
                      value={player.name}
                      maxLength={32}
                      onChange={(e) => handleNameChange(index, e.target.value)}
                      placeholder={t("setup.playerPlaceholder", { index: index + 1 })}
                      aria-label={t("setup.playerPlaceholder", { index: index + 1 })}
                      className="min-h-12 flex-1 rounded-lg border border-white/10 bg-[#141926] px-3.5 text-sm font-medium text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                    />

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMovePlayer(index, -1)}
                        aria-label={t("setup.moveUp")}
                        className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-white/10 bg-[#141926] text-slate-300 transition hover:border-white/25 disabled:opacity-30"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={index === playerCount - 1}
                        onClick={() => handleMovePlayer(index, 1)}
                        aria-label={t("setup.moveDown")}
                        className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-white/10 bg-[#141926] text-slate-300 transition hover:border-white/25 disabled:opacity-30"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Per-player Saved Deck Picker (from Community or Contacts) */}
                  {availableDecks.length > 0 && (
                    <div className="mt-2.5 flex items-center gap-2">
                      <Layers className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <select
                        aria-label={`${t("decks.label")} — ${player.name}`}
                        value={player.deckId ?? ""}
                        onChange={(e) => {
                          const found = availableDecks.find((d) => d.id === e.target.value) ?? null;
                          handleSelectDraftDeck(index, found);
                        }}
                        className="min-h-10 flex-1 rounded-lg border border-amber-400/30 bg-[#141926] px-2.5 text-xs font-medium text-amber-100 focus:border-amber-400 focus:outline-none"
                      >
                        <option value="">{t("decks.customInks")}</option>
                        {availableDecks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nickname ? `${d.nickname} — ${d.name}` : d.name} (
                            {d.inks.map((i) => t(`inks.${i}`)).join(" / ")})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Ink or Mana Selector */}
                  {isMagic ? (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] font-medium text-slate-400">
                        {t("magic.manaLabel")}:
                      </span>
                      {ALL_MANA_COLORS.map((color) => {
                        const active = player.manaColors.includes(color);
                        const theme = MANA_THEMES[color];
                        return (
                          <button
                            key={color}
                            type="button"
                            aria-pressed={active}
                            onClick={() => handleToggleMana(index, color)}
                            className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
                              active
                                ? theme.badgeClass
                                : "border-white/10 bg-[#121622] text-slate-400 hover:border-white/20 hover:text-slate-200"
                            }`}
                          >
                            <span className={`h-2.5 w-2.5 rounded-full ${theme.dotClass}`} />
                            {t(`magic.mana.${color}`)}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] font-medium text-slate-400">
                        {t("setup.inksLabel")}:
                      </span>
                      {ALL_INKS.map((ink) => {
                        const active = player.inks.includes(ink);
                        const theme = INK_THEMES[ink];
                        return (
                          <button
                            key={ink}
                            type="button"
                            aria-pressed={active}
                            onClick={() => handleToggleInk(index, ink)}
                            className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
                              active
                                ? theme.badgeClass
                                : "border-white/10 bg-[#121622] text-slate-400 hover:border-white/20 hover:text-slate-200"
                            }`}
                          >
                            <span className={`h-2.5 w-2.5 rounded-full ${theme.dotClass}`} />
                            {t(`inks.${ink}`)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* First Player Draw & Dice Tools */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={handleDrawFirstPlayer}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 text-sm font-medium text-amber-200 transition hover:bg-amber-500/20"
            >
              <Shuffle className="h-4 w-4" />
              {t("setup.drawRandom")}
            </button>

            <button
              type="button"
              onClick={handleRollDie}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/15 bg-[#141926] px-4 text-sm font-medium text-slate-200 transition hover:border-white/30"
            >
              <Dices className="h-4 w-4 text-amber-300" />
              {t("setup.rollDie")}
            </button>

            {drawnLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200">
                <Sparkles className="h-3.5 w-3.5" />
                {t("setup.drawnWinner", { name: drawnLabel })}
              </span>
            )}
            {dieRoll !== null && (
              <span className="rounded-lg border border-white/15 bg-[#141926] px-3 py-1.5 font-mono text-xs font-bold text-slate-200">
                {t("setup.dieResult", { value: dieRoll })}
              </span>
            )}
          </div>
        </section>

        {/* Lore Goal / Magic Starting Life & Tournament Timer */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="surface-vellum space-y-3 rounded-2xl border border-white/10 p-4">
            <div className="flex items-center gap-2">
              {isMagic && <Swords className="h-4 w-4 text-rose-400" />}
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                {isMagic ? t("magic.startingLife") : t("setup.targetLore")}
              </h2>
            </div>
            {isMagic ? (
              <>
                <div className="flex flex-wrap gap-2">
                  {MAGIC_LIFE_PRESETS.map((life) => {
                    const fmt = MAGIC_FORMAT_BY_LIFE[life] ?? "custom";
                    const selected = !customLoreMode && startingLife === life;
                    return (
                      <button
                        key={life}
                        type="button"
                        data-testid={`magic-life-${life}`}
                        aria-pressed={selected}
                        onClick={() => handleSelectMagicLifePreset(life)}
                        className={`flex min-h-12 flex-col items-center justify-center rounded-xl px-3 py-1.5 transition ${
                          selected
                            ? "bg-rose-500 text-white shadow-sm"
                            : "border border-white/10 bg-[#0d111a] text-slate-300 hover:border-white/25"
                        }`}
                      >
                        <span className="font-mono text-sm font-bold leading-none">{life}</span>
                        <span className="mt-0.5 text-[10px] font-medium opacity-85">
                          {t(`magic.formats.${fmt}`)}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={customLoreMode}
                    onClick={() => {
                      setCustomLoreMode(true);
                      setMagicFormat("custom");
                    }}
                    className={`min-h-12 rounded-xl px-3.5 text-xs font-semibold transition ${
                      customLoreMode
                        ? "bg-rose-500 text-white"
                        : "border border-white/10 bg-[#0d111a] text-slate-300 hover:border-white/25"
                    }`}
                  >
                    {t("setup.customLore")}
                  </button>
                </div>
                {customLoreMode && (
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={startingLife}
                    onChange={(e) => setStartingLife(Math.max(1, Number(e.target.value) || 1))}
                    aria-label={t("magic.startingLife")}
                    className="min-h-12 w-full rounded-xl border border-white/15 bg-[#0d111a] px-3.5 font-mono text-sm text-slate-100 focus:border-rose-400 focus:outline-none"
                  />
                )}
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    data-testid="commander-damage-toggle"
                    checked={commanderDamageEnabled}
                    onChange={(e) => setCommanderDamageEnabled(e.target.checked)}
                    className="h-5 w-5 rounded border-white/20 bg-[#0d111a] accent-rose-500"
                  />
                  <span>{t("magic.enableCommanderDamage")}</span>
                </label>
              </>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {TARGET_LORE_PRESETS.map((preset) => {
                    const selected = !customLoreMode && targetLore === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setCustomLoreMode(false);
                          setTargetLore(preset);
                        }}
                        className={`min-h-12 min-w-14 rounded-xl px-3.5 font-mono text-sm font-bold transition ${
                          selected
                            ? "bg-amber-500 text-slate-950"
                            : "border border-white/10 bg-[#0d111a] text-slate-300 hover:border-white/25"
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={customLoreMode}
                    onClick={() => setCustomLoreMode(true)}
                    className={`min-h-12 rounded-xl px-3.5 text-xs font-semibold transition ${
                      customLoreMode
                        ? "bg-amber-500 text-slate-950"
                        : "border border-white/10 bg-[#0d111a] text-slate-300 hover:border-white/25"
                    }`}
                  >
                    {t("setup.customLore")}
                  </button>
                </div>
                {customLoreMode && (
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={targetLore}
                    onChange={(e) => setTargetLore(Math.max(1, Number(e.target.value) || 1))}
                    aria-label={t("setup.targetLore")}
                    className="min-h-12 w-full rounded-xl border border-white/15 bg-[#0d111a] px-3.5 font-mono text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
                  />
                )}
              </>
            )}
          </div>

          <div className="surface-vellum space-y-3 rounded-2xl border border-white/10 p-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-300" />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                {t("setup.timer")}
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {TIMER_PRESETS_SECONDS.map((sec) => {
                const selected = timerSeconds === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setTimerSeconds(sec)}
                    className={`min-h-12 rounded-xl px-3 text-xs font-semibold transition ${
                      selected
                        ? "bg-amber-500 text-slate-950"
                        : "border border-white/10 bg-[#0d111a] text-slate-300 hover:border-white/25"
                    }`}
                  >
                    {sec === 0 ? t("setup.timerOff") : t("setup.timerMinutes", { min: sec / 60 })}
                  </button>
                );
              })}
            </div>
            {timerSeconds > 0 && (
              <label className="flex min-h-12 cursor-pointer items-center gap-2.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={extraTurnsEnabled}
                  onChange={(e) => setExtraTurnsEnabled(e.target.checked)}
                  className="h-5 w-5 rounded border-white/20 bg-[#0d111a] accent-amber-500"
                />
                <span>{t("setup.extraTurns")}</span>
              </label>
            )}
          </div>
        </section>

        {/* Primary Launch Button */}
        <div className="pt-2">
          <button
            type="button"
            id="start-match-btn"
            disabled={joiningRoom}
            onClick={() => void handleStart()}
            className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-amber-500 px-6 text-base font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 active:scale-[0.99] disabled:opacity-60"
          >
            <Play className="h-5 w-5 fill-current" />
            {mode === "multi_device" ? t("modes.createRoom") : t("setup.startMatch")}
          </button>
        </div>

        <AdSlot placement="setup_footer_banner" />
      </div>

      <TableSeatingModal
        open={seatingOpen}
        players={activePlayers.map((p, idx) => ({
          id: p.id,
          name: p.name.trim() || t("setup.playerPlaceholder", { index: idx + 1 }),
          inks: p.inks,
          deckName: p.deckName,
        }))}
        startingPlayerIndex={startingIndex}
        turnDirection={turnDirection}
        tableShape={tableShape}
        canPickStarter
        onSwapSeats={handleSwapDraftSeats}
        onShuffleSeats={handleShuffleDraftSeats}
        onToggleDirection={setTurnDirection}
        onChangeTableShape={setTableShape}
        onSelectStarter={setStartingIndex}
        onClose={() => setSeatingOpen(false)}
      />
      <TutorialModal open={tutorialOpen} onClose={() => setTutorialOpen(false)} />
    </main>
  );
}
