import { BookUser, Layers, Mail, Plus, Star, Trash2, UserPlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ALL_INKS } from "../../domain/index.ts";
import type { InkColor } from "../../domain/types.ts";
import { useAuthStore } from "../store/authStore.ts";
import { INK_THEMES } from "../styles/inks.ts";

export function ContactsModal() {
  const { t } = useTranslation();
  const open = useAuthStore((s) => s.contactsModalOpen);
  const user = useAuthStore((s) => s.user);
  const contacts = useAuthStore((s) => s.contacts);
  const contactsLoading = useAuthStore((s) => s.contactsLoading);
  const setContactsModalOpen = useAuthStore((s) => s.setContactsModalOpen);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const fetchContacts = useAuthStore((s) => s.fetchContacts);
  const createContact = useAuthStore((s) => s.createContact);
  const deleteContact = useAuthStore((s) => s.deleteContact);
  const addContactDeck = useAuthStore((s) => s.addContactDeck);
  const updateContactDeck = useAuthStore((s) => s.updateContactDeck);
  const deleteContactDeck = useAuthStore((s) => s.deleteContactDeck);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newInks, setNewInks] = useState<InkColor[]>(["amethyst", "ruby"]);
  const [addingDeckForId, setAddingDeckForId] = useState<string | null>(null);
  const [deckName, setDeckName] = useState("");
  const [deckNickname, setDeckNickname] = useState("");
  const [deckInks, setDeckInks] = useState<InkColor[]>(["ruby", "amethyst"]);

  useEffect(() => {
    if (open && user) {
      void fetchContacts();
    }
  }, [open, user, fetchContacts]);

  if (!open) return null;

  const toggleInk = (
    ink: InkColor,
    setter: React.Dispatch<React.SetStateAction<InkColor[]>>,
    minOne = false,
  ) => {
    setter((prev) => {
      if (prev.includes(ink)) {
        if (minOne && prev.length <= 1) return prev;
        return prev.filter((i) => i !== ink);
      }
      if (prev.length >= 2) {
        const second = prev[1];
        return second ? [second, ink] : [ink];
      }
      return [...prev, ink];
    });
  };

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await createContact({
      displayName: newName.trim(),
      email: newEmail.trim() || null,
      defaultInks: newInks,
    });
    if (created) {
      setNewName("");
      setNewEmail("");
    }
  };

  const handleAddDeck = async (e: React.FormEvent, contactId: string) => {
    e.preventDefault();
    if (!deckName.trim() || deckInks.length === 0) return;
    const contact = contacts.find((c) => c.id === contactId);
    const created = await addContactDeck(contactId, {
      name: deckName.trim(),
      nickname: deckNickname.trim() || null,
      inks: deckInks,
      isDefault: (contact?.decks.length ?? 0) === 0,
    });
    if (created) {
      setDeckName("");
      setDeckNickname("");
      setAddingDeckForId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="contacts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4"
    >
      <div className="surface-vellum flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/40 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <BookUser className="h-5 w-5 text-amber-300" />
            <div>
              <h2
                id="contacts-modal-title"
                className="font-display text-lg font-bold text-amber-200"
              >
                {t("contacts.title")}
              </h2>
              <p className="text-xs text-slate-400">{t("contacts.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setContactsModalOpen(false)}
            aria-label={t("history.close")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/10 bg-[#141926] text-slate-300 hover:border-amber-400/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {!user ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-6 text-center">
              <Mail className="h-8 w-8 text-amber-300" />
              <p className="max-w-sm text-sm text-amber-100">{t("contacts.loginRequired")}</p>
              <button
                type="button"
                onClick={() => {
                  setContactsModalOpen(false);
                  setAuthModalOpen(true);
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-950 hover:bg-amber-400"
              >
                <Mail className="h-4 w-4" />
                {t("auth.loginButton")}
              </button>
            </div>
          ) : (
            <>
              {/* Add Contact Form */}
              <form
                onSubmit={(e) => void handleCreateContact(e)}
                className="space-y-3 rounded-2xl border border-white/10 bg-[#0b0f17] p-4"
              >
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-200">
                  <UserPlus className="h-3.5 w-3.5" />
                  {t("contacts.addContactTitle")}
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={t("contacts.namePlaceholder")}
                    className="min-h-11 rounded-xl border border-white/15 bg-[#141926] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    type="email"
                    maxLength={160}
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder={t("contacts.emailPlaceholder")}
                    className="min-h-11 rounded-xl border border-white/15 bg-[#141926] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {ALL_INKS.map((ink) => (
                      <button
                        key={ink}
                        type="button"
                        aria-pressed={newInks.includes(ink)}
                        onClick={() => toggleInk(ink, setNewInks)}
                        className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 text-[11px] ${
                          newInks.includes(ink)
                            ? INK_THEMES[ink].badgeClass
                            : "border-white/10 bg-[#141926] text-slate-400"
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`} />
                        {t(`inks.${ink}`)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t("contacts.addContactBtn")}
                  </button>
                </div>
              </form>

              {/* Contacts List */}
              {contactsLoading ? (
                <p className="py-6 text-center text-xs text-slate-400">...</p>
              ) : contacts.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/15 py-8 text-center text-xs text-slate-400">
                  {t("contacts.noContacts")}
                </p>
              ) : (
                <div className="space-y-3">
                  {contacts.map((contact) => {
                    const isAddingDeck = addingDeckForId === contact.id;
                    return (
                      <div
                        key={contact.id}
                        className="space-y-2.5 rounded-2xl border border-white/10 bg-[#0b0f17] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-slate-950"
                              style={{ backgroundColor: contact.avatarColor }}
                            >
                              {contact.displayName.slice(0, 2).toUpperCase()}
                            </span>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-slate-100">
                                  {contact.displayName}
                                </span>
                                <span className="flex gap-1">
                                  {contact.defaultInks.map((ink) => (
                                    <span
                                      key={ink}
                                      className={`h-2.5 w-2.5 rounded-full ${INK_THEMES[ink].dotClass}`}
                                    />
                                  ))}
                                </span>
                              </div>
                              {contact.email && (
                                <p className="text-[11px] text-slate-400">{contact.email}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setAddingDeckForId(isAddingDeck ? null : contact.id);
                                setDeckName("");
                                setDeckNickname("");
                                setDeckInks(
                                  contact.defaultInks.length > 0
                                    ? contact.defaultInks
                                    : ["ruby", "amethyst"],
                                );
                              }}
                              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {t("decks.addDeck")}
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteContact(contact.id)}
                              aria-label={`Remove ${contact.displayName}`}
                              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141926] text-slate-400 hover:border-rose-400/40 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Contact Decks */}
                        {contact.decks.length > 0 && (
                          <div className="space-y-1.5 pl-1">
                            {contact.decks.map((deck) => (
                              <div
                                key={deck.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#141926] px-3 py-2"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <Layers className="h-3.5 w-3.5 text-amber-300" />
                                  <div className="flex flex-col">
                                    <span className="text-xs font-semibold text-slate-100">
                                      {deck.nickname ? `"${deck.nickname}"` : deck.name}
                                    </span>
                                    {deck.nickname && (
                                      <span className="text-[10px] text-slate-400">
                                        {deck.name}
                                      </span>
                                    )}
                                  </div>
                                  <span className="flex gap-1">
                                    {deck.inks.map((ink) => (
                                      <span
                                        key={ink}
                                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] ${INK_THEMES[ink].badgeClass}`}
                                      >
                                        {t(`inks.${ink}`)}
                                      </span>
                                    ))}
                                  </span>
                                  {deck.isDefault && (
                                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                                      {t("decks.defaultBadge")}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1">
                                  {!deck.isDefault && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void updateContactDeck(contact.id, deck.id, {
                                          isDefault: true,
                                        })
                                      }
                                      title={t("decks.setDefault")}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:border-amber-400/40 hover:text-amber-300"
                                    >
                                      <Star className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void deleteContactDeck(contact.id, deck.id)}
                                    aria-label={`Delete ${deck.name}`}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:border-rose-400/40 hover:text-rose-300"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Inline Add Deck with Name + Nickname */}
                        {isAddingDeck && (
                          <form
                            onSubmit={(e) => void handleAddDeck(e, contact.id)}
                            className="space-y-2 rounded-xl border border-amber-400/30 bg-[#141926] p-3"
                          >
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                required
                                maxLength={60}
                                value={deckName}
                                onChange={(e) => setDeckName(e.target.value)}
                                placeholder={t("decks.deckNamePlaceholder")}
                                className="min-h-10 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 text-xs text-slate-100"
                              />
                              <input
                                type="text"
                                maxLength={60}
                                value={deckNickname}
                                onChange={(e) => setDeckNickname(e.target.value)}
                                placeholder={t("decks.deckNicknamePlaceholder")}
                                className="min-h-10 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 text-xs text-slate-100"
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-1">
                                {ALL_INKS.map((ink) => (
                                  <button
                                    key={ink}
                                    type="button"
                                    aria-pressed={deckInks.includes(ink)}
                                    onClick={() => toggleInk(ink, setDeckInks, true)}
                                    className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2 text-[11px] ${
                                      deckInks.includes(ink)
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
                          </form>
                        )}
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
