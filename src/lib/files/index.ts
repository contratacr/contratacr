import type { SupabaseClient } from "@supabase/supabase-js";
import { mirroredBucket, serveStored, switchesOf, type FileBucket, type MirroredBucket, type R2Files, type ServeOptions } from "./mirror";

// Server only. Every file of the site goes through fileBucket(db, bucket) instead of db.storage.from(bucket).
// docs/infra/archivos-r2.md: FILES_R2_WRITE and FILES_R2_READ (lists of buckets, empty by default) and the ARCHIVOS binding.

const switches = (bucket: string) => switchesOf({ FILES_R2_WRITE: process.env.FILES_R2_WRITE, FILES_R2_READ: process.env.FILES_R2_READ }, bucket);
/** Files of this bucket are read from R2, and its private links point to the site's own routes. */
export const readsFromR2 = (bucket: string) => switches(bucket).read;

async function binding(): Promise<R2Files | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().env as { ARCHIVOS?: R2Files }).ARCHIVOS ?? null;
  } catch { return null; }
}
/** Looked up on the first use, so that asking for a bucket stays synchronous like db.storage.from(). */
function lazyBinding(): R2Files {
  let found: Promise<R2Files | null> | undefined;
  const r2 = async () => { const b = await (found ??= binding()); if (!b) throw new Error("R2 binding missing"); return b; };
  return {
    put: async (...a) => (await r2()).put(...a), get: async (...a) => (await r2()).get(...a),
    head: async (...a) => (await r2()).head(...a), delete: async (...a) => (await r2()).delete(...a),
  };
}
const mirror = (bucket: string, read: boolean) => ({
  r2: lazyBinding(), host: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname, bucket, read,
  // Never the path: it carries ids of people.
  warn: (step: string, error: unknown) => console.error(`[files] ${bucket} ${step}`, error instanceof Error ? error.message : "failed"),
});

type Db = Pick<SupabaseClient, "storage">;
export function fileBucket(db: Db, bucket: string): MirroredBucket {
  const primary = db.storage.from(bucket) as unknown as FileBucket, { copy, read } = switches(bucket);
  return copy ? mirroredBucket(primary, mirror(bucket, read)) : primary as unknown as MirroredBucket;
}
/** Answers a request with a file. The caller has already checked that this person may read it. */
export const serveFile = (db: Db, bucket: string, options: ServeOptions) =>
  serveStored(db.storage.from(bucket) as unknown as FileBucket, mirror(bucket, readsFromR2(bucket)), options);
