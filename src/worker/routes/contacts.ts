import { Hono } from "hono";
import {
  createContactDeckSchema,
  createContactSchema,
  createId,
  cryptoRng,
  updateContactDeckSchema,
  updateContactSchema,
} from "../../domain/index.ts";
import type { Contact, ContactDeck, InkColor } from "../../domain/types.ts";
import { getAuthenticatedUser } from "../lib/auth.ts";

interface ContactRow {
  id: string;
  owner_user_id: string;
  display_name: string;
  email: string | null;
  default_inks: string;
  avatar_color: string;
  created_at: string;
  updated_at: string;
}

interface ContactDeckRow {
  id: string;
  contact_id: string;
  name: string;
  nickname: string | null;
  inks: string;
  is_default: number;
  created_at: string;
  updated_at: string;
}

function parseInks(raw: string | null | undefined): InkColor[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InkColor[]) : [];
  } catch {
    return [];
  }
}

export const contactRoutes = new Hono<{ Bindings: Env }>();

contactRoutes.get("/", async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  const contactsRes = await c.env.DB.prepare(
    `SELECT id, owner_user_id, display_name, email, default_inks, avatar_color, created_at, updated_at
     FROM contacts
     WHERE owner_user_id = ?
     ORDER BY display_name ASC`,
  )
    .bind(user.id)
    .all<ContactRow>();

  const decksRes = await c.env.DB.prepare(
    `SELECT cd.id, cd.contact_id, cd.name, cd.nickname, cd.inks, cd.is_default, cd.created_at, cd.updated_at
     FROM contact_decks cd
     INNER JOIN contacts ct ON ct.id = cd.contact_id
     WHERE ct.owner_user_id = ?
     ORDER BY cd.is_default DESC, cd.name ASC`,
  )
    .bind(user.id)
    .all<ContactDeckRow>();

  const decksByContact = new Map<string, ContactDeck[]>();
  for (const d of decksRes.results ?? []) {
    const list = decksByContact.get(d.contact_id) ?? [];
    list.push({
      id: d.id,
      contactId: d.contact_id,
      name: d.name,
      nickname: d.nickname,
      inks: parseInks(d.inks),
      isDefault: Boolean(d.is_default),
      createdAt: d.created_at,
      updatedAt: d.updated_at,
    });
    decksByContact.set(d.contact_id, list);
  }

  const contacts: Contact[] = (contactsRes.results ?? []).map((row) => ({
    id: row.id,
    displayName: row.display_name,
    email: row.email,
    defaultInks: parseInks(row.default_inks),
    avatarColor: row.avatar_color,
    decks: decksByContact.get(row.id) ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  return c.json({ contacts });
});

contactRoutes.post("/", async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = createContactSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid contact payload", details: parsed.error.flatten() }, 400);
  }

  const id = createId("cnt", cryptoRng);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO contacts (id, owner_user_id, display_name, email, default_inks, avatar_color, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      user.id,
      parsed.data.displayName,
      parsed.data.email ?? null,
      JSON.stringify(parsed.data.defaultInks),
      parsed.data.avatarColor,
      now,
      now,
    )
    .run();

  const contact: Contact = {
    id,
    displayName: parsed.data.displayName,
    email: parsed.data.email ?? null,
    defaultInks: parsed.data.defaultInks,
    avatarColor: parsed.data.avatarColor,
    decks: [],
    createdAt: now,
    updatedAt: now,
  };

  return c.json({ contact }, 201);
});

contactRoutes.patch("/:contactId", async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  const contactId = c.req.param("contactId");
  const existing = await c.env.DB.prepare(
    "SELECT id, owner_user_id, display_name, email, default_inks, avatar_color, created_at, updated_at FROM contacts WHERE id = ? AND owner_user_id = ?",
  )
    .bind(contactId, user.id)
    .first<ContactRow>();

  if (!existing) {
    return c.json({ error: "Contact not found" }, 404);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = updateContactSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid contact payload", details: parsed.error.flatten() }, 400);
  }

  const nextName = parsed.data.displayName ?? existing.display_name;
  const nextEmail = parsed.data.email !== undefined ? parsed.data.email : existing.email;
  const nextInks = parsed.data.defaultInks ?? parseInks(existing.default_inks);
  const nextColor = parsed.data.avatarColor ?? existing.avatar_color;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    "UPDATE contacts SET display_name = ?, email = ?, default_inks = ?, avatar_color = ?, updated_at = ? WHERE id = ? AND owner_user_id = ?",
  )
    .bind(nextName, nextEmail, JSON.stringify(nextInks), nextColor, now, contactId, user.id)
    .run();

  return c.json({
    contact: {
      id: contactId,
      displayName: nextName,
      email: nextEmail,
      defaultInks: nextInks,
      avatarColor: nextColor,
      createdAt: existing.created_at,
      updatedAt: now,
    },
  });
});

contactRoutes.delete("/:contactId", async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  await c.env.DB.prepare("DELETE FROM contacts WHERE id = ? AND owner_user_id = ?")
    .bind(c.req.param("contactId"), user.id)
    .run();

  return c.json({ ok: true });
});

contactRoutes.post("/:contactId/decks", async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  const contactId = c.req.param("contactId");
  const contact = await c.env.DB.prepare(
    "SELECT id FROM contacts WHERE id = ? AND owner_user_id = ?",
  )
    .bind(contactId, user.id)
    .first<{ id: string }>();

  if (!contact) {
    return c.json({ error: "Contact not found" }, 404);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = createContactDeckSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid deck payload", details: parsed.error.flatten() }, 400);
  }

  const deckId = createId("cdck", cryptoRng);
  const now = new Date().toISOString();
  const nickname = parsed.data.nickname?.trim() || null;
  const statements: D1PreparedStatement[] = [];

  if (parsed.data.isDefault) {
    statements.push(
      c.env.DB.prepare("UPDATE contact_decks SET is_default = 0 WHERE contact_id = ?").bind(
        contactId,
      ),
      c.env.DB.prepare("UPDATE contacts SET default_inks = ?, updated_at = ? WHERE id = ?").bind(
        JSON.stringify(parsed.data.inks),
        now,
        contactId,
      ),
    );
  }

  statements.push(
    c.env.DB.prepare(
      `INSERT INTO contact_decks (id, contact_id, name, nickname, inks, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      deckId,
      contactId,
      parsed.data.name,
      nickname,
      JSON.stringify(parsed.data.inks),
      parsed.data.isDefault ? 1 : 0,
      now,
      now,
    ),
  );

  await c.env.DB.batch(statements);

  const deck: ContactDeck = {
    id: deckId,
    contactId,
    name: parsed.data.name,
    nickname,
    inks: parsed.data.inks,
    isDefault: parsed.data.isDefault,
    createdAt: now,
    updatedAt: now,
  };

  return c.json({ deck }, 201);
});

contactRoutes.patch("/:contactId/decks/:deckId", async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  const contactId = c.req.param("contactId");
  const deckId = c.req.param("deckId");

  const existing = await c.env.DB.prepare(
    `SELECT cd.id, cd.contact_id, cd.name, cd.nickname, cd.inks, cd.is_default, cd.created_at, cd.updated_at
     FROM contact_decks cd
     INNER JOIN contacts ct ON ct.id = cd.contact_id
     WHERE cd.id = ? AND cd.contact_id = ? AND ct.owner_user_id = ?`,
  )
    .bind(deckId, contactId, user.id)
    .first<ContactDeckRow>();

  if (!existing) {
    return c.json({ error: "Deck not found" }, 404);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = updateContactDeckSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid deck payload", details: parsed.error.flatten() }, 400);
  }

  const nextName = parsed.data.name ?? existing.name;
  const nextNickname =
    parsed.data.nickname !== undefined ? parsed.data.nickname?.trim() || null : existing.nickname;
  const nextInks = parsed.data.inks ?? parseInks(existing.inks);
  const nextDefault =
    parsed.data.isDefault !== undefined ? parsed.data.isDefault : Boolean(existing.is_default);
  const now = new Date().toISOString();

  const statements: D1PreparedStatement[] = [];
  if (nextDefault) {
    statements.push(
      c.env.DB.prepare("UPDATE contact_decks SET is_default = 0 WHERE contact_id = ?").bind(
        contactId,
      ),
      c.env.DB.prepare("UPDATE contacts SET default_inks = ?, updated_at = ? WHERE id = ?").bind(
        JSON.stringify(nextInks),
        now,
        contactId,
      ),
    );
  }

  statements.push(
    c.env.DB.prepare(
      "UPDATE contact_decks SET name = ?, nickname = ?, inks = ?, is_default = ?, updated_at = ? WHERE id = ?",
    ).bind(nextName, nextNickname, JSON.stringify(nextInks), nextDefault ? 1 : 0, now, deckId),
  );

  await c.env.DB.batch(statements);

  return c.json({
    deck: {
      id: deckId,
      contactId,
      name: nextName,
      nickname: nextNickname,
      inks: nextInks,
      isDefault: nextDefault,
      createdAt: existing.created_at,
      updatedAt: now,
    } satisfies ContactDeck,
  });
});

contactRoutes.delete("/:contactId/decks/:deckId", async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  const contactId = c.req.param("contactId");
  const deckId = c.req.param("deckId");

  await c.env.DB.prepare(
    `DELETE FROM contact_decks
     WHERE id = ? AND contact_id = ?
       AND EXISTS (SELECT 1 FROM contacts ct WHERE ct.id = ? AND ct.owner_user_id = ?)`,
  )
    .bind(deckId, contactId, contactId, user.id)
    .run();

  return c.json({ ok: true });
});
