import type { SupabaseClient } from "@supabase/supabase-js";

/** What hangs from the professional profile of an account and may be saved in D1 (docs/infra/puerta-de-datos-publicaciones.md). In Supabase it leaves with the profile; its area does not have the profiles. */
const DE_LA_FICHA = ["professional_cv_files", "whatsapp_contact_followups", "trabajos_reportados"] as const;
/** Before olvidaEnDatos, which waits until Supabase knows it too. The same rows that the end of the deletion would take away. Throws if it could not. */
export async function olvidarLoDeSuFicha(db: SupabaseClient, userId: string): Promise<void> {
  const { data, error } = await db.from("professionals").select("id").eq("profile_id", userId);
  if (error) throw new Error(error.message);
  const ids = (data as { id: string }[]).map((row) => row.id);
  if (!ids.length) return;
  for (const tabla of DE_LA_FICHA) {
    const { error: fallo } = await db.from(tabla).delete().in("professional_id", ids);
    if (fallo) throw new Error(fallo.message);
  }
}
