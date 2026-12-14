import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createId, cryptoRng } from "../../domain/rng.ts";
import { type SessionPayload, signSessionToken, verifySessionToken } from "../lib/crypto.ts";

export const SESSION_COOKIE_NAME = "lorcanights_session";
const OAUTH_STATE_COOKIE_NAME = "lorcanights_oauth_state";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
}

function getSessionSecret(env: Env): string | null {
  return env.SESSION_SECRET ?? null;
}

export function isGoogleAuthConfigured(env: Env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET);
}

export async function readSessionUser(c: Context<{ Bindings: Env }>): Promise<AuthUser | null> {
  const secret = getSessionSecret(c.env);
  if (!secret) return null;
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) return null;
  const payload: SessionPayload | null = await verifySessionToken(token, secret);
  if (!payload) return null;
  return {
    id: payload.userId,
    email: payload.email,
    displayName: payload.displayName,
    avatarUrl: payload.avatarUrl,
  };
}

export const authRoutes = new Hono<{ Bindings: Env }>();

authRoutes.get("/me", async (c) => {
  const configured = isGoogleAuthConfigured(c.env);
  const user = await readSessionUser(c);
  return c.json({ configured, user });
});

authRoutes.get("/google", (c) => {
  if (!isGoogleAuthConfigured(c.env) || !c.env.GOOGLE_CLIENT_ID) {
    return c.json(
      {
        error: "Google OAuth is not configured on this environment",
        code: "GOOGLE_OAUTH_NOT_CONFIGURED",
      },
      503,
    );
  }

  const state = crypto.randomUUID();
  const origin = new URL(c.req.url).origin;
  const redirectUri = `${origin}/api/auth/google/callback`;
  const isSecure = origin.startsWith("https://");

  setCookie(c, OAUTH_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    secure: isSecure,
    sameSite: "Lax",
    path: "/",
    maxAge: 600,
  });

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", c.env.GOOGLE_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("prompt", "select_account");

  return c.redirect(authUrl.toString(), 302);
});

authRoutes.get("/google/callback", async (c) => {
  if (
    !isGoogleAuthConfigured(c.env) ||
    !c.env.GOOGLE_CLIENT_ID ||
    !c.env.GOOGLE_CLIENT_SECRET ||
    !c.env.SESSION_SECRET
  ) {
    return c.json({ error: "Google OAuth not configured" }, 503);
  }

  const code = c.req.query("code");
  const state = c.req.query("state");
  const expectedState = getCookie(c, OAUTH_STATE_COOKIE_NAME);
  deleteCookie(c, OAUTH_STATE_COOKIE_NAME, { path: "/" });

  if (!code || !state || !expectedState || state !== expectedState) {
    return c.json({ error: "Invalid OAuth state or code" }, 400);
  }

  const origin = new URL(c.req.url).origin;
  const redirectUri = `${origin}/api/auth/google/callback`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID,
      client_secret: c.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    return c.json({ error: "Failed to exchange Google OAuth token" }, 502);
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    return c.json({ error: "Missing access token from Google" }, 502);
  }

  const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!profileRes.ok) {
    return c.json({ error: "Failed to fetch Google user profile" }, 502);
  }

  const profile = (await profileRes.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    picture?: string;
  };

  if (!profile.sub || !profile.email) {
    return c.json({ error: "Incomplete Google profile" }, 502);
  }

  const existing = await c.env.DB.prepare(
    "SELECT id, email, display_name, avatar_url FROM users WHERE google_sub = ?",
  )
    .bind(profile.sub)
    .first<{ id: string; email: string; display_name: string; avatar_url: string | null }>();

  const userId = existing?.id ?? createId("usr", cryptoRng);
  const displayName = profile.name?.trim() || profile.email.split("@")[0] || "Player";
  const avatarUrl = profile.picture ?? null;
  const now = new Date().toISOString();

  if (existing) {
    await c.env.DB.prepare(
      "UPDATE users SET email = ?, display_name = ?, avatar_url = ? WHERE id = ?",
    )
      .bind(profile.email, displayName, avatarUrl, userId)
      .run();
  } else {
    await c.env.DB.prepare(
      "INSERT INTO users (id, google_sub, email, display_name, avatar_url, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(userId, profile.sub, profile.email, displayName, avatarUrl, now)
      .run();
  }

  const sessionToken = await signSessionToken(
    { userId, email: profile.email, displayName, avatarUrl },
    c.env.SESSION_SECRET,
  );

  setCookie(c, SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "Lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });

  return c.redirect("/", 302);
});

authRoutes.post("/logout", (c) => {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
  return c.json({ ok: true });
});
