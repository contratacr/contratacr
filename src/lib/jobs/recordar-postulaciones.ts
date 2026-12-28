import "server-only";
import { duenoDeEmpleo } from "@/lib/jobs/empleador";
import { embedEmpleadorCliente } from "@/lib/jobs/empleador-server";
import { agruparPorEmpleo, textoDelRecordatorio, type PostulacionSinRevisar } from "@/lib/jobs/recordar-reglas";
import { avisarPorCorreo } from "@/lib/notifications/aviso-por-correo";
import { correoDelDia } from "@/lib/publications/correo-del-dia";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Someone who published a job from the web gets one e-mail per application and may miss it. Two days later, if it is still
 * unreviewed, one reminder per job. The round runs several
 * times a day; the key has the job and the day (Costa Rica), so it is one e-mail a day at most.
 */
const HORA = 3_600_000;
export async function recordarPostulacionesSinRevisar(ahora = Date.now()) {
  const db = createAdminClient();
  const { data, error } = await db.from("job_applications")
    .select(`id, job_id, conversation_id, job_posts!inner(title, status, professionals!job_posts_employer_id_fkey(profile_id)${await embedEmpleadorCliente()})` as "*")
    .eq("status", "submitted").eq("job_posts.status", "published")
    .gte("created_at", new Date(ahora - 72 * HORA).toISOString()).lt("created_at", new Date(ahora - 48 * HORA).toISOString())
    .order("created_at").limit(1000);
  if (error) throw error;
  const filas: PostulacionSinRevisar[] = [];
  for (const a of (data ?? []) as unknown as Array<{ id: string; job_id: string; conversation_id: string | null; job_posts: unknown }>) {
    const job = (Array.isArray(a.job_posts) ? a.job_posts[0] : a.job_posts) as Parameters<typeof duenoDeEmpleo>[0] & { title?: string | null };
    const dueno = duenoDeEmpleo(job);
    if (dueno.profileId) filas.push({ id: a.id, jobId: a.job_id, title: job?.title?.trim() || "su empleo", owner: dueno.profileId, pro: dueno.tipo === "profesional", conversationId: a.conversation_id });
  }
  const contestadas = new Set<string>();
  const hilos = [...new Set(filas.flatMap((f) => (f.conversationId ? [f.conversationId] : [])))];
  for (let i = 0; i < hilos.length; i += 50) {
    const { data: mensajes, error: fallo } = await db.from("direct_messages").select("conversation_id, sender_id")
      .in("conversation_id", hilos.slice(i, i + 50)).in("sender_id", [...new Set(filas.map((f) => f.owner))]).gte("created_at", new Date(ahora - 72 * HORA).toISOString());
    if (fallo) throw fallo;
    for (const m of mensajes ?? []) contestadas.add(`${m.conversation_id}:${m.sender_id}`);
  }
  const recordatorios = agruparPorEmpleo(filas, contestadas);
  let enviados = 0;
  // With the round of the publications on, one e-mail a day for each person: the rest of theirs waits.
  const dia = recordatorios.length ? await correoDelDia(ahora) : null, hoy = new Set(dia?.yaHoy);
  for (const r of recordatorios) {
    if (hoy.has(r.owner)) continue;
    const t = textoDelRecordatorio(r);
    const salio = await avisarPorCorreo({
      destinatarios: [r.owner], eventId: `recordatorio:${r.jobId}:${new Date(ahora - 6 * HORA).toISOString().slice(0, 10)}`, asunto: t.asunto, titular: t.titular, parrafos: [t.parrafo],
      boton: { texto: r.ids.length === 1 ? "Ver la postulación" : "Ver las postulaciones", ruta: t.ruta },
      porQue: "Le llega porque publicó un empleo en ContrataCR.", campana: "aviso-postulacion",
    });
    enviados += salio;
    if (dia && salio) { hoy.add(r.owner); await dia.anotar(r.owner, r.jobId, "postulaciones"); }
  }
  return { sinRevisar: filas.length, empleos: recordatorios.length, enviados };
}
