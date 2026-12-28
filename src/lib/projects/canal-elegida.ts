import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { usersWithFreshPush } from "@/lib/direct-chat/outside-app-notify";
import { reglaEncendida } from "@/lib/publications/reglas-server";
import type { CanalDeElegida } from "./solicitud-view";

/**
 * Which button goes first once the client chose, for the two of them (docs/infra/reglas-de-publicaciones.md): Mensajes when both use the app, WhatsApp
 * when one only uses the web; the other one stays as the second. A blocked chat never offers WhatsApp, and without a number there is only Mensajes.
 * Undefined, with the rule off or if it could not be known: the buttons as always.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function canalDeElegida(db: SupabaseClient<any, any, any>, e: { projectId: string; proId: string; quien: "cliente" | "profesional" }): Promise<CanalDeElegida | undefined> {
  try {
    if (!(await reglaEncendida("channel"))) return undefined;
    const [solicitud, pro] = await Promise.all([
      db.from("projects").select("client_id, client_phone_snapshot, profiles:client_id(phone)").eq("id", e.projectId).maybeSingle(),
      db.from("professionals").select("profile_id, whatsapp").eq("id", e.proId).maybeSingle(),
    ]);
    if (solicitud.error || pro.error || !solicitud.data || !pro.data) return undefined;
    const cliente = solicitud.data as unknown as { client_id: string; client_phone_snapshot: string | null; profiles: { phone?: string | null } | { phone?: string | null }[] | null };
    const [conApp, hilo] = await Promise.all([
      usersWithFreshPush(db, [cliente.client_id, pro.data.profile_id]),
      db.from("direct_conversations").select("id").eq("client_id", cliente.client_id).eq("professional_id", e.proId).eq("status", "blocked").limit(1).maybeSingle(),
    ]);
    if (hilo.error) return undefined;
    const perfil = Array.isArray(cliente.profiles) ? cliente.profiles[0] : cliente.profiles;
    const numero = e.quien === "cliente" ? pro.data.whatsapp : perfil?.phone || cliente.client_phone_snapshot;
    if (hilo.data || String(numero ?? "").replace(/\D/g, "").length < 8) return "solo_mensajes";
    return conApp.has(cliente.client_id) && conApp.has(pro.data.profile_id) ? "mensajes" : "whatsapp";
  } catch (error) {
    console.error("[canal-elegida]", error instanceof Error ? error.message : "failed");
    return undefined;
  }
}
