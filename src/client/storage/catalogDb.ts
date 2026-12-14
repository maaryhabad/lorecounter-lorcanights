import { type DBSchema, openDB } from "idb";
import seedCatalog from "../../data/seed-catalog.json";
import type { CatalogCard, MatchState } from "../../domain/types.ts";

interface LorcanightsDB extends DBSchema {
  meta: {
    key: string;
    value: { key: string; etag?: string; version?: string; updatedAt: string };
  };
  catalog: {
    key: string;
    value: CatalogCard;
  };
  activeMatch: {
    key: string;
    value: MatchState;
  };
}

const DB_NAME = "lorcanights-lorecounter";
const DB_VERSION = 1;

async function getDb() {
  if (typeof indexedDB === "undefined") {
    return null;
  }
  return openDB<LorcanightsDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("catalog")) {
        db.createObjectStore("catalog", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("activeMatch")) {
        db.createObjectStore("activeMatch");
      }
    },
  });
}

export function getBundledSeedCatalog(): CatalogCard[] {
  return seedCatalog as CatalogCard[];
}

export async function loadCachedCatalog(): Promise<CatalogCard[]> {
  try {
    const db = await getDb();
    if (!db) return getBundledSeedCatalog();
    const cached = await db.getAll("catalog");
    if (cached.length > 0) {
      return cached;
    }
    const bundled = getBundledSeedCatalog();
    await saveCatalogToCache(bundled, "bundled-seed");
    return bundled;
  } catch {
    return getBundledSeedCatalog();
  }
}

export async function saveCatalogToCache(
  cards: CatalogCard[],
  version?: string,
  etag?: string,
): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    const tx = db.transaction(["catalog", "meta"], "readwrite");
    const store = tx.objectStore("catalog");
    await store.clear();
    for (const card of cards) {
      await store.put(card);
    }
    await tx.objectStore("meta").put({
      key: "catalog",
      etag,
      version,
      updatedAt: new Date().toISOString(),
    });
    await tx.done;
  } catch {
    // Graceful fallback if IndexedDB quota/privacy mode blocks writes
  }
}

export async function syncCatalogFromApi(): Promise<CatalogCard[] | null> {
  try {
    const db = await getDb();
    const meta = db ? await db.get("meta", "catalog") : undefined;
    const headers: Record<string, string> = {};
    if (meta?.etag) {
      headers["If-None-Match"] = meta.etag;
    }

    const res = await fetch("/api/catalog", { headers });
    if (res.status === 304) {
      return null;
    }
    if (!res.ok) {
      return null;
    }
    const payload = (await res.json()) as { version?: string; cards?: CatalogCard[] };
    if (!payload.cards || payload.cards.length === 0) {
      return null;
    }
    const etag = res.headers.get("etag") ?? undefined;
    await saveCatalogToCache(payload.cards, payload.version, etag);
    return payload.cards;
  } catch {
    // Offline mode: quietly keep local IndexedDB / bundled catalog
    return null;
  }
}

export async function saveActiveMatch(match: MatchState | null): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    if (match === null) {
      await db.delete("activeMatch", "current");
    } else {
      await db.put("activeMatch", match, "current");
    }
  } catch {
    // Ignore storage failures in restricted browsers
  }
}

export async function loadActiveMatch(): Promise<MatchState | null> {
  try {
    const db = await getDb();
    if (!db) return null;
    const saved = await db.get("activeMatch", "current");
    return saved ?? null;
  } catch {
    return null;
  }
}
