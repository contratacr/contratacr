export type CachedNotification = {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  created_at: string;
  data?: { link?: string; project_id?: string | null; project_created_at?: string | null } | null;
};

const NOTIFICATIONS_CACHE_PREFIX = "ccr:notifications:";

const memory = new Map<string, { raw: string; items: CachedNotification[] }>();
const CACHE_EVENT = "ccr:notifications-cache-changed";

export function subscribeNotificationsCache(listener: () => void) {
  window.addEventListener(CACHE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => { window.removeEventListener(CACHE_EVENT, listener); window.removeEventListener("storage", listener); };
}

/** One row per notice, and one per conversation (the newest comes first), also for what was saved before migration 806. */
export function uniqueNotifications<T extends { id: string; type?: string; data?: Record<string, unknown> | null }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const chat = item.type === "direct_message" ? item.data?.conversation_id : null;
    const keys = typeof chat === "string" ? [item.id, `chat:${chat}`] : [item.id];
    if (keys.some((key) => seen.has(key))) return false;
    for (const key of keys) seen.add(key);
    return true;
  });
}

export function readCachedNotifications(userId: string | undefined): CachedNotification[] | null {
  if (!userId || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${NOTIFICATIONS_CACHE_PREFIX}${userId}`);
    if (raw === null) { memory.delete(userId); return null; }
    const existing = memory.get(userId);
    if (existing?.raw === raw) return existing.items;
    const items = uniqueNotifications(JSON.parse(raw) as CachedNotification[]);
    memory.set(userId, { raw, items });
    return items;
  } catch {
    return null;
  }
}

export function cacheNotifications(userId: string | undefined, items: CachedNotification[]) {
  if (!userId || typeof window === "undefined") return;
  try {
    const saved = items.slice(0, 100);
    const raw = JSON.stringify(saved);
    memory.set(userId, { raw, items: saved });
    window.localStorage.setItem(`${NOTIFICATIONS_CACHE_PREFIX}${userId}`, raw);
    window.dispatchEvent(new Event(CACHE_EVENT));
  } catch {
    // Storage is an optimization; notifications still load from Supabase.
  }
}
