import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { FotoPropia } from "./fotos";

/** Those that this person has in its review of that professional, waiting or approved. null: the database does not have them (940), or did not answer. */
export async function fotosPropias(userId: string, professionalId: string): Promise<FotoPropia[] | null> {
  const { data, error } = await createAdminClient().rpc("review_photos_own", { p_actor: userId, p_professional: professionalId });
  if (error && !["PGRST202", "42883"].includes(error.code)) console.warn("[review-photos] own not read", error.message);
  return error ? null : (data as FotoPropia[]);
}
