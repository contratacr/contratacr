import type { SupabaseClient } from "@supabase/supabase-js";

/** What a person with a temporary restriction (261) reads when they send something. */
export const RESTRINGIDA = {
  status: 403,
  es: "Su cuenta tiene una restricción temporal y por ahora no puede hacer esto. Si necesita ayuda, escriba a soporte.",
  en: "Your account has a temporary restriction and cannot do this for now. If you need help, contact support.",
};
const NO_SE_SABE = { status: 503, es: "No se pudo guardar en este momento. Inténtelo de nuevo.", en: "It could not be saved right now. Please try again." };

/** Why this account cannot send anything now, or null. The database looks at it again when it saves (859). */
export async function restriccion(db: Pick<SupabaseClient, "from">, userId: string): Promise<typeof RESTRINGIDA | null> {
  const { data, error } = await db.from("moderation_restrictions").select("expires_at").eq("user_id", userId).maybeSingle();
  if (error) {
    console.error("[restriccion]", error.message);
    return NO_SE_SABE;
  }
  return data && Date.parse(String(data.expires_at)) > Date.now() ? RESTRINGIDA : null;
}
