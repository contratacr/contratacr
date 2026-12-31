import { CV_BUCKET } from "@/lib/cv/file-validation";
import { fileBucket } from "@/lib/files";
import { documentosRecibidosPor } from "@/lib/jobs/empleo-eliminado";
import { v2 as cloudinary } from "cloudinary";
import { createAdminClient } from "@/lib/supabase/admin";
import { forgetAccount } from "@/lib/cuentas/puerta";
import { refreshAreas } from "@/lib/data-d1";
import { olvidarGuardados } from "@/lib/saved/escritura";
import { forgetWaitingEvents } from "@/lib/analytics/event-store";
import { forgetWaitingVisits } from "@/lib/counters/server";
import { olvidarAvisos, olvidarContactos, olvidarEstados, olvidarListas, olvidarNegocios, olvidarPostulaciones, olvidarPropuestas, olvidarVotos } from "@/lib/account-deletion/olvidar";
import { olvidarNegocioPro } from "@/lib/account-deletion/negocio";
import { deleteR2Object } from "@/lib/r2-storage";
import { removePlacePhotosFromR2 } from "@/lib/directory/place-photo-store";
import { PLACE_PHOTO_BUCKET } from "@/lib/directory/place-photos";
import { borrarNotasDeVozDeLaPersona } from "@/lib/direct-chat/voz-r2";
import { invalidateProfessionalCache } from "@/lib/cache/professional-revision";
import { olvidarMensajes } from "@/lib/direct-chat/objeto";
import { contactEnv, forgetPerson } from "@/lib/contact/door";
import { sealedFirst } from "@/lib/contact/parts";
import { olvidarPush } from "@/lib/push/cola-enlace";
import { collectCounterparties, notifyCounterparties } from "@/lib/account-deletion/counterparties";

type StorageObject = { bucket_id: string; object_name: string };
type MediaAsset = { id: string; provider: string; public_id: string; resource_type: string };

function chunks<T>(items: T[], size: number) {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

async function markFailed(requestId: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  await createAdminClient()
    .from("account_deletion_requests")
    .update({ status: "failed", last_error: message.slice(0, 1000), updated_at: new Date().toISOString() })
    .eq("id", requestId)
    .neq("status", "completed");
}

/** Remove only assets resolved by the database for this deletion request, then
 * finalize its one user id. Safe to call repeatedly after partial failures. */
export async function processAccountDeletion(requestId: string) {
  const db = createAdminClient();
  try {
    const { data: request, error: requestError } = await db
      .from("account_deletion_requests")
      .select("id,user_id,status")
      .eq("id", requestId)
      .single();
    if (requestError || !request) throw new Error(requestError?.message || "Deletion request not found");
    if (request.status === "completed") return { status: "completed" as const };
    // Whoever asks for it (the person, the panel or a retry), nobody enters from here on. With the accounts in D1 (docs/infra/cuentas-d1.md) it is not started without that.
    if (request.user_id && process.env.ACCOUNTS_D1 === "1") {
      const { error } = await db.auth.admin.updateUserById(request.user_id, { ban_duration: "876000h" });
      if (error && error.status !== 404) throw new Error("The account could not be blocked");
    }

    const { data: storageRows, error: storageError } = await db.rpc("account_deletion_storage_objects", {
      p_request_id: requestId,
    });
    if (storageError) throw new Error(storageError.message);

    const byBucket = new Map<string, string[]>();
    for (const row of (storageRows ?? []) as StorageObject[]) {
      const names = byBucket.get(row.bucket_id) ?? [];
      names.push(row.object_name);
      byBucket.set(row.bucket_id, names);
    }
    for (const [bucket, names] of byBucket) {
      for (const batch of chunks([...new Set(names)], 100)) {
        const { error } = await fileBucket(db, bucket).remove(batch, { strict: true });
        if (error) throw new Error(`Storage ${bucket}: ${error.message}`);
      }
    }

    // The résumés and letters that others uploaded for its jobs: the list above does not know the jobs of a client (775).
    const documentos = request.user_id ? await documentosRecibidosPor(db, request.user_id) : [];
    for (const batch of chunks(documentos, 100)) {
      const { error } = await fileBucket(db, CV_BUCKET).remove(batch, { strict: true });
      if (error) throw new Error(`Storage ${CV_BUCKET}: ${error.message}`);
    }

    // Photos added to a business as a visitor that are in R2 (819). Without that migration there is nothing to list.
    const { data: photoRows, error: photoError } = await db.rpc("account_deletion_place_photos", { p_request_id: requestId });
    if (photoError && !["PGRST202", "42883"].includes(photoError.code)) throw new Error(photoError.message);
    const photoPaths = [...new Set(((photoRows ?? []) as { path: string }[]).map((row) => row.path))];
    if (photoPaths.length > 0) await removePlacePhotosFromR2(photoPaths);

    // The photos of its reviews, and those that others left in the reviews of its professional profile, which go away with it (940).
    const { data: reviewPhotos, error: reviewPhotosError } = await db.rpc("account_deletion_review_photos", { p_request_id: requestId });
    if (reviewPhotosError && !["PGRST202", "42883"].includes(reviewPhotosError.code)) throw new Error(reviewPhotosError.message);
    const kept = (reviewPhotos ?? []) as { path: string; store: string }[], inR2 = kept.filter((row) => row.store === "r2").map((row) => row.path);
    if (inR2.length > 0) await removePlacePhotosFromR2(inR2);
    for (const batch of chunks(kept.filter((row) => row.store !== "r2").map((row) => row.path), 100)) {
      const { error } = await fileBucket(db, PLACE_PHOTO_BUCKET).remove(batch, { strict: true });
      if (error) throw new Error(`Storage ${PLACE_PHOTO_BUCKET}: ${error.message}`);
    }

    const { data: mediaRows, error: mediaError } = await db
      .from("user_media_assets")
      .select("id,provider,public_id,resource_type")
      .eq("user_id", request.user_id);
    if (mediaError) throw new Error(mediaError.message);
    const assets = (mediaRows ?? []) as MediaAsset[];
    if (assets.length > 0) {
      const cloudinaryAssets = assets.filter((asset) => asset.provider === "cloudinary");
      if (cloudinaryAssets.length > 0) {
        const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
        const apiKey = process.env.CLOUDINARY_API_KEY;
        const apiSecret = process.env.CLOUDINARY_API_SECRET;
        if (!cloudName || !apiKey || !apiSecret) throw new Error("Cloudinary cleanup is not configured");
        cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });
      }
      for (const asset of assets) {
        if (asset.provider === "r2") {
          await deleteR2Object(asset.public_id);
        } else {
          await cloudinary.uploader.destroy(asset.public_id, {
            resource_type: asset.resource_type || "image",
            invalidate: true,
          });
        }
        const { error } = await db.from("user_media_assets").delete().eq("id", asset.id).eq("user_id", request.user_id);
        if (error) throw new Error(error.message);
      }
    }

    // Notas de voz que la persona envió (R2 privado, migración 776): el audio se borra antes de cerrar la cuenta.
    if (request.user_id) await borrarNotasDeVozDeLaPersona(db, request.user_id);

    // Who is on the other side of something still open? Collected now because
    // the finalizer anonymizes and deletes those rows; told afterwards so the
    // notice never references a row that is about to disappear.
    const counterparties = request.user_id
      ? await collectCounterparties(db, request.user_id).catch((error) => {
        console.warn("[account-deletion] counterparties not collected", error instanceof Error ? error.message : error);
        return { name: "Una persona", parties: [] };
      })
      : { name: "Una persona", parties: [] };

    // Nothing that D1 saved first and has not sent yet may come back after the deletion (docs/infra/escrituras-d1.md).
    const olvidarOtraVez = request.user_id ? await olvidarGuardados(db, request.user_id) : async () => {};
    const otraVez = request.user_id ? [await olvidarContactos(db, request.user_id), await olvidarVotos(request.user_id), await olvidarListas(request.user_id), await olvidarNegocios(request.user_id), await olvidarAvisos(request.user_id), await olvidarPropuestas(db, request.user_id), await olvidarPostulaciones(db, request.user_id), await olvidarEstados(request.user_id), await olvidarNegocioPro(db, request.user_id)] : [];
    if (request.user_id) await forgetWaitingEvents(request.user_id);
    if (request.user_id) await forgetWaitingVisits(request.user_id);
    if (request.user_id) await olvidarMensajes(request.user_id, db);

    // What it has in the areas that are saved in D1 (docs/infra/puerta-de-datos.md): Supabase has to know it before it deletes the account.
    if (request.user_id && process.env.DATA_DOOR_D1 === "1") {
      // First what others keep about its publications: afterwards nothing says which ones they were (993).
      const { error } = await db.rpc("account_deletion_refs", { p_user: request.user_id });
      if (error) throw new Error(error.message);
      await (await import("@/lib/datos/puerta")).olvidaEnDatos(request.user_id);
    }

    // The files of the photos of their listings that Supabase does not know (docs/infra/anuncios-primero-d1.md).
    if (request.user_id && sealedFirst("listings")) await (await import("@/lib/directory/anuncio-primero")).forgetWaitingPhotos(db, request.user_id);

    // Their encrypted contacts, before the account goes: if they cannot be erased, the whole deletion is tried again. From here on nothing of theirs is kept there.
    if (request.user_id) await forgetPerson(await contactEnv(), request.user_id);

    if (request.user_id && sealedFirst("mail")) {
      const { data: own, error: unread } = await db.from("profiles").select("email").eq("id", request.user_id).maybeSingle();
      if (unread) throw new Error(unread.message);
      if (own?.email) await (await import("@/lib/contact/first")).forgetKeptMail(own.email as string);
    }

    // In D1 the account goes first, or nothing is said to be done. The database deletes the one of Supabase.
    if (request.user_id) await forgetAccount(request.user_id);
    const { error: finalizeError } = await db.rpc("finalize_account_deletion", { p_request_id: requestId });
    if (finalizeError) throw new Error(finalizeError.message);
    // A part of the directory that could not be erased with the account (819) is tried again here, and after the next deletion.
    const { data: left } = await db.rpc("dir_account_erase_leftovers", {});
    if (typeof left === "number" && left > 0) console.error("[account-deletion] parts of the directory still to erase", left);
    await invalidateProfessionalCache().catch(() => undefined);
    await olvidarOtraVez();
    for (const olvidar of otraVez) await olvidar();
    if (request.user_id) await forgetWaitingEvents(request.user_id);
    if (request.user_id) await forgetWaitingVisits(request.user_id);
    if (request.user_id) await olvidarPush(request.user_id);
    // The other person may have written while the account was being deleted.
    if (request.user_id) await olvidarMensajes(request.user_id, db).catch((error) => console.error("[account-deletion] conversations", error instanceof Error ? error.message : error));
    await refreshAreas(); // the D1 copies forget the account now, not in the next minute
    if (counterparties.parties.length) await notifyCounterparties(db, counterparties.name, counterparties.parties, requestId);
    return { status: "completed" as const };
  } catch (error) {
    await markFailed(requestId, error);
    throw error;
  }
}
