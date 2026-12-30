import { create } from "zustand";
import type { ContactQrPayload } from "../../domain/contactQr.ts";
import type { AuthUser, Contact, ContactDeck, InkColor, UserDeck } from "../../domain/types.ts";

const AUTH_USER_CACHE_KEY = "lorcanights_auth_user_v1";
const AUTH_TOKEN_CACHE_KEY = "lorcanights_auth_token_v1";
const CONTACTS_CACHE_KEY = "lorcanights_contacts_v1";
const MY_DECKS_CACHE_KEY = "lorcanights_my_decks_v1";

function loadCachedUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_USER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    return parsed?.id && parsed?.email ? parsed : null;
  } catch {
    return null;
  }
}

function saveCachedUser(user: AuthUser | null): void {
  if (typeof window === "undefined") return;
  try {
    if (user) {
      window.localStorage.setItem(AUTH_USER_CACHE_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(AUTH_USER_CACHE_KEY);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function getCachedSessionToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_CACHE_KEY);
  } catch {
    return null;
  }
}

function saveCachedSessionToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_CACHE_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_CACHE_KEY);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function loadCachedContacts(): Contact[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CONTACTS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Contact[]) : [];
  } catch {
    return [];
  }
}

function saveCachedContacts(contacts: Contact[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONTACTS_CACHE_KEY, JSON.stringify(contacts));
  } catch {
    // Ignore storage quota errors
  }
}

function loadCachedMyDecks(): UserDeck[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MY_DECKS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UserDeck[]) : [];
  } catch {
    return [];
  }
}

function saveCachedMyDecks(decks: UserDeck[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MY_DECKS_CACHE_KEY, JSON.stringify(decks));
  } catch {
    // Ignore storage quota errors
  }
}

export function getAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getCachedSessionToken();
  return token ? { ...extra, "X-Session-Token": token } : extra;
}

interface AuthStoreState {
  user: AuthUser | null;
  authLoading: boolean;
  authModalOpen: boolean;
  settingsModalOpen: boolean;
  contacts: Contact[];
  contactsLoading: boolean;
  contactsModalOpen: boolean;
  pendingQrContact: ContactQrPayload | null;
  myDecks: UserDeck[];
  myDecksLoading: boolean;
  myDecksModalOpen: boolean;

  fetchMe: () => Promise<void>;
  requestOtp: (email: string) => Promise<{
    ok: boolean;
    error?: string;
    delivery?: "brevo" | "resend" | "dev_fallback";
    devCode?: string;
  }>;
  verifyOtp: (
    email: string,
    code: string,
    displayName?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  updateDisplayName: (displayName: string) => Promise<boolean>;
  logout: () => Promise<void>;

  fetchMyDecks: () => Promise<void>;
  addMyDeck: (input: {
    name: string;
    nickname?: string | null;
    inks: InkColor[];
    isDefault?: boolean;
  }) => Promise<UserDeck | null>;
  updateMyDeck: (
    deckId: string,
    input: { name?: string; nickname?: string | null; inks?: InkColor[]; isDefault?: boolean },
  ) => Promise<UserDeck | null>;
  deleteMyDeck: (deckId: string) => Promise<boolean>;

  fetchContacts: () => Promise<void>;
  createContact: (input: {
    displayName: string;
    email?: string | null;
    defaultInks: InkColor[];
    avatarColor?: string;
  }) => Promise<Contact | null>;
  importContactFromQr: (payload: ContactQrPayload) => Promise<Contact | null>;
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
  setSettingsModalOpen: (open: boolean) => void;
  setContactsModalOpen: (open: boolean) => void;
  setMyDecksModalOpen: (open: boolean) => void;
  setPendingQrContact: (payload: ContactQrPayload | null) => void;
}

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  user: loadCachedUser(),
  authLoading: false,
  authModalOpen: false,
  settingsModalOpen: false,
  contacts: loadCachedContacts(),
  contactsLoading: false,
  contactsModalOpen: false,
  pendingQrContact: null,
  myDecks: loadCachedMyDecks(),
  myDecksLoading: false,
  myDecksModalOpen: false,

  fetchMe: async () => {
    set({ authLoading: true });
    try {
      const res = await fetch("/api/auth/me", {
        credentials: "same-origin",
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        set({ authLoading: false });
        return;
      }
      const data = (await res.json()) as { user: AuthUser | null };
      if (data.user) {
        saveCachedUser(data.user);
        set({ user: data.user, authLoading: false });
        void get().fetchContacts();
        void get().fetchMyDecks();
      } else {
        // Server explicitly confirmed no active session
        saveCachedUser(null);
        saveCachedSessionToken(null);
        saveCachedContacts([]);
        saveCachedMyDecks([]);
        set({ user: null, contacts: [], myDecks: [], authLoading: false });
      }
    } catch {
      // Offline: keep cached user, contacts & decks in browser storage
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
      const data = (await res.json()) as {
        user?: AuthUser;
        sessionToken?: string;
        error?: string;
      };
      if (!res.ok || !data.user) {
        return { ok: false, error: data.error ?? "Invalid verification code" };
      }
      saveCachedUser(data.user);
      if (data.sessionToken) {
        saveCachedSessionToken(data.sessionToken);
      }
      set({ user: data.user });
      void get().fetchContacts();
      void get().fetchMyDecks();
      return { ok: true };
    } catch {
      return { ok: false, error: "Network error" };
    }
  },

  updateDisplayName: async (displayName) => {
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        credentials: "same-origin",
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { user?: AuthUser };
      if (data.user) {
        saveCachedUser(data.user);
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
        headers: getAuthHeaders(),
        credentials: "same-origin",
      });
    } catch {
      // ignore
    }
    saveCachedUser(null);
    saveCachedSessionToken(null);
    saveCachedContacts([]);
    saveCachedMyDecks([]);
    set({ user: null, contacts: [], myDecks: [] });
  },

  fetchMyDecks: async () => {
    if (!get().user) {
      set({ myDecks: [] });
      return;
    }
    set({ myDecksLoading: true });
    try {
      const res = await fetch("/api/auth/me/decks", {
        credentials: "same-origin",
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        set({ myDecksLoading: false });
        return;
      }
      const data = (await res.json()) as { decks?: UserDeck[] };
      const list = data.decks ?? [];
      saveCachedMyDecks(list);
      set({ myDecks: list, myDecksLoading: false });
    } catch {
      set({ myDecksLoading: false });
    }
  },

  addMyDeck: async (input) => {
    try {
      const res = await fetch("/api/auth/me/decks", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        credentials: "same-origin",
        body: JSON.stringify({
          name: input.name.trim(),
          nickname: input.nickname?.trim() || null,
          inks: input.inks,
          isDefault: Boolean(input.isDefault),
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { deck?: UserDeck };
      if (!data.deck) return null;
      const created = data.deck;
      const prev = created.isDefault
        ? get().myDecks.map((d) => ({ ...d, isDefault: false }))
        : get().myDecks;
      const nextDecks = created.isDefault ? [created, ...prev] : [...prev, created];
      saveCachedMyDecks(nextDecks);
      set({ myDecks: nextDecks });
      return created;
    } catch {
      return null;
    }
  },

  updateMyDeck: async (deckId, input) => {
    try {
      const res = await fetch(`/api/auth/me/decks/${encodeURIComponent(deckId)}`, {
        method: "PATCH",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        credentials: "same-origin",
        body: JSON.stringify(input),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { deck?: UserDeck };
      if (!data.deck) return null;
      const updated = data.deck;
      const nextDecks = get().myDecks.map((d) => {
        if (d.id === deckId) return updated;
        return updated.isDefault ? { ...d, isDefault: false } : d;
      });
      saveCachedMyDecks(nextDecks);
      set({ myDecks: nextDecks });
      return updated;
    } catch {
      return null;
    }
  },

  deleteMyDeck: async (deckId) => {
    try {
      const res = await fetch(`/api/auth/me/decks/${encodeURIComponent(deckId)}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
        credentials: "same-origin",
      });
      if (!res.ok) return false;
      const nextDecks = get().myDecks.filter((d) => d.id !== deckId);
      saveCachedMyDecks(nextDecks);
      set({ myDecks: nextDecks });
      return true;
    } catch {
      return false;
    }
  },

  fetchContacts: async () => {
    if (!get().user) {
      set({ contacts: [] });
      return;
    }
    set({ contactsLoading: true });
    try {
      const res = await fetch("/api/contacts", {
        credentials: "same-origin",
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        set({ contactsLoading: false });
        return;
      }
      const data = (await res.json()) as { contacts?: Contact[] };
      const list = data.contacts ?? [];
      saveCachedContacts(list);
      set({ contacts: list, contactsLoading: false });
    } catch {
      set({ contactsLoading: false });
    }
  },

  createContact: async (input) => {
    try {
      const res = await fetch("/api/contacts", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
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
      const nextContacts = [...get().contacts, data.contact].sort((a, b) =>
        a.displayName.localeCompare(b.displayName),
      );
      saveCachedContacts(nextContacts);
      set({ contacts: nextContacts });
      return data.contact;
    } catch {
      return null;
    }
  },

  deleteContact: async (contactId) => {
    try {
      const res = await fetch(`/api/contacts/${encodeURIComponent(contactId)}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
        credentials: "same-origin",
      });
      if (!res.ok) return false;
      const nextContacts = get().contacts.filter((c) => c.id !== contactId);
      saveCachedContacts(nextContacts);
      set({ contacts: nextContacts });
      return true;
    } catch {
      return false;
    }
  },

  addContactDeck: async (contactId, input) => {
    try {
      const res = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/decks`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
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
      const nextContacts = get().contacts.map((c) => {
        if (c.id !== contactId) return c;
        const prevDecks = input.isDefault
          ? c.decks.map((d) => ({ ...d, isDefault: false }))
          : c.decks;
        return {
          ...c,
          defaultInks: input.isDefault ? created.inks : c.defaultInks,
          decks: input.isDefault ? [created, ...prevDecks] : [...prevDecks, created],
        };
      });
      saveCachedContacts(nextContacts);
      set({ contacts: nextContacts });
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
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          credentials: "same-origin",
          body: JSON.stringify(input),
        },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { deck?: ContactDeck };
      if (!data.deck) return null;
      const updated = data.deck;
      const nextContacts = get().contacts.map((c) => {
        if (c.id !== contactId) return c;
        return {
          ...c,
          decks: c.decks.map((d) => {
            if (d.id === deckId) return updated;
            return updated.isDefault ? { ...d, isDefault: false } : d;
          }),
        };
      });
      saveCachedContacts(nextContacts);
      set({ contacts: nextContacts });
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
          headers: getAuthHeaders(),
          credentials: "same-origin",
        },
      );
      if (!res.ok) return false;
      const nextContacts = get().contacts.map((c) =>
        c.id === contactId ? { ...c, decks: c.decks.filter((d) => d.id !== deckId) } : c,
      );
      saveCachedContacts(nextContacts);
      set({ contacts: nextContacts });
      return true;
    } catch {
      return false;
    }
  },

  importContactFromQr: async (payload) => {
    const created = await get().createContact({
      displayName: payload.name,
      email: payload.email ?? null,
      defaultInks: payload.inks ?? [],
    });
    if (!created) return null;
    for (let i = 0; i < (payload.decks ?? []).length; i++) {
      const deck = payload.decks[i];
      if (!deck) continue;
      await get().addContactDeck(created.id, {
        name: deck.name,
        nickname: deck.nickname ?? null,
        inks: deck.inks,
        isDefault: deck.isDefault ?? i === 0,
      });
    }
    set({ pendingQrContact: null });
    return get().contacts.find((c) => c.id === created.id) ?? created;
  },

  setAuthModalOpen: (authModalOpen) => set({ authModalOpen }),
  setSettingsModalOpen: (settingsModalOpen) => set({ settingsModalOpen }),
  setContactsModalOpen: (contactsModalOpen) => set({ contactsModalOpen }),
  setMyDecksModalOpen: (myDecksModalOpen) => set({ myDecksModalOpen }),
  setPendingQrContact: (pendingQrContact) => set({ pendingQrContact }),
}));
