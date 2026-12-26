import type { SupabaseClient } from "@supabase/supabase-js";
import { avisar as senalar } from "@/lib/realtime/emitir";
import { avisar, type AvisoConLlave } from "./avisar";

// The notices that a trigger used to give, given by the site (docs/infra/avisos-del-sitio.md). With the switch of their group on in the database (857), the trigger
// only notes, together with what happened, whom to tell; this tells it through the one door, with the same words as before. The number of the
// note is the number of the notice: told twice it is one, in Supabase and in D1. What is not told now is told by the job of every minute.
type Nota = { id: string; user_id: string; about: string | null; kind: string; data: Record<string, unknown> };
type Texto = Omit<AvisoConLlave, "llave" | "user_id" | "id">;

/** Off, nobody asks for notes at once; with 0, the job of the minute still tells what is noted. The switch that decides who tells is in the database, not here. */
export const avisosDelSitio = () => process.env.NOTICES_FROM_SITE === "1";

const ESTADO: Record<string, string> = { submitted: "volvió a Recibida", reviewing: "está en revisión", shortlisted: "fue preseleccionada", rejected: "fue descartada", hired: "fue aceptada para el puesto" };
const PANEL = { true: "/es/empleos/mis-empleos?job=", false: "/es/dashboard/profesional?mode=offer&tab=jobs&job=" };
type Datos = { job_id: string; application_id: string; title: string | null; client: boolean; name: string | null; status: string; conversation_id: string | null; key: string; link: string };
const enPanel = (d: Datos) => `${PANEL[d.client ? "true" : "false"]}${d.job_id}&postulante=${d.application_id}`;

/** The words of each notice: those of 775 and 257. */
const TEXTOS: Record<string, (d: Datos, n: Nota) => Texto> = {
  "postulacion-recibida": (d, n) => ({ type: "job_application", title: "Nueva postulación", message: `${d.name ?? "Una persona"} se postuló a ${d.title ?? "su empleo"}.`,
    data: { link: enPanel(d), job_id: d.job_id, application_id: d.application_id, conversation_id: d.conversation_id, sender_profile_id: n.about } }),
  "postulacion-enviada": (d) => ({ type: "job_application_status", title: "Postulación enviada", message: `Su postulación a ${d.title ?? "este empleo"} fue enviada. Le avisaremos cuando cambie de estado.`,
    data: { link: `/es/empleos/${d.job_id}/postular`, job_id: d.job_id, application_id: d.application_id, status: d.status } }),
  "postulacion-retirada": (d, n) => ({ type: "job_application_status", title: "Postulación retirada", message: `${d.name ?? "Una persona"} retiró su postulación a ${d.title ?? "su empleo"}.`,
    data: { link: enPanel(d), job_id: d.job_id, application_id: d.application_id, status: d.status, sender_profile_id: n.about } }),
  "postulacion-estado": (d) => ({ type: "job_application_status", title: "Actualización de su postulación", message: `Su postulación a ${d.title ?? "este empleo"} ${ESTADO[d.status] ?? "fue actualizada"}.`,
    data: { link: `/es/empleos/${d.job_id}/postular`, job_id: d.job_id, application_id: d.application_id, status: d.status } }),
  equipo: (d) => ({ type: "admin_attention", title: d.title!, message: "Hay un elemento nuevo por atender en el panel administrativo.", data: { link: d.link, admin_attention: true, admin_event_key: d.key } }),
};

/** Tells what is due, or only that of `ref`, what somebody just did. How many it told. Never throws: what is left stays noted. */
export async function contarNotas(db: SupabaseClient, ref?: string): Promise<number> {
  let contadas = 0;
  try {
    const { data, error } = await db.rpc("notice_dues_take", ref ? { p_ref: ref } : {});
    if (error) throw new Error(error.message);
    const listas: Nota[] = [];
    // One by one: one that cannot be saved does not hold back those of others.
    for (const nota of data as Nota[]) {
      const texto = TEXTOS[nota.kind];
      if (!texto) { console.error("[avisos-del-sitio] unknown", nota.kind); continue; }
      const r = await avisar(db, { ...texto(nota.data as Datos, nota), llave: "", id: nota.id, user_id: nota.user_id });
      // 23505 with another number: the database had given this one before the switch (257). 23503: whoever it was for just left.
      if (r.error && !["23505", "23503"].includes(r.error.code ?? "")) { console.error("[avisos-del-sitio] later", r.error.message.slice(0, 160)); continue; }
      listas.push(nota);
    }
    if (!listas.length) return 0;
    contadas = listas.length;
    senalar(listas.map((n) => n.user_id), { tema: "avisos", que: "nuevo" });
    const fin = await db.from("notice_dues").delete().in("id", listas.map((n) => n.id));
    if (fin.error) console.error("[avisos-del-sitio] not closed", fin.error.message.slice(0, 160));
  } catch (error) {
    console.error("[avisos-del-sitio] left to the next minute", error instanceof Error ? error.message.slice(0, 160) : "failed");
  }
  return contadas;
}
