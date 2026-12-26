import type { SupabaseClient } from "@supabase/supabase-js";
import { avisar } from "@/lib/notifications/avisar";
import { noSeGuardoTexto, type NoSeGuardo } from "@/lib/notifications/no-se-guardo-texto";

// What somebody was told was done, and Supabase refused later (docs/infra/escrituras-d1.md, section 12): whoever did it hears it once. It never says why: a reason of the
// team is told where it is always told.
const TIPO: Record<NoSeGuardo, string> = { solicitud: "project_cancelled", empleo: "job_application_status", resena: "dir_review_replied" };

/** `llave`: what was done, once. False: it could not be told now. */
export async function avisarNoSeGuardo(admin: Pick<SupabaseClient, "from">, n: { que: NoSeGuardo; llave: string; userId: string; nombre: string | null; link: string; data?: Record<string, unknown> }): Promise<boolean> {
  const { title, message } = noSeGuardoTexto(n.que, n.nombre, false);
  const { error } = await avisar(admin, { llave: `no-se-guardo:${n.llave}`, user_id: n.userId, type: TIPO[n.que], title, message, data: { ...n.data, link: n.link, no_se_guardo: n.que, ...(n.nombre ? { nombre: n.nombre } : {}) } });
  // The account is gone: there is nobody to tell.
  return !error || error.code === "23503";
}
