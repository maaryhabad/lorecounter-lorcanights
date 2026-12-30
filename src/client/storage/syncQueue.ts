import { type DBSchema, openDB } from "idb";
import type { SaveGroupMatchInput } from "../../domain/realtime.ts";

interface SyncQueueItem {
  id: string;
  groupCodeOrId: string;
  payload: SaveGroupMatchInput;
  queuedAt: string;
}

interface SyncDB extends DBSchema {
  pendingMatches: {
    key: string;
    value: SyncQueueItem;
  };
}

const SYNC_DB_NAME = "lorcanights-sync-queue";
const GROUP_CODES_STORAGE_KEY = "lorcanights.savedGroupCodes";

async function getSyncDb() {
  if (typeof indexedDB === "undefined") return null;
  return openDB<SyncDB>(SYNC_DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("pendingMatches")) {
        db.createObjectStore("pendingMatches", { keyPath: "id" });
      }
    },
  });
}

export function loadSavedGroupCodes(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GROUP_CODES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function rememberGroupCode(inviteCode: string): string[] {
  const normalized = inviteCode.trim().toUpperCase();
  const current = loadSavedGroupCodes();
  const next = [normalized, ...current.filter((c) => c !== normalized)].slice(0, 20);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(GROUP_CODES_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function forgetGroupCode(inviteCode: string): string[] {
  const normalized = inviteCode.trim().toUpperCase();
  const current = loadSavedGroupCodes();
  const next = current.filter((c) => c !== normalized);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(GROUP_CODES_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export async function getPendingSyncCount(): Promise<number> {
  try {
    const db = await getSyncDb();
    if (!db) return 0;
    return await db.count("pendingMatches");
  } catch {
    return 0;
  }
}

export async function saveOrQueueGroupMatch(
  groupCodeOrId: string,
  payload: SaveGroupMatchInput,
): Promise<{ synced: boolean; queued: boolean }> {
  try {
    const res = await fetch(`/api/groups/${encodeURIComponent(groupCodeOrId)}/matches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      return { synced: true, queued: false };
    }
  } catch {
    // Offline or network error -> enqueue in IndexedDB
  }

  try {
    const db = await getSyncDb();
    if (db) {
      await db.put("pendingMatches", {
        id: payload.id,
        groupCodeOrId,
        payload,
        queuedAt: new Date().toISOString(),
      });
      return { synced: false, queued: true };
    }
  } catch {
    // ignore
  }

  return { synced: false, queued: false };
}

export async function flushPendingMatches(): Promise<{ flushed: number; remaining: number }> {
  try {
    const db = await getSyncDb();
    if (!db) return { flushed: 0, remaining: 0 };
    const items = await db.getAll("pendingMatches");
    let flushed = 0;

    for (const item of items) {
      try {
        const res = await fetch(`/api/groups/${encodeURIComponent(item.groupCodeOrId)}/matches`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item.payload),
        });
        if (res.ok || res.status === 404 || res.status === 400) {
          await db.delete("pendingMatches", item.id);
          if (res.ok) flushed += 1;
        }
      } catch {
        // Still offline -> keep in queue
      }
    }

    const remaining = await db.count("pendingMatches");
    return { flushed, remaining };
  } catch {
    return { flushed: 0, remaining: 0 };
  }
}
