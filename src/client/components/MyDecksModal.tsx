import { Check, Layers, Mail, Pencil, Plus, Sparkles, Star, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ALL_INKS } from "../../domain/index.ts";
import type { InkColor, UserDeck } from "../../domain/types.ts";
import { useAuthStore } from "../store/authStore.ts";
import { INK_THEMES } from "../styles/inks.ts";

export function MyDecksModal() {
  const { t } = useTranslation();
  const open = useAuthStore((s) => s.myDecksModalOpen);
  const user = useAuthStore((s) => s.user);
  const myDecks = useAuthStore((s) => s.myDecks);
  const myDecksLoading = useAuthStore((s) => s.myDecksLoading);
  const setMyDecksModalOpen = useAuthStore((s) => s.setMyDecksModalOpen);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const fetchMyDecks = useAuthStore((s) => s.fetchMyDecks);
  const addMyDeck = useAuthStore((s) => s.addMyDeck);
  const updateMyDeck = useAuthStore((s) => s.updateMyDeck);
  const deleteMyDeck = useAuthStore((s) => s.deleteMyDeck);

  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [inks, setInks] = useState<InkColor[]>(["ruby", "amethyst"]);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editNickname, setEditNickname] = useState("");
  const [editInks, setEditInks] = useState<InkColor[]>([]);

  useEffect(() => {
    if (open && user) {
      void fetchMyDecks();
    }
    if (!open) {
      setEditingId(null);
    }
  }, [open, user, fetchMyDecks]);

  if (!open) return null;

  const toggleInk = (ink: InkColor, setter: React.Dispatch<React.SetStateAction<InkColor[]>>) => {
    setter((prev) => {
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

  const handleAddDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || inks.length === 0) return;
    setSaving(true);
    const created = await addMyDeck({
      name: name.trim(),
      nickname: nickname.trim() || null,
      inks,
      isDefault: myDecks.length === 0,
    });
    setSaving(false);
    if (created) {
      setName("");
      setNickname("");
    }
  };

  const startEdit = (deck: UserDeck) => {
    setEditingId(deck.id);
    setEditName(deck.name);
    setEditNickname(deck.nickname ?? "");
    setEditInks([...deck.inks]);
  };

  const handleSaveEdit = async (e: React.FormEvent, deckId: string) => {
    e.preventDefault();
    if (!editName.trim() || editInks.length === 0) return;
    const updated = await updateMyDeck(deckId, {
      name: editName.trim(),
      nickname: editNickname.trim() || null,
      inks: editInks,
    });
    if (updated) {
      setEditingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-decks-modal-title"
    >
      <div className="surface-vellum flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/35 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Layers className="h-5 w-5 text-amber-300" />
            <div>
              <h2
                id="my-decks-modal-title"
                className="font-display text-lg font-bold text-amber-200"
              >
                {t("myDecks.title")}
              </h2>
              <p className="text-xs text-slate-400">{t("myDecks.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMyDecksModalOpen(false)}
            aria-label={t("actions.close")}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {!user ? (
            <div className="space-y-4 rounded-2xl border border-amber-400/25 bg-amber-500/5 p-6 text-center">
              <p className="text-sm text-slate-200">{t("myDecks.loginRequired")}</p>
              <button
                type="button"
                onClick={() => {
                  setMyDecksModalOpen(false);
                  setAuthModalOpen(true);
                }}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-950 hover:bg-amber-400"
              >
                <Mail className="h-4 w-4" />
                {t("auth.loginButton")}
              </button>
            </div>
          ) : (
            <>
              {/* Auto-integration note */}
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-100">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>{t("myDecks.autoIncludedHint")}</span>
              </div>

              {/* Add New Personal Deck Form */}
              <form
                onSubmit={(e) => void handleAddDeck(e)}
                className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
              >
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-200">
                  {t("myDecks.addTitle")}
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    id="my-deck-name-input"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t("decks.deckNamePlaceholder")}
                    maxLength={60}
                    required
                    className="min-h-11 rounded-xl border border-white/15 bg-[#0b0f17] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    id="my-deck-nickname-input"
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder={t("decks.deckNicknamePlaceholder")}
                    maxLength={40}
                    className="min-h-11 rounded-xl border border-amber-400/35 bg-[#0b0f17] px-3 text-sm text-amber-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_INKS.map((ink) => {
                      const active = inks.includes(ink);
                      const theme = INK_THEMES[ink];
                      return (
                        <button
                          key={ink}
                          type="button"
                          onClick={() => toggleInk(ink, setInks)}
                          aria-pressed={active}
                          className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
                            active
                              ? "border-amber-300/70 bg-white/10 text-white"
                              : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25"
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: theme.hex }}
                          />
                          {t(`inks.${ink}`)}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="submit"
                    disabled={saving || !name.trim() || inks.length === 0}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" />
                    {t("decks.saveDeck")}
                  </button>
                </div>
              </form>

              {/* Saved Decks List */}
              {myDecksLoading && myDecks.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">...</p>
              ) : myDecks.length === 0 ? (
                <p className="rounded-2xl border border-white/10 bg-white/[0.02] py-8 text-center text-sm text-slate-400">
                  {t("myDecks.empty")}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {myDecks.map((deck) => {
                    const isEditing = editingId === deck.id;
                    if (isEditing) {
                      return (
                        <form
                          key={deck.id}
                          onSubmit={(e) => void handleSaveEdit(e, deck.id)}
                          className="space-y-2.5 rounded-2xl border border-amber-400/45 bg-amber-500/[0.06] p-3.5"
                        >
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              placeholder={t("decks.deckNamePlaceholder")}
                              maxLength={60}
                              required
                              className="min-h-10 rounded-lg border border-white/15 bg-[#0b0f17] px-3 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                            />
                            <input
                              type="text"
                              value={editNickname}
                              onChange={(e) => setEditNickname(e.target.value)}
                              placeholder={t("decks.deckNicknamePlaceholder")}
                              maxLength={40}
                              className="min-h-10 rounded-lg border border-amber-400/35 bg-[#0b0f17] px-3 text-xs text-amber-100 focus:border-amber-400 focus:outline-none"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-1">
                              {ALL_INKS.map((ink) => {
                                const active = editInks.includes(ink);
                                const theme = INK_THEMES[ink];
                                return (
                                  <button
                                    key={ink}
                                    type="button"
                                    onClick={() => toggleInk(ink, setEditInks)}
                                    className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
                                      active
                                        ? "border-amber-300/70 bg-white/10 text-white"
                                        : "border-white/10 bg-white/[0.03] text-slate-400"
                                    }`}
                                  >
                                    <span
                                      className="h-2 w-2 rounded-full"
                                      style={{ backgroundColor: theme.hex }}
                                    />
                                    {t(`inks.${ink}`)}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="min-h-9 rounded-lg border border-white/15 px-3 text-xs text-slate-300 hover:bg-white/10"
                              >
                                {t("decks.cancel")}
                              </button>
                              <button
                                type="submit"
                                className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                              >
                                <Check className="h-3.5 w-3.5" />
                                {t("myDecks.saveEdit")}
                              </button>
                            </div>
                          </div>
                        </form>
                      );
                    }

                    return (
                      <div
                        key={deck.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0d111a] p-3.5"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {deck.nickname ? (
                              <>
                                <span className="font-display text-base font-bold text-amber-200">
                                  {deck.nickname}
                                </span>
                                <span className="text-xs text-slate-400">({deck.name})</span>
                              </>
                            ) : (
                              <span className="font-display text-base font-bold text-slate-100">
                                {deck.name}
                              </span>
                            )}
                            {deck.isDefault && (
                              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                {t("decks.defaultBadge")}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {deck.inks.map((ink) => (
                              <span
                                key={ink}
                                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-200"
                              >
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: INK_THEMES[ink].hex }}
                                />
                                {t(`inks.${ink}`)}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {!deck.isDefault && (
                            <button
                              type="button"
                              onClick={() => void updateMyDeck(deck.id, { isDefault: true })}
                              title={t("decks.setDefault")}
                              aria-label={t("decks.setDefault")}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-400 hover:border-amber-400/40 hover:text-amber-300"
                            >
                              <Star className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startEdit(deck)}
                            title={t("myDecks.editBtn")}
                            aria-label={t("myDecks.editBtn")}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:border-amber-400/40 hover:text-amber-200"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteMyDeck(deck.id)}
                            title={t("actions.delete")}
                            aria-label={t("actions.delete")}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-500/20 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
