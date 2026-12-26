import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = Pick<SupabaseClient<any, any, any>, "from">;
type Fallo = { code?: string; message: string } | null;

/**
 * Takes away the block of `persona` over `otra`, in their profile and in their conversations (`conversacion`: only that one). If the other one blocked too,
 * the conversation does not open: it stays blocked, by them. Whoever calls has checked that `persona` is the one of the session.
 */
export async function quitarBloqueo(db: Db, persona: string, otra: string, conversacion?: string): Promise<Fallo> {
  const { data, error } = await db.from("user_blocks").select("blocker_id").eq("blocker_id", otra).eq("blocked_id", persona);
  if (error) return error;
  const { error: suyo } = await db.from("user_blocks").delete().eq("blocker_id", persona).eq("blocked_id", otra);
  if (suyo) return suyo;
  const cambio = { ...(data?.length ? { blocked_by: otra } : { status: "open", blocked_by: null }), updated_at: new Date().toISOString() };
  const consulta = db.from("direct_conversations").update(cambio).eq("status", "blocked").eq("blocked_by", persona);
  return (await (conversacion ? consulta.eq("id", conversacion)
    : consulta.or(`and(client_id.eq.${persona},professional_profile_id.eq.${otra}),and(client_id.eq.${otra},professional_profile_id.eq.${persona})`))).error;
}
