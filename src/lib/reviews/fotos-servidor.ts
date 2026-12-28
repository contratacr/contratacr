import "server-only";
import { publicValue } from "@/lib/edge-cache/public-rpc";
import { professionalRevision } from "@/lib/cache/professional-revision";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLACE_PHOTO_BUCKET } from "@/lib/directory/place-photos";
import { placePhotoStoreOf } from "@/lib/directory/place-photo-store";
import type { FotosDeResenas } from "./fotos";

/** The function is not in the database: 940 is not applied. */
const FALTA = new Set(["PGRST202", "42883"]);

/** The approved photos of the reviews of a professional. null: the database does not have them yet (940), or it did not answer: the page is as before and nothing is offered. */
export async function fotosDeResenas(professionalId: string): Promise<FotosDeResenas | null> {
  const leer = async () => {
    const { data, error } = await createAdminClient({ timeoutMs: 2500 }).rpc("review_photos_public", { p_professional: professionalId });
    // Without the migration it is an answer like any other: it is kept, and not asked again on every visit.
    if (error && !FALTA.has(error.code)) throw new Error(error.message);
    return { fotos: error ? null : (data as FotosDeResenas) };
  };
  try {
    // Whatever changes the page of a professional changes the revision, and with it the name of what is kept.
    const revision = await professionalRevision();
    return (revision === null ? await leer() : await publicValue(`review-photos:v1:${professionalId}:${revision}`, leer, { freshSeconds: 300, maxStaleSeconds: 600 })).fotos;
  } catch (error) {
    console.warn("[review-photos] not read", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return null;
  }
}

/** The place where the files of a photo are (photo_store); null when this runtime cannot reach it. */
export const lugarDeFotos = (store: string) => placePhotoStoreOf(createAdminClient().storage.from(PLACE_PHOTO_BUCKET), store);

/** Best effort: nobody is given these files any more; one that could not be deleted is only an orphan. */
export async function borrarArchivosDeFoto(store: string, paths: string[]): Promise<void> {
  try {
    const place = await lugarDeFotos(store);
    if (!place) throw new Error("no R2 binding");
    await place.remove(paths);
  } catch {
    console.error("[review-photos] files left", store, paths[0]);
  }
}
