import { z } from "zod";
import { inkColorSchema } from "./schemas.ts";

export const contactQrDeckSchema = z.object({
  name: z.string().trim().min(1).max(60),
  nickname: z.string().trim().max(60).nullable().optional(),
  inks: z.array(inkColorSchema).min(1).max(2),
  isDefault: z.boolean().optional(),
});

export const contactQrPayloadSchema = z.object({
  v: z.literal(1).default(1),
  name: z.string().trim().min(1).max(32),
  email: z.string().trim().toLowerCase().email().max(160).nullable().optional(),
  inks: z.array(inkColorSchema).max(2).optional().default([]),
  decks: z.array(contactQrDeckSchema).max(10).optional().default([]),
});

export type ContactQrPayload = z.infer<typeof contactQrPayloadSchema>;

function utf8ToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToUtf8(encoded: string): string {
  const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(`${padded}${"=".repeat(padLen)}`);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeContactQrPayload(input: z.input<typeof contactQrPayloadSchema>): string {
  const parsed = contactQrPayloadSchema.parse(input);
  return utf8ToBase64Url(JSON.stringify(parsed));
}

export function buildContactQrUrl(
  origin: string,
  input: z.input<typeof contactQrPayloadSchema>,
): string {
  const encoded = encodeContactQrPayload(input);
  const cleanOrigin = origin.replace(/\/+$/, "");
  return `${cleanOrigin}/?addContact=${encodeURIComponent(encoded)}`;
}

/**
 * Parses a scanned QR string or pasted contact share link into a validated ContactQrPayload.
 * Supports full URLs (`https://.../?addContact=...`), query fragments (`addContact=...`),
 * raw base64url strings, or raw JSON objects.
 */
export function parseContactQrInput(raw: string): ContactQrPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let candidate = trimmed;

  // Extract addContact=... from full URLs, relative URLs, or bare query strings
  const paramMatch = trimmed.match(/(?:[?&]|^)addContact=([^&\s#]+)/);
  if (paramMatch?.[1]) {
    candidate = decodeURIComponent(paramMatch[1]).trim();
  }

  let parsedJson: unknown;
  if (candidate.startsWith("{")) {
    try {
      parsedJson = JSON.parse(candidate);
    } catch {
      return null;
    }
  } else {
    try {
      parsedJson = JSON.parse(base64UrlToUtf8(candidate));
    } catch {
      return null;
    }
  }

  const result = contactQrPayloadSchema.safeParse(parsedJson);
  return result.success ? result.data : null;
}
