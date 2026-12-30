import { Hono } from "hono";
import {
  createId,
  cryptoRng,
  requestOtpSchema,
  updateProfileSchema,
  verifyOtpSchema,
} from "../../domain/index.ts";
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
