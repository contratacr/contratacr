type CacheEntry<T> = {
  data?: T;
  promise?: Promise<T>;
  updatedAt?: number;
};

const cache = new Map<string, CacheEntry<unknown>>();
// Components painting from the cache subscribe per key; every write (a refresh
// landing, an optimistic edit, a notification-driven prefetch) tells them.
const listeners = new Map<string, Set<(data: unknown) => void>>();
const STORAGE_PREFIX = "ccr:dashboard-cache:";
const STORAGE_VERSION = 1;
const STORAGE_TTL_MS = 5 * 60 * 1000;
// «Carga una vez por sesión» (docs/diseno/reglas.md §12): las claves que empiezan
// así son datos de la sesión (contadores, catálogos, opciones de filtros). No
// vencen a los cinco minutos: se pintan siempre desde aquí y se revalidan en
// segundo plano (ver src/lib/use-dato-de-sesion.ts). Sin esto, pasado el plazo
// el contador volvía a cero y el esqueleto reaparecía.
export const SESSION_KEY_PREFIX = "sesion:";

type StoredCacheEntry<T> = {
  version: number;
  updatedAt: number;
  data: T;
};

function storageKey(key: string) {
  return `${STORAGE_PREFIX}${key}`;
}

function canUseSessionStorage() {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function readStoredCache<T>(key: string): CacheEntry<T> | null {
  if (!canUseSessionStorage()) return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredCacheEntry<T>;
    if (parsed.version !== STORAGE_VERSION || !parsed.updatedAt || !("data" in parsed)) {
      window.sessionStorage.removeItem(storageKey(key));
      return null;
    }
    // Mi panel's own record too: it paints from here and is always read again behind (mi-panel.tsx), so five minutes away
    // from the panel must not bring its loading frame back (owner 2026-12-22).
    if (!key.startsWith(SESSION_KEY_PREFIX) && !key.startsWith("dashboard:bootstrap:") && Date.now() - parsed.updatedAt > STORAGE_TTL_MS) {
      window.sessionStorage.removeItem(storageKey(key));
      return null;
    }
    return { data: parsed.data, updatedAt: parsed.updatedAt };
  } catch {
    try { window.sessionStorage.removeItem(storageKey(key)); } catch {}
    return null;
  }
}

function writeStoredCache<T>(key: string, data: T, updatedAt: number) {
  if (!canUseSessionStorage()) return;
  try {
    const entry: StoredCacheEntry<T> = { version: STORAGE_VERSION, updatedAt, data };
    window.sessionStorage.setItem(storageKey(key), JSON.stringify(entry));
  } catch {
    // Storage can be disabled or full. Memory cache still keeps the app working.
  }
}

export function getDashboardCache<T>(key: string): T | null {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (entry && "data" in entry) return entry.data as T;
  const stored = readStoredCache<T>(key);
  if (!stored) return null;
  cache.set(key, stored);
  return stored.data as T;
}

/** Cuándo se guardó por última vez el valor de esta clave (0 si no hay). */
export function dashboardCacheUpdatedAt(key: string): number {
  if (getDashboardCache(key) === null) return 0;
  return (cache.get(key)?.updatedAt as number | undefined) ?? 0;
}

/** Deja el valor a la vista pero lo da por vencido: el próximo que lo mire lo
 *  vuelve a pedir (en silencio, sin esqueleto). */
export function expireDashboardCache(key: string) {
  const current = getDashboardCache(key);
  if (current === null) return;
  cache.set(key, { data: current, updatedAt: 0 });
  writeStoredCache(key, current, 1);
}

/** Guarda sin avisar a nadie: para sembrar, durante el render, el valor que
 *  vino del servidor con la página (avisar ahí actualizaría otros componentes
 *  en medio del render de este). */
export function seedDashboardCache<T>(key: string, data: T) {
  const updatedAt = Date.now();
  cache.set(key, { data, updatedAt });
  writeStoredCache(key, data, updatedAt);
}

function sameData(a: unknown, b: unknown) {
  if (a === b) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
}

export function setDashboardCache<T>(key: string, data: T) {
  const updatedAt = Date.now();
  const previous = cache.get(key) as CacheEntry<T> | undefined;
  // Mismo contenido: solo se renueva la fecha. Ni se avisa ni cambia la
  // referencia, así nadie vuelve a pintar (un número que «parpadea» al
  // confirmarse igual era justo esto).
  if (key.startsWith(SESSION_KEY_PREFIX) && previous && "data" in previous && sameData(previous.data, data)) {
    cache.set(key, { data: previous.data, updatedAt });
    writeStoredCache(key, previous.data, updatedAt);
    return;
  }
  cache.set(key, { data, updatedAt });
  writeStoredCache(key, data, updatedAt);
  listeners.get(key)?.forEach((listener) => listener(data));
}

export function subscribeDashboardCache<T>(key: string, listener: (data: T) => void) {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(listener as (data: unknown) => void);
  return () => {
    set?.delete(listener as (data: unknown) => void);
    if (set && set.size === 0) listeners.delete(key);
  };
}

/**
 * Olvida UNA entrada y avisa a quien la mira, para que vuelva a su esqueleto.
 * Se usa después de crear algo: lo guardado es la lista sin lo recién creado.
 */
export function olvidarDashboardCache(key: string) {
  cache.delete(key);
  if (canUseSessionStorage()) {
    try { window.sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`); } catch { /* sin storage no hay nada que borrar */ }
  }
  listeners.get(key)?.forEach((listener) => listener(null));
}

/** Discard affected directories after an admin edits an account. */
export function olvidarDashboardCachePrefix(prefix: string) {
  const keys = new Set([...cache.keys(), ...listeners.keys()].filter((key) => key.startsWith(prefix)));
  if (canUseSessionStorage()) {
    try {
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const stored = window.sessionStorage.key(i);
        if (stored?.startsWith(`${STORAGE_PREFIX}${prefix}`)) keys.add(stored.slice(STORAGE_PREFIX.length));
      }
    } catch { /* Memory invalidation still works without storage. */ }
  }
  keys.forEach(olvidarDashboardCache);
}

/** Forget every cached entry (memory and session storage). Run on sign-out so
 *  the next account in this tab never paints the previous one's data. */
export function clearDashboardCache() {
  cache.clear();
  if (!canUseSessionStorage()) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    // Storage can be disabled; the memory cache is already gone.
  }
}

export async function loadDashboardCache<T>(
  key: string,
  loader: () => Promise<T>,
  options: { force?: boolean } = {}
): Promise<T> {
  const existing = (cache.get(key) as CacheEntry<T> | undefined) ?? readStoredCache<T>(key) ?? undefined;
  if (existing && !cache.has(key)) cache.set(key, existing);
  if (!options.force) {
    if (existing && "data" in existing) return existing.data as T;
    if (existing?.promise) return existing.promise;
  }

  const promise: Promise<T> = loader()
    .then((data) => {
      // A newer refresh, local edit, or sign-out may have replaced this request.
      // Never let an older response overwrite the current account state.
      const current = cache.get(key) as CacheEntry<T> | undefined;
      if (current?.promise === promise) setDashboardCache(key, data);
      return data;
    })
    .catch((error) => {
      const current = cache.get(key) as CacheEntry<T> | undefined;
      if (current?.promise === promise) {
        if (current && "data" in current) {
          cache.set(key, { data: current.data, updatedAt: current.updatedAt });
        } else {
          cache.delete(key);
        }
      }
      throw error;
    });

  const nextEntry: CacheEntry<T> = { promise, updatedAt: existing?.updatedAt };
  if (existing && "data" in existing) nextEntry.data = existing.data;
  cache.set(key, nextEntry);
  return promise;
}

