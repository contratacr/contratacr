import { leerRango } from "@/lib/direct-chat/voz";

// One place for the files of Supabase Storage while they move to Cloudflare R2 (docs/infra/archivos-r2.md).
// Supabase stays complete: every upload goes there first and R2 receives a copy; reads come from R2 and fall back to
// Supabase. Everything is per bucket and off by default. No I/O of its own here: index.ts brings the environment.

export type FileBody = Uint8Array | ArrayBuffer | Blob;
export type UploadOptions = { contentType?: string; upsert?: boolean; cacheControl?: string };
export type FileError = { message: string; statusCode?: string };
/** The part of `supabase.storage.from(bucket)` that the site uses. */
export type FileBucket = {
  upload(path: string, body: FileBody, options?: UploadOptions): PromiseLike<{ data?: unknown; error: FileError | null }>;
  download(path: string): PromiseLike<{ data: Blob | null; error: FileError | null }>;
  remove(paths: string[]): PromiseLike<{ data?: unknown; error: FileError | null }>;
  createSignedUrl(path: string, seconds: number): PromiseLike<{ data: { signedUrl: string } | null; error: FileError | null }>;
  createSignedUrls(paths: string[], seconds: number): PromiseLike<{ data: { path: string | null; signedUrl: string }[] | null; error: FileError | null }>;
};
export type R2Object = { size: number; body?: ReadableStream; arrayBuffer?(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } };
/** The part of the Workers R2 binding that the site uses. */
export type R2Files = {
  put(key: string, value: Uint8Array, options: { httpMetadata: { contentType: string; cacheControl: string } }): Promise<unknown>;
  get(key: string, options?: { range?: { offset: number; length: number } }): Promise<R2Object | null>;
  head(key: string): Promise<R2Object | null>;
  delete(keys: string | string[]): Promise<void>;
};

/** Names between commas; `todos` is every bucket, and `-name` leaves one out: "todos,-professional-cvs". */
const has = (list: string | undefined, bucket: string) => {
  const names = (list ?? "").split(",").map((name) => name.trim());
  return !names.includes(`-${bucket}`) && (names.includes(bucket) || names.includes("todos"));
};
/** `copy`: uploads and deletions also go to R2. `read`: files come from R2. Reading implies copying. */
export function switchesOf(env: { FILES_R2_WRITE?: string; FILES_R2_READ?: string }, bucket: string) {
  const read = has(env.FILES_R2_READ, bucket);
  return { read, copy: read || has(env.FILES_R2_WRITE, bucket) };
}

/** `<project host>/<bucket>/<path>`: the host keeps the files of two projects apart even if they shared a bucket. */
export function r2FileKey(host: string, bucket: string, path: string) {
  if (!/^[a-z0-9.-]+$/i.test(host) || !/^[a-z0-9-]+$/.test(bucket) || !path || path.startsWith("/") || path.split("/").includes("..")) throw new Error("invalid file key");
  return `${host}/${bucket}/${path}`;
}

/** R2 may be slow or down: it never keeps a person waiting longer than this. */
export const R2_TIMEOUT_MS = 6_000;
export async function within<T>(work: Promise<T>, ms = R2_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("R2 timeout")), ms); })]);
  } finally { clearTimeout(timer); }
}

const bytesOf = async (body: FileBody) => body instanceof Uint8Array ? body : new Uint8Array(body instanceof Blob ? await body.arrayBuffer() : body);
type Mirror = { r2: R2Files | null; host: string; bucket: string; read: boolean; warn?: (step: string, error: unknown) => void };
const missing = new Error("R2 binding missing");
/** With reading on, this file is only in Supabase: the copy was not made, or did not arrive. It is answered all the same. */
const onlyThere = new Error("only in Supabase");

/** `strict` (closing an account): Supabase is not touched until R2 is clean, because its list of files drives the retry. */
export type MirroredBucket = Omit<FileBucket, "download" | "remove"> & {
  download(path: string): Promise<{ data: Blob | null; error: FileError | null }>;
  remove(paths: string[], options?: { strict?: boolean }): Promise<{ error: FileError | null }>;
};

export function mirroredBucket(primary: FileBucket, { r2, host, bucket, read, warn = () => {} }: Mirror): MirroredBucket {
  const key = (path: string) => r2FileKey(host, bucket, path);
  const clean = async (paths: string[]) => {
    if (!r2) throw missing;
    for (let i = 0; i < paths.length; i += 1000) await within(r2.delete(paths.slice(i, i + 1000).map(key)));
  };
  return {
    async upload(path, body, options) {
      const stored = await primary.upload(path, body, options);
      if (stored.error) return stored;
      try {
        if (!r2) throw missing;
        await within(r2.put(key(path), await bytesOf(body), { httpMetadata: { contentType: options?.contentType ?? "application/octet-stream", cacheControl: "private, no-store" } }));
      } catch (error) {
        warn("copy", error);
        // An overwritten file must not leave its old version answering from R2.
        if (options?.upsert) await clean([path]).catch((e) => warn("stale copy", e));
      }
      return stored;
    },
    async download(path) {
      if (read) {
        try {
          if (!r2) throw missing;
          const kept = await within((async () => {
            const found = await r2.get(key(path));
            return found ? { type: found.httpMetadata?.contentType ?? "", bytes: await found.arrayBuffer!() } : null;
          })());
          if (kept) return { data: new Blob([kept.bytes], { type: kept.type }), error: null };
        } catch (error) { warn("read", error); return primary.download(path); }
      }
      const there = await primary.download(path);
      if (read && there.data) warn("read", onlyThere);
      return there;
    },
    async remove(paths, { strict = false } = {}) {
      if (!paths.length) return { error: null };
      let failed: FileError | null = null;
      try { await clean(paths).catch(() => clean(paths)); } catch (error) {
        warn("delete", error);
        failed = { message: "R2 copy not deleted" };
        if (strict) return { error: failed };
      }
      const { error } = await primary.remove(paths);
      return { error: error ?? failed };
    },
    createSignedUrl: (path, seconds) => primary.createSignedUrl(path, seconds),
    createSignedUrls: (paths, seconds) => primary.createSignedUrls(paths, seconds),
  };
}

export type ServeOptions = { path: string; request: Request; cacheControl: string; name?: string };
/** What a browser may show in place; anything else is downloaded without being interpreted. */
const SHOWN = /^(?:image\/(?:jpeg|png|webp|gif|avif|heic|heif)|application\/pdf|audio\/(?:webm|ogg|mp4|mpeg))$/;
const fileName = (path: string, name?: string) => (name ?? path.slice(path.lastIndexOf("/") + 1)).normalize("NFKD").replace(/[^\w.-]+/g, "-").slice(-100) || "archivo";

function headersOf(type: string, { path, cacheControl, name }: ServeOptions, etag: string) {
  const base = type.split(";")[0].trim().toLowerCase(), shown = SHOWN.test(base);
  return new Headers({
    "Content-Type": shown ? base : "application/octet-stream",
    "Content-Disposition": `${shown ? "inline" : "attachment"}; filename="${fileName(path, name)}"`,
    "Content-Security-Policy": "sandbox; default-src 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, noarchive", "Referrer-Policy": "no-referrer",
    "Cache-Control": cacheControl, "Accept-Ranges": "bytes", ETag: etag,
  });
}

/** The bytes of a file whose reader was ALREADY checked. Null when it is in neither store. */
export async function serveStored(primary: Pick<FileBucket, "download">, { r2, host, bucket, read, warn = () => {} }: Mirror, options: ServeOptions): Promise<Response | null> {
  const { request, path } = options;
  const key = r2FileKey(host, bucket, path);
  // A path is never written twice with other bytes, so it is its own version.
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  const etag = `"${Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")}"`;
  const wanted = request.headers.get("range");
  const answer = (type: string, size: number, range: ReturnType<typeof leerRango>, body: BodyInit | null) => {
    const headers = headersOf(type, options, etag);
    if (range === "invalido") { headers.set("Content-Range", `bytes */${size}`); return new Response(null, { status: 416, headers }); }
    if (range) headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${size}`);
    headers.set("Content-Length", String(range ? range.length : size));
    return new Response(body, { status: range ? 206 : 200, headers });
  };
  if (!wanted && request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": options.cacheControl } });
  let tried = false;
  if (read) {
    try {
      if (!r2) throw missing;
      if (!wanted) {
        const found = await within(r2.get(key));
        if (found?.body) return answer(found.httpMetadata?.contentType ?? "", found.size, null, found.body);
      } else {
        const head = await within(r2.head(key));
        if (head) {
          const type = head.httpMetadata?.contentType ?? "", range = leerRango(wanted, head.size);
          if (range === "invalido") return answer(type, head.size, range, null);
          const found = await within(r2.get(key, range ? { range } : undefined));
          if (found?.body) return answer(type, head.size, range, found.body);
        }
      }
      tried = true;
    } catch (error) { warn("read", error); }
  }
  const { data } = await primary.download(path);
  if (!data) return null;
  if (tried) warn("read", onlyThere);
  const range = leerRango(wanted, data.size);
  return answer(data.type, data.size, range, range === "invalido" ? null : range ? data.slice(range.offset, range.offset + range.length) : data);
}
