import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = Pick<SupabaseClient<any, any, any>, "from" | "rpc">;
type Fallo = { code?: string; message: string } | null;

/** Between two clocks: a block this little older than the other one may be the later one. */
const RELOJES_MS = 5_000;
const entreLosDos = (a: string, b: string) => `and(client_id.eq.${a},professional_profile_id.eq.${b}),and(client_id.eq.${b},professional_profile_id.eq.${a})`;

/**
 * Notes that `persona` blocks `otra`, BEFORE their conversations are blocked: whoever takes the other block away at that moment finds it.
 * `nuevo`: they were not blocking until now. Its hour starts then, which tells it from one that was left from before (see quitarBloqueo).
 */
export async function anotarBloqueo(db: Pick<Db, "from">, persona: string, otra: string, motivo: string | null, nuevo: boolean): Promise<Fallo> {
  return (await db.from("user_blocks").upsert({ blocker_id: persona, blocked_id: otra, reason: motivo, ...(nuevo ? { created_at: new Date().toISOString() } : {}) }, { onConflict: "blocker_id,blocked_id" })).error;
}
/** Whether some conversation between the two is already blocked by `persona`. */
export async function yaBloqueaba(db: Pick<Db, "from">, persona: string, otra: string): Promise<{ si: boolean; error: Fallo }> {
  const { data, error } = await db.from("direct_conversations").select("id").eq("status", "blocked").eq("blocked_by", persona).or(entreLosDos(persona, otra)).limit(1);
  return { si: !!data?.length, error };
}

/**
 * Takes away the block of `persona` over `otra`, in their profile and in their conversations (`conversacion`: only that one). If the other one blocked too,
 * the conversation does not open: it stays blocked, by them. Whoever calls has checked that `persona` is the one of the session.
 * A block of the other one from before this one does not count: the conversation was open with it, so it had been taken away, and only its row was left.
 */
export async function quitarBloqueo(db: Db, persona: string, otra: string, conversacion?: string): Promise<Fallo> {
  // In one step, with the conversations taken (908).
  const { error: fallo } = await db.rpc("remove_user_block", { p_blocker: persona, p_blocked: otra, p_conversation_id: conversacion ?? null });
  if (!fallo || !(fallo.code === "PGRST202" || fallo.code === "42883")) return fallo;
  // Until 908 is applied, step by step.
  const deLaOtra = async () => { const { data, error } = await db.from("user_blocks").select("created_at").eq("blocker_id", otra).eq("blocked_id", persona); return { hora: data?.length ? Date.parse(String(data[0]!.created_at)) : null, error }; };
  const { data: mia, error } = await db.from("user_blocks").select("created_at").eq("blocker_id", persona).eq("blocked_id", otra);
  if (error) return error;
  const suya = await deLaOtra();
  if (suya.error) return suya.error;
  const desde = mia?.length ? Date.parse(String(mia[0]!.created_at)) - RELOJES_MS : -Infinity, vale = (hora: number | null) => hora !== null && hora >= desde;
  const { error: sinQuitar } = await db.from("user_blocks").delete().eq("blocker_id", persona).eq("blocked_id", otra);
  if (sinQuitar) return sinQuitar;
  const cambiar = async (cambio: Record<string, unknown>, abiertas = false) => {
    const consulta = db.from("direct_conversations").update({ ...cambio, updated_at: new Date().toISOString() }).eq("status", abiertas ? "open" : "blocked").or(entreLosDos(persona, otra)), una = conversacion ? consulta.eq("id", conversacion) : consulta;
    return (await (abiertas ? una : una.eq("blocked_by", persona))).error;
  };
  if (vale(suya.hora)) return cambiar({ blocked_by: otra });
  const sinAbrir = await cambiar({ status: "open", blocked_by: null });
  if (sinAbrir) return sinAbrir;
  // The other one may have blocked while this was happening.
  const ahora = await deLaOtra();
  if (ahora.error) return ahora.error;
  return ahora.hora !== suya.hora && vale(ahora.hora) ? cambiar({ status: "blocked", blocked_by: otra }, true) : null;
}
