import { Layers, Play, Plus, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ALL_INKS, ALL_MANA_COLORS, isMagicMatch } from "../../domain/index.ts";
import type { InkColor, ManaColor, MatchState } from "../../domain/types.ts";
import { useMatchStore } from "../store/matchStore.ts";
import { INK_THEMES } from "../styles/inks.ts";
import { MANA_THEMES } from "../styles/mana.ts";

interface PlayerDeckChoice {
  playerId: string;
  groupPlayerId: string | null;
  name: string;
  deckId: string | null;
  deckName: string | null;
  deckNickname: string | null;
  inks: InkColor[];
  manaColors: ManaColor[];
}

interface RematchModalProps {
  open: boolean;
  match: MatchState;
  onClose: () => void;
}

export function RematchModal({ open, match, onClose }: RematchModalProps) {
  const { t } = useTranslation();
  const isMagic = isMagicMatch(match);
  const activeGroupId = useMatchStore((s) => s.activeGroupId);
  const activeGroupName = useMatchStore((s) => s.activeGroupName);
  const groupPlayerDecks = useMatchStore((s) => s.groupPlayerDecks);
  const activeSessionRound = useMatchStore((s) => s.activeSessionRound);
  const roomCode = useMatchStore((s) => s.roomCode);
  const refreshActiveGroupDecks = useMatchStore((s) => s.refreshActiveGroupDecks);
  const addPlayerDeckToActiveGroup = useMatchStore((s) => s.addPlayerDeckToActiveGroup);
  const startRematchWithDecks = useMatchStore((s) => s.startRematchWithDecks);

  const [choices, setChoices] = useState<PlayerDeckChoice[]>([]);
  const [addingForPlayerId, setAddingForPlayerId] = useState<string | null>(null);
  const [newDeckName, setNewDeckName] = useState("");
  const [newDeckNickname, setNewDeckNickname] = useState("");
  const [newDeckInks, setNewDeckInks] = useState<InkColor[]>(["ruby", "amethyst"]);
  const [pinInput, setPinInput] = useState("");
  const [deckError, setDeckError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    if (!open) return;
    const playerMap = useMatchStore.getState().groupPlayerMap;
    setChoices(
      match.players.map((p) => ({
        playerId: p.id,
        groupPlayerId: p.groupPlayerId ?? playerMap[p.name.trim().toLowerCase()] ?? null,
        name: p.name,
        deckId: p.deckId ?? null,
        deckName: p.deckName ?? null,
        deckNickname: p.deckNickname ?? null,
        inks: [...p.inks],
        manaColors: [...(p.manaColors ?? [])],
      })),
    );
    setAddingForPlayerId(null);
    setDeckError(null);
    if (activeGroupId) {
      void refreshActiveGroupDecks();
    }
  }, [open, match.players, activeGroupId, refreshActiveGroupDecks]);

  if (!open) return null;

  const nextRoundNumber = (match.sessionRoundNumber ?? activeSessionRound ?? 1) + 1;

  const handleSelectSavedDeck = (playerId: string, deckId: string, groupPlayerId: string) => {
    const decks = groupPlayerDecks[groupPlayerId] ?? [];
    const found = decks.find((d) => d.id === deckId) ?? null;
    setChoices((prev) =>
      prev.map((c) => {
        if (c.playerId !== playerId) return c;
        if (!found) {
          return { ...c, deckId: null, deckName: null, deckNickname: null };
        }
        return {
          ...c,
          deckId: found.id,
          deckName: found.name,
          deckNickname: found.nickname ?? null,
          inks: [...found.inks],
        };
      }),
    );
  };

  const handleToggleManualInk = (playerId: string, ink: InkColor) => {
    setChoices((prev) =>
      prev.map((c) => {
        if (c.playerId !== playerId) return c;
        let nextInks: InkColor[];
        if (c.inks.includes(ink)) {
          nextInks = c.inks.filter((i) => i !== ink);
        } else if (c.inks.length >= 2) {
          const second = c.inks[1];
          nextInks = second ? [second, ink] : [ink];
        } else {
          nextInks = [...c.inks, ink];
        }
        return { ...c, deckId: null, deckName: null, deckNickname: null, inks: nextInks };
      }),
    );
  };

  const handleToggleManualMana = (playerId: string, color: ManaColor) => {
    setChoices((prev) =>
      prev.map((c) => {
        if (c.playerId !== playerId) return c;
        const nextMana = c.manaColors.includes(color)
          ? c.manaColors.filter((m) => m !== color)
          : [...c.manaColors, color];
        return { ...c, manaColors: nextMana };
      }),
    );
  };

  const handleToggleNewDeckInk = (ink: InkColor) => {
    setNewDeckInks((prev) => {
      if (prev.includes(ink)) {
        if (prev.length <= 1) return prev;
        return prev.filter((i) => i !== ink);
      }
      if (prev.length >= 2) {
        const second = prev[1];
        return second ? [second, ink] : [ink];
      }
      return [...prev, ink];
    });
  };

  const handleCreateDeckInline = async (
    e: React.FormEvent,
    playerId: string,
    groupPlayerId: string,
  ) => {
    e.preventDefault();
    if (!newDeckName.trim() || newDeckInks.length === 0) return;
    setDeckError(null);
    const created = await addPlayerDeckToActiveGroup(groupPlayerId, {
      name: newDeckName.trim(),
      nickname: newDeckNickname.trim() || null,
      inks: newDeckInks,
      editPin: pinInput.trim() || undefined,
    });
    if (!created) {
      setDeckError(t("groups.pinError"));
      return;
    }
    setChoices((prev) =>
      prev.map((c) =>
        c.playerId === playerId
          ? {
              ...c,
              deckId: created.id,
              deckName: created.name,
              deckNickname: created.nickname ?? null,
              inks: [...created.inks],
            }
          : c,
      ),
    );
    setNewDeckName("");
    setNewDeckNickname("");
    setAddingForPlayerId(null);
  };

  const handleConfirmRematch = async () => {
    setLaunching(true);
    await startRematchWithDecks(
      choices.map((c) => ({
        playerId: c.playerId,
        deckId: c.deckId,
        deckName: c.deckName,
        deckNickname: c.deckNickname,
        inks: c.inks,
        ...(isMagic ? { manaColors: c.manaColors } : {}),
      })),
    );
    setLaunching(false);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rematch-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm sm:p-4"
    >
      <div className="surface-vellum flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-amber-400/50 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <RefreshCw className="h-5 w-5 text-amber-300" />
            <div>
              <h2
                id="rematch-modal-title"
                className="font-display text-lg font-bold text-amber-200"
              >
                {t("rematch.title")}
              </h2>
              <p className="text-xs text-slate-400">{t("rematch.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("effects.close")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200">
              {t("rematch.roundBadge", { round: nextRoundNumber })}
            </span>
            {activeGroupName && (
              <span className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-200">
                {activeGroupName}
              </span>
            )}
            {roomCode && (
              <span className="rounded-lg border border-sky-400/35 bg-sky-500/12 px-2.5 py-1 text-xs font-semibold text-sky-200">
                {roomCode} • {t("rematch.sameLinkNote")}
              </span>
            )}
          </div>

          {deckError && (
            <p className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {deckError}
            </p>
          )}

          <div className="space-y-3">
            {choices.map((choice) => {
              const savedDecks = choice.groupPlayerId
                ? (groupPlayerDecks[choice.groupPlayerId] ?? [])
                : [];
              const isAdding = addingForPlayerId === choice.playerId;

              return (
                <div
                  key={choice.playerId}
                  className="space-y-2.5 rounded-xl border border-white/10 bg-[#0b0f17] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-100">{choice.name}</span>
                      <div className="flex gap-1">
                        {isMagic
                          ? choice.manaColors.map((color) => (
                              <span
                                key={color}
                                className={`h-2.5 w-2.5 rounded-full ${MANA_THEMES[color].dotClass}`}
                              />
                            ))
                          : choice.inks.map((ink) => (
                              <span
                                key={ink}
                                className={`h-2.5 w-2.5 rounded-full ${INK_THEMES[ink].dotClass}`}
                              />
                            ))}
                      </div>
                    </div>
                    {(choice.deckNickname || choice.deckName) && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                        <Layers className="h-3 w-3" />
                        {choice.deckNickname
                          ? `${choice.deckNickname} (${choice.deckName})`
                          : choice.deckName}
                      </span>
                    )}
                  </div>

                  {/* Saved Decks Dropdown for Group Players */}
                  {activeGroupId && choice.groupPlayerId && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`${t("decks.label")} — ${choice.name}`}
                        value={choice.deckId ?? ""}
                        onChange={(e) => {
                          if (choice.groupPlayerId) {
                            handleSelectSavedDeck(
                              choice.playerId,
                              e.target.value,
                              choice.groupPlayerId,
                            );
                          }
                        }}
                        className="min-h-11 flex-1 rounded-xl border border-white/15 bg-[#141926] px-3 text-xs font-medium text-slate-100"
                      >
                        <option value="">{t("decks.customInks")}</option>
                        {savedDecks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nickname ? `${d.nickname} — ${d.name}` : d.name} (
                            {d.inks.map((i) => t(`inks.${i}`)).join(" / ")})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingForPlayerId(isAdding ? null : choice.playerId);
                          setNewDeckName("");
                          setNewDeckNickname("");
                          setNewDeckInks(
                            choice.inks.length > 0 ? choice.inks : ["ruby", "amethyst"],
                          );
                          setDeckError(null);
                        }}
                        className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {t("decks.addDeck")}
                      </button>
                    </div>
                  )}

                  {/* Inline Add Deck form */}
                  {isAdding && choice.groupPlayerId && (
                    <form
                      onSubmit={(e) =>
                        void handleCreateDeckInline(
                          e,
                          choice.playerId,
                          choice.groupPlayerId as string,
                        )
                      }
                      className="space-y-2 rounded-xl border border-amber-400/30 bg-[#141926] p-3"
                    >
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          required
                          maxLength={60}
                          value={newDeckName}
                          onChange={(e) => setNewDeckName(e.target.value)}
                          placeholder={t("decks.deckNamePlaceholder")}
                          aria-label={t("decks.deckNamePlaceholder")}
                          className="min-h-10 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 text-xs text-slate-100"
                        />
                        <input
                          type="text"
                          maxLength={60}
                          value={newDeckNickname}
                          onChange={(e) => setNewDeckNickname(e.target.value)}
                          placeholder={t("decks.deckNicknamePlaceholder")}
                          aria-label={t("decks.deckNicknamePlaceholder")}
                          className="min-h-10 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 text-xs text-slate-100"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          {ALL_INKS.map((ink) => (
                            <button
                              key={ink}
                              type="button"
                              aria-pressed={newDeckInks.includes(ink)}
                              onClick={() => handleToggleNewDeckInk(ink)}
                              className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2 text-[11px] ${
                                newDeckInks.includes(ink)
                                  ? INK_THEMES[ink].badgeClass
                                  : "border-white/10 bg-[#0b0f17] text-slate-400"
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`}
                              />
                              {t(`inks.${ink}`)}
                            </button>
                          ))}
                        </div>
                        <button
                          type="submit"
                          className="min-h-9 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                        >
                          {t("decks.saveDeck")}
                        </button>
                      </div>
                      <input
                        type="password"
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value)}
                        placeholder={t("groups.pinPlaceholder")}
                        aria-label={t("groups.pinPlaceholder")}
                        className="min-h-9 w-full rounded-lg border border-white/10 bg-[#0b0f17] px-2.5 text-[11px] text-slate-200"
                      />
                    </form>
                  )}

                  {/* Quick Manual Ink / Mana Swapper when no saved deck is chosen */}
                  {!choice.deckId && (
                    <div className="flex flex-wrap gap-1">
                      {isMagic
                        ? ALL_MANA_COLORS.map((color) => {
                            const selected = choice.manaColors.includes(color);
                            return (
                              <button
                                key={color}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => handleToggleManualMana(choice.playerId, color)}
                                className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 text-[11px] ${
                                  selected
                                    ? MANA_THEMES[color].badgeClass
                                    : "border-white/10 bg-[#141926] text-slate-400"
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${MANA_THEMES[color].dotClass}`}
                                />
                                {t(`magic.mana.${color}`)}
                              </button>
                            );
                          })
                        : ALL_INKS.map((ink) => {
                            const selected = choice.inks.includes(ink);
                            return (
                              <button
                                key={ink}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => handleToggleManualInk(choice.playerId, ink)}
                                className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 text-[11px] ${
                                  selected
                                    ? INK_THEMES[ink].badgeClass
                                    : "border-white/10 bg-[#141926] text-slate-400"
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`}
                                />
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
        </div>

        {/* Footer */}
        <div className="border-t border-white/10 px-4 py-3.5 sm:px-5">
          <button
            type="button"
            id="confirm-rematch-btn"
            disabled={launching}
            onClick={() => void handleConfirmRematch()}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
          >
            <Play className="h-4 w-4 fill-current" />
            {launching
              ? t("rematch.savingPrev")
              : t("rematch.startNextRound", { round: nextRoundNumber })}
          </button>
        </div>
      </div>
    </div>
  );
}
