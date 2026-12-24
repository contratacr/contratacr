import { usesLocalProNodeCache } from "@/lib/cache/local-pro-runtime";
import "server-only";
import { revalidateTag } from "next/cache";
import { cleanCache } from "@/lib/edge-cache/clean-cache";
import { buildApprovedCatalog, type ApprovedCatalog } from "./approved-catalog";
import { requestStore } from "@/lib/edge-cache/gone-marks";

/** Built while Supabase failed in this request (a 503 "schema cache" sends it to the reduced query): never published. */
async function buildClean(): Promise<{ catalog: ApprovedCatalog; clean: boolean }> {
  const before = requestStore()?.failCount ?? 0;
  const catalog = await buildApprovedCatalog();
  return { catalog, clean: (requestStore()?.failCount ?? 0) === before };
}
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { refreshAreas } from "@/lib/data-d1";

// Only public catalogue data. Separate projects even when they share an R2 bucket.
// No module-scoped promises: Workers must not await another request's I/O.
// The database is read again every 15 minutes at most (it was 20 s: three table reads each time, 2026-12-22). Nobody waits
// for that to see an edit: every admin change publishes a new snapshot (refreshApprovedCatalog); the period only covers
// changes made outside the panel, such as a migration.
const TTL_MS = 15 * 60_000;
/** After a refresh that could not be trusted or saved, the next visit checks again soon. */
const RETRY_TTL_MS = 20_000;
type Snapshot = { catalog: ApprovedCatalog; expiresAt: number };
type Stored = { etag: string; json(): Promise<Snapshot> };
type Bucket = {
  get(key: string): Promise<Stored | null>;
  put(key: string, value: string, options: { onlyIf: { etagMatches: string } | { etagDoesNotMatch: string } }): Promise<unknown | null>;
  delete(key: string): Promise<unknown>;
};
const LOCAL_TAG = "approved-public-catalog";
// Node's data cache is shared by route and server-component bundles. In
// Cloudflare we use explicit R2 publication because tag cache is not configured.
const localCatalog = cleanCache(async (project: string) => {
  void project;
  return buildApprovedCatalog();
}, ["approved-public-catalog-v1"], { revalidate: TTL_MS / 1000, tags: [LOCAL_TAG] });

const snapshotKey = () => `public-catalog/v1/${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname}.json`;

type Platform = { r2: Bucket | null; waitUntil: ((promise: Promise<unknown>) => void) | null };
async function platform(): Promise<Platform> {
  if (usesLocalProNodeCache(process.env.NODE_ENV, process.env.NEXT_PUBLIC_SUPABASE_URL)) return { r2: null, waitUntil: null };
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const context = await getCloudflareContext({ async: true });
    const ctx = context.ctx as { waitUntil?: (promise: Promise<unknown>) => void } | undefined;
    return {
      r2: (context.env as { NEXT_INC_CACHE_R2_BUCKET?: Bucket }).NEXT_INC_CACHE_R2_BUCKET ?? null,
      waitUntil: ctx?.waitUntil ? ctx.waitUntil.bind(ctx) : null,
    };
  } catch {
    return { r2: null, waitUntil: null }; // Node development and tests use completed values, never shared I/O.
  }
}
// Instant load (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): every page's root layout reads this catalogue, and
// once the 20 s snapshot expired each request waited for the database before its first byte (about 4 s on test while
// its database was down). Now an expired snapshot is served at once and refreshed after the response (waitUntil);
// only a request with no snapshot at all waits, and the layout bounds that wait. One refresh per isolate at a time
// (a timestamp, never a pending promise: Workers must not await another request's I/O).
const REFRESH_GAP_MS = 10_000;
let lastBackgroundRefresh = 0;
function valid(value: Snapshot | null): value is Snapshot {
  return !!value && Number.isFinite(value.expiresAt) && Array.isArray(value.catalog?.categories)
    && Array.isArray(value.catalog?.groups) && Array.isArray(value.catalog?.categoryFlags);
}

export async function getApprovedCatalog({ refresh = false } = {}): Promise<ApprovedCatalog> {
  const { r2, waitUntil } = await platform();
  const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname;
  const key = snapshotKey();
  if (!r2) {
    if (refresh) revalidateTag(LOCAL_TAG, { expire: 0 });
    return localCatalog(project);
  }
  let previous: Stored | null = null;
  if (r2) {
    try {
      previous = await withPromiseTimeout(r2.get(key), 1500, "catalog-cache-read-timeout");
      const snapshot = previous ? await previous.json() : null;
      if (!refresh && valid(snapshot) && snapshot.expiresAt > Date.now()) return snapshot.catalog;
      if (!refresh && valid(snapshot) && waitUntil) {
        if (Date.now() - lastBackgroundRefresh > REFRESH_GAP_MS) {
          lastBackgroundRefresh = Date.now();
          const etag = previous!.etag;
          waitUntil((async () => {
            const { catalog, clean } = await buildClean();
            if (!clean) return;
            await r2.put(key, JSON.stringify({ catalog, expiresAt: Date.now() + TTL_MS }), { onlyIf: { etagMatches: etag } });
          })().catch(() => undefined));
        }
        return snapshot.catalog;
      }
    } catch { /* A cache outage must not prevent a fresh database read. */ }
  }

  const { catalog, clean } = await buildClean();
  const snapshot = { catalog, expiresAt: Date.now() + (clean ? TTL_MS : RETRY_TTL_MS) };
  if (clean || refresh) {
    try {
      // A refresh that started before an admin edit must not overwrite its result.
      const written = await withPromiseTimeout(r2.put(key, JSON.stringify(snapshot), {
        onlyIf: previous ? { etagMatches: previous.etag } : { etagDoesNotMatch: "*" },
      }), 1500, "catalog-cache-write-timeout");
      if (!written && refresh) {
        // Another writer won. Re-read the database against the new version,
        // rather than accepting a potentially older public request's snapshot.
        const latest = await r2.get(key);
        const fresh = await buildClean();
        const saved = await r2.put(key, JSON.stringify({ catalog: fresh.catalog, expiresAt: Date.now() + (fresh.clean ? TTL_MS : RETRY_TTL_MS) }), {
          onlyIf: latest ? { etagMatches: latest.etag } : { etagDoesNotMatch: "*" },
        });
        // Lost twice: whoever won may have read before this edit. No snapshot is better than an old one.
        if (!saved) await r2.delete(key);
        return fresh.catalog;
      }
    } catch (error) {
      if (refresh) throw error; // The admin wrapper reports a failed publication.
    }
  }
  return catalog;
}

export async function refreshApprovedCatalog(): Promise<void> {
  await refreshAreas("catalogo"); // the D1 copy first: the new snapshot may be built from it
  try {
    await withPromiseTimeout(getApprovedCatalog({ refresh: true }), 5000, "catalog-refresh-timeout");
  } catch (error) {
    // The edit is already persisted. Do not report it as failed (which invites
    // duplicate writes/notifications). Without its snapshot the next visit reads the database.
    console.error("[categories] catalogue edit saved but cache refresh failed", error instanceof Error ? error.message : error);
    const { r2 } = await platform();
    if (r2) await withPromiseTimeout(r2.delete(snapshotKey()), 3000, "catalog-snapshot-delete-timeout")
      .catch(() => console.error("[categories] the old catalogue snapshot could not be removed"));
  }
}
