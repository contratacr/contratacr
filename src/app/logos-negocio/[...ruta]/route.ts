import { fileBucket } from "@/lib/files";
import { LOGO_BUCKET, LOGO_PATH } from "@/lib/files/logos";
import { despuesDeResponder } from "@/lib/after-response";
import { createAdminClient } from "@/lib/supabase/admin";

// A business's logo, public (docs/infra/archivos-r2.md). Outside /api and with an extension on purpose: the middleware does
// not run, so a page full of logos asks nothing about the session. The name is the hash of the file, so it never changes.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const none = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
function edge(): Cache | null { try { return (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default ?? null; } catch { return null; } }

export async function GET(req: Request, { params }: { params: Promise<{ ruta: string[] }> }) {
  const path = (await params).ruta.join("/");
  if (!LOGO_PATH.test(path)) return none(404);
  const cache = edge(), key = new Request(new URL(`/logos-negocio/${path}`, req.url));
  const kept = await cache?.match(key).catch(() => undefined);
  if (kept) return new Response(kept.body, { headers: kept.headers });
  try {
    const { data, error } = await fileBucket(createAdminClient(), LOGO_BUCKET).download(path);
    if (!data) return none(error && !/not.?found/i.test(error.message) ? 503 : 404);
    const headers = {
      "Content-Type": path.endsWith(".png") ? "image/png" : "image/webp", "Content-Length": String(data.size), "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'", "Cache-Control": "public, max-age=604800, immutable",
    };
    const bytes = await data.arrayBuffer();
    if (cache) despuesDeResponder(cache.put(key, new Response(bytes, { headers })), "logo cache");
    return new Response(bytes, { headers });
  } catch { return none(503); }
}
