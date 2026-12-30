import { Hono } from "hono";
import {
  createContactDeckSchema,
  createId,
  cryptoRng,
  requestOtpSchema,
  updateContactDeckSchema,
  updateProfileSchema,
  verifyOtpSchema,
} from "../../domain/index.ts";
import type { InkColor, UserDeck } from "../../domain/types.ts";
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  generateOtpCode,
  generateSessionToken,
  getAuthenticatedUser,
  isHttpsRequest,
  OTP_TTL_SECONDS,
  parseCookie,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  sha256Hex,
} from "../lib/auth.ts";
import { sendOtpEmail } from "../lib/email.ts";
import { rateLimit } from "../middleware/rateLimit.ts";

interface OtpRow {
  id: string;
  email: string;
  code_hash: string;
  expires_at: string;
  used_at: string | null;
  attempts: number;
}

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
}

interface UserDeckRow {
  id: string;
  user_id: string;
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

function defaultDisplayNameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "Illumineer";
  const cleaned = local
    .replace(/[._-]+/g, " ")
    .trim()
    .slice(0, 32);
  if (!cleaned) return "Illumineer";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function isLocalOrTestRequest(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "example.com" ||
      parsed.hostname.endsWith(".local")
    );
  } catch {
    return false;
  }
}

export const authRoutes = new Hono<{ Bindings: Env }>();

authRoutes.get("/me", async (c) => {
  const user = await getAuthenticatedUser(c);
  return c.json({ user });
});

authRoutes.patch("/me", async (c) => {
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

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid profile payload", details: parsed.error.flatten() }, 400);
  }

  await c.env.DB.prepare("UPDATE users SET display_name = ? WHERE id = ?")
    .bind(parsed.data.displayName, user.id)
    .run();

  return c.json({
    user: {
      ...user,
      displayName: parsed.data.displayName,
    },
  });
});

// Personal User Decks CRUD (/api/auth/me/decks)
authRoutes.get("/me/decks", async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  const res = await c.env.DB.prepare(
    `SELECT id, user_id, name, nickname, inks, is_default, created_at, updated_at
     FROM user_decks
     WHERE user_id = ?
     ORDER BY is_default DESC, name ASC`,
  )
    .bind(user.id)
    .all<UserDeckRow>();

  const decks: UserDeck[] = (res.results ?? []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    name: row.name,
    nickname: row.nickname,
    inks: parseInks(row.inks),
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  return c.json({ decks });
});

authRoutes.post("/me/decks", async (c) => {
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

  const parsed = createContactDeckSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid deck payload", details: parsed.error.flatten() }, 400);
  }

  const deckId = createId("udck", cryptoRng);
  const now = new Date().toISOString();
  const nickname = parsed.data.nickname?.trim() || null;
  const statements: D1PreparedStatement[] = [];

  if (parsed.data.isDefault) {
    statements.push(
      c.env.DB.prepare("UPDATE user_decks SET is_default = 0 WHERE user_id = ?").bind(user.id),
    );
  }

  statements.push(
    c.env.DB.prepare(
      `INSERT INTO user_decks (id, user_id, name, nickname, inks, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      deckId,
      user.id,
      parsed.data.name,
      nickname,
      JSON.stringify(parsed.data.inks),
      parsed.data.isDefault ? 1 : 0,
      now,
      now,
    ),
  );

  await c.env.DB.batch(statements);

  const deck: UserDeck = {
    id: deckId,
    userId: user.id,
    name: parsed.data.name,
    nickname,
    inks: parsed.data.inks,
    isDefault: parsed.data.isDefault,
    createdAt: now,
    updatedAt: now,
  };

  return c.json({ deck }, 201);
});

authRoutes.patch("/me/decks/:deckId", async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  const deckId = c.req.param("deckId");
  const existing = await c.env.DB.prepare(
    `SELECT id, user_id, name, nickname, inks, is_default, created_at, updated_at
     FROM user_decks WHERE id = ? AND user_id = ?`,
  )
    .bind(deckId, user.id)
    .first<UserDeckRow>();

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
      c.env.DB.prepare("UPDATE user_decks SET is_default = 0 WHERE user_id = ?").bind(user.id),
    );
  }

  statements.push(
    c.env.DB.prepare(
      "UPDATE user_decks SET name = ?, nickname = ?, inks = ?, is_default = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    ).bind(
      nextName,
      nextNickname,
      JSON.stringify(nextInks),
      nextDefault ? 1 : 0,
      now,
      deckId,
      user.id,
    ),
  );

  await c.env.DB.batch(statements);

  return c.json({
    deck: {
      id: deckId,
      userId: user.id,
      name: nextName,
      nickname: nextNickname,
      inks: nextInks,
      isDefault: nextDefault,
      createdAt: existing.created_at,
      updatedAt: now,
    } satisfies UserDeck,
  });
});

authRoutes.delete("/me/decks/:deckId", async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  await c.env.DB.prepare("DELETE FROM user_decks WHERE id = ? AND user_id = ?")
    .bind(c.req.param("deckId"), user.id)
    .run();

  return c.json({ ok: true });
});

authRoutes.post(
  "/request-otp",
  rateLimit({ keyPrefix: "auth:otp", maxRequests: 10, windowMs: 60_000 }),
  async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const parsed = requestOtpSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid email address", details: parsed.error.flatten() }, 400);
    }

    const email = parsed.data.email;
    const code = generateOtpCode();
    const codeHash = await sha256Hex(`${email}:${code}`);
    const otpId = createId("otp", cryptoRng);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_SECONDS * 1000).toISOString();
    const nowIso = now.toISOString();

    // Invalidate any previous unused OTPs for this email so each login request produces a fresh single-use code
    await c.env.DB.batch([
      c.env.DB.prepare(
        "UPDATE email_otps SET used_at = ? WHERE email = ? AND used_at IS NULL",
      ).bind(nowIso, email),
      c.env.DB.prepare(
        `INSERT INTO email_otps (id, email, code_hash, expires_at, used_at, attempts, created_at)
         VALUES (?, ?, ?, ?, NULL, 0, ?)`,
      ).bind(otpId, email, codeHash, expiresAt, nowIso),
    ]);

    const delivery = await sendOtpEmail(c.env, email, code, otpId);
    const allowDevCode =
      c.env.ALLOW_DEV_OTP === "true" ||
      c.env.APP_ENV !== "production" ||
      isLocalOrTestRequest(c.req.url);

    if (!delivery.delivered && delivery.provider !== "dev_fallback") {
      return c.json({ error: delivery.error ?? "Failed to send verification email" }, 502);
    }

    if (!delivery.delivered && !allowDevCode) {
      return c.json(
        {
          error:
            "Email service is not configured yet (set RESEND_API_KEY and EMAIL_FROM Worker secrets).",
        },
        503,
      );
    }

    return c.json({
      ok: true,
      email,
      expiresInSeconds: OTP_TTL_SECONDS,
      delivery: delivery.provider,
      ...(allowDevCode && !delivery.delivered ? { devCode: code } : {}),
    });
  },
);

authRoutes.post(
  "/verify-otp",
  rateLimit({ keyPrefix: "auth:verify", maxRequests: 20, windowMs: 60_000 }),
  async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const parsed = verifyOtpSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid verification payload", details: parsed.error.flatten() },
        400,
      );
    }

    const { email, code, displayName } = parsed.data;
    const nowIso = new Date().toISOString();

    const otpRow = await c.env.DB.prepare(
      `SELECT id, email, code_hash, expires_at, used_at, attempts
       FROM email_otps
       WHERE email = ? AND used_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
    )
      .bind(email)
      .first<OtpRow>();

    if (!otpRow) {
      return c.json({ error: "No active verification code found. Request a new code." }, 400);
    }

    if (otpRow.expires_at <= nowIso) {
      await c.env.DB.prepare("UPDATE email_otps SET used_at = ? WHERE id = ?")
        .bind(nowIso, otpRow.id)
        .run();
      return c.json({ error: "Verification code expired. Request a new code." }, 400);
    }

    if (otpRow.attempts >= 5) {
      await c.env.DB.prepare("UPDATE email_otps SET used_at = ? WHERE id = ?")
        .bind(nowIso, otpRow.id)
        .run();
      return c.json({ error: "Too many invalid attempts. Request a new code." }, 429);
    }

    const candidateHash = await sha256Hex(`${email}:${code}`);
    if (candidateHash !== otpRow.code_hash) {
      await c.env.DB.prepare("UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?")
        .bind(otpRow.id)
        .run();
      return c.json({ error: "Invalid verification code." }, 401);
    }

    // Consume the single-use OTP immediately
    await c.env.DB.prepare("UPDATE email_otps SET used_at = ? WHERE id = ?")
      .bind(nowIso, otpRow.id)
      .run();

    // Find or create user by email
    let userRow = await c.env.DB.prepare(
      "SELECT id, email, display_name, created_at FROM users WHERE lower(email) = ? LIMIT 1",
    )
      .bind(email)
      .first<UserRow>();

    if (!userRow) {
      const userId = createId("usr", cryptoRng);
      const resolvedName = displayName?.trim() || defaultDisplayNameFromEmail(email);
      await c.env.DB.prepare(
        `INSERT INTO users (id, google_sub, email, display_name, avatar_url, created_at)
         VALUES (?, ?, ?, ?, NULL, ?)`,
      )
        .bind(userId, `email:${email}`, email, resolvedName, nowIso)
        .run();
      userRow = {
        id: userId,
        email,
        display_name: resolvedName,
        created_at: nowIso,
      };
    } else if (displayName?.trim() && displayName.trim() !== userRow.display_name) {
      await c.env.DB.prepare("UPDATE users SET display_name = ? WHERE id = ?")
        .bind(displayName.trim(), userRow.id)
        .run();
      userRow = { ...userRow, display_name: displayName.trim() };
    }

    // Auto-link memberships for any communities where this user's email appears in group_players
    const matchingGroups = await c.env.DB.prepare(
      "SELECT DISTINCT group_id FROM group_players WHERE lower(email) = ?",
    )
      .bind(email)
      .all<{ group_id: string }>();

    if ((matchingGroups.results ?? []).length > 0) {
      await c.env.DB.batch(
        (matchingGroups.results ?? []).map((g) =>
          c.env.DB.prepare(
            `INSERT OR IGNORE INTO group_memberships (user_id, group_id, role, created_at)
             VALUES (?, ?, 'member', ?)`,
          ).bind(userRow.id, g.group_id, nowIso),
        ),
      );
    }

    // Create persistent session token
    const rawToken = generateSessionToken();
    const tokenHash = await sha256Hex(rawToken);
    const sessionId = createId("auth", cryptoRng);
    const sessionExpiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();

    await c.env.DB.prepare(
      `INSERT INTO auth_sessions (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
      .bind(sessionId, userRow.id, tokenHash, sessionExpiresAt, nowIso)
      .run();

    c.header("Set-Cookie", buildSessionCookieHeader(rawToken, isHttpsRequest(c)));

    return c.json({
      sessionToken: rawToken,
      user: {
        id: userRow.id,
        email: userRow.email,
        displayName: userRow.display_name,
        createdAt: userRow.created_at,
      },
    });
  },
);

authRoutes.post("/logout", async (c) => {
  const rawToken =
    parseCookie(c.req.header("cookie"), SESSION_COOKIE_NAME) ??
    c.req.header("x-session-token")?.trim() ??
    null;

  if (rawToken) {
    const tokenHash = await sha256Hex(rawToken);
    await c.env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").bind(tokenHash).run();
  }

  c.header("Set-Cookie", buildClearSessionCookieHeader(isHttpsRequest(c)));
  return c.json({ ok: true });
});
