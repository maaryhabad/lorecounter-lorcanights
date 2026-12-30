import type { Context } from "hono";
import type { AuthUser } from "../../domain/types.ts";

export const SESSION_COOKIE_NAME = "lorcanights_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const OTP_TTL_SECONDS = 60 * 10; // 10 minutes

const encoder = new TextEncoder();

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateOtpCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const value = (buf[0] ?? 0) % 1_000_000;
  return String(value).padStart(6, "0");
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

export function buildSessionCookieHeader(token: string, isSecure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(isSecure: boolean): string {
  const parts = [`${SESSION_COOKIE_NAME}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

export function isHttpsRequest(c: Context<{ Bindings: Env }>): boolean {
  const proto = c.req.header("x-forwarded-proto");
  if (proto) return proto.toLowerCase() === "https";
  return c.req.url.startsWith("https://");
}

interface AuthSessionUserRow {
  user_id: string;
  email: string;
  display_name: string;
  created_at: string;
  expires_at: string;
}

export async function getAuthenticatedUser(
  c: Context<{ Bindings: Env }>,
): Promise<AuthUser | null> {
  const rawToken =
    parseCookie(c.req.header("cookie"), SESSION_COOKIE_NAME) ??
    c.req.header("x-session-token")?.trim() ??
    null;

  if (!rawToken || rawToken.length < 16) return null;

  const tokenHash = await sha256Hex(rawToken);
  const nowIso = new Date().toISOString();

  const row = await c.env.DB.prepare(
    `SELECT u.id AS user_id, u.email, u.display_name, u.created_at, s.expires_at
     FROM auth_sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?
     LIMIT 1`,
  )
    .bind(tokenHash, nowIso)
    .first<AuthSessionUserRow>();

  if (!row) return null;

  return {
    id: row.user_id,
    email: row.email,
    displayName: row.display_name,
    createdAt: row.created_at,
  };
}
