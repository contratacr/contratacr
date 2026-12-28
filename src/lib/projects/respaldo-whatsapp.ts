import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { restriccion } from "@/lib/moderation/restriccion";
import { reglaEncendida } from "@/lib/publications/reglas-server";
import { LIMITES } from "@/lib/publications/ronda-reglas";
import type { RespaldoDeWhatsapp } from "./solicitud-view";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;

/** The request was published with the sentence that says it (publish-project-modal.tsx), and with the rule on. Never throws: without the row, the phone stays private. */
export async function guardarRespaldo(db: Db, projectId: string): Promise<void> {
  try {
    if (!(await reglaEncendida("whatsapp_backup", true))) return;
    const { error } = await db.from("request_whatsapp_backup").insert({ project_id: projectId });
    if (error) console.error("[respaldo-whatsapp] not saved:", error.code ?? error.message);
  } catch (error) { console.error("[respaldo-whatsapp] not saved:", error instanceof Error ? error.message : "failed"); }
}

/**
 * Whether this professional may write by WhatsApp to a client who has not chosen (docs/infra/reglas-de-publicaciones.md). "puede": the request was born with
 * that condition, it is still open, their proposal waits since three days ago, the client has not written to them, and neither is suspended, restricted, closed nor
 * blocked by the other. "espera": it will be so if the client does not answer. Null: no, or it could not be known.
 */
export async function respaldoDeWhatsapp(db: Db, { projectId, proId, profileId }: { projectId: string; proId: string; profileId: string }, ahora = Date.now()): Promise<RespaldoDeWhatsapp | null> {
  try {
    if (!(await reglaEncendida("whatsapp_backup", true))) return null;
    const { data: nacio, error: sinTabla } = await db.from("request_whatsapp_backup").select("project_id").eq("project_id", projectId).maybeSingle();
    if (sinTabla || !nacio) return null;
    const [solicitud, propuesta, pro] = await Promise.all([
      db.from("projects").select("client_id,status,contact_mode,accepted_professional_id,target_professional_id,profiles:client_id(is_disabled)").eq("id", projectId).maybeSingle(),
      db.from("proposals").select("created_at,status,withdrawn_at").eq("project_id", projectId).eq("professional_id", proId).maybeSingle(),
      db.from("professionals").select("profile_id,is_banned,profiles(is_disabled)").eq("id", proId).maybeSingle(),
    ]);
    if (solicitud.error || propuesta.error || pro.error) return null;
    const cerrada = (x: unknown) => { const p = (Array.isArray(x) ? x[0] : x) as { is_disabled?: boolean | null } | null; return !p || p.is_disabled === true; };
    const s = solicitud.data, p = propuesta.data;
    if (!s || s.status !== "open" || s.contact_mode !== "proposals" || s.accepted_professional_id || s.target_professional_id || s.client_id === profileId || cerrada(s.profiles)) return null;
    if (!p || p.status !== "pending" || p.withdrawn_at) return null;
    if (!pro.data || pro.data.profile_id !== profileId || pro.data.is_banned || cerrada(pro.data.profiles)) return null;
    const [hilos, bloqueos, limitado] = await Promise.all([
      db.from("direct_conversations").select("id,status").eq("client_id", s.client_id).eq("professional_id", proId),
      db.from("user_blocks").select("blocker_id,blocked_id").in("blocker_id", [s.client_id, profileId]).in("blocked_id", [s.client_id, profileId]).limit(1),
      restriccion(db, profileId),
    ]);
    if (hilos.error || bloqueos.error || limitado || bloqueos.data.length || hilos.data.some((h) => h.status === "blocked")) return null;
    if (hilos.data.length) {
      const { data: contesto, error } = await db.from("direct_messages").select("id").in("conversation_id", hilos.data.map((h) => h.id)).eq("sender_id", s.client_id).gt("created_at", p.created_at).limit(1);
      if (error || contesto.length) return null;
    }
    return ahora - Date.parse(p.created_at) >= LIMITES.whatsapp ? "puede" : "espera";
  } catch (error) {
    console.error("[respaldo-whatsapp]", error instanceof Error ? error.message : "failed");
    return null;
  }
}
