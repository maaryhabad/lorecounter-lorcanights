import { create } from "zustand";
import type { AuthUser, Contact, ContactDeck, InkColor } from "../../domain/types.ts";

interface AuthStoreState {
  user: AuthUser | null;
  authLoading: boolean;
  authModalOpen: boolean;
  contacts: Contact[];
  contactsLoading: boolean;
  contactsModalOpen: boolean;

  fetchMe: () => Promise<void>;
  requestOtp: (email: string) => Promise<{
    ok: boolean;
    error?: string;
    delivery?: "resend" | "dev_fallback";
    devCode?: string;
  }>;
  verifyOtp: (
    email: string,
    code: string,
    displayName?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  updateDisplayName: (displayName: string) => Promise<boolean>;
  logout: () => Promise<void>;

  fetchContacts: () => Promise<void>;
  createContact: (input: {
    displayName: string;
    email?: string | null;
    defaultInks: InkColor[];
    avatarColor?: string;
  }) => Promise<Contact | null>;
  deleteContact: (contactId: string) => Promise<boolean>;
  addContactDeck: (
    contactId: string,
    input: { name: string; nickname?: string | null; inks: InkColor[]; isDefault?: boolean },
  ) => Promise<ContactDeck | null>;
  updateContactDeck: (
    contactId: string,
    deckId: string,
    input: { name?: string; nickname?: string | null; inks?: InkColor[]; isDefault?: boolean },
  ) => Promise<ContactDeck | null>;
  deleteContactDeck: (contactId: string, deckId: string) => Promise<boolean>;

  setAuthModalOpen: (open: boolean) => void;
  setContactsModalOpen: (open: boolean) => void;
}

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  user: null,
  authLoading: false,
  authModalOpen: false,
  contacts: [],
  contactsLoading: false,
  contactsModalOpen: false,

  fetchMe: async () => {
    set({ authLoading: true });
    try {
      const res = await fetch("/api/auth/me", { credentials: "same-origin" });
      if (!res.ok) {
        set({ user: null, authLoading: false });
        return;
      }
      const data = (await res.json()) as { user: AuthUser | null };
      set({ user: data.user ?? null, authLoading: false });
      if (data.user) {
        void get().fetchContacts();
      } else {
        set({ contacts: [] });
      }
    } catch {
      set({ authLoading: false });
    }
  },

  requestOtp: async (email) => {
    try {
      const res = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        delivery?: "resend" | "dev_fallback";
        devCode?: string;
      };
      if (!res.ok) {
        return { ok: false, error: data.error ?? "Failed to send code" };
      }
      return {
        ok: true,
        delivery: data.delivery,
        devCode: data.devCode,
      };
    } catch {
      return { ok: false, error: "Network error" };
    }
  },

  verifyOtp: async (email, code, displayName) => {
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: code.trim(),
          ...(displayName?.trim() ? { displayName: displayName.trim() } : {}),
        }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        return { ok: false, error: data.error ?? "Invalid verification code" };
      }
      set({ user: data.user });
      void get().fetchContacts();
      return { ok: true };
    } catch {
      return { ok: false, error: "Network error" };
    }
  },

  updateDisplayName: async (displayName) => {
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { user?: AuthUser };
      if (data.user) {
        set({ user: data.user });
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  logout: async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch {
      // ignore
    }
    set({ user: null, contacts: [] });
  },

  fetchContacts: async () => {
    if (!get().user) {
      set({ contacts: [] });
      return;
    }
    set({ contactsLoading: true });
    try {
      const res = await fetch("/api/contacts", { credentials: "same-origin" });
      if (!res.ok) {
        set({ contactsLoading: false });
        return;
      }
      const data = (await res.json()) as { contacts?: Contact[] };
      set({ contacts: data.contacts ?? [], contactsLoading: false });
    } catch {
      set({ contactsLoading: false });
    }
  },

  createContact: async (input) => {
    try {
      const res = await fetch("/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          displayName: input.displayName.trim(),
          email: input.email?.trim() ? input.email.trim().toLowerCase() : null,
          defaultInks: input.defaultInks,
          avatarColor: input.avatarColor ?? "#d99b26",
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { contact?: Contact };
      if (!data.contact) return null;
      set((state) => ({
        contacts: [...state.contacts, data.contact as Contact].sort((a, b) =>
          a.displayName.localeCompare(b.displayName),
        ),
      }));
      return data.contact;
    } catch {
      return null;
    }
  },

  deleteContact: async (contactId) => {
    try {
      const res = await fetch(`/api/contacts/${encodeURIComponent(contactId)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!res.ok) return false;
      set((state) => ({
        contacts: state.contacts.filter((c) => c.id !== contactId),
      }));
      return true;
    } catch {
      return false;
    }
  },

  addContactDeck: async (contactId, input) => {
    try {
      const res = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/decks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: input.name.trim(),
          nickname: input.nickname?.trim() || null,
          inks: input.inks,
          isDefault: Boolean(input.isDefault),
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { deck?: ContactDeck };
      if (!data.deck) return null;
      const created = data.deck;
      set((state) => ({
        contacts: state.contacts.map((c) => {
          if (c.id !== contactId) return c;
          const prevDecks = input.isDefault
            ? c.decks.map((d) => ({ ...d, isDefault: false }))
            : c.decks;
          return {
            ...c,
            defaultInks: input.isDefault ? created.inks : c.defaultInks,
            decks: input.isDefault ? [created, ...prevDecks] : [...prevDecks, created],
          };
        }),
      }));
      return created;
    } catch {
      return null;
    }
  },

  updateContactDeck: async (contactId, deckId, input) => {
    try {
      const res = await fetch(
        `/api/contacts/${encodeURIComponent(contactId)}/decks/${encodeURIComponent(deckId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(input),
        },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { deck?: ContactDeck };
      if (!data.deck) return null;
      const updated = data.deck;
      set((state) => ({
        contacts: state.contacts.map((c) => {
          if (c.id !== contactId) return c;
          return {
            ...c,
            decks: c.decks.map((d) => {
              if (d.id === deckId) return updated;
              return updated.isDefault ? { ...d, isDefault: false } : d;
            }),
          };
        }),
      }));
      return updated;
    } catch {
      return null;
    }
  },

  deleteContactDeck: async (contactId, deckId) => {
    try {
      const res = await fetch(
        `/api/contacts/${encodeURIComponent(contactId)}/decks/${encodeURIComponent(deckId)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        },
      );
      if (!res.ok) return false;
      set((state) => ({
        contacts: state.contacts.map((c) =>
          c.id === contactId ? { ...c, decks: c.decks.filter((d) => d.id !== deckId) } : c,
        ),
      }));
      return true;
    } catch {
      return false;
    }
  },

  setAuthModalOpen: (authModalOpen) => set({ authModalOpen }),
  setContactsModalOpen: (contactsModalOpen) => set({ contactsModalOpen }),
}));
