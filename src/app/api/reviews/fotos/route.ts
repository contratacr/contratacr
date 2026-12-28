import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { refuseClosed } from "@/lib/session/closed";
import { restriccion } from "@/lib/moderation/restriccion";
import { mensajeDeError } from "@/lib/api-errors";
import { areaWasFirst, settleArea } from "@/lib/data-d1";
import { enforceRateLimitKey } from "@/lib/rate-limit";
import { ProBodyError, proBoundedForm, proSameOrigin } from "@/lib/pro/route-common";
import { dirFail, dirOk } from "@/lib/directory/public-route";
import { photoDbError } from "@/lib/directory/place-photos-server";
import { PLACE_PHOTO_DAILY_LIMIT } from "@/lib/directory/place-photos";
import { PHOTO_MAX_BYTES, derivedUuid, photoRejectText, type PhotoVariant } from "@/lib/directory/photo-pipeline";
import { clientVariantsOf } from "@/lib/directory/client-variants";
import { surelyRefused } from "@/lib/files/leftover";
import { keepPhoto, readyPhoto } from "@/lib/directory/photo-keep";

// A photo for the review that whoever asks wrote about a professional (migration 940). The same image, sizes, store and limit of the day as the photos of a
// business (/api/lugar/[slug]/fotos). It waits until the team approves it (/api/admin/reviews/fotos).
//  POST multipart {file, v800, v320, uploadId, professionalId}. There is one review for each person and professional, so nobody names a review: another account has none here.
const fieldsSchema = z.object({ uploadId: z.string().uuid(), professionalId: z.string().uuid() }).strict();

export async function POST(req: Request) {
  if (!proSameOrigin(req)) return dirFail(403, "origin", "Origen no autorizado.");
  const locale = req.headers.get("accept-language")?.toLowerCase().startsWith("en") ? "en" : "es";
  const user = await knownPerson(await createClient());
  if (!user) return dirFail(401, "login");
  const closed = await refuseClosed(user, req);
  if (closed) return closed;

  let form: FormData;
  try {
    form = await proBoundedForm(req, { maxBytes: PHOTO_MAX_BYTES + 4 * 1024 * 1024 + 65_536, maxFiles: 3, fields: ["file", "v800", "v320", "uploadId", "professionalId"], maxFileBytes: PHOTO_MAX_BYTES });
  } catch (e) {
    const status = e instanceof ProBodyError ? e.status : 400;
    return dirFail(status, status === 413 ? "too_large" : "invalid", status === 413 ? photoRejectText("too_large", locale) : "Revise la foto.");
  }
  const file = form.get("file"), fields = fieldsSchema.safeParse({ uploadId: form.get("uploadId"), professionalId: form.get("professionalId") });
  if (!(file instanceof Blob) || !fields.success) return dirFail(400, "invalid", "Revise la foto.");
  const { uploadId, professionalId } = fields.data;

  const db = createAdminClient();
  const negada = await restriccion(db, user.id);
  if (negada) return dirFail(negada.status, "restricted", mensajeDeError(req, negada));
  // A review that D1 saved first gets to the database before its photos.
  if (areaWasFirst("votos") && !(await settleArea("votos", [user.id]))) return dirFail(503, "unavailable");
  // Asked before the image is worked on; the database decides again when it is recorded.
  const review = await db.from("reviews").select("id").eq("client_id", user.id).eq("professional_id", professionalId).eq("moderation_status", "published").maybeSingle();
  if (review.error) return dirFail(503, "unavailable");
  if (!review.data) return dirFail(403, "review_missing");
  const limited = await enforceRateLimitKey(`dir-place-photo:${user.id}`, PLACE_PHOTO_DAILY_LIMIT, 86_400_000);
  if (limited) return limited;

  const id = await derivedUuid("review-photo", user.id, professionalId, uploadId), upload = new Uint8Array(await file.arrayBuffer());
  const ready = await readyPhoto(id, upload, await clientVariantsOf(form, upload), locale);
  if ("refused" in ready) return ready.refused;
  const { photo } = ready, path = (v: PhotoVariant) => v.path.replace(/^dir-listings\//, "resenas/");
  const kept = await keepPhoto(db, photo, path);
  if (!kept) return dirFail(503, "unavailable", "No se pudo guardar la foto. Reintente.");
  const saved = await db.rpc("review_photo_add", {
    p_actor: user.id,
    p_input: { id, professionalId, sha256: photo.sha256, width: photo.width, height: photo.height, path1600: path(photo.variants[1600]), path800: path(photo.variants[800]), path320: path(photo.variants[320]), store: kept.store },
  });
  if (saved.error) {
    // Refused for sure (or the function is not there yet): no file stays, unless the photo is recorded. When the answer was lost, the record may still arrive.
    const refused = surelyRefused(saved.error) || saved.error.code === "PGRST202";
    const row = await db.from("review_photos").select("id").eq("id", id).maybeSingle();
    if (refused && !row.data && (!row.error || row.error.code === "PGRST205" || row.error.code === "42P01")) await kept.undo();
    return photoDbError(saved.error);
  }
  const state = saved.data as { id: string; status: string };
  // The same upload asked again after it was taken away.
  if (state.status !== "pending" && state.status !== "approved") {
    await kept.undo();
    return dirFail(409, "duplicate");
  }
  return dirOk({ ok: true, photo: state });
}
