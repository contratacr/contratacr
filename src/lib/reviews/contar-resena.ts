import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { despuesDeResponder } from "@/lib/after-response";
import { invalidateProfessionalCache } from "@/lib/cache/professional-revision";
import { refreshAreas, writeArea } from "@/lib/data-d1";
import { nombreDeSaludo } from "@/lib/nombres";
import { avisar } from "@/lib/notifications/avisar";
import { invitarAResenaAhora } from "@/lib/notifications/invitar-ahora";
import { rutasDeCache } from "@/lib/prefijo-de-idioma";

/** The public profile and the cards keep the average, the bars and the list for minutes: a new or edited review drops them. */
export async function refrescarFicha(slug: string | null | undefined) {
  await invalidateProfessionalCache().catch(() => undefined);
  despuesDeResponder(refreshAreas("votos"), "reviews: copy of the votes");
  if (!slug) return;
  for (const locale of ["es", "en"]) for (const path of rutasDeCache(locale, `/profesionales/${slug}`)) revalidatePath(path);
}

export type ResenaNueva = { id: string; userId: string; proId: string; owner: string | null; slug: string | null; nombre: string | null; rating: number; /** The contact by WhatsApp that it answers. */ contactId: string | null };

/** What follows a new review with an account: its contact stops being asked about, the professional hears of it, and both are invited to review the app. Twice is
 * the same as once. False: the professional could not be told. */
export async function contarResena(admin: SupabaseClient, r: ResenaNueva): Promise<boolean> {
  if (r.contactId) {
    const { error } = await writeArea("seguimientos", () => admin
      .from("whatsapp_contact_followups")
      .update({ status: "reviewed", updated_at: new Date().toISOString() })
      .eq("id", r.contactId!)
      .eq("client_id", r.userId));
    if (error) console.error("[reviews] contact not marked", error.message);
  }
  let dicho = true;
  if (r.owner && r.slug) {
    const stars = r.rating.toLocaleString("es-CR", { maximumFractionDigits: 1 }), clientName = nombreDeSaludo(r.nombre) || "Un cliente";
    const { error } = await avisar(admin, {
      llave: `resena:${r.id}`,
      user_id: r.owner,
      type: "review_received",
      title: "Nueva reseña recibida",
      message: `${clientName} le dejó una reseña de ${stars} estrellas.`,
      data: {
        link: `/profesionales/${r.slug}?tab=resenas#resenas`,
        professional_id: r.proId,
        review_id: r.id,
        client_name: clientName,
        actor_profile_id: r.userId,
        actor_name: clientName,
        rating: r.rating,
      },
    });
    if (error) { dicho = false; console.error("[reviews] failed to notify professional:", error.message); }
  }
  // Quien reseña y el profesional reseñado: los dos ya vivieron la app.
  await Promise.all([invitarAResenaAhora(r.userId), invitarAResenaAhora(r.owner)]);
  return dicho;
}
