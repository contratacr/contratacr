import type { SupabaseClient } from "@supabase/supabase-js";
import { serveFile } from "@/lib/files";

/** Kept only by this person's browser, which asks again (and is checked again) every time before using it. */
const PRIVATE = "private, no-cache";
export const noFile = (status: number) => new Response(null, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });

/** Checks and then serves. "Not yours" and "does not exist" give the same answer. */
export async function privateFile(db: SupabaseClient, bucket: string, request: Request, may: (path: string) => Promise<boolean>): Promise<Response> {
  const path = new URL(request.url).searchParams.get("ruta") ?? "";
  try {
    if (!(await may(path))) return noFile(404);
    // Files uploaded with a readable name carry "<time>-<id>-" before it.
    const name = path.slice(path.lastIndexOf("/") + 1).replace(/^\d{13}-[0-9a-f-]{36}-/, "");
    return (await serveFile(db, bucket, { path, request, cacheControl: PRIVATE, name })) ?? noFile(404);
  } catch {
    return noFile(503);
  }
}
