import { z } from "zod";
import { getApiAdmin } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { refuseClosed } from "@/lib/session/closed";
import { enforceRateLimitKey } from "@/lib/rate-limit";
import { proSameOrigin } from "@/lib/pro/route-common";
import { dirFail, dirOk } from "@/lib/directory/public-route";
import { hotlinked } from "@/lib/directory/photo-hotlink";
import { photoDbError } from "@/lib/directory/place-photos-server";
import { borrarArchivosDeFoto, lugarDeFotos } from "@/lib/reviews/fotos-servidor";
import { refrescarFicha } from "@/lib/reviews/contar-resena";

// One photo of the review of a professional (migration 940).
//  GET ?s=320|800|1600: whether it may be seen is asked every time. Approved, in a review that is public: anybody. Otherwise only whoever uploaded it and the team.
//      It is only kept in the browser that asked for it, for a few minutes: a review that is hidden takes its photos with it at once, also by their address.
//  DELETE: whoever uploaded it takes it away, with its files.
const idSchema = z.string().uuid();
type Objeto = { path1600: string; path800: string; path320: string; store: string; public: boolean };

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const nada = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (!idSchema.safeParse(id).success) return nada(404);
  if (hotlinked(req)) return nada(403);
  const s = new URL(req.url).searchParams.get("s"), size = s === "320" || s === "1600" ? s : "800";
  const db = createAdminClient(), ask = (more: Record<string, unknown>) => db.rpc("review_photo_object", { p_id: id, ...more });
  let found = await ask({});
  if (!found.error && !found.data) {
    const user = await knownPerson(await createClient());
    if (user) found = await ask({ p_viewer: user.id });
    if (user && !found.error && !found.data && (await getApiAdmin())) found = await ask({ p_staff: true });
  }
  if (found.error) return nada(["PGRST202", "42883"].includes(found.error.code) ? 404 : 503);
  const photo = found.data as Objeto | null;
  if (!photo) return nada(404);
  const path = photo[`path${size}`];
  const store = await lugarDeFotos(photo.store);
  if (!store) return nada(503);
  let file;
  try { file = await store.get(path); } catch { return nada(503); }
  if (!file) return nada(404);
  return new Response(file.bytes as Uint8Array<ArrayBuffer>, { headers: {
    "Content-Type": path.endsWith(".jpg") ? "image/jpeg" : "image/webp", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'",
    "X-Robots-Tag": "noindex", "Cache-Control": photo.public ? "private, max-age=300" : "private, no-store",
  } });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!proSameOrigin(req)) return dirFail(403, "origin", "Origen no autorizado.");
  const { id } = await params;
  const user = await knownPerson(await createClient());
  if (!user) return dirFail(401, "login");
  const closed = await refuseClosed(user, req);
  if (closed) return closed;
  if (!idSchema.safeParse(id).success) return dirFail(404, "not_found");
  const limited = await enforceRateLimitKey(`review-photo-remove:${user.id}`, 40, 60_000);
  if (limited) return limited;
  const db = createAdminClient(), gone = await db.rpc("review_photo_remove", { p_actor: user.id, p_id: id });
  if (gone.error) return photoDbError(gone.error);
  const { store, paths, professionalId } = gone.data as { store: string; paths: string[]; professionalId: string };
  await borrarArchivosDeFoto(store, paths);
  const { data } = await db.from("professionals").select("slug").eq("id", professionalId).maybeSingle();
  await refrescarFicha((data as { slug?: string } | null)?.slug);
  return dirOk({ ok: true });
}
