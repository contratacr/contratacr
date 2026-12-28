import "server-only";
import { writeArea } from "@/lib/data-d1";
import { asentarPostulacionesDelEmpleo } from "@/lib/jobs/asentar";
import { autorNoDisponible, duenoDeEmpleo } from "@/lib/jobs/empleador";
import { revalidateJobViews } from "@/lib/jobs/revalidar";
import { usersWithFreshPush } from "@/lib/direct-chat/outside-app-notify";
import { avisar } from "@/lib/notifications/avisar";
import { avisarPorCorreoSinApp } from "@/lib/notifications/aviso-por-correo";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { avisoDe, camposDeEmpleo, porVencer } from "./asuntos";
import { hechos, soltar, todas, tomar, type Db, type Hecho } from "./registro";
import { DIA, LIMITES } from "./ronda-reglas";

/** Whether this person did anything at all since a moment: opened the app, signed in, looked at something, wrote or moved an application. What cannot be read throws, and nothing is paused. */
async function huboActividad(db: Db, persona: string, jobId: string, desde: string): Promise<boolean> {
  const hay = await Promise.all([
    db.from("user_push_tokens").select("user_id").eq("user_id", persona).gte("last_seen_at", desde).limit(1),
    db.from("profile_interactions").select("id").eq("viewer_user_id", persona).gte("created_at", desde).limit(1),
    db.from("direct_messages").select("id").eq("sender_id", persona).gte("created_at", desde).limit(1),
    db.from("job_applications").select("id").eq("job_id", jobId).in("status", ["reviewing", "shortlisted", "rejected", "hired"]).gte("updated_at", desde).limit(1),
  ]);
  for (const { error } of hay) if (error) throw error;
  if (hay.some(({ data }) => data?.length)) return true;
  const { data, error } = await db.auth.admin.getUserById(persona);
  if (error) throw error;
  return Date.parse(data.user?.last_sign_in_at ?? "") >= Date.parse(desde);
}

/**
 * Jobs that were asked about seven days ago and whose owner did not come back in any way: on pause, never closed nor deleted. Only if the question
 * reached them. Whoever applied hears that it is not a rejection; whoever published it opens it again with one tap.
 */
export async function pausarSinRespuesta(db: Db, desde: number, ahora: number): Promise<{ pausados: number; avisados: number }> {
  const cuenta = { pausados: 0, avisados: 0 };
  const preguntas = await todas<Hecho>((a, b) => db.from("publication_round_log").select("ref_id,person_id,via,at").eq("rule", "jobs").eq("action", "sigue_disponible")
    .gte("at", new Date(Math.max(desde, ahora - 90 * DIA)).toISOString()).lte("at", new Date(ahora - LIMITES.pausa).toISOString()).order("at").range(a, b));
  if (!preguntas.length) return cuenta;
  const ya = new Set((await hechos(db, "jobs", preguntas.map((p) => p.ref_id), ["pausado", "confirmado"])).map((h) => h.ref_id));
  const conApp = await usersWithFreshPush(db as Parameters<typeof usersWithFreshPush>[0], preguntas.map((p) => p.person_id)), campos = await camposDeEmpleo();
  for (const p of preguntas) {
    // Only in Notificaciones and without the app: nobody can say that they saw the question.
    if (ya.has(p.ref_id) || !(p.via === "correo" || (p.via === "aviso" && conApp.has(p.person_id)))) continue;
    const leer = async () => {
      const { data, error } = await db.from("job_posts").select(campos).eq("id", p.ref_id).maybeSingle();
      if (error) throw error;
      return data as unknown as (Parameters<typeof duenoDeEmpleo>[0] & { title: string; status: string; updated_at: string | null; application_deadline: string | null }) | null;
    };
    const job = await leer(), dueno = duenoDeEmpleo(job);
    if (!job || job.status !== "published" || dueno.profileId !== p.person_id || autorNoDisponible(job) || !porVencer(job.application_deadline, ahora)) continue;
    if (Date.parse(job.updated_at ?? "") >= Date.parse(p.at)) continue;
    const postulaciones = await todas<{ id: string; applicant_id: string | null; status: string }>((a, b) => db.from("job_applications").select("id,applicant_id,status").eq("job_id", p.ref_id).order("id").range(a, b));
    if (!postulaciones.some((a) => a.status === "submitted") || await huboActividad(db, p.person_id, p.ref_id, p.at)) continue;

    const hecho = { rule: "jobs" as const, action: "pausado", ref: p.ref_id, episodio: "", persona: p.person_id };
    if (!(await tomar(db, [hecho], ahora, "aviso")).length) continue;
    try {
      if (!await asentarPostulacionesDelEmpleo(p.ref_id)) throw new Error("applications still pending");
      await (await import("@/lib/jobs/cerrar-primero")).olvidarCierreDeEmpleo(p.ref_id, "paused");
      // As it was seen: edited or closed meanwhile, it stays as its owner left it.
      const { data, error } = await writeArea(["tableros", "empleos"], () => db.from("job_posts").update({ status: "paused" }).eq("id", p.ref_id).eq("status", "published").eq("updated_at", job.updated_at as string).select("id"));
      if (error) throw error;
      if (!data?.length) { await soltar(db, [hecho]); continue; }
    } catch (error) { await soltar(db, [hecho]); throw error; }
    cuenta.pausados++;
    revalidateJobViews(p.ref_id);

    const nombre = repairVisibleText(job.title) || "su empleo", llave = `empleo-en-pausa:${p.ref_id}`;
    const esperan = postulaciones.filter((a) => a.applicant_id && !["withdrawn", "rejected", "hired"].includes(a.status));
    const { error } = await avisar(db, [
      { llave, user_id: p.person_id, ...avisoDe("empleo_pausado", nombre, `/empleos/${p.ref_id}/disponible`, { job_id: p.ref_id }) },
      ...esperan.map((a) => ({ llave, user_id: a.applicant_id!, ...avisoDe("empleo_en_pausa", repairVisibleText(job.title) || "El empleo", `/empleos/${p.ref_id}/postular`, { job_id: p.ref_id, application_id: a.id }) })),
    ]);
    if (error) console.error("[ronda] pause not told", error.message);
    else cuenta.avisados += esperan.length;
    const texto = avisoDe("empleo_en_pausa", repairVisibleText(job.title) || "El empleo", "");
    await avisarPorCorreoSinApp({
      destinatarios: esperan.map((a) => a.applicant_id!), eventId: `pausa:${p.ref_id}`, asunto: `"${nombre}" está en pausa`, titular: texto.message, parrafos: ["Si vuelve a publicarse, su postulación sigue ahí."],
      boton: { texto: "Ver mi postulación", ruta: `/empleos/${p.ref_id}/postular` }, porQue: "Le llega porque se postuló a un empleo en ContrataCR.", campana: "aviso-postulacion",
    });
  }
  return cuenta;
}
